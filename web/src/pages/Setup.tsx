import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSession } from '../session';
import { inviteLink } from '../lib/api';
import type { AssociationFull, Block, FlatFull, Floor, Invitation } from '../lib/types';
import { ASSIGNABLE, ROLE_LABEL, type MemberRole } from '../lib/roles';
import { csvRecords, downloadCsv } from '../lib/csv';
import { checkUpload, clean, friendly, isEmail, normalizePhone } from '../lib/validate';
import { Wordmark } from '../portal/Brand';
import { ChipGroups, FACILITY_GROUPS, InvBadge, Pick, Req, Steps, Text, copy } from '../portal/ui';

const STEPS = [
  { title: 'Apartment profile' }, { title: 'Towers & blocks' }, { title: 'Floors & flats' },
  { title: 'Management committee' }, { title: 'Residents' }, { title: 'Apartment settings' },
];
const MAX_FLOORS = 200;

/** First-time setup for the apartment's administrators. Progress is saved on the apartment and can be resumed. */
export function Setup() {
  const { api, associationName, email, signOut, refresh, setupCompletedAt } = useSession();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [profile, setProfile] = useState<AssociationFull | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [flats, setFlats] = useState<FlatFull[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const step = Math.min(6, Math.max(1, Number(params.get('step')) || 1));

  const load = useCallback(async () => {
    try {
      const [p, b, f, fl, inv] = await Promise.all([api.associationFull(), api.blocks(), api.floors(), api.flatsFull(), api.invitations()]);
      setProfile(p); setBlocks(b); setFloors(f); setFlats(fl); setInvites(inv);
      if (!params.get('step')) setParams({ step: String(Math.min(6, (p.setup_step || 0) + 1)) }, { replace: true });
    } catch (e) { setError(friendly(e)); }
  }, [api]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.title = 'Set up your apartment · Niket'; load(); }, [load]);

  /** Run a change, show the outcome, reload. Errors from the database come back in plain language. */
  const run = useCallback(async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true); setError(''); setOk('');
    try { await fn(); if (done) setOk(done); await load(); return true; } catch (e) { setError(friendly(e)); return false; } finally { setBusy(false); }
  }, [load]);

  async function goTo(n: number) {
    if (profile && n - 1 > profile.setup_step && !profile.setup_completed_at) await run(() => api.updateProfile({ setup_step: Math.min(6, n - 1) }));
    setError(''); setOk('');
    setParams({ step: String(n) });
    window.scrollTo({ top: 0 });
  }
  async function finish() {
    if (await run(() => api.updateProfile({ setup_step: 6, setup_completed_at: new Date().toISOString() }))) {
      await refresh?.();
      nav('/', { replace: true });
    }
  }

  if (!profile) return <div className="p-center p-tone-mgmt"><main className="p-card">{error ? <p className="w-err" role="alert">{error}</p> : <p aria-busy="true">Loading your apartment…</p>}</main></div>;
  const furthest = profile.setup_completed_at ? 7 : profile.setup_step + 1;
  const pct = profile.setup_completed_at ? 100 : Math.round((profile.setup_step / 6) * 100);

  return (
    <div className="w-page p-tone-mgmt">
      <header className="w-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Wordmark color="#1C2420" roof="#2F5D46" size={24} stacked={false} /><span className="badge">Management</span></div>
        <div className="w-top-r">
          <span>{email}</span>
          {setupCompletedAt && <button type="button" className="w-btn text small" onClick={() => nav('/')}>Dashboard</button>}
          <button type="button" className="w-btn text small" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <div className="w-wrap">
        {!setupCompletedAt && (
          <div className="w-card" style={{ marginBottom: 24, gap: 12, padding: '24px 32px' }}>
            <h1 className="w-h1" style={{ fontSize: 30 }}>Welcome to Niket. Let's set up your apartment.</h1>
            <p className="w-lead">Six steps get {associationName} ready for residents. Your progress is saved; you can stop and come back any time.</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="w-bar" style={{ flex: 1 }} role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div>
              <span className="w-hint">{pct}% done</span>
            </div>
          </div>
        )}
        <div className="w-grid">
          <aside className="w-side">
            <p className="w-eyebrow">Apartment setup</p>
            <Steps label="Setup steps" steps={STEPS} current={step} furthest={furthest} onPick={goTo} />
            <div className="w-tip"><strong style={{ display: 'block', marginBottom: 4 }}>Apartment ID</strong>{profile.apartment_code}</div>
          </aside>
          <main className="w-main">
            <div className="w-card">
              {error && <p className="w-err" role="alert">{error}</p>}
              {ok && <p className="w-ok" role="status">{ok}</p>}
              {step === 1 && <ProfileStep profile={profile} blocks={blocks} floors={floors} busy={busy} run={run} />}
              {step === 2 && <BlocksStep blocks={blocks} floors={floors} flats={flats} busy={busy} run={run} />}
              {step === 3 && <FlatsStep blocks={blocks} floors={floors} flats={flats} busy={busy} run={run} setError={setError} />}
              {step === 4 && <CommitteeStep invites={invites.filter((i) => i.portal === 'management')} busy={busy} run={run} />}
              {step === 5 && <ResidentsStep invites={invites.filter((i) => i.portal === 'resident')} blocks={blocks} flats={flats} busy={busy} run={run} setError={setError} />}
              {step === 6 && <SettingsStep profile={profile} busy={busy} run={run} setError={setError} />}
              <div className="w-foot">
                <button type="button" className="w-btn text" disabled={step === 1 || busy} onClick={() => goTo(step - 1)}>← Back</button>
                <div>
                  {!setupCompletedAt && <button type="button" className="w-btn ghost" disabled={busy} onClick={() => { signOut(); }}>Finish later and sign out</button>}
                  {step < 6
                    ? <button type="button" className="w-btn" disabled={busy} onClick={() => goTo(step + 1)}>Continue →</button>
                    : <button type="button" className="w-btn" disabled={busy} onClick={finish}>{setupCompletedAt ? 'Back to dashboard' : 'Finish setup'}</button>}
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}

