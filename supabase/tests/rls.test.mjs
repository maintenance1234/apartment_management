// Security tests for the Niket database: each role sees and changes only what it should.
// Run with: npm run test:db
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const here = new URL('.', import.meta.url);
const migDir = new URL('../migrations/', here);
const migrations = readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(f, migDir), 'utf8'));
const stub = readFileSync(new URL('supabase-stub.sql', here), 'utf8');

const db = new PGlite({ extensions: { pgcrypto } });
const U = Object.fromEntries(['admin', 'treas', 'comm', 'r1', 'r2', 'outsider', 'otherAdmin', 'platform', 'fm']
  .map((k, i) => [k, `00000000-0000-4000-8000-00000000000${i + 1}`]));

// Run fn as a signed-in user (or anon when uid is null), inside a transaction that is rolled back
// unless keep is true.
async function as(uid, fn, keep = true) {
  return db.transaction(async (tx) => {
    await tx.query(`set local role ${uid ? 'authenticated' : 'anon'}`);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    const out = await fn(tx);
    if (!keep) await tx.rollback();
    return out;
  });
}
const rows = (uid, sql, p = []) => as(uid, async (tx) => (await tx.query(sql, p)).rows);
const one = async (uid, sql, p = []) => (await rows(uid, sql, p))[0];
async function fails(uid, sql, p = [], re) {
  await assert.rejects(as(uid, (tx) => tx.query(sql, p)), re);
}
const PROVISION = `select * from public.provision_apartment($1, $2, $3, 'Bengaluru', $4, $5, $6)`;
// invite someone and have them accept; returns the invitation id
async function inviteAndAccept(by, invitee, role, name, { phone = null, email = null, flat = null } = {}) {
  const inv = await one(by, `select * from public.create_invitation($1, $2, $3, $4, $5, $6)`, [A, role, name, phone, email, flat]);
  await one(invitee, `select public.accept_invitation($1)`, [inv.token]);
  return inv.invitation_id;
}

let A, X, flatA302, flatB304, blockA, blockB;

test('migrations apply cleanly', async () => {
  await db.exec(stub);
  for (const m of migrations) await db.exec(m);
  for (const [k, id] of Object.entries(U)) {
    await db.query('insert into auth.users (id, email, phone) values ($1, $2, $3)', [id, `${k}@example.com`, k === 'admin' ? '919876543210' : null]);
  }
  assert.equal((await db.query('select count(*)::int n from public.profiles')).rows[0].n, 9);
  await db.query('insert into private.platform_admins (user_id) values ($1)', [U.platform]);
});

test('nobody can create an apartment or make themselves an admin', async () => {
  await fails(U.outsider, `select public.create_association('Mine')`, [], /does not exist/);
  await fails(U.outsider, PROVISION, ['APP-0001', 'Fake Towers', null, 'Me', null, 'outsider@example.com'], /Niket platform team/);
  await fails(U.outsider, `insert into public.associations (name) values ('Mine')`, [], /permission denied/);
  await fails(U.outsider, `insert into private.platform_admins (user_id) values ($1)`, [U.outsider], /permission denied/);
});

test('an approved apartment gets one workspace and its first admin activates by invitation', async () => {
  const p = await one(U.platform, PROVISION, ['APP-1001', 'Sunrise Residency', 'Sunrise Residency Owners Association', 'Admin Person', '98765 43210', null]);
  A = p.association_id;
  assert.match(p.apartment_code, /^NKT-[0-9A-F]{8}$/);
  assert.match(p.invite_token, /^[0-9a-f]{48}$/);

  // running provisioning again never makes a second workspace or a second invitation
  const again = await one(U.platform, PROVISION, ['APP-1001', 'Sunrise Residency', null, 'Admin Person', '9876543210', null]);
  assert.equal(again.association_id, A);
  assert.equal(again.invite_token, null);
  assert.equal((await db.query(`select count(*)::int n from public.associations where application_ref='APP-1001'`)).rows[0].n, 1);

  // no access before the invitation is accepted, and only the invited person can accept it
  assert.equal((await rows(U.admin, 'select * from public.my_access()')).length, 0);
  assert.equal((await rows(U.admin, 'select * from public.blocks')).length, 0);
  await fails(U.outsider, `select public.accept_invitation($1)`, [p.invite_token], /different mobile number/);
  const preview = await one(U.admin, `select * from public.invitation_preview($1)`, [p.invite_token]);
  assert.equal(preview.apartment_name, 'Sunrise Residency');
  assert.equal(preview.matches_you, true);
  assert.equal(preview.status, 'sent');
  await one(U.admin, `select public.accept_invitation($1)`, [p.invite_token]);
  await fails(U.admin, `select public.accept_invitation($1)`, [p.invite_token], /already been used/);
  const acc = await rows(U.admin, 'select * from public.my_access()');
  assert.deepEqual(acc.map((r) => [r.portal, r.role, r.status]), [['management', 'primary_admin', 'active']]);
  assert.equal(acc[0].setup_step, 0);

  const q = await one(U.platform, PROVISION, ['APP-2002', 'Other Towers', null, 'Other Admin', null, 'otheradmin@example.com']);
  X = q.association_id;
  await one(U.otherAdmin, `select public.accept_invitation($1)`, [q.invite_token]);
});

