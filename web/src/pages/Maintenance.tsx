import { useState, type FormEvent } from 'react';
import { TabLayout, TabLink, Alert, RED } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { isStaff } from '../theme';
import { clean, fmtDate, isISODate } from '../lib/validate';

export function Maintenance() {
  const { api, role } = useSession();
  const staff = isStaff(role);
  const tasks = useLoad(() => api.tasks());
  const vendors = useLoad(() => (staff ? api.vendors() : Promise.resolve([])));
  const orders = useLoad(() => (staff ? api.workOrders() : Promise.resolve([])));
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ task: '', asset: '', every: '3', due: '', vendor: '' });
  const act = useAction();
  const soon = (d: string) => (Date.parse(d) - Date.now()) / 864e5 <= 7;
  const list = tasks.data ?? [];

  function submit(e: FormEvent) {
    e.preventDefault();
    const task = clean(f.task, 80), asset = clean(f.asset, 40);
    if (!task || !asset || !isISODate(f.due)) { act.setError('Fill in the task, the asset and a due date.'); return; }
    act.run(() => api.createTask({ task, asset, every_months: Number(f.every), next_due_on: f.due, vendor_id: f.vendor || null }),
      () => { setOpen(false); setF({ task: '', asset: '', every: '3', due: '', vendor: '' }); tasks.reload(); });
  }

  return (
    <TabLayout k="maintenance"
      flow={<>Uses assets from <TabLink to="settings">Settings</TabLink> and AMC dates from <TabLink to="vendors">Vendors</TabLink>. Sends work orders to <TabLink to="vendors">Vendors</TabLink>.</>}
      primary={staff ? <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>New schedule</button> : undefined}>
      {open && (
        <form className="panel" onSubmit={submit} noValidate>
          <label style={{ flex: '2 1 240px' }}>Task<input maxLength={80} required value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} /></label>
          <label style={{ flex: '1 1 160px' }}>Asset<input maxLength={40} required value={f.asset} onChange={(e) => setF({ ...f, asset: e.target.value })} /></label>
          <label>Every<select value={f.every} onChange={(e) => setF({ ...f, every: e.target.value })}>{['1', '3', '6', '12'].map((m) => <option key={m} value={m}>{m} {m === '1' ? 'month' : 'months'}</option>)}</select></label>
          <label>Next due<input type="date" required value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
          <label>Vendor<select value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })}><option value="">None</option>{vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
          <button type="submit" className="btn" disabled={act.busy}>Add schedule</button>
          <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button>
          <div style={{ flexBasis: '100%' }}><Alert msg={act.error} /></div>
        </form>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: 40, marginBottom: 64 }}>
        {list.slice(0, 3).map((t, i) => (
          <div key={t.id}><h2>{['Next due', 'Then', 'After that'][i]}</h2>
            <p style={{ margin: '8px 0 0', fontFamily: 'Anton, sans-serif', fontSize: 44, textTransform: 'uppercase', color: soon(t.next_due_on) ? RED : undefined }}>{fmtDate(t.next_due_on).replace(/ \d{4}$/, '')}</p>
            <p style={{ margin: '2px 0 0' }}>{t.task}</p></div>
        ))}
      </div>
      <Alert msg={tasks.error || (!open ? act.error : '')} />
      <div className="scroll"><table>
        <thead><tr><th>Task</th><th>Asset</th><th>Every</th><th>Next due</th><th>Vendor</th>{staff && <th>Work order</th>}</tr></thead>
        <tbody>{list.map((t) => {
          const wo = orders.data?.find((o) => o.task_id === t.id && o.status !== 'done');
          const v = vendors.data?.find((x) => x.id === t.vendor_id);
          return (
            <tr key={t.id}>
              <td>{t.task}</td><td>{t.asset}</td><td>{t.every_months} {t.every_months === 1 ? 'month' : 'months'}</td>
              <td style={soon(t.next_due_on) ? { color: RED, fontWeight: 600 } : undefined}>{fmtDate(t.next_due_on)}</td>
              <td>{v ? <TabLink to="vendors">{v.name}{v.amc_ends_on ? `, AMC ends ${fmtDate(v.amc_ends_on)}` : ''}</TabLink> : '—'}</td>
              {staff && <td>{wo ? <TabLink to="vendors">WO-{wo.order_no} open</TabLink>
                : <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(() => api.createWorkOrder({ task_id: t.id, vendor_id: t.vendor_id }), orders.reload)}>Create work order</button>}</td>}
            </tr>);
        })}</tbody>
      </table>
      {tasks.data && list.length === 0 && <p className="muted">No schedules yet.</p>}</div>
    </TabLayout>
  );
}