type Run = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;
const Head = ({ n, title, lead }: { n: number; title: string; lead: ReactNode }) => (
  <div className="w-head"><p className="w-step">Step {n} of 6</p><h2 className="w-h1">{title}</h2><p className="w-lead">{lead}</p></div>
);

// ---------------------------------------------------------------- 1. profile
function ProfileStep({ profile, blocks, floors, busy, run }: { profile: AssociationFull; blocks: Block[]; floors: Floor[]; busy: boolean; run: Run }) {
  const { api } = useSession();
  const [f, setF] = useState({ name: profile.name, legal_name: profile.legal_name ?? '', address: profile.address ?? '', city: profile.city ?? '',
    district: profile.district ?? '', state: profile.state ?? '', pin_code: profile.pin_code ?? '', contact_email: profile.contact_email ?? '', contact_phone: profile.contact_phone ?? '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  function save() {
    if (clean(f.name, 120).length < 2) { setErr('Enter the apartment name.'); return; }
    if (f.pin_code && !/^[1-9]\d{5}$/.test(f.pin_code)) { setErr('Enter a 6-digit PIN code.'); return; }
    if (f.contact_email && !isEmail(clean(f.contact_email, 254).toLowerCase())) { setErr('Enter a valid email address.'); return; }
    const phone = f.contact_phone ? normalizePhone(f.contact_phone) : null;
    if (f.contact_phone && !phone) { setErr('Enter a valid 10-digit mobile number.'); return; }
    setErr('');
    const nz = (v: string, n: number) => clean(v, n) || null;
    run(() => api.updateProfile({ name: clean(f.name, 120), legal_name: nz(f.legal_name, 160), address: nz(f.address, 300), city: nz(f.city, 80),
      district: nz(f.district, 80), state: nz(f.state, 80), pin_code: nz(f.pin_code, 6), contact_email: f.contact_email ? clean(f.contact_email, 254).toLowerCase() : null, contact_phone: phone }),
      'Saved. Changes to verified registration details are recorded in the audit log.');
  }
  return (
    <>
      <Head n={1} title="Confirm your apartment's details" lead="These came from your verified registration. Correct anything that has changed; every change to verified details is recorded with the old and new value." />
      <section className="w-sec">
        <div className="w-2">
          <Text label="Apartment name" required maxLength={120} value={f.name} onChange={set('name')} />
          <Text label="Legal association name" maxLength={160} value={f.legal_name} onChange={set('legal_name')} />
        </div>
        <label className="w-lb">Address<textarea className="w-in" maxLength={300} value={f.address} onChange={set('address')} /></label>
        <div className="w-2">
          <Text label="City" maxLength={80} value={f.city} onChange={set('city')} />
          <Text label="District" maxLength={80} value={f.district} onChange={set('district')} />
          <Text label="State" maxLength={80} value={f.state} onChange={set('state')} />
          <Text label="PIN code" inputMode="numeric" maxLength={6} value={f.pin_code} onChange={(e) => setF({ ...f, pin_code: e.target.value.replace(/\D/g, '') })} />
          <Text label="Contact email" type="email" maxLength={254} value={f.contact_email} onChange={set('contact_email')} />
          <Text label="Contact mobile" type="tel" maxLength={14} value={f.contact_phone} onChange={set('contact_phone')} />
        </div>
        {err && <p className="w-err">{err}</p>}
        <div><button type="button" className="w-btn ghost" disabled={busy} onClick={save}>Save details</button></div>
      </section>
      <section className="w-sec">
        <h2>Structure from your registration</h2>
        {blocks.length === 0 ? <p className="muted" style={{ margin: 0 }}>No towers yet. You'll add them in the next step.</p> : (
          <p style={{ margin: 0 }}>{blocks.map((b) => `${b.name} (${floors.filter((x) => x.block_id === b.id).length} floors)`).join(' · ')}</p>
        )}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- 2. towers and blocks
function BlocksStep({ blocks, floors, flats, busy, run }: { blocks: Block[]; floors: Floor[]; flats: FlatFull[]; busy: boolean; run: Run }) {
  const { api } = useSession();
  const [name, setName] = useState('');
  const [count, setCount] = useState('');
  const [err, setErr] = useState('');
  const floorsOf = (b: string) => floors.filter((f) => f.block_id === b);
  const maxFloors = Math.max(1, ...blocks.map((b) => floorsOf(b.id).length));

  async function setFloorCount(b: Block, n: number) {
    const mine = floorsOf(b.id).sort((x, y) => x.level - y.level);
    if (n > mine.length) {
      const top = mine.reduce((m, f) => Math.max(m, f.level), 0);
      await api.addFloors(Array.from({ length: n - mine.length }, (_, i) => ({ block_id: b.id, label: String(top + i + 1), level: top + i + 1 })));
    } else if (n < mine.length) {
      const drop = mine.slice(n);
      if (drop.some((f) => flats.some((x) => x.floor_id === f.id))) throw new Error('The top floors have flats. Remove those flats first.');
      await api.removeFloors(drop.map((f) => f.id));
    }
  }
  function add() {
    const nm = clean(name, 10).toUpperCase();
    const n = Number(count);
    if (!nm) { setErr('Name the tower or block (up to 10 characters).'); return; }
    if (blocks.some((b) => b.name === nm)) { setErr(`There is already a block called ${nm}.`); return; }
    if (!(n >= 1 && n <= MAX_FLOORS)) { setErr(`Enter between 1 and ${MAX_FLOORS} floors.`); return; }
    setErr('');
    run(async () => { const b = await api.addBlock(nm, blocks.length + 1); await setFloorCount({ ...b }, n); setName(''); setCount(''); }, `Added ${nm} with ${n} floors.`);
  }

  return (
    <>
      <Head n={2} title="Towers and blocks" lead="Add each tower or block and its number of floors. Towers can have different heights. A block can be removed until it has flats." />
      <section className="w-sec">
        {blocks.length > 0 && (
          <div aria-label="Building outline" role="img" style={{ display: 'flex', alignItems: 'flex-end', gap: 12, padding: '16px 16px 0', borderRadius: 14, background: 'var(--p-soft)', overflowX: 'auto', minHeight: 140 }}>
            {blocks.map((b) => {
              const n = floorsOf(b.id).length;
              return (
                <div key={b.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flex: 'none' }}>
                  <div style={{ width: 54, height: Math.max(12, Math.round((n / maxFloors) * 110)), background: '#2F5D46', opacity: 0.85, borderRadius: '6px 6px 0 0' }} />
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{b.name}</span><span className="w-hint" style={{ marginBottom: 10 }}>{n} fl</span>
                </div>
              );
            })}
          </div>
        )}
        {blocks.length === 0 && <div className="w-soft">No towers yet. Add your first one below.</div>}
        {blocks.map((b) => <BlockRow key={b.id} b={b} floors={floorsOf(b.id).length} hasFlats={flats.some((x) => x.block_id === b.id)} busy={busy} run={run} setFloorCount={setFloorCount} />)}
      </section>
      <section className="w-sec">
        <h2>Add a tower or block</h2>
        <div className="w-3">
          <Text label="Name" required maxLength={10} placeholder="e.g. A or T1" value={name} onChange={(e) => setName(e.target.value)} />
          <Text label="Floors" required inputMode="numeric" maxLength={3} value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ''))} />
        </div>
        {err && <p className="w-err">{err}</p>}
        <div><button type="button" className="w-btn" disabled={busy} onClick={add}>Add block</button></div>
      </section>
    </>
  );
}