test('the admin builds towers, floors and flats; duplicates are refused', async () => {
  ({ id: blockA } = await one(U.admin, `insert into public.blocks (association_id, name, sort) values ($1,'A',1) returning id`, [A]));
  ({ id: blockB } = await one(U.admin, `insert into public.blocks (association_id, name, sort) values ($1,'B',2) returning id`, [A]));
  await fails(U.admin, `insert into public.blocks (association_id, name) values ($1,'A')`, [A], /duplicate key/);
  const fA3 = await one(U.admin, `insert into public.floors (association_id, block_id, label, level) values ($1,$2,'3',3) returning id`, [A, blockA]);
  const fB3 = await one(U.admin, `insert into public.floors (association_id, block_id, label, level) values ($1,$2,'3',3) returning id`, [A, blockB]);
  await rows(U.admin, `insert into public.flats (association_id, block, block_id, floor_id, number, unit_type, size_sqft) values
    ($1,'?', $2, $3, '302', '2BHK', 1150), ($1,'?', $4, $5, '304', '3BHK', 1480)`, [A, blockA, fA3.id, blockB, fB3.id]);
  ({ id: flatA302 } = await one(U.admin, `select id, block from public.flats where number='302'`));
  ({ id: flatB304 } = await one(U.admin, `select id from public.flats where number='304'`));
  assert.equal((await one(U.admin, `select block from public.flats where id=$1`, [flatA302])).block, 'A', 'block name follows the block record');
  await fails(U.admin, `insert into public.flats (association_id, block, block_id, number) values ($1,'?',$2,'302')`, [A, blockA], /duplicate key/);
  await fails(U.admin, `insert into public.flats (association_id, block, block_id, floor_id, number) values ($1,'?',$2,$3,'399')`, [A, blockA, fB3.id], /not in this block/);
  await fails(U.otherAdmin, `insert into public.flats (association_id, block, block_id, number) values ($1,'?',$2,'1')`, [X, blockA], /not in this apartment/);
  await fails(U.otherAdmin, `insert into public.blocks (association_id, name) values ($1,'Z')`, [A], /row-level security/);
});

