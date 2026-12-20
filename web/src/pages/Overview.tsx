import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession, useLoad } from '../session';
import { Wordmark } from '../portal/Brand';
import { Shelf } from './Landing';

/** Management dashboard home. Every number is a live count from the database; nothing is made up. */
export function Overview() {
  const { api, role, associationName, apartmentCode, email, signOut, mode } = useSession();
  const ov = useLoad(() => api.overview());
  const prof = useLoad(() => api.associationFull());
  const [logo, setLogo] = useState('');
  useEffect(() => { document.title = `${associationName} · Niket`; }, [associationName]);
  useEffect(() => { if (prof.data?.logo_path) api.logoLink(prof.data.logo_path).then(setLogo, () => setLogo('')); }, [api, prof.data?.logo_path]);

  const o = ov.data;
  const admin = role === 'admin';
  const pct = o ? (o.setup_completed_at ? 100 : Math.round((o.setup_step / 6) * 100)) : 0;
  const actions: { text: string; to: string }[] = [];
  if (o) {
    if (!o.setup_completed_at) actions.push({ text: `Apartment setup is ${pct}% done`, to: '/setup' });
    if (o.access_requests) actions.push({ text: `${o.access_requests} access request${o.access_requests > 1 ? 's' : ''} waiting for approval`, to: '/residents' });
    if (o.unassigned_complaints) actions.push({ text: `${o.unassigned_complaints} complaint${o.unassigned_complaints > 1 ? 's' : ''} awaiting assignment`, to: '/complaints' });
    if (o.pending_invitations) actions.push({ text: `${o.pending_invitations} invitation${o.pending_invitations > 1 ? 's' : ''} not yet accepted`, to: '/setup?step=5' });
    if (o.towers > 0 && o.flats === 0) actions.push({ text: 'No flats have been added yet', to: '/setup?step=3' });
  }
  const stats: [string, number | undefined][] = [
    ['Towers', o?.towers], ['Floors', o?.floors], ['Flats', o?.flats], ['Occupied flats', o?.occupied],
    ['Registered residents', o?.residents], ['Pending invitations', o?.pending_invitations], ['Open complaints', o?.open_complaints], ['Access requests', o?.access_requests],
  ];

  return (
    <div className="w-page p-tone-mgmt">
      <header className="w-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Wordmark color="#1C2420" roof="#2F5D46" size={24} stacked={false} /><span className="badge">Management</span></div>
        <div className="w-top-r"><span>{email}</span>{mode === 'live' && <button type="button" className="w-btn text small" onClick={signOut}>Sign out</button>}</div>
      </header>
      <div className="w-wrap" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <section className="w-card" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 20, padding: '24px 28px' }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, border: '1px solid var(--p-line)', background: 'var(--p-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flex: 'none' }}>
            {logo ? <img src={logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <span style={{ fontFamily: "'Instrument Serif', serif", fontSize: 30, color: '#2F5D46' }}>{associationName.slice(0, 1)}</span>}
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <h1 className="w-h1" style={{ fontSize: 34 }}>{associationName}</h1>
            <p className="w-hint" style={{ margin: '4px 0 0' }}>Apartment ID {apartmentCode ?? prof.data?.apartment_code ?? '—'}</p>
          </div>
          <div style={{ flex: '0 1 280px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="w-hint">Setup {pct}% complete</span>
            <div className="w-bar" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div>
            {admin && <Link className="w-btn ghost small" to="/setup">{o?.setup_completed_at ? 'Edit apartment setup' : 'Continue setup'}</Link>}
          </div>
        </section>

        {ov.error && <p className="w-err" role="alert">{ov.error}</p>}
        <section aria-label="Apartment at a glance" className="w-stats">
          {stats.map(([k, v]) => <div key={k} className="w-stat"><span>{k}</span><strong>{v ?? '—'}</strong></div>)}
        </section>

        <section className="w-card" style={{ gap: 14, padding: '24px 28px' }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Needs your attention</h2>
          {o && actions.length === 0 && <p className="muted" style={{ margin: 0 }}>Nothing is waiting. New access requests, complaints and invitations will show up here.</p>}
          {!o && !ov.error && <p aria-busy="true" style={{ margin: 0 }}>Loading…</p>}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {actions.map((a) => <li key={a.text}><Link to={a.to} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, background: 'var(--p-soft)', textDecoration: 'none' }}><span>{a.text}</span><span aria-hidden="true">→</span></Link></li>)}
          </ul>
        </section>

        <section>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>Modules</h2>
          <p className="w-hint" style={{ margin: 0 }}>Open an area of your apartment. What you see depends on your role.</p>
          <div className="shelf-page" style={{ minHeight: 0, background: 'transparent' }}><main className="shelf-main" style={{ padding: 0 }}><Shelf /></main></div>
        </section>
      </div>
    </div>
  );
}
