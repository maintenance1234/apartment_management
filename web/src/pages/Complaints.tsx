import { useMemo, useState, type FormEvent } from 'react';
import { TabLayout, TabLink, Status, Alert, GREEN, RED, BLUE, AMBER } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { isStaff } from '../theme';
import { clean, fmtTime } from '../lib/validate';
import type { Complaint } from '../lib/types';

const LABEL: Record<Complaint['status'], string> = { unassigned: 'Unassigned', assigned: 'Assigned', in_progress: 'In progress', resolved: 'Resolved' };
const COLOR: Record<Complaint['status'], string> = { unassigned: RED, assigned: AMBER, in_progress: BLUE, resolved: GREEN };

export function Complaints() {
  const { api, role, flatIds } = useSession();
  const staff = isStaff(role);
  const list = useLoad(() => api.complaints());
  const flats = useLoad(() => api.flats());
  const vendors = useLoad(() => (staff ? api.vendors() : Promise.resolve([])));
  const [sel, setSel] = useState<string | null>(null);
  const [filter, setFilter] = useState({ status: 'open', block: 'all', q: '' });
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ issue: '', location: '', flat: '' });
  const act = useAction();

  const flatName = (id: string | null) => { const f = flats.data?.find((x) => x.id === id); return f ? `${f.block}-${f.number}` : ''; };
  const blocks = useMemo(() => [...new Set((flats.data ?? []).map((f) => f.block))].sort(), [flats.data]);
  const rows = (list.data ?? []).filter((c) => {
    const over = c.status !== 'resolved' && Date.parse(c.sla_due_at) < Date.now();
    const q = filter.q.toLowerCase();
    return (filter.status === 'all' || (filter.status === 'open' && c.status !== 'resolved') || (filter.status === 'unassigned' && c.status === 'unassigned') || (filter.status === 'overdue' && over))
      && (filter.block === 'all' || c.block === filter.block)
      && (!q || `C-${c.ticket_no} ${c.issue} ${c.location}`.toLowerCase().includes(q));
  });
  const cur = list.data?.find((c) => c.id === sel) ?? rows[0] ?? null;

  function submit(e: FormEvent) {
    e.preventDefault();
    const issue = clean(form.issue, 120), location = clean(form.location, 40);
    const flatId = staff ? form.flat || null : flatIds[0] ?? null;
    if (issue.length < 4 || !location) { act.setError('Describe the issue (at least 4 characters) and give a location.'); return; }
    if (!staff && !flatId) { act.setError('Your account is not linked to a flat yet. Ask the committee.'); return; }
    const block = flats.data?.find((f) => f.id === flatId)?.block ?? null;
    act.run(async () => { const r = await api.createComplaint({ issue, location, block, flat_id: flatId }) as { id: string }; setSel(r.id); },
      () => { setForm({ issue: '', location: '', flat: '' }); setFormOpen(false); setFilter({ status: 'open', block: 'all', q: '' }); list.reload(); });
  }

  return (
    <TabLayout k="complaints"
      flow={<>Residents raise complaints from their phones. Assign one, post updates the resident sees, keep internal notes private, and send work orders to <TabLink to="vendors">Vendors & work orders</TabLink>.</>}
      primary={<button type="button" className="btn" aria-expanded={formOpen} onClick={() => { setFormOpen(!formOpen); act.setError(''); }}>{staff ? 'Log complaint' : 'Report an issue'}</button>}>
      {formOpen && (
        <form className="panel" onSubmit={submit} noValidate>
          <label style={{ flex: '2 1 280px' }}>Issue<input maxLength={120} required value={form.issue} onChange={(e) => setForm({ ...form, issue: e.target.value })} placeholder="What's wrong?" /></label>
          <label style={{ flex: '1 1 180px' }}>Location<input maxLength={40} required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Flat or common area" /></label>
          {staff && (
            <label>Flat (optional)<select value={form.flat} onChange={(e) => setForm({ ...form, flat: e.target.value })}>
              <option value="">Common area</option>{flats.data?.map((f) => <option key={f.id} value={f.id}>{f.block}-{f.number}</option>)}
            </select></label>
          )}
          <button type="submit" className="btn" disabled={act.busy}>Submit</button>
          <button type="button" className="ghost" onClick={() => setFormOpen(false)}>Cancel</button>
          <div style={{ flexBasis: '100%' }}><Alert msg={act.error} /></div>
        </form>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'end', marginBottom: 28 }}>
        <label>Status<select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
          <option value="open">All open</option><option value="unassigned">Unassigned</option><option value="overdue">Overdue</option><option value="all">All</option></select></label>
        {staff && blocks.length > 1 && <label>Block<select value={filter.block} onChange={(e) => setFilter({ ...filter, block: e.target.value })}>
          <option value="all">All</option>{blocks.map((b) => <option key={b} value={b}>{b}</option>)}</select></label>}
        <label>Search<input type="search" maxLength={60} value={filter.q} onChange={(e) => setFilter({ ...filter, q: clean(e.target.value, 60) })} placeholder="Ticket, flat, issue" /></label>
        <span className="muted" style={{ fontSize: 13, paddingBottom: 10 }} aria-live="polite">{rows.length} {rows.length === 1 ? 'complaint' : 'complaints'}</span>
      </div>
      <Alert msg={list.error} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 64, alignItems: 'flex-start' }}>
        <div className="scroll" style={{ flex: '999 1 560px', minWidth: 0 }}>
          <table>
            <thead><tr><th>Ticket</th><th>Issue</th><th>Location</th><th>Assignee</th><th>Status</th><th>SLA</th></tr></thead>
            <tbody>{rows.map((c) => {
              const over = c.status !== 'resolved' && Date.parse(c.sla_due_at) < Date.now();
              const hrs = Math.round(Math.abs(Date.parse(c.sla_due_at) - Date.now()) / 36e5);
              return (
                <tr key={c.id} style={cur?.id === c.id ? { background: 'color-mix(in oklch, var(--accent) 7%, var(--bg))' } : undefined}>
                  <td><button type="button" className="link" aria-pressed={cur?.id === c.id} onClick={() => setSel(c.id)}>C-{c.ticket_no}</button></td>
                  <td>{c.issue}</td><td>{c.location}{c.flat_id ? ` · ${flatName(c.flat_id)}` : ''}</td><td>{c.assignee ?? '—'}</td>
                  <td><Status color={COLOR[c.status]}>{LABEL[c.status]}</Status></td>
                  <td style={over ? { color: RED, fontWeight: 600 } : undefined}>{c.status === 'resolved' ? 'Closed' : over ? `${hrs} h over` : `${hrs} h left`}</td>
                </tr>);
            })}</tbody>
          </table>
          {list.data && rows.length === 0 && <p className="muted">{list.data.length ? 'No complaints match these filters.' : 'No complaints yet.'}</p>}
        </div>
        {cur && <Detail key={cur.id} c={cur} staff={staff} flatName={flatName(cur.flat_id)} vendors={vendors.data ?? []} onChange={list.reload} />}
      </div>
    </TabLayout>
  );
}