function BlockRow({ b, floors, hasFlats, busy, run, setFloorCount }: { b: Block; floors: number; hasFlats: boolean; busy: boolean; run: Run; setFloorCount: (b: Block, n: number) => Promise<void> }) {
  const { api } = useSession();
  const [name, setName] = useState(b.name);
  const [n, setN] = useState(String(floors));
  useEffect(() => { setName(b.name); setN(String(floors)); }, [b.name, floors]);
  const changed = clean(name, 10).toUpperCase() !== b.name || Number(n) !== floors;
  return (
    <div className="w-box" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12 }}>
      <div style={{ flex: '1 1 160px' }}><Text label="Name" maxLength={10} value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div style={{ flex: '0 1 120px' }}><Text label="Floors" inputMode="numeric" maxLength={3} value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} /></div>
      <button type="button" className="w-btn ghost small" disabled={busy || !changed} onClick={() => run(async () => {
        const nm = clean(name, 10).toUpperCase();
        if (!nm) throw new Error('A block needs a name.');
        const count = Number(n);
        if (!(count >= 1 && count <= MAX_FLOORS)) throw new Error(`Enter between 1 and ${MAX_FLOORS} floors.`);
        if (nm !== b.name) await api.renameBlock(b.id, nm);
        if (count !== floors) await setFloorCount(b, count);
      }, 'Saved.')}>Save</button>
      <button type="button" className="w-btn danger small" disabled={busy || hasFlats} title={hasFlats ? 'Remove its flats first' : undefined}
        onClick={() => window.confirm(`Remove ${b.name} and its floors?`) && run(() => api.removeBlock(b.id), `Removed ${b.name}.`)}>Remove</button>
    </div>
  );
}