test('the admin invites the committee and residents; invitations are tracked', async () => {
  await inviteAndAccept(U.admin, U.treas, 'treasurer', 'Treasurer Person', { email: 'treas@example.com' });
  await inviteAndAccept(U.admin, U.comm, 'committee', 'Committee Person', { email: 'COMM@example.com' });
  await inviteAndAccept(U.admin, U.fm, 'facility_manager', 'Facility Manager', { email: 'fm@example.com' });
  await inviteAndAccept(U.admin, U.r1, 'owner', 'Resident One', { email: 'r1@example.com', flat: flatA302 });
  await inviteAndAccept(U.admin, U.r2, 'tenant', 'Resident Two', { email: 'r2@example.com', flat: flatB304 });

  // a pending invitation, a duplicate, and invalid ones
  const open = await one(U.admin, `select * from public.create_invitation($1,'owner','New Person','9123456780',null,$2)`, [A, flatB304]);
  await fails(U.admin, `select * from public.create_invitation($1,'owner','New Person','+919123456780',null,$2)`, [A, flatB304], /open invitation/);
  await fails(U.admin, `select * from public.create_invitation($1,'owner','Someone',null,'r1@example.com',$2)`, [A, flatA302], /already has resident access/);
  await fails(U.admin, `select * from public.create_invitation($1,'owner','No Flat',null,'x@example.com',null)`, [A], /Choose a flat/);
  await fails(U.admin, `select * from public.create_invitation($1,'primary_admin','Second Admin',null,'x@example.com',null)`, [A], /Niket platform team/);
  await fails(U.admin, `select * from public.create_invitation($1,'owner','Wrong Apartment',null,'x@example.com',$2)`, [X, flatA302], /Admins only/);

  const list = await rows(U.admin, 'select role, status from public.list_invitations($1)', [A]);
  assert.equal(list.length, 7);
  assert.equal(list.filter((i) => i.status === 'active').length, 6);
  assert.equal(list.filter((i) => i.status === 'sent').length, 1);

  // reissue gives a new token and retires the old one; revoke stops it
  const re = await one(U.admin, `select * from public.reissue_invitation($1)`, [open.invitation_id]);
  assert.notEqual(re.token, open.token);
  await fails(U.outsider, `select public.accept_invitation($1)`, [open.token], /cancelled/);
  await one(U.admin, `select public.revoke_invitation($1)`, [re.invitation_id]);
  const statuses = (await rows(U.admin, 'select status from public.list_invitations($1)', [A])).map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 'revoked').length, 2);

  // expired invitations can't be used
  const old = await one(U.admin, `select * from public.create_invitation($1,'tenant','Late Person',null,'outsider@example.com',$2)`, [A, flatB304]);
  await db.query(`update public.invitations set expires_at = now() - interval '1 minute' where id = $1`, [old.invitation_id]);
  await fails(U.outsider, `select public.accept_invitation($1)`, [old.token], /expired/);
  assert.ok((await rows(U.admin, 'select status from public.list_invitations($1)', [A])).some((r) => r.status === 'expired'));

  // nobody reads the invitation table directly, and residents can't list or create invitations
  await fails(U.admin, 'select token_hash from public.invitations', [], /permission denied/);
  assert.equal((await rows(U.r1, 'select * from public.list_invitations($1)', [A])).length, 0);
  await fails(U.r1, `select * from public.create_invitation($1,'committee','Me Again',null,'r1@example.com')`, [A], /Admins only/);
  await fails(U.fm, `select * from public.create_invitation($1,'committee','Friend',null,'friend@example.com')`, [A], /Admins only/);
});

test('access requests still work and wait for approval', async () => {
  const code = (await one(U.admin, `select public.get_invite_code($1) c`, [A])).c;
  assert.match(code, /^[0-9a-f]{18}$/);
  await one(U.outsider, `select public.join_association($1,'b','304','tenant')`, [code]);
  await fails(U.outsider, `select public.join_association('bad','A','302','owner')`, [], /not valid/);
  await fails(U.outsider, `select public.join_association($1,'Z','999','owner')`, [code], /not in this building/);
  assert.equal((await rows(U.outsider, 'select * from public.flats')).length, 0, 'pending members see nothing');
  assert.deepEqual((await rows(U.outsider, 'select portal, status from public.my_access()')).map((r) => [r.portal, r.status]), [['resident', 'pending']]);
  await rows(U.admin, `update public.memberships set status='rejected' where user_id=$1`, [U.outsider]);
});

test('portals stay separate: residents never get management access', async () => {
  const r1 = await rows(U.r1, 'select portal, role from public.my_access()');
  assert.deepEqual(r1.map((r) => [r.portal, r.role]), [['resident', 'owner']]);
  // promoting oneself is impossible, by policy and by trigger
  await rows(U.r1, `update public.memberships set role='primary_admin' where user_id=$1`, [U.r1]);
  assert.equal((await one(U.admin, `select role from public.memberships where user_id=$1`, [U.r1])).role, 'owner');
  await fails(U.r1, `insert into public.memberships (association_id, user_id, role, status) values ($1,$2,'committee','active')`, [A, U.r1], /permission denied/);
  // even an admin can't turn a resident membership into a management one, or hand out primary admin
  await fails(U.admin, `update public.memberships set role='committee' where user_id=$1`, [U.r1], /same portal/);
  await fails(U.admin, `update public.memberships set role='primary_admin' where user_id=$1`, [U.comm], /Niket platform team/);
  await fails(U.admin, `update public.memberships set status='suspended' where user_id=$1 and association_id=$2`, [U.admin, A], /Niket platform team/);
  await rows(U.comm, `update public.memberships set role='president' where user_id=$1`, [U.comm]);
  assert.equal((await one(U.admin, `select role from public.memberships where user_id=$1`, [U.comm])).role, 'committee');
  // management APIs refuse residents
  await fails(U.r1, `select public.rotate_invite_code($1)`, [A], /Admins only/);
  assert.equal((await rows(U.r1, 'select * from public.member_directory($1)', [A])).length, 0);
  await fails(U.r1, `insert into public.blocks (association_id, name) values ($1,'C')`, [A], /row-level security/);
});

