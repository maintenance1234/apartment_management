import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession, useLoad } from '../session';
import { TABS, ICON, canOpen } from '../theme';
import { fmtTime, inr } from '../lib/validate';
import type { Complaint } from '../lib/types';

const STATUS: [Complaint['status'], string, string][] = [['unassigned', 'Awaiting assignment', '#B7791F'], ['assigned', 'Assigned', '#2D5BA8'], ['in_progress', 'In progress', '#6B4FA0'], ['resolved', 'Resolved', '#2F7A45']];
const TABLE: Record<string, string> = { complaints: 'complaint', complaint_events: 'complaint update', memberships: 'membership', flats: 'flat', blocks: 'block', floors: 'floor', invitations: 'invitation',
  notices: 'notice', dues: 'maintenance bill', expenses: 'expense', vendors: 'vendor', work_orders: 'work order', meetings: 'meeting', documents: 'document', associations: 'apartment details', maintenance_tasks: 'maintenance schedule' };
const VERB: Record<string, string> = { insert: 'Added', update: 'Updated', delete: 'Removed' };

/** Management dashboard home. Every number is a live count from the database; nothing is made up. */
export function Overview() {
  const { api, role, associationName, apartmentCode, name } = useSession();
  const ov = useLoad(() => api.overview());
  const prof = useLoad(() => api.associationFull());
  const complaints = useLoad(() => api.complaints());
  const dues = useLoad(() => (role === 'facility' ? Promise.resolve([]) : api.dues()));
  const audit = useLoad(() => (role === 'admin' ? api.audit() : Promise.resolve([])));
  const people = useLoad(() => (role === 'facility' ? Promise.resolve([]) : api.directory()));
  const [logo, setLogo] = useState('');
  useEffect(() => { document.title = `${associationName} · Niket`; }, [associationName]);
  useEffect(() => { if (prof.data?.logo_path) api.logoLink(prof.data.logo_path).then(setLogo, () => setLogo('')); }, [api, prof.data?.logo_path]);

  const o = ov.data;
  const admin = role === 'admin';
  const pct = o ? (o.setup_completed_at ? 100 : Math.round((o.setup_step / 6) * 100)) : 0;
  const actions: { text: string; to: string }[] = [];
  if (o) {
    if (!o.setup_completed_at && admin) actions.push({ text: `Finish apartment setup (${pct}% done)`, to: '/setup' });
    if (o.access_requests && canOpen('residents', role)) actions.push({ text: `Approve or decline ${o.access_requests} access request${o.access_requests > 1 ? 's' : ''}`, to: '/residents' });
    if (o.unassigned_complaints) actions.push({ text: `Assign ${o.unassigned_complaints} new complaint${o.unassigned_complaints > 1 ? 's' : ''}`, to: '/complaints' });
    if (o.pending_invitations && admin) actions.push({ text: `${o.pending_invitations} invitation${o.pending_invitations > 1 ? 's' : ''} not accepted yet`, to: '/setup?step=5' });
    if (o.towers > 0 && o.flats === 0 && admin) actions.push({ text: 'Add flats to your towers', to: '/setup?step=3' });
  }
  const month = new Date().toISOString().slice(0, 7);
  const thisMonth = (dues.data ?? []).filter((d) => d.period.startsWith(month));
  const billed = thisMonth.reduce((a, d) => a + Number(d.amount_inr), 0);
  const collected = thisMonth.filter((d) => d.status === 'paid').reduce((a, d) => a + Number(d.amount_inr), 0);
  const byStatus = STATUS.map(([k, label, color]) => ({ label, color, n: (complaints.data ?? []).filter((c) => c.status === k).length }));
  const maxStatus = Math.max(1, ...byStatus.map((b) => b.n));
  const who = (id: string | null) => people.data?.find((p) => p.user_id === id)?.full_name ?? (id ? 'A member' : 'System');
  const hour = new Date().getHours();

  return (
    <div className="ov">
      <section className="ov-hero">
        <div className="ov-logo">{logo ? <img src={logo} alt="" /> : <span>{associationName.slice(0, 1)}</span>}</div>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <p className="ov-hello">{hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}{name ? `, ${name.split(' ')[0]}` : ''}</p>
          <h1>{associationName}</h1>
          <p className="w-hint" style={{ margin: '4px 0 0' }}>Apartment ID {apartmentCode ?? prof.data?.apartment_code ?? '—'}</p>
        </div>
        {admin && (
          <div className="ov-setup">
            <span className="w-hint">Setup {pct}% complete</span>
            <div className="w-bar" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div>
            <Link className="ghost" to="/setup">{o?.setup_completed_at ? 'Edit apartment setup' : 'Continue setup'}</Link>
          </div>
        )}
      </section>

      {ov.error && <p className="w-err" role="alert">{ov.error}</p>}
      <section aria-label="Apartment at a glance" className="ov-stats">
        {([['Towers', o?.towers], ['Flats', o?.flats], ['Occupied', o?.occupied], ['Residents', o?.residents], ['Open complaints', o?.open_complaints], ['Pending invitations', o?.pending_invitations]] as [string, number | undefined][])
          .map(([k, v]) => <div key={k} className="ov-stat"><strong>{v ?? '—'}</strong><span>{k}</span></div>)}
      </section>

      <div className="ov-grid">
        <section className="ov-card" aria-labelledby="att-h">
          <h2 id="att-h">Needs your attention</h2>
          {o && actions.length === 0 && <p className="muted" style={{ margin: 0 }}>You're all caught up. New requests, complaints and invitations will show here.</p>}
          <ul className="ov-actions">{actions.map((a) => <li key={a.text}><Link to={a.to}><span>{a.text}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></Link></li>)}</ul>
        </section>

        <section className="ov-card" aria-labelledby="cs-h">
          <h2 id="cs-h">Complaints</h2>
          {complaints.data?.length === 0 ? <p className="muted" style={{ margin: 0 }}>No complaints yet.</p> : (
            <ul className="ov-bars">{byStatus.map((b) => (
              <li key={b.label}><span>{b.label}</span><span className="ov-bar"><i style={{ width: `${(b.n / maxStatus) * 100}%`, background: b.color }} /></span><strong>{b.n}</strong></li>
            ))}</ul>
          )}
          <Link className="link" to="/complaints">Open complaints</Link>
        </section>

        {role !== 'facility' && (
          <section className="ov-card" aria-labelledby="col-h">
            <h2 id="col-h">Collection this month</h2>
            {thisMonth.length === 0 ? <p className="muted" style={{ margin: 0 }}>No maintenance bills for this month yet.</p> : (
              <>
                <p className="ov-money"><strong>{inr(collected)}</strong> of {inr(billed)}</p>
                <span className="ov-bar big"><i style={{ width: `${billed ? (collected / billed) * 100 : 0}%` }} /></span>
                <p className="w-hint" style={{ margin: 0 }}>{thisMonth.filter((d) => d.status === 'due').length} flats still to pay, {inr(billed - collected)} outstanding</p>
              </>
            )}
            {canOpen('finance', role) && <Link className="link" to="/finance">Open finance</Link>}
          </section>
        )}

        {admin && (
          <section className="ov-card" aria-labelledby="ra-h">
            <h2 id="ra-h">Recent activity</h2>
            {audit.data?.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing recorded yet.</p>}
            <ol className="ov-feed">{audit.data?.slice(0, 6).map((x) => <li key={x.id}><span>{VERB[x.action] ?? x.action} {TABLE[x.table_name] ?? x.table_name.replace(/_/g, ' ')}</span><small>{who(x.actor)}, {fmtTime(x.at)}</small></li>)}</ol>
            <Link className="link" to="/settings">See the full record</Link>
          </section>
        )}
      </div>

      <section aria-labelledby="mod-h">
        <h2 id="mod-h" className="ov-h2">Modules</h2>
        <div className="ov-modules">
          {TABS.filter((t) => canOpen(t.key, role)).map((t) => (
            <Link key={t.key} to={'/' + t.key} className="ov-module">
              <span className="tab-icon" aria-hidden="true"><svg viewBox="0 0 100 100" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">{ICON[t.key].map((d) => <path key={d} d={d} />)}</svg></span>
              <span><strong>{t.name}</strong><small>{t.subtitle}</small></span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
