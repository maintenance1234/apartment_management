import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { COVERS } from '../covers';
import { TABS, canOpen } from '../theme';
import { useSession } from '../session';
import { Logo } from '../components/Logo';

/** The module tiles ("vinyl covers"). Each opens one area of the management portal. */
export function Shelf() {
  const { role } = useSession();
  const open = TABS.filter((t) => canOpen(t.key, role));
  return (
    <div className="row">
      {open.map((t) => (
        <Link key={t.key} className="tile" to={'/' + t.key} aria-label={`Open ${t.name}`}>
          {COVERS[t.cover]}
          <div className="plank" />
        </Link>
      ))}
    </div>
  );
}

export function Landing() {
  const { role, associationName, email, signOut, mode } = useSession();
  useEffect(() => { document.title = 'Niket'; }, []);
  const open = TABS.filter((t) => canOpen(t.key, role));
  return (
    <div className="shelf-page">
      <div className="topbar">
        <span>{associationName} · {role}</span>
        <span style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <span>{email}</span>
          {mode === 'live' && <button type="button" className="link" style={{ color: '#1F3D66' }} onClick={signOut}>Sign out</button>}
        </span>
      </div>
      <header style={{ display: 'flex', justifyContent: 'center', padding: '24px 24px 0' }}><Logo /></header>
      <main className="shelf-main">
        <h1 className="sr-only">Choose a tab</h1>
        <div className="row">
          {open.map((t) => (
            <Link key={t.key} className="tile" to={'/' + t.key} aria-label={`Open ${t.name}`}>
              {COVERS[t.cover]}
              <div className="plank" />
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
