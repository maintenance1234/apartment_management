import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Link } from '../lib/nav';
import { DEMO_CODE, DEMO_PEOPLE, resetDemo } from '../lib/demo';
import { maskPhone } from '../lib/validate';
import { firebaseSettings } from '../lib/firebase';

/** Preview helper: who to sign in as, where to go, and a way to start over. Only exists in demo builds. */
export function DemoBar() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const residentOnly = document.documentElement.dataset.only === 'resident';
  const home = document.documentElement.dataset.start || '/management/login';
  const resident = pathname.startsWith('/resident') && !pathname.startsWith('/resident/login');
  return (
    <div className={'demo' + (resident ? ' up' : '')}>
      {open && (
        <div className="demo-panel" role="dialog" aria-label="About this preview">
          <strong>Preview with a sample apartment</strong>
          {firebaseSettings()
            ? <p>Sign-in codes come from <b>Firebase</b> (project {firebaseSettings()!.projectId}). {firebaseSettings()!.sampleTestNumbers ? <>These numbers are Firebase test numbers, so use the code you gave them there.</> : <>Add these numbers as Firebase test numbers to sign in as them.</>} Any other verified number signs in as a new user who can register an apartment.</p>
            : <p>Sign in with any of these numbers. The one-time code is always <b>{DEMO_CODE}</b>. Any other number works too, as a brand-new user who can register an apartment.</p>}
          <ul>{DEMO_PEOPLE.map((p) => <li key={p.phone}><span>{maskPhone(p.phone).replace('xxx xx', p.phone.slice(5, 8) + ' ' + p.phone.slice(8, 10))}</span><small>{p.name}, {p.what}</small></li>)}</ul>
          <div className="demo-links">
            {!residentOnly && <Link to="/management/login" onClick={() => setOpen(false)}>Management login</Link>}
            <Link to="/resident/login" onClick={() => setOpen(false)}>Resident login</Link>
            {!residentOnly && <Link to="/register" onClick={() => setOpen(false)}>Register an apartment</Link>}
            {!residentOnly && <Link to="/platform" onClick={() => setOpen(false)}>Niket review</Link>}
          </div>
          <button type="button" className="demo-reset" onClick={() => { resetDemo(); setOpen(false); navigate(home, { replace: true }); }}>Reset sample data and sign out</button>
        </div>
      )}
      <button type="button" className="demo-pill" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Preview: sample data'}</button>
    </div>
  );
}
