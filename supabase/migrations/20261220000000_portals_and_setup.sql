-- Niket · two portals, apartment-specific roles, invitations, building structure, setup wizard
--
-- What changes
--   * Roles belong to a membership in one apartment, never to the user account.
--   * Each membership is either a MANAGEMENT membership (primary_admin, president, secretary, treasurer,
--     committee, facility_manager) or a RESIDENT membership (owner, tenant, family). One person can hold
--     one of each in the same apartment; a committee role never creates resident access by itself.
--   * Nobody can create an apartment or make themselves an admin. Only the Niket platform team provisions
--     an apartment (after approving its registration); that creates a single-use invitation for its
--     first administrator. Everyone else joins by a personal invitation or an access request an admin approves.
--   * Blocks and floors become real records, flats carry type, size, category and occupancy.
--   * Setup wizard progress is stored on the apartment.
--   * Facility managers run operations but cannot see finance.
--
-- Platform admins are added by the project owner in the Supabase SQL editor:
--   insert into private.platform_admins (user_id) values ('<auth user id>');

-- ---------------------------------------------------------------- platform admins

create table private.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from private.platform_admins where user_id = auth.uid())
$$;

-- ---------------------------------------------------------------- memberships: roles and portals

alter table public.memberships drop constraint memberships_role_check;
alter table public.memberships drop constraint memberships_status_check;
alter table public.memberships drop constraint memberships_association_id_user_id_key;

update public.memberships set role = case role
  when 'admin' then 'primary_admin'
  when 'resident' then coalesce(occupancy, 'owner')
  else role end;

alter table public.memberships alter column role set default 'owner';
alter table public.memberships add constraint memberships_role_check check (role in
  ('primary_admin','president','secretary','treasurer','committee','facility_manager','owner','tenant','family'));
alter table public.memberships add constraint memberships_status_check check (status in
  ('pending','active','rejected','left','suspended','revoked'));
alter table public.memberships add column portal text not null generated always as
  (case when role in ('owner','tenant','family') then 'resident' else 'management' end) stored;
alter table public.memberships add constraint memberships_one_per_portal unique (association_id, user_id, portal);
alter table public.memberships add constraint memberships_resident_has_flat check (portal = 'management' or status <> 'active' or flat_id is not null);

-- ---------------------------------------------------------------- access helpers (replace the originals)

