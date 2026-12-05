-- Niket · initial schema
-- Every table lives in one association (an RWA). Access is decided by the caller's
-- active membership role in that association, enforced with row-level security.
--
-- Roles
--   admin      : runs Settings, approves residents, everything a committee member can do
--   treasurer  : committee member who also approves expenses and records payments
--   committee  : day-to-day work: complaints, maintenance, vendors, notices, meetings, documents
--   resident   : owner or tenant; sees their own flat, raises complaints, reads notices

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------- core tables

create table public.associations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 120),
  locality    text check (char_length(locality) <= 120),
  invite_code text not null unique default encode(gen_random_bytes(9), 'hex'),
  created_at  timestamptz not null default now()
);

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text check (char_length(full_name) <= 80),
  created_at timestamptz not null default now()
);

create table public.flats (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  block          text not null check (char_length(block) between 1 and 10),
  number         text not null check (char_length(number) between 1 and 10),
  unique (association_id, block, number)
);

create table public.memberships (
  id              uuid primary key default gen_random_uuid(),
  association_id  uuid not null references public.associations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  flat_id         uuid references public.flats (id) on delete set null,
  role            text not null default 'resident' check (role in ('admin','treasurer','committee','resident')),
  occupancy       text check (occupancy in ('owner','tenant')),
  status          text not null default 'pending' check (status in ('pending','active','rejected','left')),
  correction_note text check (char_length(correction_note) <= 200),
  created_at      timestamptz not null default now(),
  unique (association_id, user_id)
);

-- ---------------------------------------------------------------- access helpers
-- security definer so policies can read memberships without recursing into its own RLS.

