import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Link, NavLink } from '../../lib/nav';
import type { Api } from '../../lib/api';
import type { Access, Complaint } from '../../lib/types';
import { ROLE_LABEL } from '../../lib/roles';
import { useLoad } from '../../session';
import { clean, fmtDate, fmtTime, friendly, inr } from '../../lib/validate';
import { Wordmark } from '../Brand';

interface Ctx { api: Api; home: Access; name: string | null; contact: string; hasManagement: boolean; signOut: () => void; saveName: (n: string) => Promise<void> }

const STATUS: Record<Complaint['status'], [string, string]> = {
  unassigned: ['Received', 'blue'], assigned: ['Assigned', 'amber'], in_progress: ['In progress', 'amber'], resolved: ['Resolved', 'green'],
};
const Badge = ({ s }: { s: Complaint['status'] }) => <span className={'badge ' + STATUS[s][1]}>{STATUS[s][0]}</span>;
const Soon = () => <span className="ra-soon">Coming soon</span>;

const ICONS: Record<string, string> = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  services: 'M14 6l4 4-9 9H5v-4zM16 4l4 4',
  community: 'M4 17V7l11-4v18L4 17zm11-6h3a2 2 0 0 1 0 4h-3',
  payments: 'M3 6h18v12H3zM3 10h18M7 15h3',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  complaint: 'M4 5h16v11H9l-5 4zM12 8v4M12 14h.01',
  facility: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6',
  visitor: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-6 9a6 6 0 0 1 12 0M17 8v6M14 11h6',
  pay: 'M12 3v18M17 7H9.5a2.5 2.5 0 0 0 0 5h5a2.5 2.5 0 0 1 0 5H7',
};
const Icon = ({ k, size = 22 }: { k: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[k]} /></svg>
);

const TAB_TITLE: Record<string, string> = { '': 'Home', services: 'Services', community: 'Community', payments: 'Payments', profile: 'Profile', complaints: 'Complaints' };

/** The resident portal: phone first, five tabs along the bottom (a side menu on wide screens), only this flat's information. */
export function ResidentApp(props: Ctx) {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [pathname]);
  useEffect(() => { document.title = `${TAB_TITLE[pathname.replace(/^\/resident\/?/, '').split('/')[0]] ?? 'Home'} · ${props.home.apartment_name} · Niket`; }, [pathname, props.home.apartment_name]);
  return (
    <div className="ra p-tone-res">
      <div className="ra-in" key={pathname}>
        <Routes>
          <Route index element={<Home c={props} />} />
          <Route path="services" element={<Services />} />
          <Route path="community" element={<Community c={props} />} />
          <Route path="payments" element={<Payments c={props} />} />
          <Route path="profile" element={<Profile c={props} />} />
          <Route path="complaints" element={<MyComplaints c={props} />} />
          <Route path="complaints/new" element={<NewComplaint c={props} />} />
          <Route path="complaints/:id" element={<ComplaintDetail c={props} />} />
          <Route path="*" element={<Navigate to="/resident" replace />} />
        </Routes>
      </div>
      <nav className="ra-nav" aria-label="Resident portal">
        <div className="ra-brand">
          <Wordmark color="#2A211C" roof="#B5532F" size={26} stacked={false} />
          <strong>{props.home.apartment_name}</strong>
          <span>Flat {props.home.block}-{props.home.number}</span>
        </div>
        {([['', 'Home', 'home'], ['services', 'Services', 'services'], ['community', 'Community', 'community'], ['payments', 'Payments', 'payments'], ['profile', 'Profile', 'profile']] as const).map(([to, label, icon]) => (
          <NavLink key={label} to={'/resident' + (to ? '/' + to : '')} end={!to} className={({ isActive }) => (isActive ? 'active' : '')}><Icon k={icon} />{label}</NavLink>
        ))}
      </nav>
    </div>
  );
}

function Title({ children, back }: { children: ReactNode; back?: string }) {
  useEffect(() => { if (typeof children === 'string') document.title = `${children} · Niket`; }, [children]);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {back && <Link to={back} aria-label="Back" className="ra-icon" style={{ marginLeft: 0 }}>←</Link>}
      <h1 style={{ margin: 0, fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 400, fontSize: 30 }}>{children}</h1>
    </div>
  );
}

function useMyDues(api: Api) {
  const d = useLoad(() => api.dues());
  const due = (d.data ?? []).filter((x) => x.status === 'due');
  return { ...d, due, outstanding: due.reduce((a, x) => a + Number(x.amount_inr), 0), next: [...due].sort((a, b) => a.period.localeCompare(b.period))[0] };
}

