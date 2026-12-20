import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link } from '../../lib/nav';
import { createApplication, myApplications } from '../../lib/api';
import { isDemo } from '../../lib/mode';
import { grantPreviewAccess } from '../../lib/auth';
import type { Application } from '../../lib/types';
import { fmtDate, friendly } from '../../lib/validate';
import { OtpForm } from '../OtpForm';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { Wordmark, Skyline, codeHint, contactWord, supportEmail } from '../Brand';
import { AppBadge } from '../ui';

/** #/register for visitors: what Niket is, and the way in. */
export function RegisterLanding() {
  useEffect(() => { document.title = 'Register your apartment · Niket'; }, []);
  return (
    <div className="reg-hero p-tone-res">
      <Skyline tags={false} />
      <header className="reg-nav">
        <Wordmark color="#2A211C" roof="#B5532F" size={30} stacked={false} />
        <nav aria-label="Already on Niket">
          <span className="muted">Existing user?</span>
          <Link to="/resident/login">Resident login</Link>
          <Link to="/management/login">Management login</Link>
        </nav>
      </header>
      <main className="reg-body">
        <div className="reg-copy">
          <span className="r-tag" style={{ alignSelf: 'flex-start' }}>Apartment registration</span>
          <h1>Register your <em>apartment community</em></h1>
          <p className="w-lead">Niket gives every apartment association its own secure workspace for complaints, maintenance, notices and residents.
            An authorised representative of your association applies once; Niket verifies the application and then creates your workspace.</p>
          <ul>
            <li>✓&nbsp; Five short steps, saved as you go</li>
            <li>✓&nbsp; Upload your association documents securely</li>
            <li>✓&nbsp; Track your application until your workspace is ready</li>
          </ul>
          <p className="w-hint">This is only for registering an apartment association. Residents join through an invitation from their apartment.</p>
        </div>
        <section className="r-card" aria-labelledby="reg-start">
          <div>
            <h2 id="reg-start">Register your apartment</h2>
            <p className="p-sub">Sign in with Google or verify your {contactWord}. You'll come back to your application with it any time.</p>
          </div>
          <GoogleSignInButton portal="register" />
          <OtpForm hint={codeHint} submitLabel="Verify and continue" samples="none" />
        </section>
      </main>
      <footer className="reg-foot">
        {supportEmail ? <span>Support: <a href={`mailto:${supportEmail}`}>{supportEmail}</a></span> : <span>Questions? Ask your association's committee.</span>}
        <Link to="/privacy">Privacy policy</Link>
        <Link to="/terms">Terms of use</Link>
      </footer>
    </div>
  );
}

/** #/register for a signed-in applicant: their applications and their status. */
export function MyApplications({ signOut }: { signOut: () => void }) {
  const nav = useNavigate();
  const [apps, setApps] = useState<Application[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Your applications · Niket'; myApplications().then(setApps, (e) => setError(friendly(e))); }, []);

  async function start() {
    setBusy(true); setError('');
    try { const a = await createApplication({ apartment: { country: 'India' } }); nav(`/register/${a.id}`); }
    catch (e) { setError(friendly(e)); setBusy(false); }
  }

  return (
    <div className="w-page p-tone-res">
      <header className="w-top">
        <Link to="/register" aria-label="Niket registration home"><Wordmark color="#2A211C" roof="#B5532F" size={24} stacked={false} /></Link>
        <div className="w-top-r"><button type="button" className="w-btn text small" onClick={signOut}>Sign out</button></div>
      </header>
      <div className="w-wrap" style={{ maxWidth: 840 }}>
        <div className="w-card">
          <div className="w-head">
            <h1 className="w-h1">Your apartment applications</h1>
            <p className="w-lead">Continue a draft, answer a request from Niket, or check where your application is.</p>
          </div>
          {error && <p className="w-err" role="alert">{error}</p>}
          {apps === null && !error && <p aria-busy="true">Loading…</p>}
          {apps?.length === 0 && <div className="w-soft">You haven't started an application yet.</div>}
          {apps && apps.length > 0 && (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {apps.map((a) => (
                <li key={a.id} className="w-box" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                  <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <strong style={{ fontSize: 16 }}>{a.data.apartment?.display_name || 'Untitled apartment'}</strong>
                    <span className="w-hint">{a.ref ? `${a.ref} · submitted ${fmtDate(a.submitted_at)}` : `Draft · last saved ${fmtDate(a.updated_at)}`}</span>
                    {a.admin_comment && (a.status === 'more_info' || a.status === 'rejected') && <span className="w-hint">Niket: “{a.admin_comment}”</span>}
                  </div>
                  <AppBadge s={a.status} />
                  <Link className={'w-btn small ' + (a.status === 'draft' || a.status === 'more_info' ? '' : 'ghost')} to={`/register/${a.id}`}>
                    {a.status === 'draft' ? 'Continue' : a.status === 'more_info' ? 'Update application' : 'View status'}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="w-btn" onClick={start} disabled={busy}>{busy ? 'Starting…' : 'Start a new application'}</button>
            {isDemo && (
              <>
                <button type="button" className="w-btn ghost" onClick={() => { grantPreviewAccess('management'); nav('/', { replace: true }); }}>Open management portal</button>
                <button type="button" className="w-btn ghost" onClick={() => { grantPreviewAccess('resident'); nav('/resident', { replace: true }); }}>Open resident portal</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Privacy and terms: honest placeholders until Niket publishes the final documents. */
export function PolicyPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const privacy = kind === 'privacy';
  useEffect(() => { document.title = (privacy ? 'Privacy policy' : 'Terms of use') + ' · Niket'; }, [privacy]);
  return (
    <div className="p-center p-tone-res">
      <main className="p-card" style={{ maxWidth: 640 }}>
        <Wordmark color="#2A211C" roof="#B5532F" size={30} />
        <h1>{privacy ? 'Privacy policy' : 'Terms of use'}</h1>
        <div className="w-banner warn">The full {privacy ? 'privacy policy' : 'terms of use'} will be published here before Niket opens to the public.</div>
        {privacy
          ? <p>In short: Niket stores what you enter so your apartment can be verified and managed. Each apartment's data is kept separate, documents are stored privately, and only people your apartment authorises can see it.</p>
          : <p>In short: only an authorised representative of an apartment association may apply. The information you give must be true, and Niket may refuse or remove an apartment that is not genuine.</p>}
        <Link className="p-secondary" to="/register">Back</Link>
      </main>
    </div>
  );
}
