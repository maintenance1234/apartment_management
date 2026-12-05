import { Link } from 'react-router-dom';

export function Logo({ ink = '#1F3D66', roof = '#B5523A', sub = '#7A5A4E', size = 56, link = false }: { ink?: string; roof?: string; sub?: string; size?: number; link?: boolean }) {
  const inner = (
    <>
      <svg width={Math.round(size * 1.15)} height={Math.round(size * 0.38)} viewBox="0 0 110 36" aria-hidden="true">
        <path d="M10 32L55 6l45 26" fill="none" stroke={roof} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span lang="hi" style={{ fontFamily: "'Noto Sans Devanagari', sans-serif", fontWeight: 600, fontSize: size, lineHeight: 1.1, color: ink, marginTop: -Math.round(size * 0.12) }}>निकेत</span>
      <span style={{ marginTop: Math.round(size * 0.16), fontSize: Math.max(10, Math.round(size * 0.22)), letterSpacing: '.5em', paddingLeft: '.5em', color: sub }}>NIKET</span>
    </>
  );
  const style = { display: 'inline-flex', flexDirection: 'column' as const, alignItems: 'center', textDecoration: 'none', lineHeight: 1 };
  return link ? <Link to="/" aria-label="Niket, back to the shelf" style={style}>{inner}</Link> : <div role="img" aria-label="Niket" style={style}>{inner}</div>;
}
