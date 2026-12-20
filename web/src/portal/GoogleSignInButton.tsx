import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signInWithGoogle } from '../lib/auth';
import { googleAuthAvailable, type AuthPortal } from '../lib/firebase';
import { friendly } from '../lib/validate';

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none' }}>
    <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
    <path fill="#FBBC05" d="M5.29 14.3a7.22 7.22 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.1z" />
    <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.58 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
  </svg>
);

export function GoogleSignInButton({
  portal,
  label = 'Continue with Google',
  showDivider = true,
}: {
  portal: AuthPortal;
  label?: string;
  showDivider?: boolean;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!googleAuthAvailable()) return null;

  async function onClick() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle(portal);
      if (portal === 'management') navigate('/', { replace: true });
      else if (portal === 'resident') navigate('/resident', { replace: true });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-google-wrap">
      <button type="button" className="p-google" onClick={onClick} disabled={busy}>
        <GoogleMark />
        <span>{busy ? 'Signing in…' : label}</span>
      </button>
      {error && <p className="p-msg bad" role="alert">{error}</p>}
      {showDivider && (
        <div className="p-divider" aria-hidden="true">
          <span>or use a one-time code</span>
        </div>
      )}
    </div>
  );
}