test('residents cannot promote themselves or read the invite code', async () => {
  await fails(U.r1, `select invite_code from public.associations`, [], /permission denied/);
  assert.equal((await one(U.r1, `select public.get_invite_code($1) c`, [A])).c, null);
  await fails(U.r1, `select public.rotate_invite_code($1)`, [A], /Admins only/);
});

test('facility managers run operations but never see finance', async () => {
  assert.equal((await rows(U.fm, 'select * from public.expenses')).length, 0);
  await fails(U.fm, `insert into public.expenses (association_id, name, amount_inr) values ($1,'Pump repair',100)`, [A], /row-level security/);
  assert.equal((await rows(U.fm, 'select * from public.member_directory($1)', [A])).length, 0);
  await rows(U.fm, `insert into public.vendors (association_id, name, service) values ($1,'Aqua Pumps','Pumps')`, [A]);
  assert.equal((await rows(U.fm, 'select * from public.vendors')).length, 1);
  await rows(U.admin, `delete from public.vendors where association_id=$1`, [A]);
});

test('verified registration details: admins can correct them, every change is logged', async () => {
  await rows(U.admin, `update public.associations set legal_name='Sunrise Residency Apartment Owners Association', contact_phone='+919812345678', setup_step=2 where id=$1`, [A]);
  const log = await one(U.admin, `select detail from public.audit_log where table_name='associations' and row_id=$1 order by id desc limit 1`, [A]);
  assert.equal(log.detail.legal_name.from, 'Sunrise Residency Owners Association');
  assert.equal(log.detail.legal_name.to, 'Sunrise Residency Apartment Owners Association');
  await fails(U.admin, `update public.associations set apartment_code='NKT-HACKED1' where id=$1`, [A], /permission denied/);
  await rows(U.comm, `update public.associations set name='Hijacked' where id=$1`, [A]);
  await rows(U.otherAdmin, `update public.associations set name='Hijacked' where id=$1`, [A]);
  assert.equal((await one(U.admin, 'select name from public.associations where id=$1', [A])).name, 'Sunrise Residency');
  assert.equal((await one(U.admin, 'select setup_step from public.my_access()')).setup_step, 2);
});

test('anonymous visitors get nothing', async () => {
  await fails(null, 'select * from public.complaints', [], /permission denied/);
  await fails(null, 'select * from public.associations', [], /permission denied/);
  await fails(null, `select * from public.provision_apartment('APP-9','x',null,null,'x',null,'x@example.com')`, [], /permission denied/);
  await fails(null, `select * from public.my_access()`, [], /permission denied/);
});

test('complaints: residents raise and see only their own', async () => {
  const c = await one(U.r1, `insert into public.complaints (association_id, flat_id, issue, location, status, assignee)
    values ($1,$2,'Lift stuck at 3rd floor','Block A lift','resolved','me') returning id, status, assignee, raised_by`, [A, flatA302]);
  assert.equal(c.status, 'unassigned');
  assert.equal(c.assignee, null);
  assert.equal(c.raised_by, U.r1);
  await fails(U.r1, `insert into public.complaints (association_id, flat_id, issue, location) values ($1,$2,'Not my flat','B')`, [A, flatB304], /own flat/);
  await fails(U.r1, `insert into public.complaints (association_id, flat_id, issue, location) values ($1,$2,'x','B')`, [A, flatA302], /check constraint/);
  assert.equal((await rows(U.r2, 'select * from public.complaints')).length, 0);
  assert.equal((await rows(U.outsider, 'select * from public.complaints')).length, 0);
  assert.equal((await rows(U.otherAdmin, 'select * from public.complaints')).length, 0);
  assert.equal((await rows(U.comm, 'select * from public.complaints')).length, 1);

  // residents can't change status; committee can
  await rows(U.r1, `update public.complaints set status='resolved' where id=$1`, [c.id]);
  assert.equal((await one(U.comm, 'select status from public.complaints where id=$1', [c.id])).status, 'unassigned');
  await rows(U.comm, `update public.complaints set status='resolved' where id=$1`, [c.id]);
  const after = await one(U.comm, 'select status, resolved_at from public.complaints where id=$1', [c.id]);
  assert.equal(after.status, 'resolved');
  assert.ok(after.resolved_at);

  // internal notes are hidden from the resident
  await rows(U.comm, `insert into public.complaint_events (complaint_id, association_id, kind, body, internal) values ($1,$2,'note','Vendor is slow',true)`, [c.id, X]);
  await rows(U.comm, `insert into public.complaint_events (complaint_id, association_id, kind, body) values ($1,$2,'update','Technician on the way')`, [c.id, A]);
  const seen = await rows(U.r1, 'select body, association_id from public.complaint_events');
  assert.deepEqual(seen.map((e) => e.body), ['Technician on the way']);
  const all = await rows(U.comm, 'select association_id from public.complaint_events');
  assert.equal(all.length, 2);
  assert.ok(all.every((e) => e.association_id === A), 'association is taken from the complaint, not the client');
  await fails(U.r1, `insert into public.complaint_events (complaint_id, association_id, kind, body) values ($1,$2,'update','fake')`, [c.id, A], /row-level security/);
});

