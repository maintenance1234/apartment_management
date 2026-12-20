// Demo mode: used when the site is deployed without a Supabase project, so people can try every tab.
// Data lives only in this browser tab and resets on reload. It mirrors the live API's shape.
import type { Api } from './api';
import type * as T from './types';

const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const days = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const ymd = (n: number) => days(n).slice(0, 10);
const ME = 'demo-user';

export function makeDemoApi(): Api {
  const flats: T.Flat[] = [{ id: 'f1', block: 'A', number: '302' }, { id: 'f2', block: 'B', number: '304' }, { id: 'f3', block: 'B', number: '110' }];
  const vendors: T.Vendor[] = [
    { id: 'v1', name: 'Otis Lifts', service: 'Lift AMC', amc_ends_on: ymd(56) },
    { id: 'v2', name: 'AquaClean', service: 'Tank cleaning · per visit', amc_ends_on: null },
    { id: 'v3', name: 'Suresh', service: 'Plumber · staff', amc_ends_on: null },
  ];
  let seq = { ticket: 1043, order: 212, receipt: 1202 };
  const complaints: T.Complaint[] = [
    { id: 'c1', ticket_no: 1042, flat_id: 'f1', raised_by: 'u1', issue: 'Lift stuck at 3rd floor', location: 'Block A lift', block: 'A', assignee: 'Otis Lifts', status: 'in_progress', sla_due_at: days(-0.25), resolved_at: null, created_at: days(-1) },
    { id: 'c2', ticket_no: 1041, flat_id: 'f2', raised_by: 'u2', issue: 'Water leak in parking', location: 'Basement P1', block: 'B', assignee: 'Suresh', status: 'assigned', sla_due_at: days(0.2), resolved_at: null, created_at: days(-1) },
    { id: 'c3', ticket_no: 1039, flat_id: 'f2', raised_by: 'u2', issue: 'Corridor light not working', location: 'B-304', block: 'B', assignee: null, status: 'unassigned', sla_due_at: days(-1), resolved_at: null, created_at: days(-2) },
  ];
  const events: T.ComplaintEvent[] = [
    { id: id(), complaint_id: 'c1', kind: 'submitted', body: 'Submitted by resident', internal: false, created_at: days(-1) },
    { id: id(), complaint_id: 'c1', kind: 'assigned', body: 'Assigned to Otis Lifts', internal: false, created_at: days(-0.9) },
  ];
  const tasks: T.Task[] = [
    { id: 't1', task: 'Lift safety inspection', asset: 'Block A lift', every_months: 3, next_due_on: ymd(6), vendor_id: 'v1' },
    { id: 't2', task: 'Water tank cleaning', asset: 'Overhead tank', every_months: 6, next_due_on: ymd(14), vendor_id: 'v2' },
    { id: 't3', task: 'Fire extinguisher refill', asset: 'All floors', every_months: 12, next_due_on: ymd(99), vendor_id: null },
  ];
  const workOrders: T.WorkOrder[] = [
    { id: 'w1', order_no: 211, vendor_id: 'v1', complaint_id: 'c1', task_id: null, status: 'in_progress', job_link: 'sent', bill_inr: null, created_at: days(-1) },
    { id: 'w2', order_no: 207, vendor_id: 'v2', complaint_id: null, task_id: 't2', status: 'done', job_link: 'closed', bill_inr: 8500, created_at: days(-9) },
  ];
  const meetings: T.Meeting[] = [{ id: 'm1', title: 'Committee meeting', meets_on: ymd(-5), minutes_approved: true }];
  const decisions: T.Decision[] = [
    { id: 'd14', meeting_id: 'm1', title: 'Upgrade Block A lift controller', owner_name: 'Ravi', budget_inr: 120000 },
    { id: 'd12', meeting_id: 'm1', title: 'Tank cleaning budget', owner_name: 'Meera (treasurer)', budget_inr: 10000 },
  ];
  const expenses: T.Expense[] = [{ id: 'e1', name: 'Tank cleaning, Dec', work_order_id: 'w2', decision_id: 'd12', amount_inr: 8500, status: 'pending', created_by: 'u9', approved_at: null }];
  const period = ymd(0).slice(0, 8) + '01';
  const dues: T.Due[] = [
    { id: 'du1', flat_id: 'f1', period, billed_to: 'Priya Nair', amount_inr: 3500, status: 'paid', mode: 'UPI', receipt_no: 1201, paid_at: days(-2), upi_link_sent_at: null },
    { id: 'du2', flat_id: 'f2', period, billed_to: 'Arjun Rao', amount_inr: 3500, status: 'due', mode: null, receipt_no: null, paid_at: null, upi_link_sent_at: null },
  ];
  const notices: T.Notice[] = [
    { id: 'n1', title: 'Water supply cut, Sunday', body: 'Supply off 10 am to 2 pm for tank cleaning.', audience: 'all', published_at: days(-2) },
    { id: 'n2', title: 'Diwali decoration volunteers', body: '', audience: 'all', published_at: days(-39) },
  ];
  const docs: T.Doc[] = [
    { id: 'doc1', name: 'Minutes, committee meeting', source: 'Meeting', scope: 'all', version: 1, storage_path: null, mime_type: null, size_bytes: null, created_at: days(-5) },
    { id: 'doc2', name: 'Otis Lifts AMC', source: 'Contract', scope: 'committee', version: 2, storage_path: null, mime_type: null, size_bytes: null, created_at: days(-40) },
    { id: 'doc3', name: 'Association bylaws', source: 'Uploaded', scope: 'all', version: 3, storage_path: null, mime_type: null, size_bytes: null, created_at: days(-300) },
  ];
  const blobs = new Map<string, string>();
  const members: T.Member[] = [
    { membership_id: 'me', user_id: ME, full_name: 'You (demo admin)', email: 'you@example.com', block: null, number: null, role: 'primary_admin', portal: 'management', occupancy: null, status: 'active', correction_note: null, created_at: days(-400) },
    { membership_id: 'mb1', user_id: 'u1', full_name: 'Priya Nair', email: 'priya@example.com', block: 'A', number: '302', role: 'owner', portal: 'resident', occupancy: 'owner', status: 'active', correction_note: null, created_at: days(-300) },
    { membership_id: 'mb2', user_id: 'u2', full_name: 'Arjun Rao', email: 'arjun@example.com', block: 'B', number: '304', role: 'tenant', portal: 'resident', occupancy: 'tenant', status: 'active', correction_note: null, created_at: days(-200) },
    { membership_id: 'mb3', user_id: 'u3', full_name: 'Kavya Iyer', email: 'kavya@example.com', block: 'B', number: '110', role: 'tenant', portal: 'resident', occupancy: 'tenant', status: 'pending', correction_note: null, created_at: days(-1) },
    { membership_id: 'mb4', user_id: 'u9', full_name: 'Meera Shah', email: 'meera@example.com', block: 'A', number: '302', role: 'treasurer', portal: 'management', occupancy: null, status: 'active', correction_note: null, created_at: days(-380) },
  ];
  const assoc: T.Association = { id: 'demo', name: 'Sunrise Residency (demo)', locality: 'Bengaluru' };
  const audit: T.AuditEntry[] = [];
  let invite = 'demo1234abcd';
  const log = (action: string, table: string) => audit.unshift({ id: audit.length + 1, actor: ME, action, table_name: table, at: now() });
  const ok = <R,>(v: R) => Promise.resolve(structuredClone(v));
  const find = <X extends { id: string }>(a: X[], i: string) => { const x = a.find((r) => r.id === i); if (!x) throw new Error('Not found'); return x; };

  return {
    complaints: () => ok(complaints),
    createComplaint: (c) => { const r: T.Complaint = { id: id(), ticket_no: seq.ticket++, raised_by: ME, assignee: null, status: 'unassigned', sla_due_at: days(1), resolved_at: null, created_at: now(), ...c };
      complaints.unshift(r); events.push({ id: id(), complaint_id: r.id, kind: 'submitted', body: 'Logged by committee', internal: false, created_at: now() }); log('insert', 'complaints'); return ok({ id: r.id }); },
    updateComplaint: (i, p) => { const c = find(complaints, i); Object.assign(c, p); if (p.status === 'resolved') c.resolved_at = now(); log('update', 'complaints'); return ok({ id: i }); },
    events: (i) => ok(events.filter((e) => e.complaint_id === i)),
    addEvent: (i, kind, body, internal = false) => { events.push({ id: id(), complaint_id: i, kind, body, internal, created_at: now() }); log('insert', 'complaint_events'); return ok({ id: i }); },
    tasks: () => ok([...tasks].sort((a, b) => a.next_due_on.localeCompare(b.next_due_on))),
    createTask: (t) => { tasks.push({ id: id(), ...t }); log('insert', 'maintenance_tasks'); return ok({ id: 'x' }); },
    vendors: () => ok(vendors),
    createVendor: (v) => { vendors.push({ id: id(), ...v }); log('insert', 'vendors'); return ok({ id: 'x' }); },
    workOrders: () => ok(workOrders),
    createWorkOrder: (w) => { const r: T.WorkOrder = { id: id(), order_no: seq.order++, vendor_id: w.vendor_id ?? null, complaint_id: w.complaint_id ?? null, task_id: w.task_id ?? null, status: 'open', job_link: 'sent', bill_inr: null, created_at: now() };
      workOrders.unshift(r); log('insert', 'work_orders'); return ok({ id: r.id, order_no: r.order_no }); },
    updateWorkOrder: (i, p) => { Object.assign(find(workOrders, i), p); log('update', 'work_orders'); return ok({ id: i }); },
    expenses: () => ok(expenses),
    createExpense: (e) => { expenses.unshift({ id: id(), status: 'pending', created_by: ME, approved_at: null, work_order_id: null, decision_id: null, ...e }); log('insert', 'expenses'); return ok({ id: 'x' }); },
    decideExpense: (i, status) => { const e = find(expenses, i);
      if (e.status !== 'pending') return Promise.reject(new Error('This expense has already been decided'));
      if (e.created_by === ME) return Promise.reject(new Error('You cannot approve an expense you created'));
      Object.assign(e, { status, approved_at: now() }); log('update', 'expenses'); return ok({ id: i }); },
    dues: () => ok(dues),
    generateDues: (p, amount) => { const per = p.slice(0, 8) + '01'; let n = 0;
      for (const f of flats) if (!dues.some((d) => d.flat_id === f.id && d.period === per)) { n++;
        dues.push({ id: id(), flat_id: f.id, period: per, billed_to: members.find((m) => m.block === f.block && m.number === f.number)?.full_name ?? `Flat ${f.block}-${f.number}`, amount_inr: amount, status: 'due', mode: null, receipt_no: null, paid_at: null, upi_link_sent_at: null }); }
      log('insert', 'dues'); return ok(n); },
    markPaid: (i, mode) => { const d = find(dues, i); if (d.status === 'paid') return Promise.reject(new Error('A paid due cannot be changed'));
      Object.assign(d, { status: 'paid', mode, paid_at: now(), receipt_no: seq.receipt++ }); log('update', 'dues'); return ok(d); },
    markUpiSent: (i) => { find(dues, i).upi_link_sent_at = now(); return ok({ id: i }); },
    notices: () => ok(notices),
    publishNotice: (n) => { notices.unshift({ id: id(), published_at: now(), ...n }); log('insert', 'notices'); return ok({ id: 'x' }); },
    meetings: () => ok(meetings),
    createMeeting: (m) => { meetings.unshift({ id: id(), minutes_approved: false, ...m }); log('insert', 'meetings'); return ok({ id: 'x' }); },
    approveMinutes: (i) => { find(meetings, i).minutes_approved = true; return ok({ id: i }); },
    decisions: () => ok(decisions),
    createDecision: (d) => { decisions.unshift({ id: id(), ...d }); log('insert', 'decisions'); return ok({ id: 'x' }); },
    documents: () => ok(docs),
    uploadDocument: (file, ext, scope, name) => { const d = id(); const path = `demo/${d}.${ext}`; blobs.set(path, URL.createObjectURL(file));
      docs.unshift({ id: d, name, source: 'Uploaded', scope, version: 1, storage_path: path, mime_type: file.type, size_bytes: file.size, created_at: now() }); log('insert', 'documents'); return ok({ id: d }); },
    documentLink: (path) => { const u = blobs.get(path); return u ? Promise.resolve(u) : Promise.reject(new Error('This sample document has no file attached.')); },
    flats: () => ok(flats),
    addFlats: (block, numbers) => { for (const n of numbers) { if (flats.some((f) => f.block === block && f.number === n)) return Promise.reject(new Error('That already exists.')); flats.push({ id: id(), block, number: n }); } log('insert', 'flats'); return ok([]); },
    directory: () => ok(members),
    setMember: (i, p) => { const m = members.find((x) => x.membership_id === i); if (!m) return Promise.reject(new Error('Not found')); Object.assign(m, p); log('update', 'memberships'); return ok({ id: i }); },
    inviteCode: () => ok(invite),
    rotateInvite: () => { invite = crypto.randomUUID().replace(/-/g, '').slice(0, 18); return ok(invite); },
    association: () => ok(assoc),
    updateAssociation: (p) => { Object.assign(assoc, p); log('update', 'associations'); return ok({ id: 'demo' }); },
    audit: () => ok(audit.slice(0, 50)),
  };
}
