import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { Access } from '../lib/types';
import { Wordmark } from './Brand';

/** Signed in, but the server says this person may not open this portal. Changing the address doesn't help. */
export function NoAccess({ portal, access, email, signOut }: { portal: 'management' | 'resident'; access: Access[]; email: string; signOut: () => void }) {
  useEffect(() => { document.title = 'No access · Niket'; }, []);
  const other = access.some((a) => a.status === 'active' && a.portal !== portal);
  const mgmt = portal === 'management';
  return (
    <div className={'p-center ' + (mgmt ? 'p-tone-mgmt' : 'p-tone-res')}>
      <main className="p-card" aria-labelledby="na-h">
        <Wordmark color={mgmt ? '#1C2420' : '#2A211C'} roof={mgmt ? '#2F5D46' : '#B5532F'} size={34} />
        <h1 id="na-h">{mgmt ? 'No management access' : 'No resident access yet'}</h1>
        <p>
          {mgmt
            ? `You're signed in as ${email}, but this account doesn't have an active management role in any apartment. Management access is given only by invitation.`
            : `You're signed in as ${email}, but this account isn't linked to a flat yet. Open the invitation your apartment sent you, or request access.`}
        </p>
        <div className="p-actions">
          {other && <Link className="p-primary" to={mgmt ? '/resident' : '/'}>{mgmt ? 'Go to the resident portal' : 'Go to the management portal'}</Link>}
          {!mgmt && <Link className={other ? 'p-secondary' : 'p-primary'} to="/resident/request">Request apartment access</Link>}
          <button type="button" className="p-secondary" onClick={signOut}>Sign out</button>
        </div>
      </main>
    </div>
  );
}
