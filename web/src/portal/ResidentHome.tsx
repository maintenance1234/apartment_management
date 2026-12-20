import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { Access } from '../lib/types';
import { ROLE_LABEL } from '../lib/roles';
import { Wordmark, Skyline } from './Brand';

/** #/resident: the resident portal's front door. Its modules arrive in the next milestones. */
export function ResidentHome({ home, hasManagement, signOut }: { home: Access; hasManagement: boolean; signOut: () => void }) {
  useEffect(() => { document.title = `${home.apartment_name} · Niket`; }, [home.apartment_name]);
  return (
    <div className="r-page p-tone-res">
      <Skyline />
      <header className="r-bar">
        <Wordmark color="#2A211C" roof="#B5532F" size={26} stacked={false} />
        <button type="button" className="p-secondary small" onClick={signOut}>Sign out</button>
      </header>
      <main className="r-card wide">
        <p className="p-sub">{home.apartment_name}</p>
        <h1 className="r-hello">Flat {home.block}-{home.number}</h1>
        <p className="p-sub">{ROLE_LABEL[home.role]}</p>
        <div className="p-empty">
          <strong>Your resident portal is being set up</strong>
          <p>Complaints, maintenance payments, facility bookings, visitors and notices will appear here as your apartment turns them on.</p>
        </div>
        {hasManagement && <Link className="p-secondary" to="/">Open the management portal</Link>}
      </main>
    </div>
  );
}