function Home({ c }: { c: Ctx }) {
  const { api, home, name } = c;
  const dues = useMyDues(api);
  const complaints = useLoad(() => api.myComplaints());
  const notices = useLoad(() => api.notices());
  useEffect(() => { document.title = `${home.apartment_name} · Niket`; }, [home.apartment_name]);
  const initials = (name || 'You').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="ra-home">
      <header className="ra-head">
        <span className="ra-av" aria-hidden="true">{initials}</span>
        <div><h1>{name ? `Hello, ${name.split(' ')[0]}` : 'Hello'}</h1><p>{home.apartment_name} · {home.block}-{home.number}</p></div>
        <Link className="ra-icon" to="/resident/community" aria-label="Notices"><Icon k="bell" /></Link>
      </header>

      <section className="ra-card ra-pay" aria-labelledby="pay-h">
        <h2 id="pay-h">Maintenance</h2>
        {dues.error && <p role="alert">{dues.error}</p>}
        {!dues.data && !dues.error && <p aria-busy="true" className="muted">Loading…</p>}
        {dues.data && (dues.due.length === 0
          ? <><span className="ra-amt">{inr(0)}</span><span className="muted">{dues.data.length ? 'All paid. Thank you!' : 'No maintenance bills yet.'}</span></>
          : <><span className="ra-amt">{inr(dues.outstanding)}</span><span className="muted">Outstanding · next for {fmtDate(dues.next.period).replace(/^\d+ /, '')}</span></>)}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Link className="ra-light" to="/resident/payments">Payment history</Link>
          <span className="ra-soon dark">Pay online · coming soon</span>
        </div>
        <span className="muted" style={{ fontSize: 12.5 }}>Online payment is on its way. Until then, pay your treasurer as usual; it shows here once recorded.</span>
      </section>

      <section aria-label="Quick actions" className="ra-quick">
        <Link className="ra-q" to="/resident/complaints/new"><Icon k="complaint" />Raise complaint</Link>
        <div className="ra-q off" aria-disabled="true"><Icon k="facility" />Book facility<small>Coming soon</small></div>
        <div className="ra-q off" aria-disabled="true"><Icon k="visitor" />Register visitor<small>Coming soon</small></div>
        <Link className="ra-q" to="/resident/payments"><Icon k="pay" />Maintenance</Link>
      </section>

      <section className="ra-card" aria-labelledby="mc-h">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 id="mc-h">My complaints</h2><Link to="/resident/complaints" style={{ fontSize: 13 }}>See all</Link></div>
        <ComplaintRows list={complaints.data?.slice(0, 3)} error={complaints.error} />
      </section>

      <section className="ra-card" aria-labelledby="nt-h">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 id="nt-h">Notices</h2><Link to="/resident/community" style={{ fontSize: 13 }}>See all</Link></div>
        {notices.error && <p className="w-err">{notices.error}</p>}
        {notices.data?.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 14 }}>No notices yet. Announcements from your committee will appear here.</p>}
        {notices.data?.slice(0, 3).map((n) => <div key={n.id} className="ra-row"><div><strong>{n.title}</strong><span className="m">{fmtDate(n.published_at)}</span></div></div>)}
      </section>

      <section className="ra-card" aria-labelledby="cu-h">
        <h2 id="cu-h">Community updates</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Upcoming events will appear here when your apartment starts posting them.</p>
      </section>
    </div>
  );
}

function ComplaintRows({ list, error }: { list?: Complaint[]; error?: string }) {
  if (error) return <p className="w-err">{error}</p>;
  if (!list) return <p aria-busy="true" className="muted" style={{ margin: 0 }}>Loading…</p>;
  if (!list.length) return <p className="muted" style={{ margin: 0, fontSize: 14 }}>No complaints yet. Something not working? Raise one and track it here.</p>;
  return <>{list.map((x) => (
    <Link key={x.id} className="ra-row" to={`/resident/complaints/${x.id}`}>
      <div><strong>{x.issue}</strong><span className="m">#{x.ticket_no} · {x.location} · updated {fmtDate(x.resolved_at ?? x.created_at)}</span></div>
      <Badge s={x.status} />
    </Link>))}</>;
}