// ---------------------------------------------------------------- 3. floors and flats
function FlatsStep({ blocks, floors, flats, busy, run, setError }: { blocks: Block[]; floors: Floor[]; flats: FlatFull[]; busy: boolean; run: Run; setError: (s: string) => void }) {
  const { api } = useSession();
  const [sel, setSel] = useState(blocks[0]?.id ?? '');
  useEffect(() => { if (!blocks.some((b) => b.id === sel)) setSel(blocks[0]?.id ?? ''); }, [blocks, sel]);
  const block = blocks.find((b) => b.id === sel);
  const myFloors = useMemo(() => floors.filter((f) => f.block_id === sel).sort((a, b) => a.level - b.level), [floors, sel]);
  const myFlats = flats.filter((f) => f.block_id === sel);
  const [gen, setGen] = useState({ per: '4', category: 'residential', unit_type: '', size: '' });
  const [one, setOne] = useState({ floor: '', number: '', category: 'residential', unit_type: '', size: '', occupancy: 'vacant' });

  if (!blocks.length) return <><Head n={3} title="Floors and flats" lead="Add towers first, then come back to add their flats." /><div className="w-soft">No towers yet.</div></>;

  function generate() {
    const per = Number(gen.per);
    if (!(per >= 1 && per <= 50)) { setError('Enter between 1 and 50 flats per floor.'); return; }
    const size = gen.size ? Number(gen.size) : null;
    if (size !== null && !(size >= 50 && size <= 100000)) { setError('Flat size must be between 50 and 100000 sq ft.'); return; }
    const rows = myFloors.flatMap((f) => Array.from({ length: per }, (_, i) => ({ floor: f, number: `${f.level}${String(i + 1).padStart(2, '0')}` })))
      .filter((r) => !myFlats.some((x) => x.number === r.number))
      .map((r) => ({ block_id: sel, floor_id: r.floor.id, number: r.number, category: gen.category as FlatFull['category'], unit_type: clean(gen.unit_type, 20) || null, size_sqft: size, occupancy_status: 'vacant' as const }));
    if (!rows.length) { setError('Every one of those flat numbers already exists.'); return; }
    run(() => api.addFlatRows(rows), `Added ${rows.length} flats to ${block!.name}. Edit any flat below; numbers can be changed.`);
  }
  function addOne() {
    const number = clean(one.number, 10).toUpperCase();
    if (!one.floor || !number) { setError('Choose a floor and enter a flat number.'); return; }
    if (myFlats.some((x) => x.number === number)) { setError(`${block!.name}-${number} already exists.`); return; }
    const size = one.size ? Number(one.size) : null;
    if (size !== null && !(size >= 50 && size <= 100000)) { setError('Flat size must be between 50 and 100000 sq ft.'); return; }
    run(async () => { await api.addFlatRows([{ block_id: sel, floor_id: one.floor, number, category: one.category as FlatFull['category'], unit_type: clean(one.unit_type, 20) || null, size_sqft: size, occupancy_status: one.occupancy as FlatFull['occupancy_status'] }]); setOne({ ...one, number: '' }); }, `Added ${block!.name}-${number}.`);
  }
  async function importCsv(file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setError('That file is over 2 MB.'); return; }
    const recs = csvRecords(await file.text());
    const seen = new Set(flats.map((f) => `${f.block_id}|${f.number}`));
    const rows: Parameters<typeof api.addFlatRows>[0] = [];
    const problems: string[] = [];
    recs.forEach((r, i) => {
      const line = i + 2;
      const b = blocks.find((x) => x.name === (r.block ?? '').toUpperCase());
      const fl = b && floors.find((x) => x.block_id === b.id && x.label === r.floor);
      const number = clean(r.flat, 10).toUpperCase();
      const cat = (r.category || 'residential').toLowerCase();
      const occ = (r.occupancy || 'vacant').toLowerCase();
      const size = r.size_sqft ? Number(r.size_sqft) : null;
      if (!b) problems.push(`Row ${line}: block "${r.block}" doesn't exist`);
      else if (!fl) problems.push(`Row ${line}: floor "${r.floor}" isn't in block ${b.name}`);
      else if (!number) problems.push(`Row ${line}: flat number is missing`);
      else if (!['residential', 'commercial'].includes(cat)) problems.push(`Row ${line}: category must be residential or commercial`);
      else if (!['occupied', 'vacant', 'inactive'].includes(occ)) problems.push(`Row ${line}: occupancy must be occupied, vacant or inactive`);
      else if (size !== null && !(size >= 50 && size <= 100000)) problems.push(`Row ${line}: size must be 50 to 100000`);
      else if (seen.has(`${b.id}|${number}`)) problems.push(`Row ${line}: ${b.name}-${number} already exists`);
      else { seen.add(`${b.id}|${number}`); rows.push({ block_id: b.id, floor_id: fl.id, number, category: cat as FlatFull['category'], unit_type: clean(r.unit_type, 20) || null, size_sqft: size, occupancy_status: occ as FlatFull['occupancy_status'] }); }
    });
    if (problems.length) { setError(`Nothing was imported. Fix these and try again: ${problems.slice(0, 8).join('; ')}${problems.length > 8 ? ` (and ${problems.length - 8} more)` : ''}.`); return; }
    if (!rows.length) { setError('The file has no flats in it.'); return; }
    if (rows.length > 2000) { setError('Import at most 2000 flats at a time.'); return; }
    run(() => api.addFlatRows(rows), `Imported ${rows.length} flats.`);
  }

  return (
    <>
      <Head n={3} title="Floors and flats" lead="Create the flats on each floor. Every tower can have its own layout; flat numbers must be unique within a block." />
      <div role="tablist" aria-label="Choose a block" className="w-chips">
        {blocks.map((b) => <button key={b.id} type="button" role="tab" aria-selected={b.id === sel} className="w-chip" aria-pressed={b.id === sel} onClick={() => setSel(b.id)}>{b.name} · {flats.filter((f) => f.block_id === b.id).length} flats</button>)}
      </div>
      {block && (
        <>
          <section className="w-sec">
            <h2>Quick fill {block.name}</h2>
            <p className="w-hint" style={{ margin: 0 }}>Creates the same number of flats on every floor, numbered by floor (floor 3 → 301, 302…). Existing numbers are skipped.</p>
            <div className="w-3">
              <Text label="Flats per floor" inputMode="numeric" maxLength={2} value={gen.per} onChange={(e) => setGen({ ...gen, per: e.target.value.replace(/\D/g, '') })} />
              <Pick label="Category" options={[['residential', 'Residential'], ['commercial', 'Commercial']]} value={gen.category} onChange={(e) => setGen({ ...gen, category: e.target.value })} />
              <Text label="Unit type" hint="optional" maxLength={20} placeholder="2BHK" value={gen.unit_type} onChange={(e) => setGen({ ...gen, unit_type: e.target.value })} />
              <Text label="Size (sq ft)" hint="optional" inputMode="numeric" maxLength={6} value={gen.size} onChange={(e) => setGen({ ...gen, size: e.target.value.replace(/\D/g, '') })} />
            </div>
            <div><button type="button" className="w-btn ghost" disabled={busy || myFloors.length === 0} onClick={generate}>Create flats on {myFloors.length} floors</button></div>
          </section>
          <section className="w-sec">
            <h2>Add one flat</h2>
            <div className="w-3">
              <Pick label="Floor" required placeholder="Floor" options={myFloors.map((f) => [f.id, f.label] as [string, string])} value={one.floor} onChange={(e) => setOne({ ...one, floor: e.target.value })} />
              <Text label="Flat number" required maxLength={10} value={one.number} onChange={(e) => setOne({ ...one, number: e.target.value })} />
              <Pick label="Category" options={[['residential', 'Residential'], ['commercial', 'Commercial']]} value={one.category} onChange={(e) => setOne({ ...one, category: e.target.value })} />
              <Text label="Unit type" maxLength={20} value={one.unit_type} onChange={(e) => setOne({ ...one, unit_type: e.target.value })} />
              <Text label="Size (sq ft)" inputMode="numeric" maxLength={6} value={one.size} onChange={(e) => setOne({ ...one, size: e.target.value.replace(/\D/g, '') })} />
              <Pick label="Occupancy" options={[['vacant', 'Vacant'], ['occupied', 'Occupied'], ['inactive', 'Inactive']]} value={one.occupancy} onChange={(e) => setOne({ ...one, occupancy: e.target.value })} />
            </div>
            <div><button type="button" className="w-btn ghost" disabled={busy} onClick={addOne}>Add flat</button></div>
          </section>
          <section className="w-sec">
            <h2>Flats in {block.name}</h2>
            {myFlats.length === 0 ? <div className="w-soft">No flats yet in {block.name}.</div> : (
              <div className="w-scroll"><table className="w-table">
                <thead><tr><th>Floor</th><th>Flat</th><th>Category</th><th>Type</th><th>Size</th><th>Occupancy</th><th><span className="sr-only">Remove</span></th></tr></thead>
                <tbody>{myFloors.flatMap((fl) => myFlats.filter((x) => x.floor_id === fl.id).map((x) => <FlatRow key={x.id} f={x} floor={fl.label} busy={busy} run={run} />))}
                  {myFlats.filter((x) => !x.floor_id).map((x) => <FlatRow key={x.id} f={x} floor="—" busy={busy} run={run} />)}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
      <section className="w-sec">
        <h2>Bulk import from a spreadsheet</h2>
        <p className="w-hint" style={{ margin: 0 }}>Fill in the template in Excel or Google Sheets, save it as CSV, and upload it. Blocks and floors must exist already. Nothing is imported if any row has a problem.</p>
        <div className="w-foot" style={{ borderTop: 0, paddingTop: 0, justifyContent: 'flex-start' }}>
          <button type="button" className="w-btn ghost small" onClick={() => downloadCsv('niket-flats-template.csv', [['block', 'floor', 'flat', 'category', 'unit_type', 'size_sqft', 'occupancy'], [blocks[0]?.name ?? 'A', '1', '101', 'residential', '2BHK', '1100', 'vacant']])}>Download template</button>
          <label className="w-btn small" style={{ position: 'relative' }}>Upload CSV<input type="file" accept=".csv,text/csv" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} aria-label="Upload flats CSV" disabled={busy} onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = ''; }} /></label>
        </div>
      </section>
    </>
  );
}

