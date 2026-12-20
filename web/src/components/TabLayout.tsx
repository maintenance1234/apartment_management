import { useEffect, type ReactNode, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { tab, ICON, canOpen, type TabKey } from '../theme';
import { useSession } from '../session';

/** One module page inside the management shell: title, what it's for, its main action, then the content. */
export function TabLayout({ k, primary, flow, children }: { k: TabKey; primary?: ReactNode; flow?: ReactNode; children: ReactNode }) {
  const t = tab(k);
  const { associationName } = useSession();
  useEffect(() => { document.title = `${t.name} · ${associationName} · Niket`; }, [t.name, associationName]);
  const vars = { '--bg': '#FFFFFF', '--ink': t.ink, '--muted': t.muted, '--accent': t.accent } as CSSProperties;
  return (
    <div className="tab" style={vars}>
      <header className="tab-head">
        <span className="tab-icon" aria-hidden="true">
          <svg viewBox="0 0 100 100" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
            {ICON[k].map((d) => <path key={d} d={d} />)}
          </svg>
        </span>
        <div className="tab-title">
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        {primary && <div className="tab-primary">{primary}</div>}
      </header>
      {flow && <p className="tab-flow">{flow}</p>}
      <main className="tab-body">{children}</main>
    </div>
  );
}

/** Link to another module, but only when this person can open it; otherwise plain text (no dead links). */
export function TabLink({ to, children }: { to: TabKey; children: ReactNode }) {
  const { role } = useSession();
  return canOpen(to, role) ? <Link className="x" to={'/' + to}>{children}</Link> : <span>{children}</span>;
}

export function Status({ color, children }: { color: string; children: ReactNode }) {
  return <span className="st"><span className="dot" style={{ background: color }} />{children}</span>;
}

export function Alert({ msg }: { msg: string }) {
  return msg ? <p className="err" role="alert">{msg}</p> : null;
}

export const GREEN = '#2F7A45', RED = '#B42318', BLUE = '#2D5BA8', AMBER = '#B7791F';
