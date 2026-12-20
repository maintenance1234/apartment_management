import { useEffect } from 'react';
import { Link } from '../lib/nav';
import { OtpForm } from './OtpForm';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Wordmark, Skyline, Help, codeHint, contactWord } from './Brand';

/** #/resident/login: owners, tenants and family members. Mobile first. */
export function ResidentLogin({ note }: { note?: string }) {
  useEffect(() => { document.title = 'Welcome to your community · Niket'; }, []);
  return (
    <div className="r-page p-tone-res">
      <Skyline />
      <header className="r-head">
        <Wordmark color="#2A211C" roof="#B5532F" size={40} />
        <span className="r-tag">Resident</span>
        <h1>Welcome to your <em>community</em></h1>
        <p>Everything your apartment needs in one place.</p>
      </header>
      <main className="r-card">
        <div>
          <h2>Sign in</h2>
          <p className="p-sub">{note ?? `Continue with Google or use the ${contactWord} your apartment invited.`}</p>
        </div>
        <GoogleSignInButton portal="resident" />
        <OtpForm hint={codeHint} samples="resident" />
        <div className="r-more">
          <Link className="r-ghost" to="/resident/request">Request apartment access</Link>
          <Help summary="Not invited yet, or stuck? Contact your apartment management">
            <p>Your apartment's committee or office adds residents. Ask them to send you an invitation to your {contactWord},
              or to share their access link so you can request access.</p>
          </Help>
        </div>
      </main>
    </div>
  );
}
