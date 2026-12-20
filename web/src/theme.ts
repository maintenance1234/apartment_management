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

const LOOK = { bg: '#F6F5F0', ink: '#1C2420', muted: '#5B635E', accent: '#2F5D46', coverBg: '#E6EFE9', coverInk: '#2F5D46',
  display: { fontFamily: "'Instrument Serif', Georgia, serif", fontWeight: 400, letterSpacing: '-.01em' } as CSSProperties };

export const TABS: Theme[] = [
  { key: 'complaints', cover: 'Complaints', name: 'Complaints', title: 'Complaints', track: '01', release: 'MVP', subtitle: 'Every issue in the building, from first report to resolved.', ...LOOK, roles: ALL },
  { key: 'maintenance', cover: 'Maintenance', name: 'Maintenance', title: 'Maintenance schedule', track: '02', release: '1.1', subtitle: 'Planned and recurring work, and every AMC before it expires.', ...LOOK, roles: ALL },
  { key: 'vendors', cover: 'Vendors', name: 'Vendors & work orders', title: 'Vendors & work orders', track: '03', release: '1.1', subtitle: 'The people who do the work, and the jobs you send them.', ...LOOK, roles: STAFF },
  { key: 'finance', cover: 'Finance', name: 'Finance', title: 'Finance', track: '04', release: '1.2', subtitle: 'Maintenance bills, payments received and expenses to approve.', ...LOOK, roles: MONEY },
  { key: 'notices', cover: 'Notices', name: 'Notices', title: 'Notices', track: '05', release: 'MVP', subtitle: 'Announcements to every resident, or to one block.', ...LOOK, roles: ALL },
  { key: 'meetings', cover: 'Meetings', name: 'Meetings', title: 'Meetings', track: '06', release: '1.1', subtitle: 'Meetings, approved minutes and the decisions taken.', ...LOOK, roles: ALL },
  { key: 'documents', cover: 'Documents', name: 'Documents', title: 'Documents', track: '07', release: '1.1', subtitle: 'Approved files, with access set by role.', ...LOOK, roles: ALL },
  { key: 'residents', cover: 'Residents', name: 'Residents & flats', title: 'Residents & flats', track: '08', release: 'MVP', subtitle: 'Who lives where, and requests to join.', ...LOOK, roles: COMMITTEE },
  { key: 'settings', cover: 'Settings', name: 'Settings', title: 'Settings', track: '09', release: 'MVP', subtitle: 'Committee roles and the record of every change.', ...LOOK, roles: ['admin'] },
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
