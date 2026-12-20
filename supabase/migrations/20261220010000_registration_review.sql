-- Niket · apartment registration applications, Niket's review, provisioning from an application,
-- apartment logos and the management overview numbers.
--
-- Flow: a representative signs in, fills the 5-step application (saved as a draft as they go), uploads
-- documents and submits. Niket's platform team reviews it, asks for more information, rejects it with a
-- reason, or approves it. Approval provisions the workspace exactly once (same application, same apartment)
-- and invites the representative as primary administrator. Applicants never touch status directly.

create table public.apartment_applications (
  id             uuid primary key default gen_random_uuid(),
  ref            text unique check (ref ~ '^APP-[0-9]{4}-[0-9A-Z]{6}$'),
  applicant      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status         text not null default 'draft' check (status in
    ('draft','submitted','under_review','more_info','approved','provisioning','active','rejected','withdrawn')),
  step           int  not null default 1 check (step between 1 and 5),
  data           jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 60000),
  admin_comment  text check (char_length(admin_comment) <= 1000),
  association_id uuid references public.associations (id) on delete set null,
  submitted_at   timestamptz,
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on public.apartment_applications (applicant);
create index on public.apartment_applications (status, submitted_at desc);

create table public.application_documents (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.apartment_applications (id) on delete cascade,
  kind           text not null check (kind in ('authorisation','registration_certificate','association_document')),
  name           text not null check (char_length(name) between 1 and 120),
  storage_path   text not null unique check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  mime_type      text not null check (mime_type in ('application/pdf','image/jpeg','image/png')),
  size_bytes     int  not null check (size_bytes between 1 and 10485760),
  uploaded_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now()
);
create index on public.application_documents (application_id);

create table public.application_status_history (
  id             bigint generated always as identity primary key,
  application_id uuid not null references public.apartment_applications (id) on delete cascade,
  from_status    text,
  to_status      text not null,
  comment        text check (char_length(comment) <= 1000),
  actor          uuid references auth.users (id) on delete set null,
  at             timestamptz not null default now()
);
create index on public.application_status_history (application_id, at);

-- applicants can only write their own draft; who and when are set by the server
create or replace function private.guard_application() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.applicant := auth.uid(); new.status := 'draft'; new.ref := null; new.admin_comment := null;
    new.association_id := null; new.submitted_at := null; new.decided_at := null;
    if (select count(*) from public.apartment_applications where applicant = auth.uid() and status in ('draft','more_info')) >= 5 then
      raise exception 'You already have 5 applications in progress';
    end if;
  else
    new.applicant := old.applicant; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard before insert or update on public.apartment_applications for each row execute function private.guard_application();

create or replace function private.my_open_application(app uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.apartment_applications
                 where id = app and applicant = auth.uid() and status in ('draft','more_info'))
