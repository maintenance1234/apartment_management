// Security tests for the Niket database: each role sees and changes only what it should.
// Run with: npm run test:db
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const here = new URL('.', import.meta.url);
const migration = readFileSync(new URL('../migrations/20261206000000_niket_init.sql', here), 'utf8');
const stub = readFileSync(new URL('supabase-stub.sql', here), 'utf8');

const db = new PGlite({ extensions: { pgcrypto } });
const U = Object.fromEntries(['admin', 'treas', 'comm', 'r1', 'r2', 'outsider', 'otherAdmin']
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

let A, X, flatA302, flatB304;

test('migration applies cleanly', async () => {
  await db.exec(stub);
  await db.exec(migration);
  for (const [k, id] of Object.entries(U)) await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${k}@example.com`]);
  assert.equal((await db.query('select count(*)::int n from public.profiles')).rows[0].n, 7);
});

test('setup: admin creates association, residents join and are approved', async () => {
  A = (await one(U.admin, `select public.create_association('Sunrise Residency', 'Bengaluru') id`)).id;
  X = (await one(U.otherAdmin, `select public.create_association('Other Towers') id`)).id;
  await rows(U.admin, `insert into public.flats (association_id, block, number) values ($1,'A','302'), ($1,'B','304')`, [A]);
  ({ id: flatA302 } = await one(U.admin, `select id from public.flats where block='A'`));
  ({ id: flatB304 } = await one(U.admin, `select id from public.flats where block='B'`));
  const code = (await one(U.admin, `select public.get_invite_code($1) c`, [A])).c;
  assert.match(code, /^[0-9a-f]{18}$/);

  await one(U.r1, `select public.join_association($1,'a','302','owner')`, [code]);
  await one(U.r2, `select public.join_association($1,'B','304','tenant')`, [code]);
  await one(U.treas, `select public.join_association($1,'A','302','tenant')`, [code]);
  await one(U.comm, `select public.join_association($1,'B','304','owner')`, [code]);
  await fails(U.r1, `select public.join_association('bad','A','302','owner')`, [], /not valid/);
  await fails(U.r1, `select public.join_association($1,'Z','999','owner')`, [code], /not in this building/);

  // pending members can't see anything yet
  assert.equal((await rows(U.r1, 'select * from public.flats')).length, 0);

  await rows(U.admin, `update public.memberships set status='active' where association_id=$1 and status='pending'`, [A]);
  await rows(U.admin, `update public.memberships set role='treasurer' where user_id=$1`, [U.treas]);
  await rows(U.admin, `update public.memberships set role='committee' where user_id=$1`, [U.comm]);
  assert.equal((await rows(U.r1, 'select * from public.flats')).length, 2);
});

test('residents cannot promote themselves or read the invite code', async () => {
  await rows(U.r1, `update public.memberships set role='admin' where user_id=$1`, [U.r1]);
  assert.equal((await one(U.admin, `select role from public.memberships where user_id=$1`, [U.r1])).role, 'resident');
  await fails(U.r1, `select invite_code from public.associations`, [], /permission denied/);
  assert.equal((await one(U.r1, `select public.get_invite_code($1) c`, [A])).c, null);
  await fails(U.r1, `insert into public.memberships (association_id, user_id, role, status) values ($1,$2,'admin','active')`, [A, U.r1], /permission denied/);
  await fails(U.r1, `select public.rotate_invite_code($1)`, [A], /Admins only/);
});

test('anonymous visitors get nothing', async () => {
  await fails(null, 'select * from public.complaints', [], /permission denied/);
  await fails(null, 'select * from public.associations', [], /permission denied/);
  await fails(null, `select public.create_association('x')`, [], /permission denied/);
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

test('other associations are invisible', async () => {
  for (const t of ['flats', 'memberships', 'notices', 'dues', 'documents', 'meetings', 'maintenance_tasks']) {
    assert.equal((await rows(U.otherAdmin, `select * from public.${t} where association_id=$1`, [A])).length, 0, t);
  }
  assert.equal((await rows(U.otherAdmin, 'select * from public.member_directory($1)', [A])).length, 0);
  assert.equal((await rows(U.comm, 'select * from public.member_directory($1)', [A])).length, 5);
  assert.equal((await rows(U.r1, 'select * from public.member_directory($1)', [A])).length, 0);
});