test('vendors and work orders are committee-only', async () => {
  await rows(U.comm, `insert into public.vendors (association_id, name, service) values ($1,'Otis Lifts','Lift AMC')`, [A]);
  assert.equal((await rows(U.r1, 'select * from public.vendors')).length, 0);
  await fails(U.r1, `insert into public.vendors (association_id, name, service) values ($1,'Evil','x')`, [A], /row-level security/);
  await fails(U.otherAdmin, `insert into public.vendors (association_id, name, service) values ($1,'Evil','x')`, [A], /row-level security/);
});

test('expenses: separation of duties', async () => {
  const e = await one(U.comm, `insert into public.expenses (association_id, name, amount_inr) values ($1,'Tank cleaning',8500) returning id`, [A]);
  await rows(U.comm, `update public.expenses set status='approved' where id=$1`, [e.id]);
  assert.equal((await one(U.treas, 'select status from public.expenses where id=$1', [e.id])).status, 'pending');
  await rows(U.treas, `update public.expenses set status='approved' where id=$1`, [e.id]);
  const ok = await one(U.treas, 'select status, approved_by from public.expenses where id=$1', [e.id]);
  assert.equal(ok.status, 'approved');
  assert.equal(ok.approved_by, U.treas);
  await fails(U.treas, `update public.expenses set amount_inr=99999 where id=$1`, [e.id], /cannot be changed/);
  const mine = await one(U.treas, `insert into public.expenses (association_id, name, amount_inr) values ($1,'My own',100) returning id`, [A]);
  await fails(U.treas, `update public.expenses set status='approved' where id=$1`, [mine.id], /you created/);
  await fails(U.comm, `insert into public.expenses (association_id, name, amount_inr, status) values ($1,'Sneaky',1,'approved')`, [A], /row-level security/);
  assert.equal((await rows(U.r1, 'select * from public.expenses')).length, 0);
});

test('dues: residents see their own flat; only treasurer records payment', async () => {
  assert.equal((await one(U.treas, `select public.generate_dues($1,'2026-12-15',3500) n`, [A])).n, 2);
  await fails(U.comm, `select public.generate_dues($1,'2026-12-01',3500)`, [A], /Treasurer/);
  const mine = await rows(U.r1, 'select flat_id from public.dues');
  assert.deepEqual(mine.map((d) => d.flat_id), [flatA302]);
  await rows(U.r1, `update public.dues set status='paid', mode='UPI'`);
  assert.equal((await one(U.treas, 'select status from public.dues where flat_id=$1', [flatA302])).status, 'due');
  await fails(U.treas, `update public.dues set status='paid' where flat_id=$1`, [flatA302], /how it was paid/);
  await rows(U.treas, `update public.dues set status='paid', mode='UPI' where flat_id=$1`, [flatA302]);
  const paid = await one(U.r1, 'select status, receipt_no from public.dues');
  assert.equal(paid.status, 'paid');
  assert.ok(Number(paid.receipt_no) >= 1001);
  await fails(U.treas, `update public.dues set status='due' where flat_id=$1`, [flatA302], /cannot be changed/);
});

test('notices reach the right blocks', async () => {
  await rows(U.comm, `insert into public.notices (association_id, title, audience) values ($1,'Water cut Sunday','all'), ($1,'Block B lift','B')`, [A]);
  assert.deepEqual((await rows(U.r1, 'select title from public.notices order by title')).map((n) => n.title), ['Water cut Sunday']);
  assert.equal((await rows(U.r2, 'select title from public.notices')).length, 2);
  await fails(U.r1, `insert into public.notices (association_id, title) values ($1,'Spam')`, [A], /row-level security/);
});