$$;
create or replace function private.can_see_application(app uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.is_platform_admin()
      or exists (select 1 from public.apartment_applications where id = app and applicant = auth.uid())
$$;

alter table public.apartment_applications      enable row level security;
alter table public.application_documents       enable row level security;
alter table public.application_status_history  enable row level security;

create policy app_read   on public.apartment_applications for select to authenticated using (applicant = auth.uid() or private.is_platform_admin());
create policy app_insert on public.apartment_applications for insert to authenticated with check (applicant = auth.uid());
create policy app_edit   on public.apartment_applications for update to authenticated
  using (applicant = auth.uid() and status in ('draft','more_info')) with check (applicant = auth.uid() and status in ('draft','more_info'));
create policy appdoc_read   on public.application_documents for select to authenticated using (private.can_see_application(application_id));
create policy appdoc_insert on public.application_documents for insert to authenticated with check (private.my_open_application(application_id));
create policy appdoc_delete on public.application_documents for delete to authenticated using (private.my_open_application(application_id));
create policy apphist_read  on public.application_status_history for select to authenticated using (private.can_see_application(application_id));

revoke all on public.apartment_applications, public.application_documents, public.application_status_history from anon, authenticated;
grant select, insert (data, step), update (data, step) on public.apartment_applications to authenticated;
grant select, insert (application_id, kind, name, storage_path, mime_type, size_bytes), delete on public.application_documents to authenticated;
grant select on public.application_status_history to authenticated;

-- ---------------------------------------------------------------- status changes (server only)

create or replace function private.move_application(app uuid, to_status text, note text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare old_status text;
begin
  select status into old_status from public.apartment_applications where id = app for update;
  update public.apartment_applications set status = to_status,
    admin_comment = case when to_status in ('more_info','rejected') then note else admin_comment end,
    decided_at = case when to_status in ('approved','rejected') then now() else decided_at end
  where id = app;
  insert into public.application_status_history (application_id, from_status, to_status, comment, actor)
  values (app, old_status, to_status, note, auth.uid());
end $$;

create or replace function private.txt(d jsonb, variadic path text[]) returns text
language sql immutable set search_path = public, pg_temp as $$ select nullif(trim(d #>> path), '') $$;

-- What must be in an application before it can be submitted. Returns the first problem, or null.
create or replace function private.application_problem(app uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare d jsonb; k text;
begin
  select data into d from public.apartment_applications where id = app;
  foreach k in array array['rep,full_name','rep,mobile','rep,email','rep,designation','apartment,display_name','apartment,type',
    'apartment,address','apartment,city','apartment,district','apartment,state','apartment,pin','apartment,country',
    'association,type','association,designation'] loop
    if private.txt(d, variadic string_to_array(k, ',')) is null then
      return 'Fill in ' || replace(replace(k, ',', ' → '), '_', ' ');
    end if;
  end loop;
  if private.txt(d, 'apartment', 'pin') !~ '^[1-9][0-9]{5}$' then return 'Enter a valid 6-digit PIN code'; end if;
  if regexp_replace(private.txt(d, 'rep', 'mobile'), '\D', '', 'g') !~ '^(91)?[6-9][0-9]{9}$' then return 'Enter a valid mobile number'; end if;
  if coalesce(jsonb_array_length(d #> '{structure,towers}'), 0) = 0 then return 'Add at least one tower or block'; end if;
  if not (coalesce((d #>> '{declarations,authorised}')::boolean, false) and coalesce((d #>> '{declarations,true_info}')::boolean, false)
          and coalesce((d #>> '{declarations,verification}')::boolean, false) and coalesce((d #>> '{declarations,terms}')::boolean, false)) then
    return 'Tick all the declarations';
  end if;
  if not exists (select 1 from public.application_documents where application_id = app and kind = 'authorisation') then
    return 'Upload the authorisation document';
  end if;
  if not exists (select 1 from public.application_documents where application_id = app and kind = 'registration_certificate') then
    return 'Upload the registration certificate or alternative evidence';
  end if;
  return null;
end $$;

create or replace function public.submit_application(p_application uuid)
returns text language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare problem text; r text;
begin
  if not private.my_open_application(p_application) then raise exception 'This application cannot be submitted'; end if;
  problem := private.application_problem(p_application);
  if problem is not null then raise exception '%', problem; end if;
  select ref into r from public.apartment_applications where id = p_application;
  while r is null loop
    r := 'APP-' || to_char(now(), 'YYYY') || '-' || upper(substr(translate(encode(gen_random_bytes(8), 'base64'), '+/=IO01l', ''), 1, 6));
    if length(r) <> 15 or exists (select 1 from public.apartment_applications where ref = r) then r := null; end if;
  end loop;
  update public.apartment_applications set ref = r, submitted_at = now() where id = p_application;
  perform private.move_application(p_application, 'submitted', null);
  return r;
end $$;

create or replace function public.withdraw_application(p_application uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.apartment_applications where id = p_application and applicant = auth.uid()
                 and status in ('draft','submitted','under_review','more_info')) then
    raise exception 'This application cannot be withdrawn';
  end if;
  perform private.move_application(p_application, 'withdrawn', null);
end $$;

-- ---------------------------------------------------------------- Niket review

create or replace function public.am_platform_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$ select private.is_platform_admin() $$;

create or replace function private.norm_name(t text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select regexp_replace(lower(coalesce(t, '')), '(apartments?|residency|enclave|towers?|society|association|owners|[^a-z0-9])', '', 'g')
$$;

-- Applications that look like the same building: same PIN code and a similar name, or the same applicant.
create or replace function private.duplicates_of(app uuid) returns table (id uuid, ref text, name text, status text, reason text)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select * from public.apartment_applications where id = app)
  select o.id, o.ref, o.data #>> '{apartment,display_name}', o.status,
         case when o.applicant = me.applicant then 'Same applicant' else 'Same PIN code and similar name' end
  from public.apartment_applications o, me
  where o.id <> me.id and o.status not in ('withdrawn','draft')
    and ((o.data #>> '{apartment,pin}' = me.data #>> '{apartment,pin}'
          and private.norm_name(o.data #>> '{apartment,display_name}') = private.norm_name(me.data #>> '{apartment,display_name}'))
         or o.applicant = me.applicant)
  union all
  select null, a.apartment_code, a.name, 'active workspace', 'An apartment with this name and PIN code already exists'
  from public.associations a, me
  where a.pin_code = me.data #>> '{apartment,pin}' and private.norm_name(a.name) = private.norm_name(me.data #>> '{apartment,display_name}')
    and a.id is distinct from me.association_id
$$;

create or replace function public.platform_applications(p_status text default null, p_search text default null)
returns table (id uuid, ref text, status text, apartment_name text, city text, pin text, applicant_name text,
               submitted_at timestamptz, updated_at timestamptz, possible_duplicates int, apartment_code text)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.id, a.ref, a.status, a.data #>> '{apartment,display_name}', a.data #>> '{apartment,city}', a.data #>> '{apartment,pin}',
         a.data #>> '{rep,full_name}', a.submitted_at, a.updated_at,
         (select count(*)::int from private.duplicates_of(a.id)), s.apartment_code
  from public.apartment_applications a left join public.associations s on s.id = a.association_id
  where private.is_platform_admin() and a.status <> 'draft'
    and (p_status is null or a.status = p_status)
    and (p_search is null or p_search = '' or concat_ws(' ', a.ref, a.data #>> '{apartment,display_name}', a.data #>> '{apartment,city}',
         a.data #>> '{apartment,pin}', a.data #>> '{rep,full_name}') ilike '%' || p_search || '%')
  order by a.submitted_at desc nulls last
  limit 500
$$;

create or replace function public.application_duplicates(p_application uuid)
returns table (id uuid, ref text, name text, status text, reason text)
language sql stable security definer set search_path = public, pg_temp as $$
  select * from private.duplicates_of(p_application) where private.is_platform_admin()
$$;

create or replace function public.review_application(p_application uuid, p_action text, p_comment text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare s text; note text := nullif(trim(coalesce(p_comment, '')), '');
begin
  if not private.is_platform_admin() then raise exception 'Only the Niket platform team can review applications'; end if;
  select status into s from public.apartment_applications where id = p_application;
  if s is null then raise exception 'Application not found'; end if;
  if p_action = 'start_review' and s = 'submitted' then
    perform private.move_application(p_application, 'under_review', note);
  elsif p_action = 'request_info' and s in ('submitted','under_review') then
    if note is null then raise exception 'Say what information is needed'; end if;
    perform private.move_application(p_application, 'more_info', note);
  elsif p_action = 'reject' and s in ('submitted','under_review','more_info') then
    if note is null then raise exception 'Give a reason for rejecting'; end if;
    perform private.move_application(p_application, 'rejected', note);
  else
    raise exception 'That action is not possible while the application is %', replace(s, '_', ' ');
  end if;
end $$;

-- When the applicant answers a request for more information, the application goes back to review.
create or replace function public.resubmit_application(p_application uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare problem text;
begin
  if not exists (select 1 from public.apartment_applications where id = p_application and applicant = auth.uid() and status = 'more_info') then
    raise exception 'This application is not waiting for more information';
  end if;
  problem := private.application_problem(p_application);
  if problem is not null then raise exception '%', problem; end if;
  perform private.move_application(p_application, 'submitted', 'Applicant sent more information');
end $$;

-- Approve and provision in one step. Safe to repeat: an application that already has its workspace
-- returns it and creates nothing new.
create or replace function public.approve_application(p_application uuid)
returns table (association_id uuid, apartment_code text, invite_token text)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
#variable_conflict use_column
declare app public.apartment_applications; d jsonb; p record; t jsonb; bid uuid; n int; i int; bname text; fac text[];
begin
  if not private.is_platform_admin() then raise exception 'Only the Niket platform team can approve applications'; end if;
  select * into app from public.apartment_applications where id = p_application for update;
  if app.id is null then raise exception 'Application not found'; end if;
  if app.status = 'active' and app.association_id is not null then
    return query select app.association_id, (select s.apartment_code from public.associations s where s.id = app.association_id), null::text;
    return;
  end if;
  if app.status not in ('submitted','under_review') then
    raise exception 'Only submitted applications can be approved (this one is %)', replace(app.status, '_', ' ');
  end if;
  d := app.data;
  perform private.move_application(app.id, 'approved', null);
  perform private.move_application(app.id, 'provisioning', null);

  select * into p from public.provision_apartment(app.ref, private.txt(d, 'apartment', 'display_name'),
    coalesce(private.txt(d, 'apartment', 'legal_name'), private.txt(d, 'apartment', 'display_name')),
    private.txt(d, 'apartment', 'city'), private.txt(d, 'rep', 'full_name'), private.txt(d, 'rep', 'mobile'), lower(private.txt(d, 'rep', 'email')));

  select coalesce(array_agg(distinct f), '{}') into fac
  from (select jsonb_array_elements_text(coalesce(d #> '{structure,facilities,rec}', '[]') || coalesce(d #> '{structure,facilities,svc}', '[]')
               || coalesce(d #> '{structure,facilities,safe}', '[]')) f) x
  where f <> 'None';

  update public.associations s set
    address = left(private.txt(d, 'apartment', 'address'), 300), district = left(private.txt(d, 'apartment', 'district'), 80),
    state = left(private.txt(d, 'apartment', 'state'), 80),
    pin_code = case when private.txt(d, 'apartment', 'pin') ~ '^[1-9][0-9]{5}$' then private.txt(d, 'apartment', 'pin') end,
    contact_email = case when lower(private.txt(d, 'apartment', 'official_email')) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then lower(private.txt(d, 'apartment', 'official_email')) end,
    contact_phone = case when regexp_replace(coalesce(private.txt(d, 'apartment', 'official_phone'), ''), '\D', '', 'g') ~ '^(91)?[6-9][0-9]{9}$'
      then '+91' || right(regexp_replace(private.txt(d, 'apartment', 'official_phone'), '\D', '', 'g'), 10) end,
    facilities = fac[1:40]
  where s.id = p.association_id;

  -- towers and their floors from the application; the administrator adds flats in the setup wizard
  i := 0;
  for t in select * from jsonb_array_elements(coalesce(d #> '{structure,towers}', '[]')) loop
    i := i + 1;
    bname := upper(left(trim(coalesce(t ->> 'name', '')), 10));
    continue when bname = '';
    insert into public.blocks (association_id, name, sort) values (p.association_id, bname, i)
    on conflict (association_id, name) do nothing returning id into bid;
    continue when bid is null;
    n := least(greatest(coalesce(nullif(t ->> 'floors', '')::int, 0), 0), 200);
    insert into public.floors (association_id, block_id, label, level)
    select p.association_id, bid, g::text, g from generate_series(1, n) g;
  end loop;

  update public.apartment_applications set association_id = p.association_id where id = app.id;
  perform private.move_application(app.id, 'active', 'Workspace created and administrator invited');
  return query select p.association_id, p.apartment_code, p.invite_token;
end $$;

-- What a platform admin needs to track provisioning: has the administrator accepted?
create or replace function public.provisioning_status(p_application uuid)
returns table (apartment_code text, admin_invitation text, admin_active boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.apartment_code,
         (select private.invitation_status(i) from public.invitations i where i.association_id = s.id and i.role = 'primary_admin' order by i.created_at desc limit 1),
         exists (select 1 from public.memberships m where m.association_id = s.id and m.role = 'primary_admin' and m.status = 'active')
  from public.apartment_applications a join public.associations s on s.id = a.association_id
  where a.id = p_application and private.is_platform_admin()
$$;

-- Niket can issue a fresh first-admin invitation for a provisioned apartment (e.g. the first one expired).
create or replace function public.reissue_admin_invitation(p_application uuid)
returns text language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare app public.apartment_applications; tok text;
begin
  if not private.is_platform_admin() then raise exception 'Only the Niket platform team can do this'; end if;
  select * into app from public.apartment_applications where id = p_application;
  if app.association_id is null then raise exception 'This application has no workspace yet'; end if;
  if exists (select 1 from public.memberships where association_id = app.association_id and role = 'primary_admin' and status = 'active') then
    raise exception 'The administrator has already activated their account';
  end if;
  update public.invitations set revoked_at = now()
   where association_id = app.association_id and role = 'primary_admin' and accepted_at is null and revoked_at is null;
  tok := private.new_invitation(app.association_id, 'primary_admin', null, private.txt(app.data, 'rep', 'full_name'),
    private.txt(app.data, 'rep', 'mobile'), lower(private.txt(app.data, 'rep', 'email')), null);
  return tok;
end $$;

-- ---------------------------------------------------------------- management overview numbers (real counts only)

create or replace function public.apartment_overview(p_association uuid)
returns table (towers int, floors int, flats int, residential int, commercial int, occupied int,
               residents int, committee int, pending_invitations int, access_requests int, open_complaints int,
               unassigned_complaints int, setup_step int, setup_completed_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select
    (select count(*)::int from public.blocks where association_id = p_association),
    (select count(*)::int from public.floors where association_id = p_association),
    (select count(*)::int from public.flats where association_id = p_association and occupancy_status <> 'inactive'),
    (select count(*)::int from public.flats where association_id = p_association and occupancy_status <> 'inactive' and category = 'residential'),
    (select count(*)::int from public.flats where association_id = p_association and occupancy_status <> 'inactive' and category = 'commercial'),
    (select count(*)::int from public.flats where association_id = p_association and occupancy_status = 'occupied'),
    (select count(*)::int from public.memberships where association_id = p_association and portal = 'resident' and status = 'active'),
    (select count(*)::int from public.memberships where association_id = p_association and portal = 'management' and status = 'active'),
    (select count(*)::int from public.invitations i where i.association_id = p_association and private.invitation_status(i) = 'sent'),
    (select count(*)::int from public.memberships where association_id = p_association and status = 'pending'),
    (select count(*)::int from public.complaints where association_id = p_association and status <> 'resolved'),
    (select count(*)::int from public.complaints where association_id = p_association and status = 'unassigned'),
    a.setup_step, a.setup_completed_at
  from public.associations a
  where a.id = p_association and private.is_staff(p_association)
$$;

-- ---------------------------------------------------------------- private file buckets

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('applications', 'applications', false, 10485760, array['application/pdf','image/jpeg','image/png']),
       ('branding', 'branding', false, 2097152, array['image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- application files: "<application id>/<document id>.<ext>"; the applicant while editing, and Niket's reviewers
create policy app_files_read on storage.objects for select to authenticated using (
  bucket_id = 'applications' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and private.can_see_application(((storage.foldername(name))[1])::uuid));
create policy app_files_write on storage.objects for insert to authenticated with check (
  bucket_id = 'applications' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and private.my_open_application(((storage.foldername(name))[1])::uuid));
create policy app_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'applications' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and private.my_open_application(((storage.foldername(name))[1])::uuid));

-- logos: "<apartment id>/logo.<ext>"; members see it, admins change it
create policy logo_read on storage.objects for select to authenticated using (
  bucket_id = 'branding' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and private.is_member(((storage.foldername(name))[1])::uuid));
create policy logo_write on storage.objects for insert to authenticated with check (
  bucket_id = 'branding' and name ~ '^[0-9a-f-]{36}/logo\.(png|jpg)$'
  and private.is_admin(((storage.foldername(name))[1])::uuid));
create policy logo_delete on storage.objects for delete to authenticated using (
  bucket_id = 'branding' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and private.is_admin(((storage.foldername(name))[1])::uuid));

-- ---------------------------------------------------------------- grants

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

revoke all on function public.submit_application(uuid), public.withdraw_application(uuid), public.am_platform_admin(),
  public.platform_applications(text, text), public.application_duplicates(uuid), public.review_application(uuid, text, text),
  public.resubmit_application(uuid), public.approve_application(uuid), public.provisioning_status(uuid),
  public.reissue_admin_invitation(uuid), public.apartment_overview(uuid) from public, anon;
grant execute on function public.submit_application(uuid), public.withdraw_application(uuid), public.am_platform_admin(),
  public.platform_applications(text, text), public.application_duplicates(uuid), public.review_application(uuid, text, text),
  public.resubmit_application(uuid), public.approve_application(uuid), public.provisioning_status(uuid),
  public.reissue_admin_invitation(uuid), public.apartment_overview(uuid) to authenticated;
