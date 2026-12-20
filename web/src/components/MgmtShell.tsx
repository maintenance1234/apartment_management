import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { NavLink, Link } from '../lib/nav';
import { TABS, ICON, canOpen } from '../theme';
import { useSession } from '../session';
import { ROLE_LABEL } from '../lib/roles';
import { Wordmark } from '../portal/Brand';
import { SOON } from '../pages/ComingSoon';

const EXTRA: Record<string, string[]> = {
  overview: ['M14 50 50 18l36 32', 'M24 42v42h52V42', 'M42 84V60h16v24'],
  setup: ['M50 30a20 20 0 1 0 0.01 0z', 'M50 8v12M50 80v12M8 50h12M80 50h12M20 20l9 9M71 71l9 9M80 20l-9 9M29 71l-9 9'],
  soon: ['M50 14a36 36 0 1 0 0.01 0z', 'M50 30v22l14 10'],
};
const Glyph = ({ d }: { d: string[] }) => (
  <svg viewBox="0 0 100 100" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d.map((p) => <path key={p} d={p} />)}</svg>
);

/** Management portal frame: a dark-green sidebar (the login's panel) with every area, and the page beside it. */
export function MgmtShell({ children }: { children: ReactNode }) {
  const { role, memberRole, associationName, apartmentCode, email, name, signOut, hasResident } = useSession();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo({ top: 0 }); }, [loc.pathname]);
  const modules = TABS.filter((t) => canOpen(t.key, role));

  const nav = (
    <nav className="ms-nav" aria-label="Management portal">
      <NavLink to="/" end className="ms-link"><Glyph d={EXTRA.overview} />Overview</NavLink>
      {role === 'admin' && <NavLink to="/setup" className="ms-link"><Glyph d={EXTRA.setup} />Apartment setup</NavLink>}
      <p className="ms-group">Modules</p>
      {modules.map((t) => <NavLink key={t.key} to={'/' + t.key} className="ms-link"><Glyph d={ICON[t.key]} />{t.name}</NavLink>)}
      <p className="ms-group">Coming soon</p>
      {Object.entries(SOON).map(([k, v]) => <NavLink key={k} to={'/soon/' + k} className="ms-link soon"><Glyph d={EXTRA.soon} />{v.name}</NavLink>)}
    </nav>
  );

  return (
    <div className={'ms' + (open ? ' open' : '')}>
      <aside className="ms-side" aria-label="Sidebar">
        <div className="ms-brand">
          <Link to="/" aria-label="Overview"><Wordmark color="#F3EFE6" roof="#A9C9B4" size={24} stacked={false} /></Link>
          <span className="ms-apt">{associationName}{apartmentCode ? <small>{apartmentCode}</small> : null}</span>
        </div>
        {nav}
        <div className="ms-me">
          <span className="ms-av" aria-hidden="true">{(name || email || '?').replace(/^\+91/, '').slice(0, 1).toUpperCase()}</span>
          <span className="ms-who"><strong>{name || email}</strong><small>{memberRole ? ROLE_LABEL[memberRole] : 'Management'}</small></span>
          <div className="ms-me-actions">
            {hasResident && <Link to="/resident" className="ms-small">Resident portal</Link>}
            <button type="button" className="ms-small" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </aside>
      <div className="ms-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
      <div className="ms-main">
        <header className="ms-top">
          <button type="button" className="ms-menu" aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={open ? 'M6 6l12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
          </button>
          <Wordmark color="#1C2420" roof="#2F5D46" size={22} stacked={false} />
        </header>
        <div className="ms-page" key={loc.pathname}>{children}</div>
      </div>
    </div>
  );
}