function FlatRow({ f, floor, busy, run }: { f: FlatFull; floor: string; busy: boolean; run: Run }) {
  const { api } = useSession();
  const upd = (p: Parameters<typeof api.updateFlat>[1]) => run(() => api.updateFlat(f.id, p));
  return (
    <tr>
      <td>{floor}</td><td><strong>{f.number}</strong></td>
      <td><select className="w-in" style={{ height: 38 }} aria-label={`Category of ${f.block}-${f.number}`} value={f.category} disabled={busy} onChange={(e) => upd({ category: e.target.value as FlatFull['category'] })}><option value="residential">Residential</option><option value="commercial">Commercial</option></select></td>
      <td><input className="w-in" style={{ height: 38, minWidth: 80 }} aria-label={`Unit type of ${f.block}-${f.number}`} maxLength={20} defaultValue={f.unit_type ?? ''} disabled={busy} onBlur={(e) => e.target.value !== (f.unit_type ?? '') && upd({ unit_type: clean(e.target.value, 20) || null })} /></td>
      <td><input className="w-in" style={{ height: 38, minWidth: 80 }} aria-label={`Size of ${f.block}-${f.number} in square feet`} inputMode="numeric" maxLength={6} defaultValue={f.size_sqft ?? ''} disabled={busy}
        onBlur={(e) => { const v = e.target.value.replace(/\D/g, ''); if (v !== String(f.size_sqft ?? '')) upd({ size_sqft: v ? Number(v) : null }); }} /></td>
      <td><select className="w-in" style={{ height: 38 }} aria-label={`Occupancy of ${f.block}-${f.number}`} value={f.occupancy_status} disabled={busy} onChange={(e) => upd({ occupancy_status: e.target.value as FlatFull['occupancy_status'] })}><option value="occupied">Occupied</option><option value="vacant">Vacant</option><option value="inactive">Inactive</option></select></td>
      <td><button type="button" className="w-btn text small" aria-label={`Remove ${f.block}-${f.number}`} disabled={busy} onClick={() => run(() => api.removeFlat(f.id), `Removed ${f.block}-${f.number}.`)}>Remove</button></td>
    </tr>
  );
}

