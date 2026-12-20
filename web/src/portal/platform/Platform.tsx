import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '../../lib/nav';
import {
  appDocumentLink, appDocuments, appHistory, applicationDuplicates, approveApplication, getApplication, inviteLink,
  platformApplications, provisioningStatus, reissueAdminInvitation, reviewApplication,
} from '../../lib/api';
import type { AppDocument, AppHistory, AppStatus, Application, Duplicate, PlatformRow, Provisioning } from '../../lib/types';
import { fmtDate, fmtTime, friendly } from '../../lib/validate';
import { Wordmark } from '../Brand';
import { AppBadge, InvBadge, appStatusLabel, copy } from '../ui';

const FILTERS: (AppStatus | '')[] = ['', 'submitted', 'under_review', 'more_info', 'active', 'rejected', 'withdrawn'];

function Shell({ children, signOut }: { children: React.ReactNode; signOut: () => void }) {
  return (
    <div className="w-page p-tone-mgmt">
      <header className="w-top">
        <Link to="/platform" aria-label="Niket platform: applications" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
          <Wordmark color="#1C2420" roof="#2F5D46" size={24} stacked={false} />
          <span className="badge">Platform team</span>
        </Link>
        <div className="w-top-r"><button type="button" className="w-btn text small" onClick={signOut}>Sign out</button></div>
      </header>
      <div className="w-wrap">{children}</div>
    </div>
  );
}

