import { useEffect, type ReactNode, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { TABS, tab, ICON, canOpen, type TabKey } from '../theme';
import { useSession } from '../session';
import { Logo } from './Logo';

export function TabLayout({ k, primary, flow, children }: { k: TabKey; primary?: ReactNode; flow: ReactNode; children: ReactNode }) {
  const t = tab(k);
  const { role, associationName } = useSession();
  useEffect(() => { document.title = `${t.name} · Niket`; }, [t.name]);
  const open = TABS.filter((x) => canOpen(x.key, role));
  const i = open.findIndex((x) => x.key === k);
  const prev = open[i - 1], next = open[i + 1];
  const vars = { '--bg': t.bg, '--ink': t.ink, '--muted': t.muted, '--accent': t.accent } as CSSProperties;
  return (
    <div className="tab" style={vars}>
      <div className="wrap">
        <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '16px 32px', padding: '22px 0 48px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
            <Logo ink={t.ink} roof={t.accent} sub={t.muted} size={30} link />
            <Link className="back" to="/">← Shelf</Link>
          </div>
          <span style={{ fontSize: 12, letterSpacing: '.08em', color: t.muted }}>{associationName.toUpperCase()} · TRACK {t.track}</span>
        </header>
        <section style={{ display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'flex-end', paddingBottom: 56 }}>
          <div className="hero-cover" aria-hidden="true" style={{ flex: '0 0 auto', width: 168, height: 168, background: t.coverBg, color: t.coverInk, display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: `0 18px 30px -18px color-mix(in oklch, ${t.coverBg} 70%, black)`, border: k === 'documents' ? '1px solid #D9D5C8' : undefined }}>
            <svg viewBox="0 0 100 100" width="92" height="92" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
              {ICON[k].map((d) => <path key={d} d={d} />)}
            </svg>
          </div>
          <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h1 style={{ margin: 0, ...t.display, fontSize: 'clamp(52px, 7vw, 96px)', lineHeight: 0.95, color: t.accent }}>{t.title}</h1>
            <p style={{ margin: 0, fontSize: 19, lineHeight: 1.45, maxWidth: 560 }}>{t.subtitle}</p>
          </div>
          {primary && <div style={{ flex: '0 0 auto' }}>{primary}</div>}
        </section>
        <p style={{ margin: '0 0 40px', paddingTop: 18, borderTop: `1px solid ${t.ink}`, fontSize: 14, color: t.muted, maxWidth: 820, lineHeight: 1.6 }}>{flow}</p>
        <main>{children}</main>
        <footer style={{ display: 'flex', justifyContent: 'space-between', gap: 24, marginTop: 96, paddingTop: 24, borderTop: `1px solid ${t.ink}` }}>
          <PagerLink to={prev ? '/' + prev.key : '/'} label={prev ? '← Previous track' : '← Back to'} name={prev ? prev.name : 'The shelf'} />
          <PagerLink to={next ? '/' + next.key : '/'} label={next ? 'Next track →' : 'Back to →'} name={next ? next.name : 'The shelf'} right />
        </footer>
      </div>
    </div>
  );
}

function PagerLink({ to, label, name, right }: { to: string; label: string; name: string; right?: boolean }) {
  return (
    <Link to={to} style={{ color: 'var(--ink)', textDecoration: 'none', display: 'flex', flexDirection: 'column', gap: 4, textAlign: right ? 'right' : 'left' }}>
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>{label}</span>
      <span style={{ fontSize: 22, fontWeight: 500 }}>{name}</span>
    </Link>
  );
}

/** Link to another tab, but only when this person can open it; otherwise plain text (no dead links). */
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

export const GREEN = '#16875B', RED = '#D23A2A', BLUE = '#2A5BD7', AMBER = '#C48A00';