// ---------------------------------------------------------------- 4. committee
function LinkBox({ link, who }: { link: string; who: string }) {
  if (!link) return null;
  return (
    <div className="w-banner good" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span>Invitation created for {who}. Send them this one-time link (by WhatsApp, SMS or email). It is shown only once and expires in 7 days.</span>
      <code style={{ wordBreak: 'break-all', fontSize: 12.5 }}>{link}</code>
      <div><button type="button" className="w-btn small" onClick={() => copy(link)}>Copy link</button></div>
    </div>
  );
}

function InviteList({ invites, busy, run, setLink }: { invites: Invitation[]; busy: boolean; run: Run; setLink: (l: { link: string; who: string }) => void }) {
  const { api } = useSession();
  if (!invites.length) return <div className="w-soft">No invitations yet.</div>;
  return (
    <div className="w-scroll"><table className="w-table">
      <thead><tr><th>Name</th><th>Role</th><th>Flat</th><th>Contact</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{invites.map((i) => (
        <tr key={i.id}>
          <td>{i.full_name}</td><td>{ROLE_LABEL[i.role]}</td><td>{i.block ? `${i.block}-${i.number}` : '—'}</td><td>{i.phone ?? i.email}</td><td><InvBadge s={i.status} /></td>
          <td style={{ whiteSpace: 'nowrap' }}>
            {(i.status === 'sent' || i.status === 'expired') && <button type="button" className="w-btn text small" disabled={busy} onClick={() => run(async () => { const r = await api.reissueInvitation(i.id); setLink({ link: inviteLink(r.token), who: i.full_name }); }, 'New invitation created; the old link no longer works.')}>Reissue</button>}
            {i.status === 'sent' && <button type="button" className="w-btn text small" disabled={busy} onClick={() => run(() => api.revokeInvitation(i.id), 'Invitation revoked.')}>Revoke</button>}
          </td>
        </tr>))}</tbody>
    </table></div>
  );
}

function CommitteeStep({ invites, busy, run }: { invites: Invitation[]; busy: boolean; run: Run }) {
  const { api } = useSession();
  const [f, setF] = useState({ full_name: '', role: 'secretary' as MemberRole, phone: '', email: '' });
  const [err, setErr] = useState('');
  const [link, setLink] = useState({ link: '', who: '' });
  function send() {
    const name = clean(f.full_name, 80);
    const phone = f.phone ? normalizePhone(f.phone) : null;
    const email = f.email ? clean(f.email, 254).toLowerCase() : null;
    if (name.length < 2) { setErr('Enter their full name.'); return; }
    if (f.phone && !phone) { setErr('Enter a valid 10-digit mobile number.'); return; }
    if (email && !isEmail(email)) { setErr('Enter a valid email address.'); return; }
    if (!phone && !email) { setErr('Add a mobile number or an email address.'); return; }
    setErr('');
    run(async () => { const r = await api.invite({ role: f.role, full_name: name, phone, email }); setLink({ link: inviteLink(r.token), who: name }); setF({ ...f, full_name: '', phone: '', email: '' }); });
  }
  return (
    <>
      <Head n={4} title="Invite your management committee" lead="Each person gets their own invitation for this apartment and role. They accept it by signing in with the mobile number or email you enter here. Roles decide what they can see: facility managers, for example, never see finance." />
      <section className="w-sec">
        <div className="w-2">
          <Text label="Full name" required maxLength={80} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          <Pick label="Role" required options={ASSIGNABLE.management.map((r) => [r, ROLE_LABEL[r]] as [string, string])} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as MemberRole })} />
          <Text label="Mobile number" inputMode="numeric" maxLength={14} placeholder="98765 43210" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <Text label="Email" type="email" maxLength={254} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </div>
        <p className="w-hint" style={{ margin: 0 }}>Add a mobile number, an email, or both<Req />. They must sign in with one of them to accept.</p>
        {err && <p className="w-err">{err}</p>}
        <div><button type="button" className="w-btn" disabled={busy} onClick={send}>Create invitation</button></div>
        <LinkBox {...link} />
      </section>
      <section className="w-sec"><h2>Committee invitations</h2><InviteList invites={invites} busy={busy} run={run} setLink={setLink} /></section>
    </>
  );
}

