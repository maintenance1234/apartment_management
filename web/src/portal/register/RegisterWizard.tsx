import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Link } from '../../lib/nav';
import {
  appDocuments, appDocumentLink, appHistory, getApplication, removeAppDocument, resubmitApplication, saveApplication,
  submitApplication, uploadAppDocument, withdrawApplication,
} from '../../lib/api';
import type { AppData, AppDocument, AppHistory, Application, Tower } from '../../lib/types';
import { channel } from '../../lib/auth';
import { checkUpload, clean, fmtDate, fmtTime, friendly, isEmail, normalizePhone } from '../../lib/validate';
import { Wordmark, contactWord } from '../Brand';
import { AppBadge, Area, ChipGroups, FACILITY_GROUPS, Pick, Req, STATES, Steps, Text, Tick, appStatusLabel } from '../ui';

const STEPS = [
  { title: 'Representative details', required: true },
  { title: 'Apartment details', required: true },
  { title: 'Association details', required: true },
  { title: 'Apartment structure', required: true },
  { title: 'Review & submit', required: true },
];
const DESIGNATIONS = ['President', 'Secretary', 'Treasurer', 'Committee member', 'Authorised representative', 'Other'];
const APT_TYPES = ['Apartment complex', 'Gated community', 'Standalone building', 'Villa community', 'Mixed-use'];
const ASSOC_TYPES = ["Apartment owners' association", 'Registered society', 'Cooperative housing society', "Residents' welfare association (RWA)", 'Trust', 'Not registered yet'];
const DOC_KINDS: { kind: AppDocument['kind']; title: string; help: string; required: boolean }[] = [
  { kind: 'authorisation', title: 'Authorisation document', help: 'Committee resolution or signed letter authorising you to register the apartment.', required: true },
  { kind: 'registration_certificate', title: 'Registration certificate or alternative evidence', help: "Your association's registration certificate. Not registered? Upload minutes of a general body meeting or a signed list of members.", required: true },
  { kind: 'association_document', title: 'Other association documents', help: 'Bylaws, latest AGM minutes or the committee list. Optional.', required: false },
];

type Errors = Record<string, string>;
const blankTower = (n: number): Tower => ({ name: `Tower ${n}`, floors: '', residential: '', commercial: '' });
const num = (v: string) => v.replace(/\D/g, '').slice(0, 5);

/** Client-side checks for one step, so people see what's missing before saving. The server checks again on submit. */
function check(step: number, d: AppData, docs: AppDocument[]): Errors {
  const e: Errors = {};
  const need = (k: string, v: string | undefined, msg: string) => { if (!clean(v, 400)) e[k] = msg; };
  if (step === 1) {
    need('rep.full_name', d.rep?.full_name, 'Enter your full name.');
    if (!normalizePhone(d.rep?.mobile ?? '')) e['rep.mobile'] = 'Enter a valid 10-digit mobile number.';
    if (!isEmail(clean(d.rep?.email, 254))) e['rep.email'] = 'Enter a valid email address.';
    need('rep.designation', d.rep?.designation, 'Choose your designation.');
  } else if (step === 2) {
    need('apartment.display_name', d.apartment?.display_name, 'Enter the apartment name.');
    need('apartment.type', d.apartment?.type, 'Choose the apartment type.');
    need('apartment.address', d.apartment?.address, 'Enter the complete address.');
    need('apartment.city', d.apartment?.city, 'Enter the city.');
    need('apartment.district', d.apartment?.district, 'Enter the district.');
    need('apartment.state', d.apartment?.state, 'Choose the state.');
    if (!/^[1-9]\d{5}$/.test(d.apartment?.pin ?? '')) e['apartment.pin'] = 'Enter a 6-digit PIN code.';
    if (d.apartment?.official_email && !isEmail(clean(d.apartment.official_email, 254))) e['apartment.official_email'] = 'Enter a valid email address.';
  } else if (step === 3) {
    need('association.type', d.association?.type, 'Choose the association type.');
    need('association.designation', d.association?.designation, "Choose the representative's designation.");
    if (d.association?.same_address === false) need('association.registered_address', d.association?.registered_address, 'Enter the registered address.');
    for (const k of DOC_KINDS) if (k.required && !docs.some((x) => x.kind === k.kind)) e['doc.' + k.kind] = `Upload the ${k.title.toLowerCase()}.`;
  } else if (step === 4) {
    const t = d.structure?.towers ?? [];
    if (t.length === 0) e['towers'] = 'Add at least one tower or block.';
    t.forEach((x, i) => {
      if (!clean(x.name, 40)) e[`tower.${i}.name`] = 'Name this tower.';
      if (!(+x.floors > 0)) e[`tower.${i}.floors`] = 'Enter the number of floors.';
      if (!(+x.residential >= 0) || x.residential === '') e[`tower.${i}.residential`] = 'Enter the number of homes.';
    });
  } else if (step === 5) {
    const dc = d.declarations ?? {};
    if (!(dc.authorised && dc.true_info && dc.verification && dc.terms)) e['decl'] = 'Tick all four declarations to submit.';
  }
  return e;
}

