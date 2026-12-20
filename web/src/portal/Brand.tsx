import type { ReactNode } from 'react';
import { channel, CODE_LENGTH } from '../lib/auth';

export const codeHint = channel === 'sms' ? `Enter the ${CODE_LENGTH}-digit code sent by SMS.` : `Enter the ${CODE_LENGTH}-digit code from the email we sent.`;
/** "mobile number" once SMS is connected, "email address" until then. */
export const contactWord = channel === 'sms' ? 'mobile number' : 'email address';
export const supportEmail = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || '';

/** The निकेत wordmark with its roof mark, as on the approved login designs. */
export function Wordmark({ color, roof, size = 44, stacked = true }: { color: string; roof: string; size?: number; stacked?: boolean }) {
  const mark = (
    <svg width={Math.round(size * 1.45)} height={Math.round(size * 0.5)} viewBox="0 0 64 22" aria-hidden="true">
      <path d="M4 20 L32 4 L60 20" fill="none" stroke={roof} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M46 12 V5 H51 V15" fill="none" stroke={roof} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  return (
    <span role="img" aria-label="Niket" style={{ display: 'inline-flex', flexDirection: stacked ? 'column' : 'row', alignItems: 'center', gap: stacked ? 2 : 12 }}>
      {mark}
      <span lang="hi" style={{ fontFamily: "'Tiro Devanagari Hindi', serif", fontSize: size, lineHeight: 1.15, color }}>निकेत</span>
    </span>
  );
}

/** Help text that opens on demand: real information, not a dead link. */
export function Help({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="p-help">
      <summary>{summary}</summary>
      <div>{children}</div>
    </details>
  );
}

/** The spray-paint skyline behind the resident screens (Option B). Decorative only. */
export function Skyline({ tags = true }: { tags?: boolean }) {
  return (
    <svg className="r-sky" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <filter id="nkSpray" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={2} result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale={7} /></filter>
        <filter id="nkHaze" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation={16} /></filter>
        <pattern id="nkWin" width="26" height="34" patternUnits="userSpaceOnUse"><rect x="7" y="8" width="12" height="16" rx="1.5" fill="#D9A88E" fillOpacity="0.55" /></pattern>
        <g id="nkSky">
          <rect x="0" y="600" width="140" height="300" /><rect x="150" y="480" width="110" height="420" /><rect x="172" y="452" width="40" height="28" rx="6" />
          <rect x="270" y="640" width="160" height="260" /><rect x="440" y="560" width="120" height="340" /><rect x="570" y="690" width="150" height="210" />
          <rect x="730" y="620" width="130" height="280" /><rect x="870" y="520" width="170" height="380" /><rect x="900" y="494" width="44" height="26" rx="6" />
          <rect x="1050" y="650" width="120" height="250" /><rect x="1180" y="450" width="140" height="450" /><rect x="1268" y="418" width="6" height="32" />
          <rect x="1330" y="580" width="110" height="320" />
        </g>
      </defs>
      <circle cx="1170" cy="200" r="120" fill="#F2C27A" fillOpacity="0.45" filter="url(#nkHaze)" />
      <circle cx="1170" cy="200" r="78" fill="#EFB665" fillOpacity="0.55" filter="url(#nkSpray)" />
      <g fill="#EFB665" fillOpacity="0.5"><rect x="1140" y="270" width="5" height="70" rx="2.5" /><rect x="1168" y="276" width="4" height="46" rx="2" /><rect x="1196" y="268" width="5" height="88" rx="2.5" /></g>
      <use href="#nkSky" fill="#E7C2AD" fillOpacity="0.5" filter="url(#nkHaze)" />
      <use href="#nkSky" fill="#EBCDBB" filter="url(#nkSpray)" />
      <use href="#nkSky" fill="url(#nkWin)" />
      {tags && <g fontFamily="Kalam, cursive" fontWeight={700}>
        <text x="1196" y="560" fontSize="40" fill="#B5532F" fillOpacity="0.75" transform="rotate(-8 1196 560)" lang="hi">निकेत</text>
        <text x="40" y="560" fontSize="34" fill="#B5532F" fillOpacity="0.55" transform="rotate(-5 40 560)">home sweet block</text>
      </g>}
    </svg>
  );
}