/** #/platform: Niket's queue of apartment registration applications. */
export function PlatformList({ signOut }: { signOut: () => void }) {
  const [status, setStatus] = useState<AppStatus | ''>('submitted');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<PlatformRow[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { document.title = 'Applications · Niket platform'; }, []);
  useEffect(() => {
    const t = setTimeout(() => { setRows(null); platformApplications(status || null, search.trim()).then(setRows, (e) => setError(friendly(e))); }, 250);
    return () => clearTimeout(t);
  }, [status, search]);

  return (
    <Shell signOut={signOut}>
      <div className="w-card">
        <div className="w-head">
          <h1 className="w-h1">Apartment applications</h1>
          <p className="w-lead">Review registrations, check documents and possible duplicates, and create workspaces for approved apartments.</p>
        </div>
        <div className="w-2" style={{ maxWidth: 720 }}>
          <label className="w-lb">Search<input className="w-in" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Reference, apartment, city, PIN or applicant" /></label>
          <label className="w-lb">Status<select className="w-in" value={status} onChange={(e) => setStatus(e.target.value as AppStatus | '')}>
            {FILTERS.map((f) => <option key={f} value={f}>{f ? appStatusLabel(f as AppStatus) : 'All (except drafts)'}</option>)}
          </select></label>
        </div>
        {error && <p className="w-err" role="alert">{error}</p>}
        {rows === null && !error && <p aria-busy="true">Loading…</p>}
        {rows?.length === 0 && <div className="w-soft">No applications match.</div>}
        {rows && rows.length > 0 && (
          <div className="w-scroll"><table className="w-table">
            <thead><tr><th>Reference</th><th>Apartment</th><th>City · PIN</th><th>Applicant</th><th>Submitted</th><th>Status</th><th>Checks</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td><Link to={`/platform/${r.id}`}>{r.ref}</Link></td>
                <td>{r.apartment_name}</td><td>{r.city} · {r.pin}</td><td>{r.applicant_name}</td><td>{fmtDate(r.submitted_at)}</td>
                <td><AppBadge s={r.status} /></td>
                <td>{r.possible_duplicates > 0 ? <span className="badge amber">{r.possible_duplicates} possible duplicate{r.possible_duplicates > 1 ? 's' : ''}</span> : <span className="muted">—</span>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </div>
    </Shell>
  );
}

/** #/platform/:id: one application, its documents, history and the decision. */
export function PlatformDetail({ signOut }: { signOut: () => void }) {
  const { id = '' } = useParams();
  const [app, setApp] = useState<Application | null>(null);
  const [docs, setDocs] = useState<AppDocument[]>([]);
  const [hist, setHist] = useState<AppHistory[]>([]);
  const [dups, setDups] = useState<Duplicate[]>([]);
  const [prov, setProv] = useState<Provisioning | null>(null);
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, d, h, x] = await Promise.all([getApplication(id), appDocuments(id), appHistory(id), applicationDuplicates(id)]);
      setApp(a); setDocs(d); setHist(h); setDups(x);
      setProv(a.association_id ? await provisioningStatus(id) : null);
    } catch (e) { setError(friendly(e)); }
  }, [id]);
  useEffect(() => { document.title = 'Application · Niket platform'; load(); }, [load]);

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true); setError(''); setOk('');
    try { await fn(); setOk(done); setNote(''); await load(); } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  }
  const approve = () => window.confirm('Approve this apartment and create its workspace? Its representative will be invited as primary administrator.') && act(async () => {
    const r = await approveApplication(id);
    if (r?.invite_token) setLink(inviteLink(r.invite_token));
  }, 'Approved. The workspace is ready and the administrator invitation has been created.');
  const reissue = () => act(async () => setLink(inviteLink(await reissueAdminInvitation(id))), 'A new administrator invitation was created. The old link no longer works.');
  const openDoc = async (d: AppDocument) => { try { window.open(await appDocumentLink(d.storage_path), '_blank', 'noopener'); } catch (e) { setError(friendly(e)); } };

  if (!app) return <Shell signOut={signOut}><div className="w-card">{error ? <p className="w-err" role="alert">{error}</p> : <p aria-busy="true">Loading…</p>}</div></Shell>;
  const d = app.data;
  const s = app.status;
  const towers = d.structure?.towers ?? [];

  return (
    <Shell signOut={signOut}>
      <p style={{ margin: '0 0 16px' }}><Link to="/platform">← All applications</Link></p>
      <div className="w-grid">
        <main className="w-main">
          <div className="w-card">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div className="w-head"><p className="w-step" style={{ margin: 0 }}>{app.ref} · submitted {fmtDate(app.submitted_at)}</p><h1 className="w-h1">{d.apartment?.display_name}</h1></div>
              <AppBadge s={s} />
            </div>
            {dups.length > 0 && (
              <div className="w-banner warn"><strong>Possible duplicates</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{dups.map((x, i) => <li key={i}>{x.id ? <Link to={`/platform/${x.id}`}>{x.ref ?? 'Draft'}</Link> : x.ref} · {x.name} · {x.status.replace('_', ' ')} — {x.reason}</li>)}</ul>
              </div>
            )}
            <Section title="Representative" rows={[['Full name', d.rep?.full_name], ['Mobile', d.rep?.mobile], ['Email', d.rep?.email], ['Designation', d.rep?.designation], ['Alternative contact', d.rep?.alt_contact]]} />
            <Section title="Apartment" rows={[['Display name', d.apartment?.display_name], ['Legal name', d.apartment?.legal_name], ['Type', d.apartment?.type], ['Address', d.apartment?.address],
              ['City', d.apartment?.city], ['District', d.apartment?.district], ['State', d.apartment?.state], ['PIN code', d.apartment?.pin], ['Map', d.apartment?.map_link],
              ['Official email', d.apartment?.official_email], ['Contact number', d.apartment?.official_phone]]} />
            <Section title="Association" rows={[['Type', d.association?.type], ['Registration number', d.association?.reg_no], ['Registration date', d.association?.reg_date],
              ['Registered address', d.association?.same_address === false ? d.association?.registered_address : 'Same as apartment'], ['Designation', d.association?.designation]]} />
            <section className="w-sec">
              <h2>Documents</h2>
              {docs.length === 0 ? <p className="muted" style={{ margin: 0 }}>No documents uploaded.</p> : docs.map((x) => (
                <div key={x.id} className="w-file"><span>{x.kind.replace(/_/g, ' ')} · {x.name} · {(x.size_bytes / 1048576).toFixed(1)} MB</span>
                  <button type="button" className="w-btn text small" onClick={() => openDoc(x)}>Open</button></div>
              ))}
              <p className="w-hint" style={{ margin: 0 }}>Links open for 60 seconds. Files are private to Niket's reviewers and the applicant.</p>
            </section>
            <Section title="Structure" rows={[
              ['Towers', towers.map((t) => `${t.name}: ${t.floors} floors, ${t.residential} homes${+t.commercial ? `, ${t.commercial} commercial` : ''}`).join('; ')],
              ['Occupied / vacant', `${d.structure?.occupied || '—'} / ${d.structure?.vacant || '—'}`],
              ['Facilities', Object.values(d.structure?.facilities ?? {}).flat().filter((f) => f !== 'None').join(', ') + (d.structure?.other_facilities ? `, ${d.structure.other_facilities}` : '')],
            ]} />
          </div>
        </main>

        <aside className="w-side" style={{ maxWidth: 360, flexBasis: 320 }}>
          <div className="w-box" style={{ gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Decision</h2>
            {error && <p className="w-err" role="alert">{error}</p>}
            {ok && <p className="w-ok" role="status">{ok}</p>}
            {s === 'submitted' && <button type="button" className="w-btn ghost" disabled={busy} onClick={() => act(() => reviewApplication(id, 'start_review'), 'Marked as under review.')}>Start review</button>}
            {(s === 'submitted' || s === 'under_review' || s === 'more_info') && (
              <>
                <label className="w-lb">Message to the applicant<textarea className="w-in" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What's needed, or why it's rejected" /></label>
                {s !== 'more_info' && <button type="button" className="w-btn ghost" disabled={busy || !note.trim()} onClick={() => act(() => reviewApplication(id, 'request_info', note), 'Sent back to the applicant for more information.')}>Request more information</button>}
                <button type="button" className="w-btn danger" disabled={busy || !note.trim()} onClick={() => act(() => reviewApplication(id, 'reject', note), 'Application rejected.')}>Reject with reason</button>
              </>
            )}
            {(s === 'submitted' || s === 'under_review') && <button type="button" className="w-btn" disabled={busy} onClick={approve}>Approve and create workspace</button>}
            {s === 'more_info' && <p className="w-hint" style={{ margin: 0 }}>Waiting for the applicant to update and resend.</p>}
            {(s === 'rejected' || s === 'withdrawn') && <p className="w-hint" style={{ margin: 0 }}>This application is closed.</p>}
          </div>

          {prov && (
            <div className="w-box" style={{ gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Workspace provisioning</h2>
              <dl className="w-dl" style={{ gridTemplateColumns: '1fr' }}>
                <div><dt>Apartment ID</dt><dd>{prov.apartment_code}</dd></div>
                <div><dt>Administrator</dt><dd>{prov.admin_active ? <span className="badge green">Account active</span> : <InvBadge s={prov.admin_invitation ?? 'sent'} />}</dd></div>
              </dl>
              {link && (
                <div className="w-banner good" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span>Send this one-time link to {d.rep?.full_name} ({d.rep?.mobile}, {d.rep?.email}). It is shown only once.</span>
                  <code style={{ wordBreak: 'break-all', fontSize: 12.5 }}>{link}</code>
                  <button type="button" className="w-btn small" onClick={() => copy(link)}>Copy link</button>
                </div>
              )}
              {!prov.admin_active && <button type="button" className="w-btn ghost small" disabled={busy} onClick={reissue}>Create a new administrator link</button>}
            </div>
          )}

          <div className="w-box" style={{ gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Status history</h2>
            <ol className="w-tl">{hist.map((h) => <li key={h.id}><div><strong>{appStatusLabel(h.to_status)}</strong> · <span className="muted">{fmtTime(h.at)}</span>{h.comment && <div className="muted">{h.comment}</div>}</div></li>)}</ol>
          </div>
        </aside>
      </div>
    </Shell>
  );
}

function Section({ title, rows }: { title: string; rows: [string, string | undefined][] }) {
  return (
    <section className="w-sec">
      <h2>{title}</h2>
      <dl className="w-dl">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v ? '' : 'empty'}>{v || 'Not given'}</dd></div>)}</dl>
    </section>
  );
}

/** Shown to signed-in people who aren't on Niket's platform team. */
export function NotPlatform({ signOut }: { signOut: () => void }) {
  return (
    <div className="p-center p-tone-mgmt"><main className="p-card">
      <Wordmark color="#1C2420" roof="#2F5D46" size={30} />
      <h1>Niket platform team only</h1>
      <p>This area is for Niket staff who review apartment registrations. Your account doesn't have that access.</p>
      <Link className="p-secondary" to="/">Go back</Link>
      <button type="button" className="p-secondary" onClick={signOut}>Sign out</button>
    </main></div>
  );
}
