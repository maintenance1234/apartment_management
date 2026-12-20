import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { acceptInvitation, invitationPreview } from '../lib/api';
import type { InvitationPreview } from '../lib/types';
import { ROLE_LABEL } from '../lib/roles';
import { friendly } from '../lib/validate';
import { OtpForm } from './OtpForm';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Wordmark, codeHint } from './Brand';

const STATUS: Record<InvitationPreview['status'], string> = {
  sent: '', accepted: 'This invitation has already been used.', pending_activation: 'This invitation has already been used.',
  active: 'This invitation has already been used.', expired: 'This invitation has expired. Ask your apartment to reissue it.',
  revoked: 'This invitation was cancelled. Ask your apartment for a new one.',
};

/** #/invite/:token. Sign in with the number or email the invitation was sent to, then accept it. */
export function AcceptInvite({ signedIn, email, onAccepted, signOut }: { signedIn: boolean; email: string; onAccepted: () => Promise<void>; signOut: () => void }) {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const [inv, setInv] = useState<InvitationPreview | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Accept your invitation · Niket'; }, []);
  useEffect(() => {
    if (!signedIn) return;
    if (!/^[0-9a-f]{48}$/.test(token)) { setInv(null); return; }
    invitationPreview(token).then(setInv, (e) => setError(friendly(e)));
  }, [signedIn, token]);

  async function accept() {
    if (!inv || busy) return;
    setBusy(true); setError('');
    try {
      await acceptInvitation(token);
      await onAccepted();
      nav(inv.portal === 'management' ? '/' : '/resident', { replace: true });
    } catch (e) { setError(friendly(e)); setBusy(false); }
  }

  const mgmt = inv?.portal === 'management';
  return (
    <div className={'p-center ' + (mgmt ? 'p-tone-mgmt' : 'p-tone-res')}>
      <main className="p-card" aria-labelledby="ai-h">
        <Wordmark color={mgmt ? '#1C2420' : '#2A211C'} roof={mgmt ? '#2F5D46' : '#B5532F'} size={34} />
        <h1 id="ai-h">Accept your invitation</h1>
        {!signedIn && (
          <>
            <p>Sign in with the Google account, mobile number, or email address the invitation was sent to.</p>
            <GoogleSignInButton portal="register" />
            <OtpForm hint={codeHint} samples="none" />
          </>
        )}
        {signedIn && inv === undefined && !error && <p aria-busy="true">Checking your invitation…</p>}
        {signedIn && inv === null && <p className="p-msg bad" role="alert">This invitation link is not valid. Check that you opened the whole link.</p>}
        {signedIn && inv && (
          <>
            <dl className="p-facts">
              <div><dt>Apartment</dt><dd>{inv.apartment_name}</dd></div>
              <div><dt>Role</dt><dd>{ROLE_LABEL[inv.role]}</dd></div>
              {inv.block && <div><dt>Flat</dt><dd>{inv.block}-{inv.number}</dd></div>}
              <div><dt>Invited</dt><dd>{inv.full_name}</dd></div>
            </dl>
            {STATUS[inv.status] && <p className="p-msg bad" role="alert">{STATUS[inv.status]}</p>}
            {inv.status === 'sent' && !inv.matches_you && (
              <p className="p-msg bad" role="alert">You're signed in as {email}, but this invitation was sent to a different mobile number or email. Sign out and sign in with that one.</p>
            )}
            {inv.status === 'sent' && inv.matches_you && (
              <>
                <p className="p-sub">By accepting, you agree to Niket's terms and privacy notice for {inv.apartment_name}.</p>
                <button type="button" className="p-primary" onClick={accept} disabled={busy}>{busy ? 'Accepting…' : 'Accept and continue'}</button>
              </>
            )}
          </>
        )}
        {error && <p className="p-msg bad" role="alert">{error}</p>}
        {signedIn && <button type="button" className="p-secondary" onClick={signOut}>Sign out</button>}
      </main>
    </div>
  );
}