function Services() {
  const rows: [string, string, string | null][] = [
    ['Raise a complaint', 'complaint', '/resident/complaints/new'], ['My complaints', 'services', '/resident/complaints'],
    ['Facility bookings', 'facility', null], ['Visitor registration', 'visitor', null], ['Resident requests', 'community', null],
  ];
  return (
    <>
      <Title>Services</Title>
      <section className="ra-card">
        {rows.map(([t, i, to]) => to
          ? <Link key={t} className="ra-row" to={to}><Icon k={i} /><div><strong>{t}</strong></div><span aria-hidden="true">→</span></Link>
          : <div key={t} className="ra-row" aria-disabled="true"><span className="muted"><Icon k={i} /></span><div><strong className="muted">{t}</strong></div><Soon /></div>)}
      </section>
    </>
  );
}

function MyComplaints({ c }: { c: Ctx }) {
  const list = useLoad(() => c.api.myComplaints());
  return (
    <>
      <Title back="/resident/services">My complaints</Title>
      <Link className="w-btn" to="/resident/complaints/new">Raise a complaint</Link>
      <section className="ra-card"><ComplaintRows list={list.data ?? undefined} error={list.error} /></section>
    </>
  );
}

const PLACES = ['My flat', 'Lift', 'Parking', 'Corridor / staircase', 'Water supply', 'Electricity', 'Garden / common area', 'Other'];

function NewComplaint({ c }: { c: Ctx }) {
  const nav = useNavigate();
  const [f, setF] = useState({ issue: '', place: 'My flat', detail: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const issue = clean(f.issue, 120);
    if (issue.length < 4) { setError('Describe the problem in a few words (at least 4 characters).'); return; }
    const location = f.place === 'My flat' ? `${c.home.block}-${c.home.number}` : clean(f.place === 'Other' ? f.detail || 'Other' : f.place, 40);
    setBusy(true); setError('');
    try {
      const r = await c.api.createComplaint({ issue, location, block: c.home.block, flat_id: c.home.flat_id });
      nav(`/resident/complaints/${r.id}`, { replace: true });
    } catch (err) { setError(friendly(err)); setBusy(false); }
  }
  return (
    <>
      <Title back="/resident">Raise a complaint</Title>
      <form className="ra-card" onSubmit={submit} noValidate style={{ gap: 16 }}>
        <label className="w-lb">What's wrong?<span className="w-req" aria-hidden="true"> *</span><input className="w-in" required maxLength={120} value={f.issue} onChange={(e) => setF({ ...f, issue: e.target.value })} placeholder="e.g. Kitchen tap leaking" /></label>
        <label className="w-lb">Where?<select className="w-in" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })}>{PLACES.map((p) => <option key={p}>{p}</option>)}</select></label>
        {f.place === 'Other' && <label className="w-lb">Which place?<input className="w-in" maxLength={40} value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} /></label>}
        <p className="w-hint" style={{ margin: 0 }}>It's filed for flat {c.home.block}-{c.home.number}. Your committee is notified and you can follow every update here.</p>
        {error && <p className="w-err" role="alert">{error}</p>}
        <button type="submit" className="w-btn" disabled={busy}>{busy ? 'Sending…' : 'Submit complaint'}</button>
      </form>
    </>
  );
}

function ComplaintDetail({ c }: { c: Ctx }) {
  const { id = '' } = useParams();
  const list = useLoad(() => c.api.myComplaints());
  const events = useLoad(() => c.api.events(id), [id]);
  const x = list.data?.find((r) => r.id === id);
  return (
    <>
      <Title back="/resident/complaints">Complaint</Title>
      {list.error && <p className="w-err">{list.error}</p>}
      {list.data && !x && <section className="ra-card"><p style={{ margin: 0 }}>This complaint isn't available.</p></section>}
      {x && (
        <section className="ra-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}><div><h2 style={{ fontSize: 18 }}>{x.issue}</h2><span className="muted" style={{ fontSize: 13 }}>#{x.ticket_no} · {x.location}</span></div><Badge s={x.status} /></div>
          <dl className="w-dl"><div><dt>Raised</dt><dd>{fmtTime(x.created_at)}</dd></div>{x.resolved_at && <div><dt>Resolved</dt><dd>{fmtTime(x.resolved_at)}</dd></div>}</dl>
          <h3 style={{ margin: '6px 0 0', fontSize: 14 }}>Updates</h3>
          {events.data?.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 14 }}>No updates yet. Your committee has been notified.</p>}
          <ol className="w-tl">{events.data?.map((e) => <li key={e.id}><div>{e.body}<div className="muted" style={{ fontSize: 12.5 }}>{fmtTime(e.created_at)}</div></div></li>)}</ol>
          {x.status === 'resolved' && <p className="w-hint" style={{ margin: 0 }}>Feedback on resolved complaints is coming soon.</p>}
        </section>
      )}
    </>
  );
}

