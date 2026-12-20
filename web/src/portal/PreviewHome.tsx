import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { Link } from '../lib/nav';
import { isDemo } from '../lib/mode';
import { DEMO_PEOPLE } from '../lib/demo';
import { Wordmark } from './Brand';

/** Where a preview opens: pick a side of Niket to try. Only exists in preview builds. */
export function PreviewHome() {
  useEffect(() => { document.title = 'Niket preview'; }, []);
  if (!isDemo) return <Navigate to="/" replace />;
  const only = document.documentElement.dataset.only;
  const resident = DEMO_PEOPLE.find((p) => p.sides.length === 1 && p.sides[0] === 'resident');
  const admin = DEMO_PEOPLE.find((p) => p.sides.includes('management'));
  return (
    <div className="p-center p-tone-res pv">
      <main className="pv-in">
        <Wordmark color="#2A211C" roof="#B5532F" size={40} />
        <h1>Try Niket</h1>
        <p className="pv-lead">A sample apartment, Sunrise Residency, with real screens and working sign-in. Pick a side.</p>
        <div className="pv-grid">
          <Link to="/resident/login" className="pv-card res">
            <strong>Resident app</strong>
            <span>What a resident sees: dues, complaints, notices. Built for phones, works everywhere.</span>
            <small>Sign in as {resident?.name.split(' ')[0]}, owner of A-302</small>
          </Link>
          {!only && (
            <Link to="/management/login" className="pv-card mgmt">
              <strong>Management portal</strong>
              <span>What the committee sees: complaints, maintenance, vendors, finance, residents, setup.</span>
              <small>Sign in as {admin?.name.split(' ')[0]}, primary administrator</small>
            </Link>
          )}
        </div>
        {!only && <p className="pv-more"><Link to="/register">Register a new apartment</Link><span aria-hidden="true"> · </span><Link to="/platform">Niket review team</Link></p>}
      </main>
    </div>
  );
}
