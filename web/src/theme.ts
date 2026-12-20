import type { CSSProperties } from 'react';

export type TabKey = 'complaints' | 'maintenance' | 'vendors' | 'finance' | 'notices' | 'meetings' | 'documents' | 'residents' | 'settings';
export type Role = 'admin' | 'treasurer' | 'committee' | 'facility' | 'resident';

export interface Theme {
  key: TabKey; cover: string; name: string; title: string; track: string; release: string; subtitle: string;
  bg: string; ink: string; muted: string; accent: string; coverBg: string; coverInk: string;
  display: CSSProperties; font?: string;
  /** Who can open the tab. Matches the database rules; the server enforces them regardless. */
  roles: Role[];
}

const ALL: Role[] = ['admin', 'treasurer', 'committee', 'facility', 'resident'];
const STAFF: Role[] = ['admin', 'treasurer', 'committee', 'facility'];
// facility managers run operations but never see money or the people directory
const MONEY: Role[] = ['admin', 'treasurer', 'committee', 'resident'];
const COMMITTEE: Role[] = ['admin', 'treasurer', 'committee'];

export const TABS: Theme[] = [
  { key: 'complaints', cover: 'Complaints', name: 'Complaints', title: 'Complaints', track: '01', release: 'MVP', subtitle: 'Every issue in the building, from first report to closed.',
    bg: '#F4F6FF', ink: '#101A4A', muted: '#4A5486', accent: '#1736D6', coverBg: '#1736D6', coverInk: '#FFFFFF',
    display: { fontFamily: "'Instrument Sans', sans-serif", fontWeight: 400, letterSpacing: '-.04em' }, roles: ALL },
  { key: 'maintenance', cover: 'Maintenance', name: 'Maintenance', title: 'Maintenance', track: '02', release: '1.1', subtitle: 'Planned and recurring work, and every AMC before it expires.',
    bg: '#F0F7F3', ink: '#0B2B24', muted: '#3F5E56', accent: '#0F7A60', coverBg: '#0F6E56', coverInk: '#E6FBF2',
    display: { fontFamily: 'Anton, sans-serif', textTransform: 'uppercase', letterSpacing: '.005em' }, font: 'Anton', roles: ALL },
  { key: 'vendors', cover: 'Vendors', name: 'Vendors and staff', title: 'Vendors & staff', track: '03', release: '1.1', subtitle: 'Work orders, contracts, quotes and the people who do the work.',
    bg: '#FFF8E8', ink: '#2A1F05', muted: '#6B5A2E', accent: '#995800', coverBg: '#F7B21A', coverInk: '#1C1C1A',
    display: { fontFamily: "'Playfair Display', serif", fontStyle: 'italic', fontWeight: 500, letterSpacing: '-.02em' }, font: 'Playfair+Display:ital,wght@1,500;1,600', roles: STAFF },
  { key: 'finance', cover: 'Finance', name: 'Finance', title: 'Finance', track: '04', release: '1.2', subtitle: 'Dues, receipts and expenses.',
    bg: '#FFF5F0', ink: '#22100A', muted: '#6E4A3E', accent: '#BE2E14', coverBg: '#12101A', coverInk: '#F7A23A',
    display: { fontFamily: 'Anton, sans-serif', textTransform: 'uppercase' }, font: 'Anton', roles: MONEY },
  { key: 'notices', cover: 'Notices', name: 'Notices', title: 'Notices', track: '05', release: 'MVP', subtitle: 'One-way announcements to every block.',
    bg: '#F8F2FF', ink: '#2A1556', muted: '#5F4C86', accent: '#8B2FC9', coverBg: '#3A1E7A', coverInk: '#FFD6F3',
    display: { fontFamily: 'Yellowtail, cursive', fontWeight: 400 }, font: 'Yellowtail', roles: ALL },
  { key: 'meetings', cover: 'Meetings', name: 'Meetings', title: 'Meetings', track: '06', release: '1.1', subtitle: 'Agendas, minutes, decisions and polls.',
    bg: '#F3F2FF', ink: '#26206A', muted: '#5A5590', accent: '#5B4BD6', coverBg: '#C9C3F7', coverInk: '#2A2470',
    display: { fontFamily: "'Instrument Sans', sans-serif", fontWeight: 400, textTransform: 'uppercase', letterSpacing: '.01em' }, roles: ALL },
  { key: 'documents', cover: 'Documents', name: 'Documents', title: 'The Documents Edition', track: '07', release: '1.1', subtitle: 'Approved files, with access set by role.',
    bg: '#F8F6EF', ink: '#1C1A14', muted: '#5E5A4C', accent: '#0F6E56', coverBg: '#FAFAF6', coverInk: '#1C1A14',
    display: { fontFamily: "'Space Mono', monospace", fontWeight: 700, letterSpacing: '-.03em' }, font: 'Space+Mono:wght@400;700', roles: ALL },
  { key: 'residents', cover: 'Residents', name: 'Residents', title: 'Residents', track: '08', release: 'MVP', subtitle: 'People and flats. Every other tab links back here.',
    bg: '#FFF6F0', ink: '#2B1A22', muted: '#6E5560', accent: '#C8502A', coverBg: '#F2795B', coverInk: '#2B1209',
    display: { fontFamily: "'Playfair Display', serif", fontStyle: 'italic', fontWeight: 500 }, font: 'Playfair+Display:ital,wght@1,500;1,600', roles: COMMITTEE },
  { key: 'settings', cover: 'Settings', name: 'Settings', title: 'Settings', track: '09', release: 'MVP', subtitle: 'Admins only. Configures every tab; no day-to-day work here.',
    bg: '#F3F2EF', ink: '#161514', muted: '#5C5A55', accent: '#B8400F', coverBg: '#161514', coverInk: '#F2F2F0',
    display: { fontFamily: "'Archivo Black', sans-serif", textTransform: 'uppercase', letterSpacing: '-.01em' }, font: 'Archivo+Black', roles: ['admin'] },
];