function Community({ c }: { c: Ctx }) {
  const notices = useLoad(() => c.api.notices());
  return (
    <>
      <Title>Community</Title>
      <section className="ra-card" aria-labelledby="cn-h">
        <h2 id="cn-h">Notices &amp; announcements</h2>
        {notices.error && <p className="w-err">{notices.error}</p>}
        {notices.data?.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 14 }}>No notices yet.</p>}
        {notices.data?.map((n) => <div key={n.id} className="ra-row" style={{ alignItems: 'flex-start' }}><div><strong style={{ whiteSpace: 'normal' }}>{n.title}</strong><span className="m">{fmtDate(n.published_at)}{n.audience !== 'all' ? ` · Block ${n.audience}` : ''}</span>{n.body && <p style={{ margin: '6px 0 0', fontSize: 14, whiteSpace: 'pre-line' }}>{n.body}</p>}</div></div>)}
      </section>
      <section className="ra-card">
        {['Events', 'Community calendar', 'Polls'].map((t) => <div key={t} className="ra-row"><div><strong className="muted">{t}</strong></div><Soon /></div>)}
      </section>
    </>
  );
}

function Payments({ c }: { c: Ctx }) {
  const dues = useMyDues(c.api);
  const paid = (dues.data ?? []).filter((x) => x.status === 'paid');
  return (
    <>
      <Title>Payments</Title>
      <section className="ra-card" aria-labelledby="pi-h">
        <h2 id="pi-h">Pending</h2>
        {dues.error && <p className="w-err">{dues.error}</p>}
        {dues.data && dues.due.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 14 }}>Nothing pending.</p>}
        {dues.due.map((d) => <div key={d.id} className="ra-row"><div><strong>{fmtDate(d.period).replace(/^\d+ /, '')}</strong><span className="m">Maintenance · flat {c.home.block}-{c.home.number}</span></div><strong>{inr(d.amount_inr)}</strong></div>)}
      </section>
      <section className="ra-card" aria-labelledby="pp-h">
        <h2 id="pp-h">Previous payments</h2>
        {dues.data && paid.length === 0 && <p className="muted" style={{ margin: 0, fontSize: 14 }}>No payments recorded yet.</p>}
        {paid.map((d) => <div key={d.id} className="ra-row"><div><strong>{fmtDate(d.period).replace(/^\d+ /, '')}</strong><span className="m">Paid {fmtDate(d.paid_at)} by {d.mode} · receipt #{d.receipt_no}</span></div><strong>{inr(d.amount_inr)}</strong></div>)}
      </section>
      <section className="ra-card">
        {['Pay online', 'Download receipts', 'Billing queries'].map((t) => <div key={t} className="ra-row"><div><strong className="muted">{t}</strong></div><Soon /></div>)}
      </section>
    </>
  );
}

function Profile({ c }: { c: Ctx }) {
  const [name, setName] = useState(c.name ?? '');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const changed = useMemo(() => clean(name, 80) !== (c.name ?? ''), [name, c.name]);
  async function save() {
    const n = clean(name, 80);
    if (n.length < 2) { setError('Enter your name.'); return; }
    setError(''); setMsg('');
    try { await c.saveName(n); setMsg('Saved.'); } catch (e) { setError(friendly(e)); }
  }
  return (
    <>
      <Title>Profile</Title>
      <section className="ra-card" aria-labelledby="pf-h">
        <h2 id="pf-h">Personal information</h2>
        <label className="w-lb">Your name<input className="w-in" maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <dl className="w-dl"><div><dt>Signed in with</dt><dd>{c.contact}</dd></div></dl>
        {error && <p className="w-err" role="alert">{error}</p>}{msg && <p className="w-ok" role="status">{msg}</p>}
        <div><button type="button" className="w-btn small" disabled={!changed} onClick={save}>Save</button></div>
      </section>
      <section className="ra-card" aria-labelledby="fl-h">
        <h2 id="fl-h">My flat</h2>
        <dl className="w-dl"><div><dt>Apartment</dt><dd>{c.home.apartment_name}</dd></div><div><dt>Flat</dt><dd>{c.home.block}-{c.home.number}</dd></div><div><dt>Status</dt><dd>{ROLE_LABEL[c.home.role]}</dd></div></dl>
      </section>
      <section className="ra-card">
        {['Family members', 'Vehicles', 'Documents'].map((t) => <div key={t} className="ra-row"><div><strong className="muted">{t}</strong></div><Soon /></div>)}
      </section>
      {c.hasManagement && <Link className="w-btn ghost" to="/">Open the management portal</Link>}
      <button type="button" className="w-btn ghost" onClick={c.signOut}>Sign out</button>
    </>
  );
}