function Detail({ c, staff, flatName, vendors, onChange }: { c: Complaint; staff: boolean; flatName: string; vendors: { id: string; name: string }[]; onChange: () => void }) {
  const { api } = useSession();
  const ev = useLoad(() => api.events(c.id), [c.id]);
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState(c.assignee ?? '');
  const [vendor, setVendor] = useState('');
  const act = useAction();
  const done = () => { ev.reload(); onChange(); };

  return (
    <aside style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 18 }} aria-live="polite">
      <h2>Selected · C-{c.ticket_no}</h2>
      <p style={{ margin: 0, fontSize: 22, lineHeight: 1.3 }}>{c.issue}</p>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{flatName ? <>Flat <TabLink to="residents">{flatName}</TabLink> · </> : ''}{LABEL[c.status]} · raised {fmtTime(c.created_at)}</p>
      <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
        {ev.data?.map((e) => <li key={e.id}>{e.internal && <strong>Internal · </strong>}{e.body} <span className="muted">· {fmtTime(e.created_at)}</span></li>)}
        {ev.data?.length === 0 && <li className="muted">No updates yet.</li>}
      </ol>
      <Alert msg={ev.error || act.error} />
      {staff && c.status !== 'resolved' && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
            <label style={{ flex: 1 }}>Assign to<input maxLength={60} value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="Person or vendor" /></label>
            <button type="button" className="ghost" disabled={act.busy} onClick={() => {
              const a = clean(assignee, 60); if (!a) { act.setError('Enter who it is assigned to.'); return; }
              act.run(async () => { await api.updateComplaint(c.id, { assignee: a, status: c.status === 'unassigned' ? 'assigned' : c.status }); await api.addEvent(c.id, 'assigned', `Assigned to ${a}`); }, done);
            }}>Assign</button>
          </div>
          {vendors.length > 0 && (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
              <label style={{ flex: 1 }}>Vendor<select value={vendor} onChange={(e) => setVendor(e.target.value)}><option value="">Choose a vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
              <button type="button" className="ghost" disabled={act.busy || !vendor} onClick={() => act.run(async () => {
                const w = await api.createWorkOrder({ complaint_id: c.id, vendor_id: vendor });
                await api.updateComplaint(c.id, { status: 'in_progress', assignee: vendors.find((v) => v.id === vendor)?.name ?? c.assignee });
                await api.addEvent(c.id, 'work_order', `Work order WO-${w.order_no} created`);
              }, done)}>Create work order</button>
            </div>
          )}
          <label>Internal note, committee only<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Residents won't see this" /></label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="ghost" disabled={act.busy} onClick={() => { const n = clean(note, 200); if (!n) { act.setError('Write a note first.'); return; } act.run(() => api.addEvent(c.id, 'note', n, true), () => { setNote(''); done(); }); }}>Save note</button>
            <button type="button" className="ghost" disabled={act.busy} onClick={() => { const n = clean(note, 200) || 'The committee is working on this.'; act.run(() => api.addEvent(c.id, 'update', n), () => { setNote(''); done(); }); }}>Send update to resident</button>
            <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(async () => { await api.updateComplaint(c.id, { status: 'resolved' }); await api.addEvent(c.id, 'resolved', 'Resolved'); }, done)}>Resolve</button>
          </div>
        </>
      )}
    </aside>
  );
}