// ---------------------------------------------------------------- 5. residents
function ResidentsStep({ invites, blocks, flats, busy, run, setError }: { invites: Invitation[]; blocks: Block[]; flats: FlatFull[]; busy: boolean; run: Run; setError: (s: string) => void }) {
  const { api } = useSession();
  const [f, setF] = useState({ full_name: '', phone: '', email: '', block: '', flat: '', role: 'owner' as MemberRole, occupancy: 'occupied' });
  const [err, setErr] = useState('');
  const [link, setLink] = useState({ link: '', who: '' });
  const [report, setReport] = useState('');
  const blockFlats = flats.filter((x) => x.block_id === f.block && x.occupancy_status !== 'inactive');

  function send() {
    const name = clean(f.full_name, 80);
    const phone = f.phone ? normalizePhone(f.phone) : null;
    const email = f.email ? clean(f.email, 254).toLowerCase() : null;
    if (name.length < 2) { setErr('Enter their full name.'); return; }
    if (!f.flat) { setErr('Choose their block and flat.'); return; }
    if (f.phone && !phone) { setErr('Enter a valid 10-digit mobile number.'); return; }
    if (email && !isEmail(email)) { setErr('Enter a valid email address.'); return; }
    if (!phone && !email) { setErr('Add a mobile number or an email address.'); return; }
    setErr('');
    run(async () => { const r = await api.invite({ role: f.role, full_name: name, phone, email, flat: f.flat, occupancy: f.occupancy }); setLink({ link: inviteLink(r.token), who: name }); setF({ ...f, full_name: '', phone: '', email: '', flat: '' }); });
  }

  async function importCsv(file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setError('That file is over 2 MB.'); return; }
    setReport('');
    const recs = csvRecords(await file.text());
    if (!recs.length) { setError('The file has no residents in it.'); return; }
    if (recs.length > 1000) { setError('Import at most 1000 residents at a time.'); return; }
    // check every row first; nothing is sent if any row is wrong
    const problems: string[] = [];
    const seen = new Set<string>();
    const rows = recs.map((r, i) => {
      const line = i + 2;
      const name = clean(r.full_name, 80);
      const phone = r.mobile ? normalizePhone(r.mobile) : null;
      const email = r.email ? clean(r.email, 254).toLowerCase() : null;
      const b = blocks.find((x) => x.name === (r.tower ?? r.block ?? '').toUpperCase());
      const flat = b && flats.find((x) => x.block_id === b.id && x.number === clean(r.flat, 10).toUpperCase());
      const type = (r.type || r.owner_or_tenant || '').toLowerCase();
      const occ = (r.occupancy || 'occupied').toLowerCase();
      const key = phone ?? email ?? '';
      if (name.length < 2) problems.push(`Row ${line}: name is missing`);
      else if (r.mobile && !phone) problems.push(`Row ${line}: mobile number isn't valid`);
      else if (email && !isEmail(email)) problems.push(`Row ${line}: email isn't valid`);
      else if (!phone && !email) problems.push(`Row ${line}: add a mobile number or email`);
      else if (!b) problems.push(`Row ${line}: tower "${r.tower ?? r.block}" doesn't exist`);
      else if (!flat) problems.push(`Row ${line}: flat ${b.name}-${r.flat} doesn't exist`);
      else if (!['owner', 'tenant', 'family'].includes(type)) problems.push(`Row ${line}: type must be owner, tenant or family`);
      else if (!['occupied', 'vacant'].includes(occ)) problems.push(`Row ${line}: occupancy must be occupied or vacant`);
      else if (seen.has(key)) problems.push(`Row ${line}: ${key} appears twice in the file`);
      seen.add(key);
      return { name, phone, email, flat: flat?.id ?? '', label: flat ? `${flat.block}-${flat.number}` : '', role: type as MemberRole, occ };
    });
    if (problems.length) { setError(`Nothing was imported. Fix these and try again: ${problems.slice(0, 8).join('; ')}${problems.length > 8 ? ` (and ${problems.length - 8} more)` : ''}.`); return; }
    const out: (string | number)[][] = [['full_name', 'flat', 'type', 'contact', 'result', 'invitation_link']];
    let made = 0;
    await run(async () => {
      for (const r of rows) {
        try {
          const res = await api.invite({ role: r.role, full_name: r.name, phone: r.phone, email: r.email, flat: r.flat, occupancy: r.occ });
          out.push([r.name, r.label, r.role, r.phone ?? r.email ?? '', 'invited', inviteLink(res.token)]); made++;
        } catch (e) { out.push([r.name, r.label, r.role, r.phone ?? r.email ?? '', friendly(e), '']); }
      }
    });
    downloadCsv('niket-resident-invitations.csv', out);
    setReport(`${made} of ${rows.length} invitations created. A file with each person's one-time link has been downloaded; it is the only copy of the links.`);
  }

  return (
    <>
      <Head n={5} title="Onboard your residents" lead="Invite each resident to their flat. Nobody is activated just because their number was entered: they must open their invitation and verify their own mobile number or email." />
      <section className="w-sec">
        <h2>Add one resident</h2>
        <div className="w-2">
          <Text label="Full name" required maxLength={80} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          <Text label="Mobile number" inputMode="numeric" maxLength={14} placeholder="98765 43210" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <Text label="Email" type="email" maxLength={254} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Pick label="Tower" required placeholder="Select tower" options={blocks.map((b) => [b.id, b.name] as [string, string])} value={f.block} onChange={(e) => setF({ ...f, block: e.target.value, flat: '' })} />
          <Pick label="Flat number" required placeholder={f.block ? 'Select flat' : 'Choose a tower first'} options={blockFlats.map((x) => [x.id, x.number] as [string, string])} value={f.flat} onChange={(e) => setF({ ...f, flat: e.target.value })} />
          <Pick label="Owner or tenant" required options={ASSIGNABLE.resident.map((r) => [r, ROLE_LABEL[r]] as [string, string])} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as MemberRole })} />
          <Pick label="Occupancy" options={[['occupied', 'Lives here'], ['vacant', "Doesn't live here"]]} value={f.occupancy} onChange={(e) => setF({ ...f, occupancy: e.target.value })} />
        </div>
        {flats.length === 0 && <p className="w-hint" style={{ margin: 0 }}>Add flats in step 3 first.</p>}
        {err && <p className="w-err">{err}</p>}
        <div><button type="button" className="w-btn" disabled={busy || flats.length === 0} onClick={send}>Create invitation</button></div>
        <LinkBox {...link} />
      </section>
      <section className="w-sec">
        <h2>Bulk import from a spreadsheet</h2>
        <p className="w-hint" style={{ margin: 0 }}>Fill in the template in Excel or Google Sheets and save it as CSV. Every row is checked first; nothing is sent if any row has a problem. You'll get a file with each person's invitation link to send them.</p>
        <div className="w-foot" style={{ borderTop: 0, paddingTop: 0, justifyContent: 'flex-start' }}>
          <button type="button" className="w-btn ghost small" onClick={() => downloadCsv('niket-residents-template.csv', [['full_name', 'mobile', 'email', 'tower', 'flat', 'type', 'occupancy'], ['Asha Rao', '9876543210', 'asha@example.com', blocks[0]?.name ?? 'A', '101', 'owner', 'occupied']])}>Download template</button>
          <label className="w-btn small" style={{ position: 'relative' }}>Upload CSV<input type="file" accept=".csv,text/csv" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} aria-label="Upload residents CSV" disabled={busy || flats.length === 0} onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = ''; }} /></label>
        </div>
        {report && <p className="w-ok" role="status">{report}</p>}
      </section>
      <section className="w-sec"><h2>Resident invitations</h2><InviteList invites={invites} busy={busy} run={run} setLink={setLink} /></section>
    </>
  );
}