create or replace function private.mgmt_role(a uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select role from public.memberships
  where association_id = a and user_id = auth.uid() and status = 'active' and portal = 'management'
$$;

-- kept for older callers: the management role if there is one, else the resident role
create or replace function private.role_in(a uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select role from public.memberships
  where association_id = a and user_id = auth.uid() and status = 'active'
  order by (portal = 'management') desc limit 1
$$;

create or replace function private.is_member(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.memberships where association_id = a and user_id = auth.uid() and status = 'active')
$$;

create or replace function private.is_resident(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.memberships
    where association_id = a and user_id = auth.uid() and status = 'active' and portal = 'resident')
$$;

-- any management role, facility managers included: day-to-day operations
create or replace function private.is_staff(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.mgmt_role(a) is not null
$$;

-- committee: management without facility managers (finance, people directory)
create or replace function private.is_committee(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(private.mgmt_role(a) in ('primary_admin','president','secretary','treasurer','committee'), false)
$$;

create or replace function private.is_treasurer(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(private.mgmt_role(a) in ('primary_admin','treasurer'), false)
$$;

-- admins: settings, building structure, people and invitations
create or replace function private.is_admin(a uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(private.mgmt_role(a) in ('primary_admin','president','secretary'), false)
$$;

create or replace function private.my_flat_ids(a uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select flat_id from public.memberships
  where association_id = a and user_id = auth.uid() and status = 'active' and portal = 'resident' and flat_id is not null
$$;

create or replace function private.shares_association(other uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.memberships them
    join public.memberships me on me.association_id = them.association_id
    where them.user_id = other and me.user_id = auth.uid() and me.status = 'active' and me.portal = 'management'
  )
$$;

-- ---------------------------------------------------------------- membership guard

create or replace function private.guard_membership() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare platform boolean := private.is_platform_admin();
begin
  new.association_id := old.association_id;
  new.user_id := old.user_id;
  -- (generated columns are filled in after this trigger, so the portal is worked out from the roles here)
  if (new.role in ('owner','tenant','family')) <> (old.role in ('owner','tenant','family')) then
    raise exception 'A role can only change within the same portal. Send a new invitation instead.';
  end if;
  if (new.role = 'primary_admin') <> (old.role = 'primary_admin') and not platform then
    raise exception 'Only the Niket platform team can change the primary administrator';
  end if;
  if old.role = 'primary_admin' and new.status <> old.status and not platform then
    raise exception 'Only the Niket platform team can suspend the primary administrator';
  end if;
  if old.user_id = auth.uid() and (new.role <> old.role or new.status <> old.status) and not platform then
    -- the one change people may make to their own record: asking again after a rejected access request
    if not (old.status in ('pending','rejected') and new.status = 'pending' and new.role = old.role) then
      raise exception 'You cannot change your own role or status';
    end if;
  end if;
  return new;
end $$;
create trigger guard before update on public.memberships for each row execute function private.guard_membership();

drop policy member_admin_del on public.memberships;
create policy member_admin_del on public.memberships for delete to authenticated
  using (private.is_admin(association_id) and user_id <> auth.uid() and role <> 'primary_admin');

-- ---------------------------------------------------------------- apartments: identity, profile, settings, setup

alter table public.associations
  add column apartment_code     text unique default ('NKT-' || upper(encode(gen_random_bytes(4), 'hex'))),
  add column application_ref    text unique check (application_ref ~ '^[A-Za-z0-9-]{4,40}$'),
  add column legal_name         text check (char_length(legal_name) <= 160),
  add column address            text check (char_length(address) <= 300),
  add column city               text check (char_length(city) <= 80),
  add column district           text check (char_length(district) <= 80),
  add column state              text check (char_length(state) <= 80),
  add column pin_code           text check (pin_code ~ '^[1-9][0-9]{5}$'),
  add column contact_email      text check (char_length(contact_email) <= 254 and contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column contact_phone      text check (contact_phone ~ '^\+91[6-9][0-9]{9}$'),
  add column logo_path          text check (logo_path ~ '^[0-9a-f-]{36}/logo\.(png|jpg)$'),
  add column facilities         text[] not null default '{}' check (cardinality(facilities) <= 40),
  add column notify_email       boolean not null default true,
  add column notify_sms         boolean not null default false,
  add column setup_step         int not null default 0 check (setup_step between 0 and 6),
  add column setup_completed_at timestamptz;
alter table public.associations alter column apartment_code set not null;

-- Columns that came from the verified registration: admins may correct them, every change is logged with old and new values.
create or replace function private.audit_apartment() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare changes jsonb := '{}'; k text;
begin
  new.apartment_code := old.apartment_code; new.application_ref := old.application_ref;
  new.invite_code := old.invite_code; new.created_at := old.created_at;
  foreach k in array array['name','legal_name','address','city','district','state','pin_code','contact_email','contact_phone'] loop
    if (to_jsonb(new) ->> k) is distinct from (to_jsonb(old) ->> k) then
      changes := changes || jsonb_build_object(k, jsonb_build_object('from', to_jsonb(old) -> k, 'to', to_jsonb(new) -> k));
    end if;
  end loop;
  if changes <> '{}' then
    insert into public.audit_log (association_id, actor, action, table_name, row_id, detail)
    values (new.id, auth.uid(), 'update', 'associations', new.id, changes);
  end if;
  return new;
end $$;

alter table public.audit_log add column detail jsonb;
create trigger guard before update on public.associations for each row execute function private.audit_apartment();

-- only listed columns can be changed by admins (the policy assoc_admin already limits rows to admins)
revoke update on public.associations from authenticated;
grant update (name, legal_name, address, city, district, state, pin_code, contact_email, contact_phone,
  logo_path, facilities, notify_email, notify_sms, setup_step, setup_completed_at) on public.associations to authenticated;
grant select (apartment_code, legal_name, address, city, district, state, pin_code, contact_email, contact_phone,
  logo_path, facilities, notify_email, notify_sms, setup_step, setup_completed_at) on public.associations to authenticated;

-- ---------------------------------------------------------------- building structure

create table public.blocks (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 10 and name = upper(trim(name))),
  sort           int  not null default 0,
  created_at     timestamptz not null default now(),
  unique (association_id, name)
);

create table public.floors (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  block_id       uuid not null references public.blocks (id) on delete cascade,
  label          text not null check (char_length(label) between 1 and 10),
  level          int  not null check (level between -5 and 200),
  unique (block_id, label),
  unique (block_id, level)
);

alter table public.flats
  add column block_id         uuid references public.blocks (id) on delete restrict,
  add column floor_id         uuid references public.floors (id) on delete restrict,
  add column category         text not null default 'residential' check (category in ('residential','commercial')),
  add column unit_type        text check (char_length(unit_type) <= 20),
  add column size_sqft        int  check (size_sqft between 50 and 100000),
  add column occupancy_status text not null default 'vacant' check (occupancy_status in ('occupied','vacant','inactive'));

create index on public.floors (block_id);
create index on public.flats (block_id);

-- keep block, floor and flat in the same apartment, and the flat's block name in step with its block
create or replace function private.check_structure() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.blocks; f public.floors;
begin
  if tg_table_name = 'floors' then
    select * into b from public.blocks where id = new.block_id;
    if b.association_id is distinct from new.association_id then raise exception 'That block is not in this apartment'; end if;
  elsif tg_table_name = 'flats' then
    if new.block_id is not null then
      select * into b from public.blocks where id = new.block_id;
      if b.association_id is distinct from new.association_id then raise exception 'That block is not in this apartment'; end if;
      new.block := b.name;
    end if;
    if new.floor_id is not null then
      select * into f from public.floors where id = new.floor_id;
      if f.block_id is distinct from new.block_id then raise exception 'That floor is not in this block'; end if;
    end if;
    new.number := upper(trim(new.number));
  end if;
  return new;
end $$;
create trigger structure before insert or update on public.floors for each row execute function private.check_structure();
create trigger structure before insert or update on public.flats  for each row execute function private.check_structure();

-- a flat with active residents can't be deleted (mark it inactive instead)
create or replace function private.guard_flat_delete() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.memberships where flat_id = old.id and status = 'active') then
    raise exception 'This flat has active residents. Remove them first or mark the flat inactive.';
  end if;
  return old;
end $$;
create trigger guard_delete before delete on public.flats for each row execute function private.guard_flat_delete();

alter table public.blocks enable row level security;
alter table public.floors enable row level security;
create policy blocks_read  on public.blocks for select to authenticated using (private.is_member(association_id));
create policy blocks_admin on public.blocks for all    to authenticated using (private.is_admin(association_id)) with check (private.is_admin(association_id));
create policy floors_read  on public.floors for select to authenticated using (private.is_member(association_id));
create policy floors_admin on public.floors for all    to authenticated using (private.is_admin(association_id)) with check (private.is_admin(association_id));
grant select, insert, update, delete on public.blocks, public.floors to authenticated;

do $$ declare t text; begin
  foreach t in array array['blocks','floors'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- invitations
-- Personal, single-use, expiring. Only a SHA-256 hash of the token is stored; the token itself is shown once.
-- No direct table access: everything goes through the functions below.

create table public.invitations (
  id             uuid primary key default gen_random_uuid(),
  association_id uuid not null references public.associations (id) on delete cascade,
  role           text not null check (role in
    ('primary_admin','president','secretary','treasurer','committee','facility_manager','owner','tenant','family')),
  portal         text not null generated always as
    (case when role in ('owner','tenant','family') then 'resident' else 'management' end) stored,
  flat_id        uuid references public.flats (id) on delete cascade,
  full_name      text not null check (char_length(full_name) between 2 and 80),
  phone          text check (phone ~ '^\+91[6-9][0-9]{9}$'),
  email          text check (char_length(email) <= 254 and email ~ '^[^@\sA-Z]+@[^@\sA-Z]+\.[^@\sA-Z]+$'),
  occupancy      text check (occupancy in ('occupied','vacant')),
  token_hash     bytea not null unique,
  expires_at     timestamptz not null default now() + interval '7 days',
  accepted_at    timestamptz,
  accepted_by    uuid references auth.users (id) on delete set null,
  revoked_at     timestamptz,
  invited_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  check (phone is not null or email is not null),
  check (portal = 'management' or flat_id is not null)
);
create index on public.invitations (association_id, created_at desc);
-- one open invitation per person, apartment and portal
create unique index invitations_one_open on public.invitations (association_id, portal, coalesce(phone, email))
  where accepted_at is null and revoked_at is null;

alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;
create trigger audit after insert or update or delete on public.invitations for each row execute function private.audit();

create or replace function private.invitation_status(i public.invitations) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when i.revoked_at is not null then 'revoked'
    when i.accepted_at is not null then coalesce((
      select case m.status when 'active' then 'active' when 'pending' then 'pending_activation'
                           when 'revoked' then 'revoked' when 'suspended' then 'revoked' else 'accepted' end
      from public.memberships m
      where m.association_id = i.association_id and m.user_id = i.accepted_by and m.portal = i.portal), 'accepted')
    when i.expires_at <= now() then 'expired'
    else 'sent' end
$$;

create or replace function private.new_invitation(p_association uuid, p_role text, p_flat uuid, p_name text,
  p_phone text, p_email text, p_occupancy text) returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare token text := encode(gen_random_bytes(24), 'hex'); v_phone text; v_email text; v_portal text;
begin
  v_phone := nullif(regexp_replace(coalesce(p_phone, ''), '[\s-]', '', 'g'), '');
  if v_phone ~ '^[6-9][0-9]{9}$' then v_phone := '+91' || v_phone; end if;
  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  if v_phone is null and v_email is null then raise exception 'Add a mobile number or an email address'; end if;
  v_portal := case when p_role in ('owner','tenant','family') then 'resident' else 'management' end;
  if v_portal = 'resident' then
    if p_flat is null or not exists (select 1 from public.flats where id = p_flat and association_id = p_association) then
      raise exception 'Choose a flat in this apartment';
    end if;
  elsif p_flat is not null then
    raise exception 'Management invitations are not tied to a flat';
  end if;
  -- someone already holding this kind of access can't be invited again
  if exists (select 1 from public.memberships m join auth.users u on u.id = m.user_id
             where m.association_id = p_association and m.portal = v_portal and m.status = 'active'
               and ((v_phone is not null and regexp_replace(coalesce(u.phone, ''), '\D', '', 'g') = regexp_replace(v_phone, '\D', '', 'g'))
                 or (v_email is not null and lower(u.email) = v_email))) then
    raise exception 'This person already has % access to this apartment', v_portal;
  end if;
  -- an expired, unused invitation for the same person is closed before a new one is made
  update public.invitations i set revoked_at = now()
   where i.association_id = p_association and i.portal = v_portal and i.accepted_at is null and i.revoked_at is null
     and coalesce(i.phone, i.email) = coalesce(v_phone, v_email) and i.expires_at <= now();
  begin
    insert into public.invitations (association_id, role, flat_id, full_name, phone, email, occupancy, token_hash, invited_by)
    values (p_association, p_role, p_flat, trim(p_name), v_phone, v_email, p_occupancy, digest(token, 'sha256'), auth.uid());
  exception when unique_violation then
    raise exception 'This person already has an open invitation. Revoke or reissue it instead.';
  end;
  return token;
end $$;

-- Niket platform team: create (or find) the workspace for an approved registration and invite its first admin.
-- Safe to run again: the same application reference never creates a second workspace. A new invitation is
-- only made when there is no open or accepted one (so running it again after expiry reissues it).
create or replace function public.provision_apartment(p_application_ref text, p_name text, p_legal_name text,
  p_city text, p_admin_name text, p_admin_phone text, p_admin_email text)
returns table (association_id uuid, apartment_code text, invite_token text)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare a uuid; code text; token text;
begin
  if not private.is_platform_admin() then raise exception 'Only the Niket platform team can provision apartments'; end if;
  insert into public.associations (name, legal_name, city, locality, application_ref)
  values (trim(p_name), nullif(trim(p_legal_name), ''), nullif(trim(p_city), ''), nullif(trim(p_city), ''), p_application_ref)
  on conflict (application_ref) do nothing
  returning id, associations.apartment_code into a, code;
  if a is null then
    select id, associations.apartment_code into a, code from public.associations where application_ref = p_application_ref;
  end if;
  if not exists (select 1 from public.invitations i where i.association_id = a and i.role = 'primary_admin'
                 and i.revoked_at is null and (i.accepted_at is not null or i.expires_at > now()))
     and not exists (select 1 from public.memberships m where m.association_id = a and m.role = 'primary_admin' and m.status = 'active') then
    token := private.new_invitation(a, 'primary_admin', null, p_admin_name, p_admin_phone, p_admin_email, null);
  end if;
  return query select a, code, token;
end $$;

-- Admins: invite a committee member, facility manager or resident. Returns the token once.
create or replace function public.create_invitation(p_association uuid, p_role text, p_full_name text,
  p_phone text default null, p_email text default null, p_flat uuid default null, p_occupancy text default null)
returns table (invitation_id uuid, token text)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare t text;
begin
  if not private.is_admin(p_association) then raise exception 'Admins only'; end if;
  if p_role = 'primary_admin' then raise exception 'Only the Niket platform team can invite a primary administrator'; end if;
  if p_role not in ('president','secretary','treasurer','committee','facility_manager','owner','tenant','family') then
    raise exception 'Choose a valid role';
  end if;
  t := private.new_invitation(p_association, p_role, p_flat, p_full_name, p_phone, p_email, p_occupancy);
  return query select i.id, t from public.invitations i where i.token_hash = digest(t, 'sha256');
end $$;

create or replace function public.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid;
begin
  select association_id into a from public.invitations where id = p_invitation;
  if a is null or not (private.is_admin(a) or private.is_platform_admin()) then raise exception 'Admins only'; end if;
  update public.invitations set revoked_at = now() where id = p_invitation and accepted_at is null and revoked_at is null;
end $$;

-- close an open invitation and send a fresh one to the same person
create or replace function public.reissue_invitation(p_invitation uuid)
returns table (invitation_id uuid, token text)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare i public.invitations; t text;
begin
  select * into i from public.invitations where id = p_invitation;
  if i.id is null or not private.is_admin(i.association_id) then raise exception 'Admins only'; end if;
  if i.role = 'primary_admin' then raise exception 'Only the Niket platform team can reissue this invitation'; end if;
  if i.accepted_at is not null then raise exception 'This invitation was already accepted'; end if;
  update public.invitations set revoked_at = now() where id = i.id and revoked_at is null;
  t := private.new_invitation(i.association_id, i.role, i.flat_id, i.full_name, i.phone, i.email, i.occupancy);
  return query select x.id, t from public.invitations x where x.token_hash = digest(t, 'sha256');
end $$;

create or replace function public.list_invitations(p_association uuid)
returns table (id uuid, role text, portal text, full_name text, phone text, email text, block text, number text,
               status text, expires_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.id, i.role, i.portal, i.full_name, i.phone, i.email, f.block, f.number,
         private.invitation_status(i), i.expires_at, i.created_at
  from public.invitations i left join public.flats f on f.id = i.flat_id
  where i.association_id = p_association and private.is_admin(p_association)
  order by i.created_at desc
$$;

-- What a signed-in person sees before accepting. Only the invitee's own contact details unlock the details.
create or replace function public.invitation_preview(p_token text)
returns table (apartment_name text, role text, portal text, block text, number text, full_name text, status text, matches_you boolean)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select a.name, i.role, i.portal, f.block, f.number, i.full_name, private.invitation_status(i),
         exists (select 1 from auth.users u where u.id = auth.uid() and (
           (i.phone is not null and regexp_replace(coalesce(u.phone, ''), '\D', '', 'g') = regexp_replace(i.phone, '\D', '', 'g'))
           or (i.email is not null and lower(u.email) = i.email)))
  from public.invitations i
  join public.associations a on a.id = i.association_id
  left join public.flats f on f.id = i.flat_id
  where auth.uid() is not null and i.token_hash = digest(coalesce(p_token, ''), 'sha256')
$$;

-- The invitee accepts after verifying the phone number or email the invitation was sent to.
create or replace function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare i public.invitations; u auth.users; m uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into i from public.invitations where token_hash = digest(coalesce(p_token, ''), 'sha256') for update;
  if i.id is null then raise exception 'This invitation link is not valid'; end if;
  if i.revoked_at is not null then raise exception 'This invitation was cancelled. Ask your apartment for a new one.'; end if;
  if i.accepted_at is not null then raise exception 'This invitation has already been used'; end if;
  if i.expires_at <= now() then raise exception 'This invitation has expired. Ask your apartment to reissue it.'; end if;
  select * into u from auth.users where id = auth.uid();
  if not ((i.phone is not null and regexp_replace(coalesce(u.phone, ''), '\D', '', 'g') = regexp_replace(i.phone, '\D', '', 'g'))
       or (i.email is not null and lower(u.email) = i.email)) then
    raise exception 'This invitation was sent to a different mobile number or email. Sign in with that one.';
  end if;
  insert into public.memberships (association_id, user_id, flat_id, role, occupancy, status)
  values (i.association_id, auth.uid(), i.flat_id, i.role,
          case when i.role in ('owner','tenant') then i.role end, 'active')
  on conflict (association_id, user_id, portal) do update
    set role = excluded.role, flat_id = excluded.flat_id, occupancy = excluded.occupancy, status = 'active', correction_note = null
    where public.memberships.status <> 'active'
  returning id into m;
  if m is null then raise exception 'You already have this access'; end if;
  update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = i.id;
  update public.profiles set full_name = i.full_name where id = auth.uid() and full_name is null;
  if i.flat_id is not null then
    update public.flats set occupancy_status = 'occupied' where id = i.flat_id and occupancy_status = 'vacant';
  end if;
  return i.association_id;
end $$;

-- Everything the app needs to route a signed-in person to the right portal. The server decides; the app only follows.
create or replace function public.my_access()
returns table (association_id uuid, apartment_name text, apartment_code text, portal text, role text, status text,
               flat_id uuid, block text, number text, setup_step int, setup_completed_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.association_id, a.name, a.apartment_code, m.portal, m.role, m.status, m.flat_id, f.block, f.number,
         case when m.portal = 'management' then a.setup_step end,
         case when m.portal = 'management' then a.setup_completed_at end
  from public.memberships m
  join public.associations a on a.id = m.association_id
  left join public.flats f on f.id = m.flat_id
  where m.user_id = auth.uid()
  order by a.name, m.portal
$$;

-- ---------------------------------------------------------------- self-service: request access, no self-made admins

drop function public.create_association(text, text);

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
  values (a, auth.uid(), f, p_occupancy, p_occupancy, 'pending')
  on conflict (association_id, user_id, portal) do update
    set flat_id = excluded.flat_id, occupancy = excluded.occupancy, role = excluded.role, status = 'pending', correction_note = null
    where public.memberships.status in ('pending','rejected')
  returning id into m;
  if m is null then raise exception 'You already have resident access here, or it was removed. Contact your apartment management.'; end if;
  return m;
end $$;

-- the people directory is for the committee, not facility managers
drop function public.member_directory(uuid);
create or replace function public.member_directory(p_association uuid)
returns table (membership_id uuid, user_id uuid, full_name text, email text, block text, number text,
               role text, portal text, occupancy text, status text, correction_note text, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.user_id, p.full_name, u.email::text, f.block, f.number, m.role, m.portal, m.occupancy, m.status, m.correction_note, m.created_at
  from public.memberships m
  left join public.profiles p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  left join public.flats f on f.id = m.flat_id
  where m.association_id = p_association and private.is_committee(p_association)
  order by m.created_at
$$;

-- ---------------------------------------------------------------- finance is not for facility managers

drop policy exp_read on public.expenses;
drop policy exp_insert on public.expenses;
create policy exp_read   on public.expenses for select to authenticated using (private.is_committee(association_id));
create policy exp_insert on public.expenses for insert to authenticated with check (private.is_committee(association_id) and status = 'pending');

drop policy dues_read on public.dues;
create policy dues_read on public.dues for select to authenticated using (
  private.is_committee(association_id) or flat_id in (select private.my_flat_ids(association_id)));

-- ---------------------------------------------------------------- grants

-- pgcrypto lives in the "extensions" schema on Supabase
alter function public.rotate_invite_code(uuid) set search_path = public, extensions, pg_temp;


revoke all on all functions in schema private from public;
grant execute on all functions in schema private to authenticated;

revoke all on function public.provision_apartment(text, text, text, text, text, text, text),
  public.create_invitation(uuid, text, text, text, text, uuid, text), public.revoke_invitation(uuid),
  public.reissue_invitation(uuid), public.list_invitations(uuid), public.invitation_preview(text),
  public.accept_invitation(text), public.my_access(), public.join_association(text, text, text, text),
  public.member_directory(uuid) from public, anon;
grant execute on function public.provision_apartment(text, text, text, text, text, text, text),
  public.create_invitation(uuid, text, text, text, text, uuid, text), public.revoke_invitation(uuid),
  public.reissue_invitation(uuid), public.list_invitations(uuid), public.invitation_preview(text),
  public.accept_invitation(text), public.my_access(), public.join_association(text, text, text, text),
  public.member_directory(uuid) to authenticated;