export const tab = (k: TabKey) => TABS.find((t) => t.key === k)!;
export const canOpen = (k: TabKey, role: Role | null) => !!role && tab(k).roles.includes(role);
export const isStaff = (r: Role | null) => r === 'admin' || r === 'treasurer' || r === 'committee' || r === 'facility';
export const isTreasurer = (r: Role | null) => r === 'admin' || r === 'treasurer';

export const ICON: Record<TabKey, string[]> = {
  complaints: ['M14 18h72a6 6 0 0 1 6 6v40a6 6 0 0 1-6 6H44l-18 16V70H14a6 6 0 0 1-6-6V24a6 6 0 0 1 6-6z', 'M50 30v20'],
  maintenance: ['M62 22a16 16 0 0 0-20 20L18 66a7 7 0 0 0 10 10l24-24a16 16 0 0 0 20-20l-10 10-9-1-1-9z', 'M80 58a30 30 0 0 1-22 30', 'M58 82v7h7'],
  vendors: ['M24 46a26 26 0 0 1 52 0', 'M18 46h64v8H18z', 'M44 22v14M56 22v14', 'M26 66h48v24H26z', 'M40 66v-6h20v6M26 76h48'],
  finance: ['M50 14a38 38 0 1 0 0.01 0z', 'M36 34h28M36 44h28M40 34c14 0 14 20 0 20h-4l22 20'],
  notices: ['M14 42v18h12l34 18V24L26 42z', 'M26 60l6 20h10l-6-20', 'M72 38a14 14 0 0 1 0 26M80 30a26 26 0 0 1 0 42'],
  meetings: ['M24 56a26 14 0 1 0 52 0a26 14 0 1 0-52 0', 'M42 54l6 6 12-12', 'M43 22a7 7 0 1 0 14 0a7 7 0 1 0-14 0'],
  documents: ['M24 10h36l18 18v62H24z', 'M60 10v18h18', 'M34 46h34M34 58h34M34 70h22'],
  residents: ['M20 92V22h40v70M60 40h22v52M12 92h78', 'M30 34h6M44 34h6M30 50h6M44 50h6M30 66h6M44 66h6M68 54h6M68 70h6', 'M36 92V80h8v12'],
  settings: ['M37 50a13 13 0 1 0 26 0a13 13 0 1 0-26 0', 'M50 10v12M50 78v12M10 50h12M78 50h12M22 22l9 9M69 69l9 9M78 22l-9 9M31 69l-9 9', 'M22 50a28 28 0 1 0 56 0a28 28 0 1 0-56 0'],
};