// ---------------------------------------------------------------- 6. settings
function SettingsStep({ profile, busy, run, setError }: { profile: AssociationFull; busy: boolean; run: Run; setError: (s: string) => void }) {
  const { api } = useSession();
  const groupsFrom = (list: string[]) => Object.fromEntries(FACILITY_GROUPS.map((g) => [g.key, g.items.filter((i) => list.includes(i))]));
  const [fac, setFac] = useState<Record<string, string[]>>(groupsFrom(profile.facilities));
  const [other, setOther] = useState(profile.facilities.filter((x) => !FACILITY_GROUPS.some((g) => g.items.includes(x))).join(', '));
  const [n, setN] = useState({ email: profile.notify_email, sms: profile.notify_sms });
  const [logo, setLogo] = useState('');
  useEffect(() => { if (profile.logo_path) api.logoLink(profile.logo_path).then(setLogo, () => setLogo('')); }, [api, profile.logo_path]);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setError('Logos must be under 2 MB.'); return; }
    const c = await checkUpload(file);
    if (!c.ok) { setError(c.error); return; }
    if (c.ext === 'pdf') { setError('Use a PNG or JPG image for the logo.'); return; }
    run(() => api.uploadLogo(file, c.ext as 'png' | 'jpg'), 'Logo updated.');
  }
  function save() {
    const extra = other.split(',').map((x) => clean(x, 40)).filter(Boolean);
    const list = [...new Set([...Object.values(fac).flat().filter((x) => x !== 'None'), ...extra])].slice(0, 40);
    run(() => api.updateProfile({ facilities: list, notify_email: n.email, notify_sms: n.sms }), 'Settings saved.');
  }
  return (
    <>
      <Head n={6} title="Apartment settings" lead="A few basics your residents will see. Billing and finance settings come later." />
      <section className="w-sec">
        <h2>Logo</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ width: 72, height: 72, borderRadius: 16, border: '1px solid var(--p-line)', background: 'var(--p-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {logo ? <img src={logo} alt="Current apartment logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <span className="w-hint">No logo</span>}
          </div>
          <label className="w-btn ghost small" style={{ position: 'relative' }}>{logo ? 'Replace logo' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} aria-label="Upload apartment logo" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <span className="w-hint">PNG or JPG, up to 2 MB.</span>
        </div>
      </section>
      <section className="w-sec">
        <h2>Facilities available</h2>
        <p className="w-hint" style={{ margin: 0 }}>Smaller building? Choose <strong>None</strong> for any group you don't have.</p>
        <ChipGroups groups={FACILITY_GROUPS} value={fac} onChange={setFac} />
        <div style={{ maxWidth: 420 }}><Text label="Other facilities" hint="separate with commas" maxLength={300} value={other} onChange={(e) => setOther(e.target.value)} /></div>
      </section>
      <section className="w-sec">
        <h2>Notifications</h2>
        <label className="w-check"><input type="checkbox" checked={n.email} onChange={(e) => setN({ ...n, email: e.target.checked })} />Send residents email updates (notices, complaint progress)</label>
        <label className="w-check"><input type="checkbox" checked={n.sms} onChange={(e) => setN({ ...n, sms: e.target.checked })} />Send SMS updates, once SMS is connected for your apartment</label>
      </section>
      <div><button type="button" className="w-btn ghost" disabled={busy} onClick={save}>Save settings</button></div>
    </>
  );
}
