import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { createAssociation, joinAssociation, updateMyName } from '../lib/api';
import type { MyMembership } from '../lib/types';
import { clean, friendly } from '../lib/validate';
import { Logo } from '../components/Logo';

export function Onboarding({ memberships, email, onDone, signOut }: { memberships: MyMembership[]; email: string; onDone: () => void; signOut: () => void }) {
  const { code: codeFromLink } = useParams();
  const pending = memberships.find((m) => m.status === 'pending');
  const rejected = memberships.find((m) => m.status === 'rejected');
  const [mode, setMode] = useState<'join' | 'create'>(codeFromLink ? 'join' : 'join');
  const [f, setF] = useState({ name: '', code: codeFromLink ?? '', block: '', number: '', occupancy: 'owner', assoc: '', locality: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Get started · Niket'; }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const name = clean(f.name, 80);
    if (name.length < 2) { setError('Tell us your name.'); return; }
    setBusy(true); setError('');
    try {
      await updateMyName(name);
      if (mode === 'create') {
        const a = clean(f.assoc, 120);
        if (a.length < 2) throw new Error('Give the association a name.');
        await createAssociation(a, clean(f.locality, 120) || null);
      } else {
        const code = clean(f.code, 40).replace(/^.*\/join\//, '');
        if (!/^[0-9a-f]{12,40}$/.test(code)) throw new Error('Paste the invite link or code your committee shared.');
        if (!clean(f.block, 10) || !clean(f.number, 10)) throw new Error('Enter your block and flat number.');
        await joinAssociation(code, clean(f.block, 10), clean(f.number, 10), f.occupancy === 'tenant' ? 'tenant' : 'owner');
      }
      onDone();
    } catch (err) { setError(friendly(err)); } finally { setBusy(false); }
  }

  if (pending && !codeFromLink) {
    return (
      <div className="card-page"><div className="card">
        <div style={{ display: 'flex', justifyContent: 'center' }}><Logo /></div>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Waiting for approval</h1>
        <p style={{ margin: 0, lineHeight: 1.5 }}>Your request to join {pending.association?.name ?? 'the association'} is with the committee. You'll get in as soon as an admin approves it.</p>
        {pending.correction_note && <p className="err" role="alert">The committee asked you to correct: {pending.correction_note}</p>}
        <div style={{ display: 'flex', gap: 10 }}><button type="button" className="ghost" onClick={onDone}>Check again</button><button type="button" className="ghost" onClick={signOut}>Sign out</button></div>
      </div></div>
    );
  }

  return (
    <div className="card-page">
      <form className="card" onSubmit={submit} noValidate>
        <div style={{ display: 'flex', justifyContent: 'center' }}><Logo /></div>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Welcome</h1>
        <p style={{ margin: 0, color: '#5C5A55' }}>Signed in as {email}.</p>
        {rejected && <p className="err">Your last request was not approved. You can ask again with the right flat details.</p>}
        <div role="radiogroup" aria-label="What would you like to do?" style={{ display: 'flex', gap: 10 }}>
          <button type="button" role="radio" aria-checked={mode === 'join'} className={mode === 'join' ? 'btn' : 'ghost'} onClick={() => setMode('join')}>Join my building</button>
          <button type="button" role="radio" aria-checked={mode === 'create'} className={mode === 'create' ? 'btn' : 'ghost'} onClick={() => setMode('create')}>Start an association</button>
        </div>
        <label>Your name<input maxLength={80} required value={f.name} onChange={set('name')} autoComplete="name" /></label>
        {mode === 'join' ? (
          <>
            <label>Invite link or code<input maxLength={200} required value={f.code} onChange={set('code')} /></label>
            <div style={{ display: 'flex', gap: 12 }}>
              <label style={{ flex: 1 }}>Block<input maxLength={10} required value={f.block} onChange={set('block')} /></label>
              <label style={{ flex: 1 }}>Flat number<input maxLength={10} required value={f.number} onChange={set('number')} /></label>
            </div>
            <label>You are the<select value={f.occupancy} onChange={set('occupancy')}><option value="owner">Owner</option><option value="tenant">Tenant</option></select></label>
          </>
        ) : (
          <>
            <label>Association name<input maxLength={120} required value={f.assoc} onChange={set('assoc')} placeholder="For example: Sunrise Residency RWA" /></label>
            <label>Locality<input maxLength={120} value={f.locality} onChange={set('locality')} /></label>
            <p style={{ margin: 0, fontSize: 13, color: '#5C5A55' }}>You'll be the admin. Add flats in Settings, then share the invite link from Residents.</p>
          </>
        )}
        <button type="submit" className="btn" disabled={busy}>{mode === 'join' ? 'Ask to join' : 'Create association'}</button>
        {error && <p className="err" role="alert">{error}</p>}
        <button type="button" className="link" style={{ color: '#1F3D66', alignSelf: 'flex-start' }} onClick={signOut}>Sign out</button>
      </form>
    </div>
  );
}
