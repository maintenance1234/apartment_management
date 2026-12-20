import { useEffect } from 'react';
import { OtpForm } from './OtpForm';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Wordmark, Help, codeHint, supportEmail, contactWord } from './Brand';

const Tick = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', marginTop: 1 }}>
    <path d="M5 12.5 L10 17 L19 7" fill="none" stroke="#A9C9B4" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** #/management/login: committee members and facility managers. No public sign-up. */
export function ManagementLogin() {
  useEffect(() => { document.title = 'Apartment Management Portal · Niket'; }, []);
  return (
    <div className="m-page">
      <aside className="m-aside">
        <svg className="m-art" viewBox="0 0 600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
          <defs><pattern id="mgGrid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#F3EFE6" strokeOpacity="0.05" /></pattern></defs>
          <rect width="600" height="900" fill="url(#mgGrid)" />
          <g fill="none" stroke="#A9C9B4" strokeOpacity="0.22" strokeWidth="1.5">
            <rect x="300" y="520" width="110" height="380" /><rect x="420" y="420" width="130" height="480" /><rect x="200" y="640" width="90" height="260" />
            <path d="M300 560H410M300 600H410M300 640H410M300 680H410M300 720H410M300 760H410M300 800H410M300 840H410" />
            <path d="M420 460H550M420 500H550M420 540H550M420 580H550M420 620H550M420 660H550M420 700H550M420 740H550M420 780H550M420 820H550M420 860H550" />
            <path d="M355 520V900M485 420V900M245 640V900M462 420V392H500V420" />
          </g>
        </svg>
        <div className="m-brand">
          <Wordmark color="#F3EFE6" roof="#A9C9B4" size={30} stacked={false} />
          <span className="m-tag">Management</span>
        </div>
        <div className="m-copy">
          <h1>Apartment Management Portal</h1>
          <p>Manage your apartment operations.</p>
          <ul>
            <li><Tick />Invitation-only access for committee members and facility managers</li>
            <li><Tick />Every approval and change is recorded in an audit log</li>
            <li><Tick />Your apartment's data stays separate from every other apartment</li>
          </ul>
        </div>
      </aside>

      <main className="m-main p-tone-mgmt">
        <div className="m-form">
          <div>
            <h2>Sign in</h2>
            <p className="p-sub">Continue with Google or use the {contactWord} your administrator invited.</p>
          </div>
          <GoogleSignInButton portal="management" />
          <OtpForm hint={codeHint} samples="management" />
          <div className="m-links">
            <Help summary="Can't sign in? Recover your account">
              <p>Niket has no passwords to reset. If you changed your {contactWord}, or your invitation expired, ask your apartment's
                primary administrator to send a new invitation. If you are the primary administrator, contact Niket support.</p>
            </Help>
            {supportEmail
              ? <p>Need help? <a href={`mailto:${supportEmail}`}>Contact Niket support</a></p>
              : <p>Need help? Ask your apartment's primary administrator.</p>}
          </div>
          <div className="m-note">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', marginTop: 1 }}>
              <rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="#2F5D46" strokeWidth="1.8" /><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#2F5D46" strokeWidth="1.8" />
            </svg>
            <span>There's no public sign-up here. Management accounts are created by invitation from your apartment's administrator.</span>
          </div>
        </div>
      </main>
    </div>
  );
}