test('documents and files follow their scope', async () => {
  const id1 = '11111111-1111-4111-8111-111111111111', id2 = '22222222-2222-4222-8222-222222222222', id3 = '33333333-3333-4333-8333-333333333333';
  const path = (id) => `${A}/${id}.pdf`;
  await rows(U.treas, `insert into public.documents (association_id, name, scope, storage_path, mime_type, size_bytes) values
    ($1,'Bylaws','all',$2,'application/pdf',1000),
    ($1,'AMC contract','committee',$3,'application/pdf',1000),
    ($1,'Bank statement','treasurer',$4,'application/pdf',1000)`, [A, path(id1), path(id2), path(id3)]);
  assert.deepEqual((await rows(U.r1, 'select name from public.documents')).map((d) => d.name), ['Bylaws']);
  assert.equal((await rows(U.comm, 'select name from public.documents')).length, 2);
  assert.equal((await rows(U.treas, 'select name from public.documents')).length, 3);
  await fails(U.comm, `insert into public.documents (association_id, name, scope) values ($1,'Fake statement','treasurer')`, [A], /row-level security/);
  await rows(U.comm, `update public.documents set name='Changed' where scope='treasurer'`);
  assert.equal((await one(U.treas, `select name from public.documents where scope='treasurer'`)).name, 'Bank statement');
  await fails(U.comm, `insert into public.documents (association_id, name, storage_path) values ($1,'x','../../etc/passwd')`, [A], /check constraint/);
  await fails(U.comm, `insert into public.documents (association_id, name, mime_type) values ($1,'x','text/html')`, [A], /check constraint/);

  await fails(U.r1, `insert into storage.objects (bucket_id, name) values ('documents', $1)`, [path(id1)], /row-level security/);
  await rows(U.comm, `insert into storage.objects (bucket_id, name) values ('documents', $1), ('documents', $2)`, [path(id1), path(id2)]);
  await fails(U.otherAdmin, `insert into storage.objects (bucket_id, name) values ('documents', $1)`, [path(id3)], /row-level security/);
  assert.equal((await rows(U.r1, `select name from storage.objects`)).length, 1);
  assert.equal((await rows(U.outsider, `select name from storage.objects`)).length, 0);
});

test('audit log records changes and only admins can read it', async () => {
  const n = (await one(U.admin, 'select count(*)::int n from public.audit_log')).n;
  assert.ok(n > 10);
  assert.equal((await rows(U.comm, 'select * from public.audit_log')).length, 0);
  await fails(U.admin, 'delete from public.audit_log', [], /permission denied/);
  await fails(U.admin, `insert into public.audit_log (action, table_name) values ('x','y')`, [], /permission denied/);
});

test('removing access works at once', async () => {
  await rows(U.admin, `update public.memberships set status='suspended' where user_id=$1`, [U.r2]);
  assert.equal((await rows(U.r2, 'select * from public.flats')).length, 0);
  assert.equal((await rows(U.r2, 'select * from public.notices')).length, 0);
  assert.equal((await rows(U.r2, 'select * from public.dues')).length, 0);
  await fails(U.r2, `insert into public.complaints (association_id, flat_id, issue, location) values ($1,$2,'Leak in bathroom','Flat')`, [A, flatB304], /own flat|row-level security/);
  await rows(U.admin, `update public.memberships set status='active' where user_id=$1`, [U.r2]);
  await fails(U.admin, `delete from public.flats where id=$1`, [flatA302], /active residents/);
});

test('other associations are invisible', async () => {
  for (const t of ['flats', 'blocks', 'floors', 'memberships', 'notices', 'dues', 'documents', 'meetings', 'maintenance_tasks']) {
    assert.equal((await rows(U.otherAdmin, `select * from public.${t} where association_id=$1`, [A])).length, 0, t);
  }
  assert.equal((await rows(U.otherAdmin, 'select * from public.member_directory($1)', [A])).length, 0);
  assert.equal((await rows(U.comm, 'select * from public.member_directory($1)', [A])).length, 7);
  assert.equal((await rows(U.r1, 'select * from public.member_directory($1)', [A])).length, 0);
});

// ---------------------------------------------------------------- registration, review and provisioning