export function RegisterWizard({ authEmail, authPhone, signOut }: { authEmail: string; authPhone: string; signOut: () => void }) {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const [app, setApp] = useState<Application | null>(null);
  const [d, setD] = useState<AppData>({});
  const [step, setStep] = useState(1);
  const [furthest, setFurthest] = useState(1);
  const [docs, setDocs] = useState<AppDocument[]>([]);
  const [history, setHistory] = useState<AppHistory[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, ds, h] = await Promise.all([getApplication(id), appDocuments(id), appHistory(id)]);
      const data: AppData = { ...a.data };
      // a new draft starts with the verified contact filled in
      if (!data.rep?.email && channel === 'email' && authEmail) data.rep = { ...data.rep, email: authEmail };
      if (!data.rep?.mobile && authPhone) data.rep = { ...data.rep, mobile: authPhone.replace(/^\+?91/, '') };
      if (!data.structure?.towers?.length) data.structure = { ...data.structure, towers: [blankTower(1)] };
      setApp(a); setD(data); setDocs(ds); setHistory(h);
      setStep(a.status === 'draft' || a.status === 'more_info' ? a.step : 5); setFurthest(a.step);
    } catch (e) { setError(friendly(e)); }
  }, [id, authEmail, authPhone]);
  useEffect(() => { document.title = 'Apartment registration · Niket'; load(); }, [load]);

  const editable = app?.status === 'draft' || app?.status === 'more_info';
  const set = <K extends keyof AppData>(k: K, patch: Partial<NonNullable<AppData[K]>>) => setD((x) => ({ ...x, [k]: { ...(x[k] as object), ...patch } }));
  const err = (k: string) => errors[k];
  const ai = (k: string) => ({ 'aria-invalid': !!errors[k] || undefined });

  async function save(next: number, showSaved = false) {
    if (!app) return false;
    if (!editable) { setStep(next); return true; }
    setBusy(true); setError(''); setMsg('');
    try {
      const a = await saveApplication(app.id, d, Math.max(furthest, next));
      setApp(a); setFurthest(a.step);
      if (showSaved) setMsg('Draft saved. You can close this page and continue later.');
      return true;
    } catch (e) { setError(friendly(e)); return false; } finally { setBusy(false); }
  }
  async function next() {
    const e = check(step, d, docs);
    setErrors(e);
    if (Object.keys(e).length) { setError('Some details are missing. They are marked below.'); return; }
    if (await save(step + 1)) { setStep(step + 1); window.scrollTo({ top: 0 }); }
  }
  async function goTo(n: number) {
    if (n > furthest && editable) return; // finish the earlier steps first
    setErrors({});
    if (await save(n)) { setStep(n); window.scrollTo({ top: 0 }); }
  }
  async function submit() {
    if (!app) return;
    let all: Errors = {};
    for (let s = 1; s <= 5; s++) all = { ...all, ...check(s, d, docs) };
    setErrors(all);
    if (Object.keys(all).length) { setError('Some details are missing. Go back to the steps marked in the list.'); return; }
    if (!(await save(5))) return;
    setBusy(true); setError('');
    try {
      if (app.status === 'more_info') await resubmitApplication(app.id); else await submitApplication(app.id);
      await load();
      setMsg('Application submitted. Niket will review it and update its status here.');
    } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  }
  async function withdraw() {
    if (!app || !window.confirm('Withdraw this application? You can start a new one later.')) return;
    setBusy(true);
    try { await withdrawApplication(app.id); await load(); } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  }

  async function upload(kind: AppDocument['kind'], file: File | undefined) {
    if (!file || !app) return;
    setError('');
    const c = await checkUpload(file);
    if (!c.ok) { setError(c.error); return; }
    setBusy(true);
    try { await uploadAppDocument(app.id, file, c.ext, kind); setDocs(await appDocuments(app.id)); setErrors((x) => { const y = { ...x }; delete y['doc.' + kind]; return y; }); }
    catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  }
  async function removeDoc(doc: AppDocument) {
    setBusy(true);
    try { await removeAppDocument(doc); setDocs(await appDocuments(doc.application_id)); } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  }
  async function openDoc(doc: AppDocument) {
    try { window.open(await appDocumentLink(doc.storage_path), '_blank', 'noopener'); } catch (e) { setError(friendly(e)); }
  }

  if (!app) {
    return <div className="p-center p-tone-res"><main className="p-card">{error ? <><p className="w-err" role="alert">{error}</p><Link className="p-secondary" to="/register">Back to your applications</Link></> : <p aria-busy="true">Loading your application…</p>}</main></div>;
  }

  const towers = d.structure?.towers ?? [];
  const setTowers = (t: Tower[]) => set('structure', { towers: t });
  const totals = towers.reduce((a, t) => ({ floors: a.floors + (+t.floors || 0), res: a.res + (+t.residential || 0), com: a.com + (+t.commercial || 0) }), { floors: 0, res: 0, com: 0 });
  const occ = +(d.structure?.occupied || 0), vac = +(d.structure?.vacant || 0);
  const mobileVerified = channel === 'sms' && !!authPhone && normalizePhone(d.rep?.mobile ?? '') === normalizePhone(authPhone);

  return (
    <div className="w-page p-tone-res">
      <header className="w-top">
        <Link to="/register" aria-label="Your applications"><Wordmark color="#2A211C" roof="#B5532F" size={24} stacked={false} /></Link>
        <div className="w-top-r">
          {editable && <span>{busy ? 'Saving…' : `Saved ${fmtTime(app.updated_at)}`}</span>}
          <Link to="/register">Your applications</Link>
          <button type="button" className="w-btn text small" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <div className="w-wrap">
        <div className="w-grid">
          <aside className="w-side">
            <p className="w-eyebrow">Register your apartment</p>
            <Steps label="Registration steps" steps={STEPS} current={step} furthest={editable ? furthest : 6} onPick={goTo} />
            <p className="w-hint" style={{ margin: '-8px 0 0 14px' }}><span className="w-req">*</span> Required step</p>
            <div className="w-tip"><strong style={{ display: 'block', marginBottom: 4 }}>How it works</strong>
              Niket checks every application before creating an apartment's workspace. Use the details on your association's official records.</div>
          </aside>

          <main className="w-main">
            <div className="w-card">
              {!editable && <StatusPanel app={app} history={history} onWithdraw={withdraw} busy={busy} />}
              {app.status === 'more_info' && <div className="w-banner warn" role="status"><strong>Niket needs more information:</strong> {app.admin_comment}</div>}
              {msg && <p className="w-ok" role="status">{msg}</p>}
              {error && <p className="w-err" role="alert">{error}</p>}

              {step === 1 && (
                <>
                  <Head n={1} title="Your details" lead="You are applying on behalf of your apartment association." />
                  <section className="w-sec">
                    <div className="w-2">
                      <Field e={err('rep.full_name')}><Text label="Full name" required disabled={!editable} autoComplete="name" maxLength={80} value={d.rep?.full_name ?? ''} onChange={(e) => set('rep', { full_name: e.target.value })} {...ai('rep.full_name')} /></Field>
                      <Field e={err('rep.mobile')}><Text label="Mobile number" required disabled={!editable} inputMode="numeric" autoComplete="tel-national" maxLength={14} placeholder="98765 43210" value={d.rep?.mobile ?? ''} onChange={(e) => set('rep', { mobile: e.target.value })} {...ai('rep.mobile')}
                        hint={mobileVerified ? 'verified' : undefined} /></Field>
                      <Field e={err('rep.email')}><Text label="Email address" required disabled={!editable} type="email" autoComplete="email" maxLength={254} value={d.rep?.email ?? ''} onChange={(e) => set('rep', { email: e.target.value })} {...ai('rep.email')} /></Field>
                      <Field e={err('rep.designation')}><Pick label="Designation" required disabled={!editable} placeholder="Select designation" options={DESIGNATIONS} value={d.rep?.designation ?? ''} onChange={(e) => set('rep', { designation: e.target.value })} {...ai('rep.designation')} /></Field>
                      <Text label="Alternative contact" hint="optional" disabled={!editable} maxLength={80} placeholder="Another phone number or email" value={d.rep?.alt_contact ?? ''} onChange={(e) => set('rep', { alt_contact: e.target.value })} />
                    </div>
                    <div className="w-banner info">
                      {mobileVerified ? <><Tick /> Your mobile number is verified by the OTP you signed in with.</>
                        : channel === 'sms' ? 'Use the mobile number you signed in with, so it counts as verified.'
                        : `You signed in with a verified ${contactWord}. Mobile numbers are verified by OTP once SMS sign-in is switched on for Niket.`}
                    </div>
                  </section>
                </>
              )}

              {step === 2 && (
                <>
                  <Head n={2} title="Tell us about your apartment" lead="This becomes your apartment's profile inside Niket." />
                  <section className="w-sec">
                    <h2>Basics</h2>
                    <div className="w-2">
                      <Field e={err('apartment.display_name')}><Text label="Apartment display name" required disabled={!editable} maxLength={120} placeholder="e.g. Green Meadows" value={d.apartment?.display_name ?? ''} onChange={(e) => set('apartment', { display_name: e.target.value })} {...ai('apartment.display_name')} /></Field>
                      <Text label="Legal organisation name" hint="if different" disabled={!editable} maxLength={160} value={d.apartment?.legal_name ?? ''} onChange={(e) => set('apartment', { legal_name: e.target.value })} />
                      <Field e={err('apartment.type')}><Pick label="Apartment type" required disabled={!editable} placeholder="Select type" options={APT_TYPES} value={d.apartment?.type ?? ''} onChange={(e) => set('apartment', { type: e.target.value })} {...ai('apartment.type')} /></Field>
                    </div>
                  </section>
                  <section className="w-sec">
                    <h2>Address</h2>
                    <Field e={err('apartment.address')}><Area label="Complete address" required disabled={!editable} maxLength={300} placeholder="Building, street, area, landmark" value={d.apartment?.address ?? ''} onChange={(e) => set('apartment', { address: e.target.value })} {...ai('apartment.address')} /></Field>
                    <div className="w-2">
                      <Field e={err('apartment.city')}><Text label="City" required disabled={!editable} maxLength={80} value={d.apartment?.city ?? ''} onChange={(e) => set('apartment', { city: e.target.value })} {...ai('apartment.city')} /></Field>
                      <Field e={err('apartment.district')}><Text label="District" required disabled={!editable} maxLength={80} value={d.apartment?.district ?? ''} onChange={(e) => set('apartment', { district: e.target.value })} {...ai('apartment.district')} /></Field>
                      <Field e={err('apartment.state')}><Pick label="State" required disabled={!editable} placeholder="Select state" options={STATES} value={d.apartment?.state ?? ''} onChange={(e) => set('apartment', { state: e.target.value })} {...ai('apartment.state')} /></Field>
                      <Field e={err('apartment.pin')}><Text label="PIN code" required disabled={!editable} inputMode="numeric" maxLength={6} placeholder="6 digits" value={d.apartment?.pin ?? ''} onChange={(e) => set('apartment', { pin: e.target.value.replace(/\D/g, '') })} {...ai('apartment.pin')} /></Field>
                      <Pick label="Country" required disabled={!editable} options={['India']} value={d.apartment?.country ?? 'India'} onChange={(e) => set('apartment', { country: e.target.value })} />
                      <Text label="Map location" hint="Google Maps link, optional" disabled={!editable} maxLength={300} placeholder="https://maps.google.com/…" value={d.apartment?.map_link ?? ''} onChange={(e) => set('apartment', { map_link: e.target.value })} />
                    </div>
                  </section>
                  <section className="w-sec">
                    <h2>Official contact</h2>
                    <div className="w-2">
                      <Field e={err('apartment.official_email')}><Text label="Official email" disabled={!editable} type="email" maxLength={254} placeholder="office@yourapartment.in" value={d.apartment?.official_email ?? ''} onChange={(e) => set('apartment', { official_email: e.target.value })} {...ai('apartment.official_email')} /></Field>
                      <Text label="Contact number" disabled={!editable} type="tel" maxLength={14} placeholder="+91" value={d.apartment?.official_phone ?? ''} onChange={(e) => set('apartment', { official_phone: e.target.value })} />
                    </div>
                  </section>
                </>
              )}

              {step === 3 && (
                <>
                  <Head n={3} title="Your association" lead="Tell us how your residents' association is set up, and show that you're authorised to register on its behalf." />
                  <section className="w-sec">
                    <h2>Association</h2>
                    <div className="w-2">
                      <Field e={err('association.type')}><Pick label="Association type" required disabled={!editable} placeholder="Select type" options={ASSOC_TYPES} value={d.association?.type ?? ''} onChange={(e) => set('association', { type: e.target.value })} {...ai('association.type')} /></Field>
                      <Field e={err('association.designation')}><Pick label="Authorised representative's designation" required disabled={!editable} placeholder="Select designation" options={DESIGNATIONS} value={d.association?.designation ?? ''} onChange={(e) => set('association', { designation: e.target.value })} {...ai('association.designation')} /></Field>
                      <Text label="Registration number" hint="if registered" disabled={!editable} maxLength={60} value={d.association?.reg_no ?? ''} onChange={(e) => set('association', { reg_no: e.target.value })} />
                      <Text label="Registration date" hint="if registered" disabled={!editable} type="date" value={d.association?.reg_date ?? ''} onChange={(e) => set('association', { reg_date: e.target.value })} />
                    </div>
                    <label className="w-check"><input type="checkbox" disabled={!editable} checked={d.association?.same_address !== false} onChange={(e) => set('association', { same_address: e.target.checked })} />The association is registered at the apartment's address</label>
                    {d.association?.same_address === false && <Field e={err('association.registered_address')}><Area label="Registered address" required disabled={!editable} maxLength={300} value={d.association?.registered_address ?? ''} onChange={(e) => set('association', { registered_address: e.target.value })} {...ai('association.registered_address')} /></Field>}
                  </section>
                  <section className="w-sec">
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}><h2 style={{ margin: 0, fontSize: 16 }}>Documents</h2><span className="w-hint">PDF, JPG or PNG · up to 10 MB each</span></div>
                    {DOC_KINDS.map((k) => (
                      <div key={k.kind} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div><strong style={{ fontSize: 14 }}>{k.title}{k.required && <Req />}</strong><div className="w-hint">{k.help}</div></div>
                        {docs.filter((x) => x.kind === k.kind).map((x) => (
                          <div key={x.id} className="w-file">
                            <span>{x.name} · {(x.size_bytes / 1048576).toFixed(1)} MB</span>
                            <button type="button" className="w-btn text small" onClick={() => openDoc(x)}>View</button>
                            {editable && <button type="button" className="w-btn text small" aria-label={`Remove ${x.name}`} onClick={() => removeDoc(x)} disabled={busy}>Remove</button>}
                          </div>
                        ))}
                        {editable && (k.kind === 'association_document' || !docs.some((x) => x.kind === k.kind)) && (
                          <label className="w-drop">
                            <span>Drag a file here or <u style={{ color: 'var(--p-accent-ink)', fontWeight: 600 }}>browse</u></span>
                            <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label={`Upload ${k.title}`} disabled={busy}
                              onChange={(e) => { upload(k.kind, e.target.files?.[0]); e.target.value = ''; }} />
                          </label>
                        )}
                        {err('doc.' + k.kind) && <p className="w-err">{err('doc.' + k.kind)}</p>}
                      </div>
                    ))}
                    <p className="w-hint" style={{ margin: 0 }}>🔒 Documents are stored privately. Only you and the Niket verification team can see them.</p>
                  </section>
                </>
              )}

              {step === 4 && (
                <>
                  <Head n={4} title="How is your apartment laid out?" lead="Add each tower or block. Floors and homes can differ between them; approximate numbers are fine. You'll add individual flats after approval." />
                  <div className="w-stats">
                    <div className="w-stat"><span>Towers / blocks</span><strong>{towers.length || '—'}</strong></div>
                    <div className="w-stat"><span>Residential units</span><strong>{totals.res || '—'}</strong></div>
                    <div className="w-stat"><span>Commercial units</span><strong>{totals.com || '—'}</strong></div>
                  </div>
                  <section className="w-sec">
                    <h2>Towers &amp; blocks</h2>
                    {err('towers') && <p className="w-err">{err('towers')}</p>}
                    <div className="w-2">
                      {towers.map((t, i) => (
                        <div key={i} className="w-box">
                          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                            <div style={{ flex: 1 }}><Field e={err(`tower.${i}.name`)}><Text label="Block name" required disabled={!editable} maxLength={40} value={t.name} onChange={(e) => setTowers(towers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} {...ai(`tower.${i}.name`)} /></Field></div>
                            {editable && towers.length > 1 && <button type="button" className="w-btn ghost small" aria-label={`Remove ${t.name || 'this block'}`} onClick={() => setTowers(towers.filter((_, j) => j !== i))}>Remove</button>}
                          </div>
                          <div className="w-3">
                            <Field e={err(`tower.${i}.floors`)}><Text label="Floors" required disabled={!editable} inputMode="numeric" value={t.floors} onChange={(e) => setTowers(towers.map((x, j) => (j === i ? { ...x, floors: num(e.target.value) } : x)))} {...ai(`tower.${i}.floors`)} /></Field>
                            <Field e={err(`tower.${i}.residential`)}><Text label="Residential" required disabled={!editable} inputMode="numeric" value={t.residential} onChange={(e) => setTowers(towers.map((x, j) => (j === i ? { ...x, residential: num(e.target.value) } : x)))} {...ai(`tower.${i}.residential`)} /></Field>
                            <Text label="Commercial" disabled={!editable} inputMode="numeric" value={t.commercial} onChange={(e) => setTowers(towers.map((x, j) => (j === i ? { ...x, commercial: num(e.target.value) } : x)))} />
                          </div>
                        </div>
                      ))}
                      {editable && towers.length < 60 && (
                        <button type="button" className="w-drop" style={{ minHeight: 150, justifyContent: 'center', fontWeight: 600, color: 'var(--p-accent-ink)' }} onClick={() => setTowers([...towers, blankTower(towers.length + 1)])}>+ Add tower or block</button>
                      )}
                    </div>
                  </section>
                  <section className="w-sec">
                    <h2>Occupancy</h2>
                    <div className="w-2">
                      <Text label="Occupied units" disabled={!editable} inputMode="numeric" placeholder="Approximate is fine" value={d.structure?.occupied ?? ''} onChange={(e) => set('structure', { occupied: num(e.target.value) })} />
                      <Text label="Vacant units" disabled={!editable} inputMode="numeric" placeholder="Approximate is fine" value={d.structure?.vacant ?? ''} onChange={(e) => set('structure', { vacant: num(e.target.value) })} />
                    </div>
                    {(occ || vac) > 0 && totals.res + totals.com > 0 && (
                      <p role="status" className={occ + vac > totals.res + totals.com ? 'w-err' : 'w-hint'} style={{ margin: 0 }}>
                        {occ + vac > totals.res + totals.com ? 'Occupied + vacant is more than your total units. Please check.' : `${occ + vac} of ${totals.res + totals.com} units accounted for.`}
                      </p>
                    )}
                  </section>
                  <section className="w-sec">
                    <h2>Common facilities</h2>
                    <p className="w-hint" style={{ margin: 0 }}>Tap all that apply. Smaller building? Choose <strong>None</strong> for any group you don't have.</p>
                    <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <ChipGroups groups={FACILITY_GROUPS} value={d.structure?.facilities ?? {}} onChange={(v) => set('structure', { facilities: v })} />
                    </fieldset>
                    <div style={{ maxWidth: 420 }}><Text label="Anything else?" disabled={!editable} maxLength={200} placeholder="e.g. Temple, library, EV charging" value={d.structure?.other_facilities ?? ''} onChange={(e) => set('structure', { other_facilities: e.target.value })} /></div>
                  </section>
                </>
              )}

              {step === 5 && (
                <>
                  {editable && <Head n={5} title="Review & submit" lead="Check your details before they go for verification. Use Edit to change anything." />}
                  <Summary title="Representative details" onEdit={editable ? () => goTo(1) : undefined} rows={[
                    ['Full name', d.rep?.full_name], ['Mobile number', d.rep?.mobile], ['Email address', d.rep?.email], ['Designation', d.rep?.designation], ['Alternative contact', d.rep?.alt_contact],
                  ]} />
                  <Summary title="Apartment details" onEdit={editable ? () => goTo(2) : undefined} rows={[
                    ['Display name', d.apartment?.display_name], ['Legal organisation name', d.apartment?.legal_name], ['Apartment type', d.apartment?.type],
                    ['Complete address', d.apartment?.address], ['City', d.apartment?.city], ['District', d.apartment?.district], ['State', d.apartment?.state],
                    ['PIN code', d.apartment?.pin], ['Country', d.apartment?.country], ['Map location', d.apartment?.map_link],
                    ['Official email', d.apartment?.official_email], ['Contact number', d.apartment?.official_phone],
                  ]} />
                  <Summary title="Association details" onEdit={editable ? () => goTo(3) : undefined} rows={[
                    ['Association type', d.association?.type], ['Registration number', d.association?.reg_no], ['Registration date', d.association?.reg_date ? fmtDate(d.association.reg_date) : ''],
                    ['Registered address', d.association?.same_address === false ? d.association?.registered_address : 'Same as apartment address'],
                    ["Representative's designation", d.association?.designation],
                    ...DOC_KINDS.map((k) => [k.title, docs.filter((x) => x.kind === k.kind).map((x) => x.name).join(', ')] as [string, string]),
                  ]} />
                  <Summary title="Apartment structure" onEdit={editable ? () => goTo(4) : undefined} rows={[
                    ['Towers / blocks', towers.map((t) => `${t.name}: ${t.floors || '?'} floors, ${t.residential || 0} homes${+t.commercial ? `, ${t.commercial} commercial` : ''}`).join('; ')],
                    ['Residential units', totals.res ? String(totals.res) : ''], ['Commercial units', totals.com ? String(totals.com) : ''],
                    ['Occupied units', d.structure?.occupied], ['Vacant units', d.structure?.vacant],
                    ['Common facilities', Object.values(d.structure?.facilities ?? {}).flat().filter((x) => x !== 'None').concat(d.structure?.other_facilities ? [d.structure.other_facilities] : []).join(', ') || (Object.keys(d.structure?.facilities ?? {}).length ? 'None' : '')],
                  ]} />
                  {editable && (
                    <fieldset className="w-box" style={{ margin: 0 }}>
                      <legend style={{ padding: '0 6px', fontWeight: 600 }}>Declarations<Req /></legend>
                      {([['authorised', 'I am authorised by my association to submit this application on its behalf.'],
                        ['true_info', 'The information and documents I have provided are true and correct.'],
                        ['verification', 'I understand the apartment workspace is created only after Niket verifies this application.'],
                        ['terms', "I agree to Niket's terms of use and privacy policy."]] as const).map(([k, t]) => (
                        <label key={k} className="w-check"><input type="checkbox" required checked={!!d.declarations?.[k]} onChange={(e) => set('declarations', { [k]: e.target.checked })} />{t}</label>
                      ))}
                      <p className="w-hint" style={{ margin: 0 }}>Read the <Link to="/terms">terms of use</Link> and <Link to="/privacy">privacy policy</Link>.</p>
                      {err('decl') && <p className="w-err">{err('decl')}</p>}
                    </fieldset>
                  )}
                </>
              )}

              {editable && (
                <div className="w-foot">
                  <button type="button" className="w-btn text" disabled={step === 1 || busy} onClick={() => goTo(step - 1)}>← Back</button>
                  <div>
                    <button type="button" className="w-btn ghost" disabled={busy} onClick={() => save(step, true)}>Save draft</button>
                    {step < 5
                      ? <button type="button" className="w-btn" disabled={busy} onClick={next}>Continue →</button>
                      : <button type="button" className="w-btn" disabled={busy} onClick={submit}>{app.status === 'more_info' ? 'Send updated application' : 'Submit application'}</button>}
                  </div>
                </div>
              )}
              {!editable && <div className="w-foot"><button type="button" className="w-btn ghost" onClick={() => nav('/register')}>← Your applications</button></div>}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}

