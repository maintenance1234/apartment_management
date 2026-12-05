import { useState, type FormEvent } from 'react';
import { TabLayout, TabLink, Status, Alert, GREEN, RED, BLUE, AMBER } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { clean, inr, fmtDate, isISODate } from '../lib/validate';
import type { WorkOrder } from '../lib/types';

const COLOR: Record<WorkOrder['status'], string> = { open: AMBER, in_progress: BLUE, on_hold: RED, done: GREEN };
const LABEL: Record<WorkOrder['status'], string> = { open: 'Open', in_progress: 'In progress', on_hold: 'On hold', done: 'Done' };

export function Vendors() {
  const { api } = useSession();
  const orders = useLoad(() => api.workOrders());
  const vendors = useLoad(() => api.vendors());
  const tasks = useLoad(() => api.tasks());
  const complaints = useLoad(() => api.complaints());
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', service: '', amc: '' });
  const [bill, setBill] = useState<Record<string, string>>({});
  const act = useAction();
  const reload = () => orders.reload();

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = clean(f.name, 60), service = clean(f.service, 80);
    if (!name || !service) { act.setError('Give a name and the service.'); return; }
    if (f.amc && !isISODate(f.amc)) { act.setError('Enter a valid AMC end date.'); return; }
    act.run(() => api.createVendor({ name, service, amc_ends_on: f.amc || null }), () => { setOpen(false); setF({ name: '', service: '', amc: '' }); vendors.reload(); });
  }

  function finish(o: WorkOrder) {
    const amt = Number(bill[o.id]);
    if (!Number.isFinite(amt) || amt <= 0 || amt > 10_000_000) { act.setError('Enter the bill amount in rupees.'); return; }
    act.run(async () => {
      await api.updateWorkOrder(o.id, { status: 'done', job_link: 'closed', bill_inr: amt });
      const v = vendors.data?.find((x) => x.id === o.vendor_id);
      await api.createExpense({ name: `WO-${o.order_no}${v ? ' · ' + v.name : ''}`, amount_inr: amt, work_order_id: o.id });
    }, reload);
  }

  const source = (o: WorkOrder) => {
    if (o.complaint_id) { const c = complaints.data?.find((x) => x.id === o.complaint_id); return <TabLink to="complaints">Complaint {c ? 'C-' + c.ticket_no : ''}</TabLink>; }
    if (o.task_id) { const t = tasks.data?.find((x) => x.id === o.task_id); return <TabLink to="maintenance">{t?.task ?? 'Maintenance'}</TabLink>; }
    return '—';
  };

  return (
    <TabLayout k="vendors"
      flow={<>Takes requests from <TabLink to="complaints">Complaints</TabLink> and <TabLink to="maintenance">Maintenance</TabLink>, approved spend from <TabLink to="meetings">Meetings</TabLink>. Sends bills to <TabLink to="finance">Finance</TabLink> and contracts to <TabLink to="documents">Documents</TabLink>.</>}
      primary={<button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>Add vendor</button>}>
      <Alert msg={orders.error || act.error} />
      <h2 style={{ marginBottom: 16 }}>Work orders</h2>
      <div className="scroll section"><table>
        <thead><tr><th>Order</th><th>Source</th><th>Vendor or staff</th><th>Job link</th><th>Status</th><th>Bill</th></tr></thead>
        <tbody>{orders.data?.map((o) => (
          <tr key={o.id}>
            <td>WO-{o.order_no}</td><td>{source(o)}</td><td>{vendors.data?.find((v) => v.id === o.vendor_id)?.name ?? '—'}</td>
            <td>{o.job_link === 'sent' ? <>Sent · <button type="button" className="link" disabled={act.busy} onClick={() => act.run(() => api.updateWorkOrder(o.id, { job_link: 'revoked', status: 'on_hold' }), reload)}>Revoke</button></>
              : o.job_link === 'revoked' ? <>Revoked · <button type="button" className="link" disabled={act.busy} onClick={() => act.run(() => api.updateWorkOrder(o.id, { job_link: 'sent', status: 'open' }), reload)}>Re-send</button></> : 'Closed'}</td>
            <td><Status color={COLOR[o.status]}>{LABEL[o.status]}</Status></td>
            <td>{o.bill_inr ? <TabLink to="finance">{inr(o.bill_inr)} to Finance</TabLink> : o.status === 'done' ? '—' : (
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input aria-label={`Bill for WO-${o.order_no} in rupees`} inputMode="decimal" style={{ width: 110 }} maxLength={10} value={bill[o.id] ?? ''} onChange={(e) => setBill({ ...bill, [o.id]: e.target.value.replace(/[^\d.]/g, '') })} placeholder="₹ amount" />
                <button type="button" className="ghost" disabled={act.busy} onClick={() => finish(o)}>Mark done</button>
              </span>)}</td>
          </tr>))}</tbody>
      </table>{orders.data?.length === 0 && <p className="muted">No work orders yet. Create them from Complaints or Maintenance.</p>}</div>
      <div className="row-between"><h2>Directory</h2></div>
      {open && (
        <form className="panel" onSubmit={submit} noValidate>
          <label style={{ flex: '1 1 200px' }}>Name<input maxLength={60} required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label style={{ flex: '2 1 260px' }}>Service and terms<input maxLength={80} required value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder="For example: Electrician · per visit" /></label>
          <label>AMC ends (optional)<input type="date" value={f.amc} onChange={(e) => setF({ ...f, amc: e.target.value })} /></label>
          <button type="submit" className="btn" disabled={act.busy}>Add to directory</button>
          <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button>
        </form>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '0 40px' }}>
        {vendors.data?.map((v) => (
          <div key={v.id} style={{ padding: '16px 0', borderTop: '1px solid var(--ink)' }}>
            <p style={{ margin: 0, fontFamily: "'Playfair Display', serif", fontStyle: 'italic', fontSize: 26 }}>{v.name}</p>
            <p className="muted" style={{ margin: '4px 0 0' }}>{v.service}{v.amc_ends_on ? ` · AMC ends ${fmtDate(v.amc_ends_on)}` : ''}</p>
          </div>))}
      </div>
      {vendors.data?.length === 0 && <p className="muted">No vendors yet.</p>}
    </TabLayout>
  );
}
