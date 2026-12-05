import { useState, type FormEvent } from 'react';
import { TabLayout, TabLink, Status, Alert, GREEN, AMBER } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { isStaff } from '../theme';
import { clean, fmtDate, inr, isISODate } from '../lib/validate';

export function Meetings() {
  const { api, role } = useSession();
  const staff = isStaff(role);
  const meetings = useLoad(() => api.meetings());
  const decisions = useLoad(() => api.decisions());
  const [open, setOpen] = useState(false);
  const [m, setM] = useState({ title: '', date: '' });
  const [d, setD] = useState<Record<string, { title: string; owner: string; budget: string }>>({});
  const act = useAction();

  function create(e: FormEvent) {
    e.preventDefault();
    const title = clean(m.title, 80);
    if (!title || !isISODate(m.date)) { act.setError('Give the meeting a name and a date.'); return; }
    act.run(() => api.createMeeting({ title, meets_on: m.date }), () => { setOpen(false); setM({ title: '', date: '' }); meetings.reload(); });
  }
  function addDecision(mid: string) {
    const x = d[mid] ?? { title: '', owner: '', budget: '' };
    const title = clean(x.title, 120), budget = x.budget ? Number(x.budget) : null;
    if (!title) { act.setError('Write the decision first.'); return; }
    if (budget !== null && (!Number.isFinite(budget) || budget <= 0 || budget > 100_000_000)) { act.setError('Enter a valid budget.'); return; }
    act.run(() => api.createDecision({ meeting_id: mid, title, owner_name: clean(x.owner, 60) || null, budget_inr: budget }), () => { setD({ ...d, [mid]: { title: '', owner: '', budget: '' } }); decisions.reload(); });
  }
  const setField = (mid: string, k: 'title' | 'owner' | 'budget', v: string) => setD({ ...d, [mid]: { ...(d[mid] ?? { title: '', owner: '', budget: '' }), [k]: v } });

  return (
    <TabLayout k="meetings"
      flow={<>Uses the committee from <TabLink to="settings">Settings</TabLink> and the voter list from <TabLink to="residents">Residents</TabLink>. Sends decisions to <TabLink to="notices">Notices</TabLink>, spend to <TabLink to="vendors">Vendors</TabLink>, budgets to <TabLink to="finance">Finance</TabLink> and minutes to <TabLink to="documents">Documents</TabLink>.</>}
      primary={staff ? <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>New meeting</button> : undefined}>
      {open && (
        <form className="panel" onSubmit={create} noValidate>
          <label style={{ flex: '2 1 260px' }}>Meeting<input maxLength={80} required value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} placeholder="For example: Monthly committee meeting" /></label>
          <label>Date<input type="date" required value={m.date} onChange={(e) => setM({ ...m, date: e.target.value })} /></label>
          <button type="submit" className="btn" disabled={act.busy}>Schedule</button>
          <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button>
        </form>
      )}
      <Alert msg={act.error || meetings.error} />
      {meetings.data?.length === 0 && <p className="muted">No meetings yet.</p>}
      {meetings.data?.map((mt) => {
        const ds = decisions.data?.filter((x) => x.meeting_id === mt.id) ?? [];
        const x = d[mt.id] ?? { title: '', owner: '', budget: '' };
        return (
          <section key={mt.id} className="section">
            <div className="row-between"><h2>{mt.title} · {fmtDate(mt.meets_on)}</h2>
              <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                {mt.minutes_approved ? <Status color={GREEN}>Minutes approved</Status> : <Status color={AMBER}>Minutes pending</Status>}
                {staff && !mt.minutes_approved && <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(() => api.approveMinutes(mt.id), meetings.reload)}>Approve minutes</button>}
              </span></div>
            <div className="scroll"><table>
              <thead><tr><th>Decision</th><th>Budget</th><th>Owner</th></tr></thead>
              <tbody>{ds.map((dc) => <tr key={dc.id}><td>{dc.title}</td><td>{dc.budget_inr ? <TabLink to="finance">{inr(dc.budget_inr)}</TabLink> : '—'}</td><td>{dc.owner_name ?? '—'}</td></tr>)}</tbody>
            </table>{ds.length === 0 && <p className="muted">No decisions recorded.</p>}</div>
            {staff && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', marginTop: 16 }}>
                <label style={{ flex: '2 1 240px' }}>New decision<input maxLength={120} value={x.title} onChange={(e) => setField(mt.id, 'title', e.target.value)} /></label>
                <label>Owner<input maxLength={60} value={x.owner} onChange={(e) => setField(mt.id, 'owner', e.target.value)} /></label>
                <label>Budget (₹, optional)<input inputMode="decimal" maxLength={11} value={x.budget} onChange={(e) => setField(mt.id, 'budget', e.target.value.replace(/[^\d.]/g, ''))} /></label>
                <button type="button" className="ghost" disabled={act.busy} onClick={() => addDecision(mt.id)}>Record decision</button>
              </div>
            )}
          </section>);
      })}
    </TabLayout>
  );
}