const APP_DATA = (name, pin) => ({
  rep: { full_name: 'Rep Person', mobile: '9811122233', email: 'outsider@example.com', designation: 'Secretary' },
  apartment: { display_name: name, legal_name: name + ' Owners Association', type: 'Apartment complex', address: '12 Lake Road',
    city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', pin, country: 'India', official_email: 'Office@Example.com', official_phone: '080 1234 5678' },
  association: { type: 'Registered society', designation: 'Secretary' },
  structure: { towers: [{ name: 'Tower 1', floors: 4, residential: 16, commercial: 0 }, { name: 'tower 2', floors: 2, residential: 8 }],
    facilities: { rec: ['Gym'], svc: ['Lift'], safe: ['None'] } },
  declarations: { authorised: true, true_info: true, verification: true, terms: true },
});
async function newApplication(uid, data) {
  return (await one(uid, `insert into public.apartment_applications (data, step) values ($1, 5) returning id, status, applicant`, [JSON.stringify(data)]));
}
async function addDocs(uid, app) {
  for (const kind of ['authorisation', 'registration_certificate']) {
    const path = `${app}/${crypto.randomUUID()}.pdf`;
    await rows(uid, `insert into storage.objects (bucket_id, name) values ('applications', $1)`, [path]);
    await rows(uid, `insert into public.application_documents (application_id, kind, name, storage_path, mime_type, size_bytes) values ($1,$2,'doc.pdf',$3,'application/pdf',1000)`, [app, kind, path]);
  }
}
let APP;

test('registration: drafts are private, status is server-only, submission is checked', async () => {
  const a = await newApplication(U.outsider, { ...APP_DATA('Lakeview Apartments', '560001'), declarations: {} });
  APP = a.id;
  assert.equal(a.status, 'draft');
  assert.equal(a.applicant, U.outsider);
  assert.equal((await rows(U.r1, 'select * from public.apartment_applications')).length, 0);
  await fails(U.outsider, `update public.apartment_applications set status='approved' where id=$1`, [APP], /permission denied/);
  await fails(U.outsider, `select public.submit_application($1)`, [APP], /declarations/);
  await rows(U.outsider, `update public.apartment_applications set data = jsonb_set(data, '{declarations}', $2) where id=$1`,
    [APP, JSON.stringify({ authorised: true, true_info: true, verification: true, terms: true })]);
  await fails(U.outsider, `select public.submit_application($1)`, [APP], /authorisation document/);
  await fails(U.r1, `insert into storage.objects (bucket_id, name) values ('applications', $1)`, [`${APP}/${crypto.randomUUID()}.pdf`], /row-level security/);
  await fails(U.r1, `insert into public.application_documents (application_id, kind, name, storage_path, mime_type, size_bytes) values ($1,'authorisation','x.pdf',$2,'application/pdf',1)`,
    [APP, `${APP}/${crypto.randomUUID()}.pdf`], /row-level security/);
  await addDocs(U.outsider, APP);
  const ref = (await one(U.outsider, `select public.submit_application($1) r`, [APP])).r;
  assert.match(ref, /^APP-\d{4}-[0-9A-Z]{6}$/);
  // once submitted, the applicant can't change it
  await rows(U.outsider, `update public.apartment_applications set data='{}' where id=$1`, [APP]);
  assert.equal((await one(U.outsider, `select data->'apartment'->>'pin' pin, status from public.apartment_applications where id=$1`, [APP])).pin, '560001');
  assert.equal((await rows(U.r1, `select * from storage.objects where bucket_id='applications'`)).length, 0);
  assert.equal((await rows(U.platform, `select * from storage.objects where bucket_id='applications'`)).length, 2);
});

test('review: only Niket reviews; more information and rejection need a reason', async () => {
  assert.equal((await rows(U.outsider, 'select * from public.platform_applications()')).length, 0);
  assert.equal((await one(U.outsider, 'select public.am_platform_admin() a')).a, false);
  assert.equal((await one(U.platform, 'select public.am_platform_admin() a')).a, true);
  await fails(U.admin, `select public.review_application($1,'start_review')`, [APP], /Niket platform team/);
  await fails(U.admin, `select * from public.approve_application($1)`, [APP], /Niket platform team/);
  const list = await rows(U.platform, `select * from public.platform_applications('submitted')`);
  assert.equal(list.length, 1);
  await one(U.platform, `select public.review_application($1,'start_review')`, [APP]);
  await fails(U.platform, `select public.review_application($1,'request_info','')`, [APP], /what information/);
  await one(U.platform, `select public.review_application($1,'request_info','Upload a clearer certificate')`, [APP]);
  const mine = await one(U.outsider, 'select status, admin_comment from public.apartment_applications where id=$1', [APP]);
  assert.deepEqual([mine.status, mine.admin_comment], ['more_info', 'Upload a clearer certificate']);
  await rows(U.outsider, `update public.apartment_applications set step=4 where id=$1`, [APP]);
  await one(U.outsider, 'select public.resubmit_application($1)', [APP]);
  await fails(U.platform, `select public.review_application($1,'reject','  ')`, [APP], /reason/);
});

test('approval provisions one workspace with its towers and floors, and invites the representative', async () => {
  const p = await one(U.platform, 'select * from public.approve_application($1)', [APP]);
  assert.match(p.apartment_code, /^NKT-/);
  assert.match(p.invite_token, /^[0-9a-f]{48}$/);
  const again = await one(U.platform, 'select * from public.approve_application($1)', [APP]);
  assert.equal(again.association_id, p.association_id);
  assert.equal(again.invite_token, null);
  const hist = (await rows(U.outsider, 'select to_status from public.application_status_history where application_id=$1 order by id', [APP])).map((r) => r.to_status);
  assert.deepEqual(hist, ['submitted', 'under_review', 'more_info', 'submitted', 'approved', 'provisioning', 'active']);
  const ws = (await db.query('select name, legal_name, pin_code, contact_email, contact_phone, facilities from public.associations where id=$1', [p.association_id])).rows[0];
  assert.deepEqual([ws.name, ws.pin_code, ws.contact_email, ws.contact_phone], ['Lakeview Apartments', '560001', 'office@example.com', '+918012345678'].slice(0, 3).concat([null]));
  assert.deepEqual(ws.facilities.sort(), ['Gym', 'Lift']);
  const blocks = (await db.query('select b.name, count(f.id)::int floors from public.blocks b left join public.floors f on f.block_id=b.id where b.association_id=$1 group by b.name order by b.name', [p.association_id])).rows;
  assert.deepEqual(blocks, [{ name: 'TOWER 1', floors: 4 }, { name: 'TOWER 2', floors: 2 }]);
  // nobody has access until the representative accepts
  assert.equal((await rows(U.outsider, 'select * from public.my_access() where association_id=$1', [p.association_id])).length, 0);
  const prov = await one(U.platform, 'select * from public.provisioning_status($1)', [APP]);
  assert.deepEqual([prov.admin_invitation, prov.admin_active], ['sent', false]);
  await one(U.outsider, 'select public.accept_invitation($1)', [p.invite_token]);
  assert.equal((await one(U.platform, 'select admin_active from public.provisioning_status($1)', [APP])).admin_active, true);
  await fails(U.platform, 'select public.reissue_admin_invitation($1)', [APP], /already activated/);
  // the applicant's new admin role is in that apartment only
  assert.equal((await rows(U.outsider, 'select * from public.blocks where association_id=$1', [A])).length, 0);
});

test('duplicate applications are flagged for review', async () => {
  const b = await newApplication(U.r2, APP_DATA('Lake View Apartments', '560001'));
  await addDocs(U.r2, b.id);
  await one(U.r2, 'select public.submit_application($1)', [b.id]);
  const d = await rows(U.platform, 'select reason from public.application_duplicates($1)', [b.id]);
  assert.ok(d.some((x) => /similar name/.test(x.reason)));
  assert.ok(d.some((x) => /already exists/.test(x.reason)));
  assert.equal((await rows(U.r2, 'select * from public.application_duplicates($1)', [b.id])).length, 0);
  await one(U.platform, `select public.review_application($1,'reject','Already registered as Lakeview Apartments')`, [b.id]);
  await fails(U.r2, 'select public.withdraw_application($1)', [b.id], /cannot be withdrawn/);
});

test('overview numbers are real counts, for management only', async () => {
  const o = await one(U.admin, 'select * from public.apartment_overview($1)', [A]);
  assert.deepEqual([o.towers, o.floors, o.flats, o.residents], [2, 2, 2, 2]);
  assert.equal((await rows(U.r1, 'select * from public.apartment_overview($1)', [A])).length, 0);
  assert.equal((await rows(U.otherAdmin, 'select * from public.apartment_overview($1)', [A])).length, 0);
});

test('logos: admins change them, members see them, others cannot', async () => {
  await rows(U.admin, `insert into storage.objects (bucket_id, name) values ('branding', $1)`, [`${A}/logo.png`]);
  await fails(U.comm, `insert into storage.objects (bucket_id, name) values ('branding', $1)`, [`${A}/logo.jpg`], /row-level security/);
  await fails(U.admin, `insert into storage.objects (bucket_id, name) values ('branding', $1)`, [`${A}/evil.html`], /row-level security/);
  assert.equal((await rows(U.r1, `select * from storage.objects where bucket_id='branding'`)).length, 1);
  assert.equal((await rows(U.otherAdmin, `select * from storage.objects where bucket_id='branding'`)).length, 0);
});