function Head({ n, title, lead }: { n: number; title: string; lead: string }) {
  return (
    <div className="w-head">
      <p className="w-step">Step {n} of 5</p>
      <h1 className="w-h1">{title}</h1>
      <p className="w-lead">{lead}</p>
      <p className="w-hint" style={{ margin: 0 }}>Fields marked <span className="w-req">*</span> are required.</p>
    </div>
  );
}

function Field({ e, children }: { e?: string; children: ReactNode }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>{children}{e && <p className="w-err" style={{ fontSize: 12.5 }}>{e}</p>}</div>;
}

function Summary({ title, rows, onEdit }: { title: string; rows: [string, string | undefined][]; onEdit?: () => void }) {
  return (
    <section style={{ border: '1px solid var(--p-line)', borderRadius: 16, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px 12px 20px', background: 'var(--p-soft)', borderBottom: '1px solid var(--p-rule)' }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h2>
        {onEdit && <button type="button" className="w-btn ghost small" aria-label={`Edit ${title}`} onClick={onEdit}>Edit</button>}
      </div>
      <dl className="w-dl" style={{ padding: '16px 20px 20px' }}>
        {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v ? '' : 'empty'}>{v || 'Not added'}</dd></div>)}
      </dl>
    </section>
  );
}

function StatusPanel({ app, history, onWithdraw, busy }: { app: Application; history: AppHistory[]; onWithdraw: () => void; busy: boolean }) {
  const withdrawable = app.status === 'submitted' || app.status === 'under_review';
  return (
    <section className="w-box" aria-labelledby="st-h" style={{ gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <p className="w-step" style={{ margin: 0 }}>Application {app.ref}</p>
          <h1 id="st-h" className="w-h1" style={{ fontSize: 32 }}>{app.data.apartment?.display_name}</h1>
        </div>
        <AppBadge s={app.status} />
      </div>
      <dl className="w-dl">
        <div><dt>Application reference</dt><dd>{app.ref}</dd></div>
        <div><dt>Submitted</dt><dd>{fmtDate(app.submitted_at)}</dd></div>
        <div><dt>Current status</dt><dd>{appStatusLabel(app.status)}</dd></div>
      </dl>
      {app.status === 'rejected' && app.admin_comment && <div className="w-banner warn"><strong>Reason:</strong> {app.admin_comment}</div>}
      {app.status === 'active' && <div className="w-banner good">Your apartment workspace is ready. Niket has sent you an invitation to activate your administrator account; open it to enter the Management Portal.</div>}
      {history.length > 0 && (
        <div>
          <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>History</h2>
          <ol className="w-tl">{history.map((h) => <li key={h.id}><div><strong>{appStatusLabel(h.to_status)}</strong> · <span className="muted">{fmtTime(h.at)}</span>{h.comment && <div className="muted">{h.comment}</div>}</div></li>)}</ol>
        </div>
      )}
      {withdrawable && <div><button type="button" className="w-btn danger small" onClick={onWithdraw} disabled={busy}>Withdraw application</button></div>}
    </section>
  );
}