create or replace function private.role_in(a uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select role from public.memberships
  where association_id = a and user_id = auth.uid() and status = 'active'
$$;

create or replace function private.is_member(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.role_in(a) is not null
$$;

create or replace function private.is_staff(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(private.role_in(a) in ('admin','treasurer','committee'), false)
$$;

create or replace function private.is_treasurer(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(private.role_in(a) in ('admin','treasurer'), false)
$$;

create or replace function private.is_admin(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(private.role_in(a) = 'admin', false)
$$;

create or replace function private.my_flat_ids(a uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select flat_id from public.memberships
  where association_id = a and user_id = auth.uid() and status = 'active' and flat_id is not null
$$;

create or replace function private.my_blocks(a uuid) returns setof text
language sql stable security definer set search_path = public, pg_temp as $$
  select f.block from public.flats f where f.id in (select private.my_flat_ids(a))
$$;

create or replace function private.shares_association(other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.memberships them
    join public.memberships me on me.association_id = them.association_id
    where them.user_id = other and me.user_id = auth.uid() and me.status = 'active'
      and me.role in ('admin','treasurer','committee')
  )
$$;

revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------- feature tables

create table public.vendors (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 60),
  service        text not null check (char_length(service) between 1 and 80),
  amc_ends_on    date,
  created_at     timestamptz not null default now()
);

create table public.complaints (
  id             uuid primary key default gen_random_uuid(),
  ticket_no      bigint generated always as identity,
  association_id uuid not null references public.associations (id) on delete cascade,
  flat_id        uuid references public.flats (id) on delete set null,
  raised_by      uuid references auth.users (id) on delete set null,
  issue          text not null check (char_length(issue) between 4 and 120),
  location       text not null check (char_length(location) between 1 and 40),
  block          text check (char_length(block) <= 10),
  assignee       text check (char_length(assignee) <= 60),
  status         text not null default 'unassigned' check (status in ('unassigned','assigned','in_progress','resolved')),
  sla_due_at     timestamptz not null default now() + interval '24 hours',
  resolved_at    timestamptz,
  created_at     timestamptz not null default now()
);

create table public.complaint_events (
  id             uuid primary key default gen_random_uuid(),
  complaint_id   uuid not null references public.complaints (id) on delete cascade,
  association_id uuid not null references public.associations (id) on delete cascade,
  kind           text not null check (kind in ('submitted','assigned','note','update','resolved','work_order')),
  body           text not null check (char_length(body) between 1 and 200),
  internal       boolean not null default false,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.maintenance_tasks (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  task           text not null check (char_length(task) between 1 and 80),
  asset          text not null check (char_length(asset) between 1 and 40),
  every_months   int  not null check (every_months in (1,3,6,12)),
  next_due_on    date not null,
  vendor_id      uuid references public.vendors (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.work_orders (
  id             uuid primary key default gen_random_uuid(),
  order_no       bigint generated always as identity,
  association_id uuid not null references public.associations (id) on delete cascade,
  vendor_id      uuid references public.vendors (id) on delete set null,
  complaint_id   uuid references public.complaints (id) on delete set null,
  task_id        uuid references public.maintenance_tasks (id) on delete set null,
  status         text not null default 'open' check (status in ('open','in_progress','on_hold','done')),
  job_link       text not null default 'sent' check (job_link in ('sent','revoked','closed')),
  bill_inr       numeric(12,2) check (bill_inr > 0),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.meetings (
  id               uuid primary key default gen_random_uuid(),
  association_id   uuid not null references public.associations (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 80),
  meets_on         date not null,
  minutes_approved boolean not null default false,
  created_at       timestamptz not null default now()
);

create table public.decisions (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  meeting_id     uuid not null references public.meetings (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 120),
  owner_name     text check (char_length(owner_name) <= 60),
  budget_inr     numeric(12,2) check (budget_inr > 0),
  created_at     timestamptz not null default now()
);

create table public.expenses (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 80),
  work_order_id  uuid references public.work_orders (id) on delete set null,
  decision_id    uuid references public.decisions (id) on delete set null,
  amount_inr     numeric(12,2) not null check (amount_inr > 0),
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_by     uuid references auth.users (id) on delete set null,
  approved_by    uuid references auth.users (id) on delete set null,
  approved_at    timestamptz,
  created_at     timestamptz not null default now()
);

create table public.dues (
  id               uuid primary key default gen_random_uuid(),
  association_id   uuid not null references public.associations (id) on delete cascade,
  flat_id          uuid not null references public.flats (id) on delete cascade,
  period           date not null,
  billed_to        text check (char_length(billed_to) <= 80),
  amount_inr       numeric(12,2) not null check (amount_inr > 0),
  status           text not null default 'due' check (status in ('due','paid')),
  mode             text check (mode in ('UPI','Cheque','Cash')),
  receipt_no       bigint,
  paid_at          timestamptz,
  upi_link_sent_at timestamptz,
  unique (flat_id, period)
);
create sequence public.receipt_no_seq start 1001;

create table public.notices (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  title          text not null check (char_length(title) between 3 and 100),
  body           text not null default '' check (char_length(body) <= 1000),
  audience       text not null default 'all' check (char_length(audience) between 1 and 10),
  decision_id    uuid references public.decisions (id) on delete set null,
  published_by   uuid references auth.users (id) on delete set null,
  published_at   timestamptz not null default now()
);

create table public.documents (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 80),
  source         text not null default 'Uploaded' check (char_length(source) <= 40),
  scope          text not null default 'all' check (scope in ('all','committee','treasurer')),
  version        int  not null default 1 check (version > 0),
  storage_path   text unique check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png)$'),
  mime_type      text check (mime_type in ('application/pdf','image/jpeg','image/png')),
  size_bytes     int  check (size_bytes between 1 and 10485760),
  uploaded_by    uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.audit_log (
  id             bigint generated always as identity primary key,
  association_id uuid,
  actor          uuid,
  action         text not null,
  table_name     text not null,
  row_id         uuid,
  at             timestamptz not null default now()
);

create index on public.memberships (user_id);
create index on public.complaints (association_id, status);
create index on public.complaint_events (complaint_id);
create index on public.dues (association_id, period);
create index on public.notices (association_id, published_at desc);
create index on public.audit_log (association_id, at desc);

-- ---------------------------------------------------------------- integrity triggers
-- Columns that say who did something are set by the server, never trusted from the client.

create or replace function private.stamp_actor() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'complaints' then
    new.raised_by := auth.uid();
    if not private.is_staff(new.association_id) then
      -- residents can only report against their own flat, as a fresh ticket
      if new.flat_id is null or new.flat_id not in (select private.my_flat_ids(new.association_id)) then
        raise exception 'You can only raise complaints for your own flat';
      end if;
      new.status := 'unassigned'; new.assignee := null; new.resolved_at := null;
      new.sla_due_at := now() + interval '24 hours';
    end if;
    if (select count(*) from public.complaints
        where raised_by = auth.uid() and created_at > now() - interval '1 day') >= 20 then
      raise exception 'Too many complaints today. Try again tomorrow.';
    end if;
  elsif tg_table_name = 'complaint_events' then
    new.created_by := auth.uid();
    new.association_id := (select association_id from public.complaints where id = new.complaint_id);
  elsif tg_table_name = 'work_orders' or tg_table_name = 'expenses' then
    new.created_by := auth.uid();
  elsif tg_table_name = 'notices' then
    new.published_by := auth.uid(); new.published_at := now();
  elsif tg_table_name = 'documents' then
    new.uploaded_by := auth.uid();
  end if;
  return new;
end $$;

create trigger stamp before insert on public.complaints       for each row execute function private.stamp_actor();
create trigger stamp before insert on public.complaint_events for each row execute function private.stamp_actor();
create trigger stamp before insert on public.work_orders      for each row execute function private.stamp_actor();
create trigger stamp before insert on public.expenses         for each row execute function private.stamp_actor();
create trigger stamp before insert on public.notices          for each row execute function private.stamp_actor();
create trigger stamp before insert on public.documents        for each row execute function private.stamp_actor();

-- Separation of duties: nobody approves an expense they created.
create or replace function private.guard_expense() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status <> old.status then
    if old.status <> 'pending' then raise exception 'This expense has already been decided'; end if;
    if old.created_by = auth.uid() then raise exception 'You cannot approve an expense you created'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  if new.amount_inr <> old.amount_inr and old.status <> 'pending' then
    raise exception 'Approved expenses cannot be changed';
  end if;
  new.created_by := old.created_by;
  return new;
end $$;
create trigger guard before update on public.expenses for each row execute function private.guard_expense();

-- Paid dues are final; the receipt number comes from the server.
create or replace function private.guard_due() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'paid' and (new.status <> 'paid' or new.amount_inr <> old.amount_inr) then
    raise exception 'A paid due cannot be changed';
  end if;
  if new.status = 'paid' and old.status <> 'paid' then
    if new.mode is null then raise exception 'Choose how it was paid'; end if;
    new.paid_at := now(); new.receipt_no := nextval('public.receipt_no_seq');
  end if;
  return new;
end $$;
create trigger guard before update on public.dues for each row execute function private.guard_due();

create or replace function private.guard_complaint() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.raised_by := old.raised_by; new.association_id := old.association_id; new.created_at := old.created_at;
  if new.status = 'resolved' and old.status <> 'resolved' then new.resolved_at := now(); end if;
  return new;
end $$;
create trigger guard before update on public.complaints for each row execute function private.guard_complaint();

-- Audit log: every change to the main tables is recorded, and nobody can edit the log.
create or replace function private.audit() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  r := coalesce(new, old);
  insert into public.audit_log (association_id, actor, action, table_name, row_id)
  values (r.association_id, auth.uid(), lower(tg_op), tg_table_name, r.id);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['flats','memberships','vendors','complaints','complaint_events','maintenance_tasks',
    'work_orders','meetings','decisions','expenses','dues','notices','documents'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

-- New sign-ups get a profile row.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------- row-level security

alter table public.associations      enable row level security;
alter table public.profiles          enable row level security;
alter table public.flats             enable row level security;
alter table public.memberships       enable row level security;
alter table public.vendors           enable row level security;
alter table public.complaints        enable row level security;
alter table public.complaint_events  enable row level security;
alter table public.maintenance_tasks enable row level security;
alter table public.work_orders       enable row level security;
alter table public.meetings          enable row level security;
alter table public.decisions         enable row level security;
alter table public.expenses          enable row level security;
alter table public.dues              enable row level security;
alter table public.notices           enable row level security;
alter table public.documents         enable row level security;
alter table public.audit_log         enable row level security;

-- associations: members read; admin edits name/locality. Invite code is only given out by RPC.
create policy assoc_read  on public.associations for select to authenticated using (private.is_member(id));
create policy assoc_admin on public.associations for update to authenticated using (private.is_admin(id)) with check (private.is_admin(id));

-- profiles: yourself, plus committee members of an association you're both in.
create policy profile_read on public.profiles for select to authenticated using (id = auth.uid() or private.shares_association(id));
create policy profile_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- flats
create policy flats_read  on public.flats for select to authenticated using (private.is_member(association_id));
create policy flats_admin on public.flats for all    to authenticated using (private.is_admin(association_id)) with check (private.is_admin(association_id));

-- memberships: see your own; committee sees everyone in the association; only admin changes them.
create policy member_read  on public.memberships for select to authenticated using (user_id = auth.uid() or private.is_staff(association_id));
create policy member_admin on public.memberships for update to authenticated using (private.is_admin(association_id)) with check (private.is_admin(association_id));
create policy member_admin_del on public.memberships for delete to authenticated using (private.is_admin(association_id) and user_id <> auth.uid());

-- vendors and work orders: committee only (contracts and bills are not public).
create policy vendors_staff on public.vendors     for all to authenticated using (private.is_staff(association_id)) with check (private.is_staff(association_id));
create policy wo_staff      on public.work_orders for all to authenticated using (private.is_staff(association_id)) with check (private.is_staff(association_id));

-- complaints: residents see and raise their own; committee sees and manages all.
create policy complaints_read   on public.complaints for select to authenticated using (private.is_staff(association_id) or raised_by = auth.uid());
create policy complaints_insert on public.complaints for insert to authenticated with check (private.is_member(association_id));
create policy complaints_update on public.complaints for update to authenticated using (private.is_staff(association_id)) with check (private.is_staff(association_id));

-- complaint timeline: internal notes are for the committee only.
create policy events_read on public.complaint_events for select to authenticated using (
  private.is_staff(association_id)
  or (not internal and exists (select 1 from public.complaints c where c.id = complaint_id and c.raised_by = auth.uid())));
create policy events_staff on public.complaint_events for insert to authenticated with check (private.is_staff(association_id));

-- maintenance schedule: everyone in the building may see it; committee edits.
create policy tasks_read  on public.maintenance_tasks for select to authenticated using (private.is_member(association_id));
create policy tasks_staff on public.maintenance_tasks for all    to authenticated using (private.is_staff(association_id)) with check (private.is_staff(association_id));

-- meetings and decisions: read by members, written by committee.
create policy meet_read  on public.meetings  for select to authenticated using (private.is_member(association_id));
create policy meet_staff on public.meetings  for all    to authenticated using (private.is_staff(association_id)) with check (private.is_staff(association_id));
create policy dec_read   on public.decisions for select to authenticated using (private.is_member(association_id));
create policy dec_staff  on public.decisions for all    to authenticated using (private.is_staff(association_id)) with check (private.is_staff(association_id));

-- expenses: committee creates and reads; only treasurer/admin can update (approve).
create policy exp_read   on public.expenses for select to authenticated using (private.is_staff(association_id));
create policy exp_insert on public.expenses for insert to authenticated with check (private.is_staff(association_id) and status = 'pending');
create policy exp_update on public.expenses for update to authenticated using (private.is_treasurer(association_id)) with check (private.is_treasurer(association_id));

-- dues: residents see their own flat's; treasurer/admin manage.
create policy dues_read  on public.dues for select to authenticated using (
  private.is_staff(association_id) or flat_id in (select private.my_flat_ids(association_id)));
create policy dues_treas on public.dues for all to authenticated using (private.is_treasurer(association_id)) with check (private.is_treasurer(association_id));

-- notices: residents read the ones addressed to everyone or to their block.
create policy notices_read on public.notices for select to authenticated using (
  private.is_staff(association_id)
  or (private.is_member(association_id) and (audience = 'all' or audience in (select private.my_blocks(association_id)))));
create policy notices_staff on public.notices for all to authenticated using (private.is_staff(association_id)) with check (private.is_staff(association_id));

-- documents: visibility by scope.
create policy docs_read on public.documents for select to authenticated using (
  (scope = 'all' and private.is_member(association_id))
  or (scope = 'committee' and private.is_staff(association_id))
  or (scope = 'treasurer' and private.is_treasurer(association_id)));
-- writes: committee, but treasurer-only files can only be touched by treasurer/admin
create policy docs_insert on public.documents for insert to authenticated with check (
  private.is_staff(association_id) and (scope <> 'treasurer' or private.is_treasurer(association_id)));
create policy docs_update on public.documents for update to authenticated
  using (private.is_staff(association_id) and (scope <> 'treasurer' or private.is_treasurer(association_id)))
  with check (private.is_staff(association_id) and (scope <> 'treasurer' or private.is_treasurer(association_id)));
create policy docs_delete on public.documents for delete to authenticated using (
  private.is_staff(association_id) and (scope <> 'treasurer' or private.is_treasurer(association_id)));

-- audit log: admins read; nobody writes directly.
create policy audit_read on public.audit_log for select to authenticated using (private.is_admin(association_id));

-- ---------------------------------------------------------------- grants
-- Nothing for anonymous visitors. Signed-in users go through the policies above.

revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all tables    in schema public from authenticated;

grant select, update on public.associations to authenticated;
revoke select on public.associations from authenticated;
grant select (id, name, locality, created_at) on public.associations to authenticated;

grant select, update (full_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.flats, public.vendors, public.maintenance_tasks, public.work_orders,
  public.meetings, public.decisions, public.notices, public.documents to authenticated;
grant select, update (role, status, flat_id, occupancy, correction_note), delete on public.memberships to authenticated;
grant select, insert on public.complaint_events to authenticated;
grant select, insert, update (assignee, status, sla_due_at) on public.complaints to authenticated;
grant select, insert, update (status, amount_inr, name) on public.expenses to authenticated;
grant select, insert, update (status, mode, upi_link_sent_at, billed_to) on public.dues to authenticated;
grant select on public.audit_log to authenticated;
grant usage on all sequences in schema public to authenticated;

-- ---------------------------------------------------------------- RPCs

-- Start a new association; the caller becomes its admin.
create or replace function public.create_association(p_name text, p_locality text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from public.memberships where user_id = auth.uid() and role = 'admin') >= 3 then
    raise exception 'You already run 3 associations';
  end if;
  insert into public.associations (name, locality) values (trim(p_name), nullif(trim(p_locality), '')) returning id into a;
  insert into public.memberships (association_id, user_id, role, status) values (a, auth.uid(), 'admin', 'active');
  return a;
end $$;

-- Ask to join with an invite code; an admin approves.
create or replace function public.join_association(p_code text, p_block text, p_number text, p_occupancy text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid; f uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_occupancy not in ('owner','tenant') then raise exception 'Choose owner or tenant'; end if;
  select id into a from public.associations where invite_code = p_code;
  if a is null then raise exception 'That invite link is not valid'; end if;
  select id into f from public.flats where association_id = a and block = upper(trim(p_block)) and number = upper(trim(p_number));
  if f is null then raise exception 'That flat is not in this building'; end if;
  insert into public.memberships (association_id, user_id, flat_id, occupancy, role, status)
  values (a, auth.uid(), f, p_occupancy, 'resident', 'pending')
  on conflict (association_id, user_id) do update set flat_id = excluded.flat_id, occupancy = excluded.occupancy, status = 'pending', correction_note = null
    where public.memberships.status in ('pending','rejected')
  returning id into m;
  if m is null then raise exception 'You are already a member'; end if;
  return m;
end $$;

create or replace function public.get_invite_code(p_association uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select invite_code from public.associations where id = p_association and private.is_admin(p_association)
$$;

create or replace function public.rotate_invite_code(p_association uuid)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare c text;
begin
  if not private.is_admin(p_association) then raise exception 'Admins only'; end if;
  update public.associations set invite_code = encode(gen_random_bytes(9), 'hex') where id = p_association returning invite_code into c;
  return c;
end $$;

-- Bill every flat for a month.
create or replace function public.generate_dues(p_association uuid, p_period date, p_amount numeric)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not private.is_treasurer(p_association) then raise exception 'Treasurer or admin only'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'Enter a valid amount'; end if;
  insert into public.dues (association_id, flat_id, period, amount_inr, billed_to)
  select p_association, f.id, date_trunc('month', p_period)::date, p_amount,
         (select coalesce(p.full_name, 'Flat ' || f.block || '-' || f.number)
            from public.memberships m left join public.profiles p on p.id = m.user_id
           where m.flat_id = f.id and m.status = 'active' order by (m.occupancy = 'tenant') desc limit 1)
  from public.flats f where f.association_id = p_association
  on conflict (flat_id, period) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Names for the people a committee member can see, without exposing auth.users.
create or replace function public.member_directory(p_association uuid)
returns table (membership_id uuid, user_id uuid, full_name text, email text, block text, number text,
               role text, occupancy text, status text, correction_note text, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.user_id, p.full_name, u.email::text, f.block, f.number, m.role, m.occupancy, m.status, m.correction_note, m.created_at
  from public.memberships m
  left join public.profiles p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  left join public.flats f on f.id = m.flat_id
  where m.association_id = p_association and private.is_staff(p_association)
  order by m.created_at
$$;

revoke all on function public.create_association(text, text), public.join_association(text, text, text, text),
  public.get_invite_code(uuid), public.rotate_invite_code(uuid), public.generate_dues(uuid, date, numeric),
  public.member_directory(uuid) from public, anon;
grant execute on function public.create_association(text, text), public.join_association(text, text, text, text),
  public.get_invite_code(uuid), public.rotate_invite_code(uuid), public.generate_dues(uuid, date, numeric),
  public.member_directory(uuid) to authenticated;

-- ---------------------------------------------------------------- file storage
-- Private bucket. Paths are "<association id>/<document id>.<ext>". PDF, JPG, PNG; 10 MB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy docs_files_read on storage.objects for select to authenticated using (
  bucket_id = 'documents'
  and exists (select 1 from public.documents d where d.storage_path = storage.objects.name));
  -- the documents row itself is filtered by docs_read, so this inherits its scope rules

create policy docs_files_write on storage.objects for insert to authenticated with check (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and private.is_staff(((storage.foldername(name))[1])::uuid));

create policy docs_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
  and private.is_staff(((storage.foldername(name))[1])::uuid));
