import { useMemo, useState, type FormEvent } from 'react';
import { TabLayout, TabLink, Status, Alert, GREEN, RED, AMBER } from '../components/TabLayout';
import { useSession, useLoad, useAction } from '../session';
import { isStaff, isTreasurer } from '../theme';
import { clean, inr, fmtDate, toCsv } from '../lib/validate';

export function Finance() {
  const { api, role, associationName } = useSession();
  const staff = isStaff(role), treasurer = isTreasurer(role);
  const dues = useLoad(() => api.dues());
  const flats = useLoad(() => api.flats());
  const expenses = useLoad(() => (staff ? api.expenses() : Promise.resolve([])));
  const decisions = useLoad(() => api.decisions());
  const [panel, setPanel] = useState<'' | 'pay' | 'bill' | 'expense'>('');
  const [pay, setPay] = useState({ due: '', mode: 'UPI' as 'UPI' | 'Cheque' | 'Cash' });
  const [bill, setBill] = useState({ month: new Date().toISOString().slice(0, 7), amount: '' });
  const [exp, setExp] = useState({ name: '', amount: '', decision: '' });
  const [receipt, setReceipt] = useState<string | null>(null);
  const act = useAction();

  const flat = (id: string) => { const f = flats.data?.find((x) => x.id === id); return f ? `${f.block}-${f.number}` : '—'; };
  const unpaid = (dues.data ?? []).filter((d) => d.status === 'due');
  const r = dues.data?.find((d) => d.id === receipt && d.status === 'paid');

  const csvHref = useMemo(() => {
    const rows: unknown[][] = [['Type', 'Item', 'Party', 'Period', 'Amount (INR)', 'Status']];
    for (const x of expenses.data ?? []) rows.push(['Expense', x.name, '', '', x.amount_inr, x.status]);
    for (const d of dues.data ?? []) rows.push(['Due', flat(d.flat_id), d.billed_to ?? '', d.period, d.amount_inr, d.status === 'paid' ? `Paid (${d.mode}) R-${d.receipt_no}` : 'Due']);
    return 'data:text/csv;charset=utf-8,' + encodeURIComponent(toCsv(rows));
  }, [expenses.data, dues.data, flats.data]); // eslint-disable-line react-hooks/exhaustive-deps

  function recordPayment(e: FormEvent) {
    e.preventDefault();
    if (!unpaid.some((d) => d.id === pay.due)) { act.setError('Choose a flat with an unpaid due.'); return; }
    act.run(async () => { const d = await api.markPaid(pay.due, pay.mode); setReceipt(d.id); }, () => { setPanel(''); dues.reload(); });
  }
  function generate(e: FormEvent) {
    e.preventDefault();
    const amt = Number(bill.amount);
    if (!/^\d{4}-\d{2}$/.test(bill.month) || !Number.isFinite(amt) || amt <= 0 || amt > 1_000_000) { act.setError('Choose a month and an amount per flat.'); return; }
    act.run(async () => { const n = await api.generateDues(bill.month + '-01', amt); act.setError(n ? '' : 'Every flat already has a bill for that month.'); }, () => { setPanel(''); dues.reload(); });
  }
  function addExpense(e: FormEvent) {
    e.preventDefault();
    const name = clean(exp.name, 80), amt = Number(exp.amount);
    if (!name || !Number.isFinite(amt) || amt <= 0 || amt > 10_000_000) { act.setError('Give the expense a name and an amount.'); return; }
    act.run(() => api.createExpense({ name, amount_inr: amt, decision_id: exp.decision || null }), () => { setPanel(''); setExp({ name: '', amount: '', decision: '' }); expenses.reload(); });
  }
  const toggle = (p: typeof panel) => { setPanel(panel === p ? '' : p); act.setError(''); if (p === 'pay' && unpaid[0]) setPay({ ...pay, due: unpaid[0].id }); };

  return (
    <TabLayout k="finance"
      flow={<>Uses flats from <TabLink to="residents">Residents</TabLink>, bills from <TabLink to="vendors">Vendors</TabLink>, budgets from <TabLink to="meetings">Meetings</TabLink>. Sends reports to <TabLink to="documents">Documents</TabLink>.</>}
      primary={treasurer ? <button type="button" className="btn" aria-expanded={panel === 'pay'} onClick={() => toggle('pay')}>Record payment</button> : undefined}>
      {staff && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 24 }}>
          {treasurer && <button type="button" className="ghost" aria-expanded={panel === 'bill'} onClick={() => toggle('bill')}>Bill this month</button>}
          <button type="button" className="ghost" aria-expanded={panel === 'expense'} onClick={() => toggle('expense')}>Add expense</button>
          <a className="ghost" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={csvHref} download={`niket-finance-${new Date().toISOString().slice(0, 10)}.csv`}>Export CSV for Tally</a>
        </div>
      )}
      {panel === 'pay' && (
        <form className="panel" onSubmit={recordPayment}>
          {unpaid.length ? <>
            <label>Flat<select value={pay.due} onChange={(e) => setPay({ ...pay, due: e.target.value })}>{unpaid.map((d) => <option key={d.id} value={d.id}>{flat(d.flat_id)} · {fmtDate(d.period)} · {inr(d.amount_inr)}</option>)}</select></label>
            <label>Mode<select value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value as typeof pay.mode })}><option>UPI</option><option>Cheque</option><option>Cash</option></select></label>
            <button type="submit" className="btn" disabled={act.busy}>Mark as paid</button>
          </> : <p className="ok">Every flat has paid.</p>}
          <button type="button" className="ghost" onClick={() => setPanel('')}>Cancel</button>
        </form>
      )}
      {panel === 'bill' && (
        <form className="panel" onSubmit={generate}>
          <label>Month<input type="month" required value={bill.month} onChange={(e) => setBill({ ...bill, month: e.target.value })} /></label>
          <label>Amount per flat (₹)<input inputMode="decimal" maxLength={9} required value={bill.amount} onChange={(e) => setBill({ ...bill, amount: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          <button type="submit" className="btn" disabled={act.busy}>Create bills</button>
          <button type="button" className="ghost" onClick={() => setPanel('')}>Cancel</button>
        </form>
      )}
      {panel === 'expense' && (
        <form className="panel" onSubmit={addExpense}>
          <label style={{ flex: '2 1 220px' }}>Expense<input maxLength={80} required value={exp.name} onChange={(e) => setExp({ ...exp, name: e.target.value })} /></label>
          <label>Amount (₹)<input inputMode="decimal" maxLength={10} required value={exp.amount} onChange={(e) => setExp({ ...exp, amount: e.target.value.replace(/[^\d.]/g, '') })} /></label>
          <label>Budget<select value={exp.decision} onChange={(e) => setExp({ ...exp, decision: e.target.value })}><option value="">None</option>{decisions.data?.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
          <button type="submit" className="btn" disabled={act.busy}>Add for approval</button>
          <button type="button" className="ghost" onClick={() => setPanel('')}>Cancel</button>
        </form>
      )}
      <Alert msg={act.error || dues.error || expenses.error} />

      {staff && <>
        <h2 style={{ marginBottom: 16 }}>Expenses</h2>
        <div className="scroll section"><table>
          <thead><tr><th>Expense</th><th>Budget</th><th>Amount</th><th>Approval</th></tr></thead>
          <tbody>{expenses.data?.map((x) => (
            <tr key={x.id}><td>{x.name}{x.work_order_id && <> · <TabLink to="vendors">work order</TabLink></>}</td>
              <td>{x.decision_id ? <TabLink to="meetings">{decisions.data?.find((d) => d.id === x.decision_id)?.title ?? 'Decision'}</TabLink> : '—'}</td>
              <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{inr(x.amount_inr)}</td>
              <td>{x.status === 'approved' ? <Status color={GREEN}>Approved</Status> : x.status === 'rejected' ? <Status color={RED}>Rejected</Status>
                : treasurer ? <span style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(() => api.decideExpense(x.id, 'approved'), expenses.reload)}>Approve</button>
                    <button type="button" className="ghost" disabled={act.busy} onClick={() => act.run(() => api.decideExpense(x.id, 'rejected'), expenses.reload)}>Reject</button></span>
                : <Status color={AMBER}>Waiting for treasurer</Status>}</td></tr>))}</tbody>
        </table>{expenses.data?.length === 0 && <p className="muted">No expenses yet.</p>}</div>
      </>}

      <h2 style={{ marginBottom: 16 }}>{staff ? 'Maintenance dues' : 'Your dues'}</h2>
      <div className="scroll"><table>
        <thead><tr><th>Flat</th><th>Month</th><th>Billed to</th><th>Amount</th><th>Status</th><th></th></tr></thead>
        <tbody>{dues.data?.map((d) => (
          <tr key={d.id}><td>{staff ? <TabLink to="residents">{flat(d.flat_id)}</TabLink> : flat(d.flat_id)}</td><td>{fmtDate(d.period).replace(/^1 /, '')}</td><td>{d.billed_to ?? '—'}</td>
            <td style={{ fontVariantNumeric: 'tabular-nums' }}>{inr(d.amount_inr)}</td>
            <td><Status color={d.status === 'paid' ? GREEN : RED}>{d.status === 'paid' ? 'Paid' : 'Due'}</Status></td>
            <td>{d.status === 'paid' ? <button type="button" className="link" aria-expanded={receipt === d.id} onClick={() => setReceipt(receipt === d.id ? null : d.id)}>Receipt</button>
              : treasurer ? (d.upi_link_sent_at ? <span className="muted">Payment reminder sent</span>
                : <button type="button" className="link" disabled={act.busy} onClick={() => act.run(() => api.markUpiSent(d.id), dues.reload)}>Mark reminder sent</button>) : null}</td></tr>))}</tbody>
      </table>{dues.data?.length === 0 && <p className="muted">No bills yet.</p>}</div>
      {r && (
        <div className="panel" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6, marginTop: 24 }} aria-live="polite">
          <h2>Receipt R-{r.receipt_no}</h2>
          <p style={{ margin: 0 }}>{flat(r.flat_id)} · {r.billed_to ?? ''} · {inr(r.amount_inr)} · paid by {r.mode} on {fmtDate(r.paid_at)}</p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Maintenance dues, {fmtDate(r.period).replace(/^1 /, '')} · {associationName}</p>
          <button type="button" className="ghost" onClick={() => window.print()}>Print</button>
        </div>
      )}
    </TabLayout>
  );
}
