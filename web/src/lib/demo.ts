// Demo backend: the whole site running against an in-browser sample apartment, for local development and the
// hosted preview. It mirrors the live API's shape and the database's main permission rules, so screens behave the
// same way. Data lives in this browser (localStorage) and can be reset at any time. Never used on the live site.
import type * as L from './apiLive';
import type * as T from './types';
import { portalOf, type MemberRole, type Portal } from './roles';
import { isDemo } from './mode';
import {
  auth as firebaseAuth,
  canSyncToFirestore,
  loadUserRecordsFromFirestore,
  syncApplicationToFirestore,
  syncComplaintToFirestore,
  syncNoticeToFirestore,
} from './firebase';

export const DEMO_CODE = '123456';
export type DemoSide = 'management' | 'resident';
export const DEMO_PEOPLE: { phone: string; name: string; what: string; sides: DemoSide[] }[] = [
  { phone: '+919876543210', name: 'Priya Sharma', what: 'Primary administrator', sides: ['management'] },
  { phone: '+919900011122', name: 'Meera Shah', what: 'Treasurer, and owner of B-201', sides: ['management', 'resident'] },
  { phone: '+918888800001', name: 'Suresh Kumar', what: 'Facility manager', sides: ['management'] },
  { phone: '+919123456789', name: 'Arjun Rao', what: 'Resident, owner of A-302', sides: ['resident'] },
  { phone: '+919000000001', name: 'Niket reviewer', what: 'Niket platform team', sides: ['management'] },
];

// ---------------------------------------------------------------- store
interface User { id: string; phone: string | null; email: string | null; name: string | null }
interface Membership { id: string; association_id: string; user_id: string; role: MemberRole; portal: Portal; occupancy: 'owner' | 'tenant' | null; status: T.Member['status']; flat_id: string | null; correction_note: string | null; created_at: string }
interface Apartment extends T.AssociationFull { invite_code: string }
interface Inv { id: string; association_id: string; role: MemberRole; portal: Portal; flat_id: string | null; full_name: string; phone: string | null; email: string | null; token: string; expires_at: string; accepted_at: string | null; accepted_by: string | null; revoked_at: string | null; created_at: string }
type A<X> = X & { association_id: string };
interface Store {
  v: 3; session: string | null; users: User[]; platform: string[]; apartments: Apartment[]; memberships: Membership[];
  blocks: A<T.Block>[]; floors: A<T.Floor>[]; flats: A<T.FlatFull>[]; invitations: Inv[];
  complaints: A<T.Complaint>[]; events: A<T.ComplaintEvent>[]; vendors: A<T.Vendor>[]; tasks: A<T.Task>[]; workOrders: A<T.WorkOrder>[];
  meetings: A<T.Meeting>[]; decisions: A<T.Decision & { created_at: string }>[]; expenses: A<T.Expense>[]; dues: A<T.Due>[]; notices: A<T.Notice>[];
  docs: A<T.Doc>[]; audit: A<T.AuditEntry>[];
  applications: (T.Application & { applicant: string })[]; appDocs: T.AppDocument[]; appHistory: (T.AppHistory & { application_id: string })[];
  seq: { ticket: number; order: number; receipt: number; audit: number; hist: number };
}

const KEY = 'niket-demo-data-v3';
const SESSION_KEY = 'niket-demo-tab-user';
const LAST_KEY = 'niket-demo-last-user';
const store = (kind: 'local' | 'session') => { try { return kind === 'local' ? window.localStorage : window.sessionStorage; } catch { return null; } };
// randomUUID needs a secure context, which some previews (a file opened in a sandboxed frame) lack
const uid = (): string => {
  if (typeof crypto.randomUUID === 'function') { try { return crypto.randomUUID(); } catch { /* fall back below */ } }
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
const iso = (daysFromNow = 0, h = 0) => new Date(Date.now() + daysFromNow * 864e5 + h * 36e5).toISOString();
const ymd = (d: number) => iso(d).slice(0, 10);
const month = (offset = 0) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset); return d.toISOString().slice(0, 10); };
const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
const blobs = new Map<string, string>(); // uploaded files, for this tab only

let S: Store = isDemo ? load() : (null as unknown as Store); // never touched on the live site
const listeners = new Set<() => void>();

// The sample data is shared by every tab of this browser (localStorage), so a new tab opens where you left off,
// and a change in one tab shows up in the others. Who is signed in is kept per tab, and a new tab starts as
// whoever signed in last, so you can still sit in two tabs as two different people.

function save() {
  const { session, ...data } = S;
  try { store('local')?.setItem(KEY, JSON.stringify({ ...data, session: null })); } catch { /* storage full or blocked: keep in memory */ }
  try {
    store('session')?.setItem(SESSION_KEY, session ?? '');
    if (session) store('local')?.setItem(LAST_KEY, session);
  } catch { /* keep in memory */ }
}
function load(): Store {
  let data: Store | null = null;
  try { const raw = store('local')?.getItem(KEY); if (raw) { const x = JSON.parse(raw) as Store; if (x.v === 3) data = x; } } catch { /* fall through to a fresh seed */ }
  const fresh = !data;
  const s = data ?? seed();
  const own = store('session')?.getItem(SESSION_KEY);
  const last = store('local')?.getItem(LAST_KEY);
  const id = own !== null && own !== undefined ? own : last; // '' means this tab signed out on purpose
  s.session = id && s.users.some((u) => u.id === id) ? id : null;
  if (fresh) { try { store('local')?.setItem(KEY, JSON.stringify({ ...s, session: null })); } catch { /* keep in memory */ } }
  return s;
}
/** Start the demo again from the sample apartment, for every tab. */
export function resetDemo() {
  try { store('local')?.removeItem(LAST_KEY); store('session')?.removeItem(SESSION_KEY); } catch { /* keep in memory */ }
  S = seed(); S.session = null; save(); listeners.forEach((f) => f());
}
// Another tab changed the data (or reset it): take its version, keep this tab's own signed-in person.
if (isDemo) {
  window.addEventListener('storage', (e) => {
    if (e.storageArea !== store('local')) return;
    if (e.key === KEY && e.newValue) {
      try {
        const next = JSON.parse(e.newValue) as Store; const keep = S.session;
        if (next.v !== 3) return;
        S = { ...next, session: keep && next.users.some((u) => u.id === keep) ? keep : null };
        listeners.forEach((f) => f());
      } catch { /* ignore a half-written value */ }
    }
  });
}

const ok = <R,>(v: R): Promise<R> => { save(); return Promise.resolve(structuredClone(v)); };
const fail = (m: string): Promise<never> => Promise.reject(new Error(m));
const me = () => S.users.find((u) => u.id === S.session) ?? null;
const myM = (a: string, portal?: Portal) => S.memberships.find((m) => m.association_id === a && m.user_id === S.session && m.status === 'active' && (!portal || m.portal === portal));
const mgmtRole = (a: string) => myM(a, 'management')?.role ?? null;
const isStaff = (a: string) => !!mgmtRole(a);
const isCommittee = (a: string) => ['primary_admin', 'president', 'secretary', 'treasurer', 'committee'].includes(mgmtRole(a) ?? '');
const isTreasurer = (a: string) => ['primary_admin', 'treasurer'].includes(mgmtRole(a) ?? '');
const isAdmin = (a: string) => ['primary_admin', 'president', 'secretary'].includes(mgmtRole(a) ?? '');
const myFlats = (a: string) => S.memberships.filter((m) => m.association_id === a && m.user_id === S.session && m.status === 'active' && m.portal === 'resident' && m.flat_id).map((m) => m.flat_id!);
const isPlatform = () => !!S.session && S.platform.includes(S.session);
const log = (a: string, action: string, table: string) => S.audit.unshift({ id: S.seq.audit++, association_id: a, actor: S.session, action, table_name: table, at: iso() });
const norm = (p: string | null | undefined) => (p ?? '').replace(/\D/g, '').slice(-10);
const invStatus = (i: Inv): T.Invitation['status'] => {
  if (i.revoked_at) return 'revoked';
  if (i.accepted_at) { const m = S.memberships.find((x) => x.association_id === i.association_id && x.user_id === i.accepted_by && x.portal === i.portal); return m?.status === 'active' ? 'active' : m?.status === 'pending' ? 'pending_activation' : m ? 'revoked' : 'accepted'; }
  return i.expires_at <= iso() ? 'expired' : 'sent';
};

// ---------------------------------------------------------------- Firestore sync (active when signed in via Firebase)
let hydratedUid: string | null = null;
const canMirror = () => {
  if (!isDemo || !canSyncToFirestore()) return false;
  const fbUser = firebaseAuth?.currentUser;
  const u = me();
  if (!fbUser || !u) return false;
  return u.id === fbUser.uid || (!!fbUser.email && u.email?.toLowerCase() === fbUser.email.toLowerCase());
};
const mirrorApp = (x: T.Application) => {
  if (!canMirror()) return;
  void syncApplicationToFirestore({
    id: x.id,
    apartmentName: x.data.apartment?.display_name || undefined,
    city: x.data.apartment?.city || undefined,
    status: x.status,
    step: x.step,
    ref: x.ref || undefined,
  }).catch((err) => console.error('Could not sync application to Firestore:', err));
};
const mirrorComplaint = (c: A<T.Complaint>) => {
  if (!canMirror()) return;
  void syncComplaintToFirestore({
    id: c.id,
    ticketNo: c.ticket_no,
    issue: c.issue,
    location: c.location,
    block: c.block || undefined,
    status: c.status,
  }).catch((err) => console.error('Could not sync complaint to Firestore:', err));
};
const mirrorNotice = (n: A<T.Notice>) => {
  if (!canMirror()) return;
  void syncNoticeToFirestore({
    id: n.id,
    title: n.title,
    body: n.body || undefined,
    audience: n.audience,
  }).catch((err) => console.error('Could not sync notice to Firestore:', err));
};
export async function hydrateFromFirestore() {
  if (!isDemo || !canSyncToFirestore()) return;
  const fbUser = firebaseAuth?.currentUser;
  if (!fbUser || hydratedUid === fbUser.uid) return;
  hydratedUid = fbUser.uid;
  try {
    const records = await loadUserRecordsFromFirestore();
    const apt = S.apartments[0];
    let changed = false;

    if (apt) {
      for (const c of records.complaints) {
        if (S.complaints.some((x) => x.id === c.id)) continue;
        S.complaints.unshift({
          id: c.id,
          association_id: apt.id,
          ticket_no: c.ticketNo,
          flat_id: null,
          raised_by: S.session,
          issue: c.issue,
          location: c.location,
          block: c.block ?? null,
          assignee: null,
          status: c.status,
          sla_due_at: iso(1),
          resolved_at: c.status === 'resolved' ? (c.createdAt ?? iso()) : null,
          created_at: c.createdAt ?? iso(),
        });
        S.seq.ticket = Math.max(S.seq.ticket, c.ticketNo + 1);
        changed = true;
      }

      for (const n of records.notices) {
        if (S.notices.some((x) => x.id === n.id)) continue;
        S.notices.unshift({
          id: n.id,
          association_id: apt.id,
          title: n.title,
          body: n.body ?? '',
          audience: n.audience,
          published_at: n.createdAt ?? iso(),
        });
        changed = true;
      }
    }

    for (const a of records.applications) {
      if (S.applications.some((x) => x.id === a.id)) continue;
      S.applications.unshift({
        id: a.id,
        ref: a.ref ?? null,
        status: a.status,
        step: a.step,
        data: {
          apartment: {
            display_name: a.apartmentName ?? '',
            city: a.city ?? '',
          },
        },
        admin_comment: null,
        association_id: null,
        submitted_at: a.status === 'draft' ? null : (a.createdAt ?? iso()),
        updated_at: a.updatedAt ?? iso(),
        created_at: a.createdAt ?? iso(),
        applicant: S.session ?? fbUser.uid,
      });
      changed = true;
    }

    if (changed) {
      save();
      listeners.forEach((f) => f());
    }
  } catch (err) {
    hydratedUid = null;
    console.error('Could not hydrate records from Firestore:', err);
  }
}

// ---------------------------------------------------------------- sign-in
export const demoAuth = {
  user: () => me(),
  onChange: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; },
  sendCode: async (contact: string) => {
    await new Promise((r) => setTimeout(r, 80));
    if (!/^\+91[6-9]\d{9}$/.test(contact) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
      throw new Error('Enter a valid 10-digit Indian mobile number or email address.');
    }
  },
  verifyCode: async (contact: string, code: string) => {
    await new Promise((r) => setTimeout(r, 80));
    if (code !== DEMO_CODE) throw new Error(`That code is wrong or has expired. In this preview the code is always ${DEMO_CODE}.`);
    demoAuth.signInVerified(contact);
  },
  /** Sign in a contact (phone or email) that has been verified. A new contact becomes a new user. */
  signInVerified: (contact: string) => {
    const isMail = contact.includes('@');
    const cleanContact = isMail ? contact.toLowerCase().trim() : contact;
    let u = S.users.find((x) => (isMail ? x.email?.toLowerCase() === cleanContact : x.phone === cleanContact));
    if (!u) {
      u = { id: uid(), phone: isMail ? null : cleanContact, email: isMail ? cleanContact : null, name: null };
      S.users.push(u);
    }
    S.session = u.id; save(); listeners.forEach((f) => f());
  },
  /** Sign in a user verified by Firebase Google Authentication. */
  signInGoogle: (profile: { uid: string; email: string | null; name: string | null; phone: string | null }, previewPortal?: DemoSide) => {
    const email = profile.email?.toLowerCase().trim() || null;
    let u = S.users.find((x) => x.id === profile.uid || (email && x.email?.toLowerCase() === email));
    if (!u) {
      u = { id: profile.uid, phone: profile.phone, email, name: profile.name };
      S.users.push(u);
    } else {
      if (!u.email && email) u.email = email;
      if (!u.name && profile.name) u.name = profile.name;
      if (!u.phone && profile.phone) u.phone = profile.phone;
    }
    S.session = u.id;
    if (previewPortal) {
      const apt = S.apartments[0];
      if (apt) {
        const existing = S.memberships.find((m) => m.association_id === apt.id && m.user_id === u.id && m.portal === previewPortal);
        if (existing) {
          existing.status = 'active';
        } else if (previewPortal === 'management') {
          S.memberships.push({
            id: uid(), association_id: apt.id, user_id: u.id, role: 'primary_admin', portal: 'management',
            occupancy: null, status: 'active', flat_id: null, correction_note: null, created_at: iso(),
          });
        } else {
          const flat = S.flats.find((f) => f.association_id === apt.id && f.block === 'A' && f.number === '302') ?? S.flats[0];
          S.memberships.push({
            id: uid(), association_id: apt.id, user_id: u.id, role: 'owner', portal: 'resident',
            occupancy: 'owner', status: 'active', flat_id: flat?.id ?? null, correction_note: null, created_at: iso(),
          });
        }
      }
    }
    save(); listeners.forEach((f) => f());
    void hydrateFromFirestore();
  },
  /** Preview-only helper so a Google-authenticated user can explore the sample apartment. */
  grantPreviewRole: (portal: DemoSide) => {
    const u = me();
    const apt = S.apartments[0];
    if (!u || !apt) return;
    const existing = S.memberships.find((m) => m.association_id === apt.id && m.user_id === u.id && m.portal === portal);
    if (existing) {
      existing.status = 'active';
    } else if (portal === 'management') {
      S.memberships.push({
        id: uid(), association_id: apt.id, user_id: u.id, role: 'primary_admin', portal: 'management',
        occupancy: null, status: 'active', flat_id: null, correction_note: null, created_at: iso(),
      });
    } else {
      const flat = S.flats.find((f) => f.association_id === apt.id && f.block === 'A' && f.number === '302') ?? S.flats[0];
      S.memberships.push({
        id: uid(), association_id: apt.id, user_id: u.id, role: 'owner', portal: 'resident',
        occupancy: 'owner', status: 'active', flat_id: flat?.id ?? null, correction_note: null, created_at: iso(),
      });
    }
    save(); listeners.forEach((f) => f());
  },
  signOut: () => {
    hydratedUid = null;
    const was = S.session; S.session = null; save();
    try { if (was && store('local')?.getItem(LAST_KEY) === was) store('local')?.removeItem(LAST_KEY); } catch { /* keep in memory */ }
    listeners.forEach((f) => f());
  },
};

// ---------------------------------------------------------------- account level (same names as the live API)
export const myMemberships: typeof L.myMemberships = () => ok(S.memberships.filter((m) => m.user_id === S.session).map((m) => {
  const a = S.apartments.find((x) => x.id === m.association_id)!;
  return { id: m.id, association_id: m.association_id, role: m.role, portal: m.portal, status: m.status, flat_id: m.flat_id, correction_note: m.correction_note, association: { id: a.id, name: a.name, locality: a.locality } };
}));
export const myAccess: typeof L.myAccess = () => ok(S.memberships.filter((m) => m.user_id === S.session).map((m) => {
  const a = S.apartments.find((x) => x.id === m.association_id)!;
  const f = S.flats.find((x) => x.id === m.flat_id);
  return { association_id: a.id, apartment_name: a.name, apartment_code: a.apartment_code, portal: m.portal, role: m.role, status: m.status, flat_id: m.flat_id,
    block: f?.block ?? null, number: f?.number ?? null, setup_step: m.portal === 'management' ? a.setup_step : null, setup_completed_at: m.portal === 'management' ? a.setup_completed_at : null };
}));
export const myName: typeof L.myName = () => ok(me()?.name ?? null);
export const updateMyName: typeof L.updateMyName = (n) => { const u = me(); if (!u) return fail('Sign in first'); u.name = n; return ok({ id: u.id }); };
export const amPlatformAdmin: typeof L.amPlatformAdmin = () => ok(isPlatform());

export const joinAssociation: typeof L.joinAssociation = (code, block, number, occupancy) => {
  if (!S.session) return fail('Sign in first');
  const a = S.apartments.find((x) => x.invite_code === code);
  if (!a) return fail('That invite link is not valid');
  const f = S.flats.find((x) => x.association_id === a.id && x.block === block.trim().toUpperCase() && x.number === number.trim().toUpperCase());
  if (!f) return fail('That flat is not in this building');
  const ex = S.memberships.find((m) => m.association_id === a.id && m.user_id === S.session && m.portal === 'resident');
  if (ex && !['pending', 'rejected'].includes(ex.status)) return fail('You already have resident access here, or it was removed. Contact your apartment management.');
  if (ex) Object.assign(ex, { flat_id: f.id, occupancy, role: occupancy, status: 'pending', correction_note: null });
  else S.memberships.push({ id: uid(), association_id: a.id, user_id: S.session, role: occupancy, portal: 'resident', occupancy, status: 'pending', flat_id: f.id, correction_note: null, created_at: iso() });
  return ok('ok');
};

const findInv = (token: string) => S.invitations.find((i) => i.token === token);
const matches = (i: Inv) => { const u = me(); return !!u && ((!!i.phone && norm(i.phone) === norm(u.phone)) || (!!i.email && i.email === u.email)); };
export const invitationPreview: typeof L.invitationPreview = async (token) => {
  const i = findInv(token); if (!i) return null;
  const a = S.apartments.find((x) => x.id === i.association_id)!; const f = S.flats.find((x) => x.id === i.flat_id);
  return structuredClone({ apartment_name: a.name, role: i.role, portal: i.portal, block: f?.block ?? null, number: f?.number ?? null, full_name: i.full_name, status: invStatus(i), matches_you: matches(i) });
};
export const acceptInvitation: typeof L.acceptInvitation = (token) => {
  const i = findInv(token);
  if (!S.session) return fail('Sign in first');
  if (!i) return fail('This invitation link is not valid');
  if (i.revoked_at) return fail('This invitation was cancelled. Ask your apartment for a new one.');
  if (i.accepted_at) return fail('This invitation has already been used');
  if (i.expires_at <= iso()) return fail('This invitation has expired. Ask your apartment to reissue it.');
  if (!matches(i)) return fail('This invitation was sent to a different mobile number. Sign in with that one.');
  const ex = S.memberships.find((m) => m.association_id === i.association_id && m.user_id === S.session && m.portal === i.portal);
  if (ex?.status === 'active') return fail('You already have this access');
  const occupancy = i.role === 'owner' || i.role === 'tenant' ? i.role : null;
  if (ex) Object.assign(ex, { role: i.role, flat_id: i.flat_id, occupancy, status: 'active', correction_note: null });
  else S.memberships.push({ id: uid(), association_id: i.association_id, user_id: S.session, role: i.role, portal: i.portal, occupancy, status: 'active', flat_id: i.flat_id, correction_note: null, created_at: iso() });
  i.accepted_at = iso(); i.accepted_by = S.session;
  const u = me()!; if (!u.name) u.name = i.full_name;
  const f = S.flats.find((x) => x.id === i.flat_id); if (f && f.occupancy_status === 'vacant') f.occupancy_status = 'occupied';
  log(i.association_id, 'insert', 'memberships');
  return ok(i.association_id);
};

function newInvitation(a: string, role: MemberRole, flat: string | null, name: string, phone: string | null, email: string | null) {
  const p = phone ? '+91' + norm(phone) : null; const e = email?.toLowerCase().trim() || null;
  if (!p && !e) throw new Error('Add a mobile number or an email address');
  const portal = portalOf(role);
  if (portal === 'resident' && !S.flats.some((f) => f.id === flat && f.association_id === a)) throw new Error('Choose a flat in this apartment');
  if (S.memberships.some((m) => m.association_id === a && m.portal === portal && m.status === 'active' && S.users.some((u) => u.id === m.user_id && ((p && norm(u.phone) === norm(p)) || (e && u.email === e)))))
    throw new Error(`This person already has ${portal} access to this apartment`);
  S.invitations.filter((i) => i.association_id === a && i.portal === portal && !i.accepted_at && !i.revoked_at && (i.phone ?? i.email) === (p ?? e) && i.expires_at <= iso()).forEach((i) => { i.revoked_at = iso(); });
  if (S.invitations.some((i) => i.association_id === a && i.portal === portal && !i.accepted_at && !i.revoked_at && (i.phone ?? i.email) === (p ?? e)))
    throw new Error('This person already has an open invitation. Revoke or reissue it instead.');
  const inv: Inv = { id: uid(), association_id: a, role, portal, flat_id: flat, full_name: name, phone: p, email: e, token: hex(24), expires_at: iso(7), accepted_at: null, accepted_by: null, revoked_at: null, created_at: iso() };
  S.invitations.unshift(inv); log(a, 'insert', 'invitations');
  return inv;
}

// ---------------------------------------------------------------- registration
const myApp = (id: string) => S.applications.find((x) => x.id === id && (x.applicant === S.session || isPlatform()));
const strip = ({ applicant: _a, ...x }: T.Application & { applicant: string }) => x;
const move = (id: string, to: T.AppStatus, comment: string | null) => {
  const x = S.applications.find((a) => a.id === id)!;
  S.appHistory.push({ id: S.seq.hist++, application_id: id, from_status: x.status, to_status: to, comment, at: iso() });
  x.status = to; x.updated_at = iso();
  if (to === 'more_info' || to === 'rejected') x.admin_comment = comment;
};
function problem(x: T.Application): string | null {
  const d = x.data;
  const need: [string | undefined, string][] = [[d.rep?.full_name, 'rep → full name'], [d.rep?.mobile, 'rep → mobile'], [d.rep?.email, 'rep → email'], [d.rep?.designation, 'rep → designation'],
    [d.apartment?.display_name, 'apartment → display name'], [d.apartment?.type, 'apartment → type'], [d.apartment?.address, 'apartment → address'], [d.apartment?.city, 'apartment → city'],
    [d.apartment?.district, 'apartment → district'], [d.apartment?.state, 'apartment → state'], [d.apartment?.pin, 'apartment → pin'], [d.association?.type, 'association → type'], [d.association?.designation, 'association → designation']];
  for (const [v, k] of need) if (!v?.trim()) return 'Fill in ' + k;
  if (!d.structure?.towers?.length) return 'Add at least one tower or block';
  const dc = d.declarations ?? {}; if (!(dc.authorised && dc.true_info && dc.verification && dc.terms)) return 'Tick all the declarations';
  if (!S.appDocs.some((z) => z.application_id === x.id && z.kind === 'authorisation')) return 'Upload the authorisation document';
  if (!S.appDocs.some((z) => z.application_id === x.id && z.kind === 'registration_certificate')) return 'Upload the registration certificate or alternative evidence';
  return null;
}
export const myApplications: typeof L.myApplications = () => ok(S.applications.filter((x) => x.applicant === S.session).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(strip));
export const getApplication: typeof L.getApplication = (id) => { const x = myApp(id); return x ? ok(strip(x)) : fail('Application not found'); };
export const createApplication: typeof L.createApplication = (data) => {
  if (!S.session) return fail('Sign in first');
  const x = { id: uid(), ref: null, status: 'draft' as const, step: 1, data, admin_comment: null, association_id: null, submitted_at: null, updated_at: iso(), created_at: iso(), applicant: S.session };
  S.applications.unshift(x); mirrorApp(x); return ok(strip(x));
};
export const saveApplication: typeof L.saveApplication = (id, data, step) => {
  const x = S.applications.find((a) => a.id === id && a.applicant === S.session);
  if (!x || !['draft', 'more_info'].includes(x.status)) return fail('This application can no longer be changed');
  Object.assign(x, { data: structuredClone(data), step, updated_at: iso() }); mirrorApp(x); return ok(strip(x));
};
export const submitApplication: typeof L.submitApplication = (id) => {
  const x = S.applications.find((a) => a.id === id && a.applicant === S.session);
  if (!x || !['draft', 'more_info'].includes(x.status)) return fail('This application cannot be submitted');
  const p = problem(x); if (p) return fail(p);
  x.ref ??= `APP-${new Date().getFullYear()}-${hex(3).toUpperCase()}`; x.submitted_at = iso(); move(id, 'submitted', null); mirrorApp(x); return ok(x.ref);
};
export const resubmitApplication: typeof L.resubmitApplication = (id) => {
  const x = S.applications.find((a) => a.id === id && a.applicant === S.session && a.status === 'more_info');
  if (!x) return fail('This application is not waiting for more information');
  const p = problem(x); if (p) return fail(p);
  move(id, 'submitted', 'Applicant sent more information'); mirrorApp(x); return ok({ id });
};
export const withdrawApplication: typeof L.withdrawApplication = (id) => {
  const x = S.applications.find((a) => a.id === id && a.applicant === S.session && ['draft', 'submitted', 'under_review', 'more_info'].includes(a.status));
  if (!x) return fail('This application cannot be withdrawn');
  move(id, 'withdrawn', null); mirrorApp(x); return ok({ id });
};
export const appHistory: typeof L.appHistory = (id) => ok(myApp(id) ? S.appHistory.filter((h) => h.application_id === id).map(({ application_id: _x, ...h }) => h) : []);
export const appDocuments: typeof L.appDocuments = (id) => ok(myApp(id) ? S.appDocs.filter((d) => d.application_id === id) : []);
export const uploadAppDocument: typeof L.uploadAppDocument = (appId, file, ext, kind) => {
  const x = S.applications.find((a) => a.id === appId && a.applicant === S.session && ['draft', 'more_info'].includes(a.status));
  if (!x) return fail("You don't have permission to do that.");
  const id = uid(); const path = `${appId}/${id}.${ext}`; blobs.set(path, URL.createObjectURL(file));
  S.appDocs.push({ id, application_id: appId, kind, name: file.name.slice(0, 120), storage_path: path, mime_type: file.type, size_bytes: file.size, created_at: iso() });
  return ok({ id });
};
export const removeAppDocument: typeof L.removeAppDocument = async (doc) => { S.appDocs = S.appDocs.filter((d) => d.id !== doc.id); save(); };
export const appDocumentLink: typeof L.appDocumentLink = (path) => { const u = blobs.get(path); return u ? Promise.resolve(u) : fail('This sample document has no file attached. Files you upload in the preview open here.'); };

// ---------------------------------------------------------------- Niket review
const normName = (t?: string) => (t ?? '').toLowerCase().replace(/(apartments?|residency|enclave|towers?|society|association|owners|[^a-z0-9])/g, '');
function dups(id: string): T.Duplicate[] {
  const me2 = S.applications.find((a) => a.id === id)!;
  const out: T.Duplicate[] = S.applications.filter((o) => o.id !== id && !['withdrawn', 'draft'].includes(o.status) &&
    ((o.data.apartment?.pin === me2.data.apartment?.pin && normName(o.data.apartment?.display_name) === normName(me2.data.apartment?.display_name)) || o.applicant === me2.applicant))
    .map((o) => ({ id: o.id, ref: o.ref ?? '', name: o.data.apartment?.display_name ?? '', status: o.status, reason: o.applicant === me2.applicant ? 'Same applicant' : 'Same PIN code and similar name' }));
  S.apartments.filter((a) => a.pin_code === me2.data.apartment?.pin && normName(a.name) === normName(me2.data.apartment?.display_name) && a.id !== me2.association_id)
    .forEach((a) => out.push({ id: null, ref: a.apartment_code, name: a.name, status: 'active workspace', reason: 'An apartment with this name and PIN code already exists' }));
  return out;
}
export const platformApplications: typeof L.platformApplications = (status, search) => {
  if (!isPlatform()) return ok([]);
  const q = (search ?? '').toLowerCase();
  return ok(S.applications.filter((a) => a.status !== 'draft' && (!status || a.status === status) &&
    (!q || [a.ref, a.data.apartment?.display_name, a.data.apartment?.city, a.data.apartment?.pin, a.data.rep?.full_name].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (b.submitted_at ?? '').localeCompare(a.submitted_at ?? ''))
    .map((a) => ({ id: a.id, ref: a.ref ?? '', status: a.status, apartment_name: a.data.apartment?.display_name ?? null, city: a.data.apartment?.city ?? null, pin: a.data.apartment?.pin ?? null,
      applicant_name: a.data.rep?.full_name ?? null, submitted_at: a.submitted_at, updated_at: a.updated_at, possible_duplicates: dups(a.id).length,
      apartment_code: S.apartments.find((x) => x.id === a.association_id)?.apartment_code ?? null })));
};
export const applicationDuplicates: typeof L.applicationDuplicates = (id) => ok(isPlatform() ? dups(id) : []);
export const reviewApplication: typeof L.reviewApplication = (id, action, comment) => {
  if (!isPlatform()) return fail('Only the Niket platform team can review applications');
  const x = S.applications.find((a) => a.id === id); if (!x) return fail('Application not found');
  const note = comment?.trim() || null;
  if (action === 'start_review' && x.status === 'submitted') move(id, 'under_review', note);
  else if (action === 'request_info' && ['submitted', 'under_review'].includes(x.status)) { if (!note) return fail('Say what information is needed'); move(id, 'more_info', note); }
  else if (action === 'reject' && ['submitted', 'under_review', 'more_info'].includes(x.status)) { if (!note) return fail('Give a reason for rejecting'); move(id, 'rejected', note); }
  else return fail(`That action is not possible while the application is ${x.status.replace('_', ' ')}`);
  return ok({ id });
};
export const approveApplication: typeof L.approveApplication = (id) => {
  if (!isPlatform()) return fail('Only the Niket platform team can approve applications');
  const x = S.applications.find((a) => a.id === id); if (!x) return fail('Application not found');
  if (x.status === 'active' && x.association_id) return ok({ association_id: x.association_id, apartment_code: S.apartments.find((a) => a.id === x.association_id)!.apartment_code, invite_token: null });
  if (!['submitted', 'under_review'].includes(x.status)) return fail('Only submitted applications can be approved');
  move(id, 'approved', null); move(id, 'provisioning', null);
  const d = x.data; const a = blankApartment(d.apartment?.display_name ?? 'New apartment');
  Object.assign(a, { legal_name: d.apartment?.legal_name || d.apartment?.display_name || null, address: d.apartment?.address ?? null, city: d.apartment?.city ?? null, locality: d.apartment?.city ?? null,
    district: d.apartment?.district ?? null, state: d.apartment?.state ?? null, pin_code: d.apartment?.pin ?? null, contact_email: d.apartment?.official_email?.toLowerCase() || null,
    facilities: Object.values(d.structure?.facilities ?? {}).flat().filter((f) => f !== 'None') });
  S.apartments.push(a);
  (d.structure?.towers ?? []).forEach((t, i) => {
    const name = t.name.trim().slice(0, 10).toUpperCase(); if (!name || S.blocks.some((b) => b.association_id === a.id && b.name === name)) return;
    const b = { id: uid(), association_id: a.id, name, sort: i + 1 }; S.blocks.push(b);
    for (let l = 1; l <= Math.min(200, Number(t.floors) || 0); l++) S.floors.push({ id: uid(), association_id: a.id, block_id: b.id, label: String(l), level: l });
  });
  const inv = newInvitation(a.id, 'primary_admin', null, d.rep?.full_name ?? 'Administrator', d.rep?.mobile ?? null, d.rep?.email ?? null);
  x.association_id = a.id; move(id, 'active', 'Workspace created and administrator invited');
  return ok({ association_id: a.id, apartment_code: a.apartment_code, invite_token: inv.token });
};
export const provisioningStatus: typeof L.provisioningStatus = async (id) => {
  const x = S.applications.find((a) => a.id === id); const a = S.apartments.find((z) => z.id === x?.association_id);
  if (!isPlatform() || !a) return null;
  const inv = S.invitations.filter((i) => i.association_id === a.id && i.role === 'primary_admin').sort((p, q) => q.created_at.localeCompare(p.created_at))[0];
  return { apartment_code: a.apartment_code, admin_invitation: inv ? invStatus(inv) : null, admin_active: S.memberships.some((m) => m.association_id === a.id && m.role === 'primary_admin' && m.status === 'active') };
};
export const reissueAdminInvitation: typeof L.reissueAdminInvitation = (id) => {
  if (!isPlatform()) return fail('Only the Niket platform team can do this');
  const x = S.applications.find((a) => a.id === id); if (!x?.association_id) return fail('This application has no workspace yet');
  if (S.memberships.some((m) => m.association_id === x.association_id && m.role === 'primary_admin' && m.status === 'active')) return fail('The administrator has already activated their account');
  S.invitations.filter((i) => i.association_id === x.association_id && i.role === 'primary_admin' && !i.accepted_at && !i.revoked_at).forEach((i) => { i.revoked_at = iso(); });
  return ok(newInvitation(x.association_id, 'primary_admin', null, x.data.rep?.full_name ?? 'Administrator', x.data.rep?.mobile ?? null, x.data.rep?.email ?? null).token);
};

// ---------------------------------------------------------------- one apartment (same shape as makeLiveApi)
export function makeDemoApi(a: string): L.Api {
  const ap = () => S.apartments.find((x) => x.id === a)!;
  const mine = <X extends { association_id: string }>(xs: X[]) => xs.filter((x) => x.association_id === a);
  const deny = () => fail("You don't have permission to do that.");
  const find = <X extends { id: string }>(xs: X[], i: string) => { const x = xs.find((r) => r.id === i); if (!x) throw new Error('Not found'); return x; };
  const strip = <X extends { association_id: string }>(xs: X[]) => xs.map(({ association_id: _a, ...r }) => r);
  const flatLabel = (id: string | null) => { const f = S.flats.find((x) => x.id === id); return f ? `${f.block}-${f.number}` : null; };

  return {
    complaints: () => ok(strip(mine(S.complaints).filter((c) => isStaff(a) || c.raised_by === S.session))),
    myComplaints: () => ok(strip(mine(S.complaints).filter((c) => isStaff(a) || c.raised_by === S.session))),
    createComplaint: (c) => {
      if (!myM(a)) return deny();
      if (!isStaff(a) && !myFlats(a).includes(c.flat_id ?? '')) return fail('You can only raise complaints for your own flat');
      const r = { id: uid(), association_id: a, ticket_no: S.seq.ticket++, raised_by: S.session, assignee: null, status: 'unassigned' as const, sla_due_at: iso(1), resolved_at: null, created_at: iso(), ...c };
      S.complaints.unshift(r); S.events.push({ id: uid(), association_id: a, complaint_id: r.id, kind: 'submitted', body: isStaff(a) ? 'Logged by the committee' : 'Submitted by the resident', internal: false, created_at: iso() });
      log(a, 'insert', 'complaints'); mirrorComplaint(r); return ok({ id: r.id });
    },
    updateComplaint: (i, p) => { if (!isStaff(a)) return deny(); const c = find(S.complaints, i); Object.assign(c, p); if (p.status === 'resolved') c.resolved_at = iso(); log(a, 'update', 'complaints'); mirrorComplaint(c); return ok({ id: i }); },
    events: (i) => ok(strip(S.events.filter((e) => e.complaint_id === i && (isStaff(a) || !e.internal)))),
    addEvent: (i, kind, body, internal = false) => { if (!isStaff(a)) return deny(); S.events.push({ id: uid(), association_id: a, complaint_id: i, kind, body, internal, created_at: iso() }); return ok({ id: i }); },
    tasks: () => ok(strip(mine(S.tasks)).sort((x, y) => x.next_due_on.localeCompare(y.next_due_on))),
    createTask: (t) => { if (!isStaff(a)) return deny(); S.tasks.push({ id: uid(), association_id: a, ...t }); log(a, 'insert', 'maintenance_tasks'); return ok({ id: 'x' }); },
    vendors: () => ok(isStaff(a) ? strip(mine(S.vendors)) : []),
    createVendor: (v) => { if (!isStaff(a)) return deny(); S.vendors.push({ id: uid(), association_id: a, ...v }); log(a, 'insert', 'vendors'); return ok({ id: 'x' }); },
    workOrders: () => ok(isStaff(a) ? strip(mine(S.workOrders)) : []),
    createWorkOrder: (w) => { if (!isStaff(a)) return deny(); const r = { id: uid(), association_id: a, order_no: S.seq.order++, vendor_id: w.vendor_id ?? null, complaint_id: w.complaint_id ?? null, task_id: w.task_id ?? null, status: 'open' as const, job_link: 'sent' as const, bill_inr: null, created_at: iso() };
      S.workOrders.unshift(r); log(a, 'insert', 'work_orders'); return ok({ id: r.id, order_no: r.order_no }); },
    updateWorkOrder: (i, p) => { if (!isStaff(a)) return deny(); Object.assign(find(S.workOrders, i), p); return ok({ id: i }); },
    expenses: () => ok(isCommittee(a) ? strip(mine(S.expenses)) : []),
    createExpense: (e) => { if (!isCommittee(a)) return deny(); S.expenses.unshift({ id: uid(), association_id: a, status: 'pending', created_by: S.session, approved_at: null, work_order_id: null, decision_id: null, ...e }); log(a, 'insert', 'expenses'); return ok({ id: 'x' }); },
    decideExpense: (i, status) => { if (!isTreasurer(a)) return deny(); const e = find(S.expenses, i);
      if (e.status !== 'pending') return fail('This expense has already been decided');
      if (e.created_by === S.session) return fail('You cannot approve an expense you created');
      Object.assign(e, { status, approved_at: iso() }); log(a, 'update', 'expenses'); return ok({ id: i }); },
    dues: () => ok(strip(mine(S.dues).filter((d) => isCommittee(a) || myFlats(a).includes(d.flat_id))).sort((x, y) => y.period.localeCompare(x.period))),
    generateDues: (p, amount) => { if (!isTreasurer(a)) return fail('Treasurer or admin only'); const per = p.slice(0, 8) + '01'; let n = 0;
      for (const f of mine(S.flats)) if (f.occupancy_status !== 'inactive' && !S.dues.some((d) => d.flat_id === f.id && d.period === per)) { n++;
        const holder = S.memberships.find((m) => m.flat_id === f.id && m.status === 'active');
        S.dues.push({ id: uid(), association_id: a, flat_id: f.id, period: per, billed_to: S.users.find((u) => u.id === holder?.user_id)?.name ?? `Flat ${f.block}-${f.number}`, amount_inr: amount, status: 'due', mode: null, receipt_no: null, paid_at: null, upi_link_sent_at: null }); }
      log(a, 'insert', 'dues'); return ok(n); },
    markPaid: (i, mode) => { if (!isTreasurer(a)) return deny(); const d = find(S.dues, i); if (d.status === 'paid') return fail('A paid due cannot be changed');
      Object.assign(d, { status: 'paid', mode, paid_at: iso(), receipt_no: S.seq.receipt++ }); log(a, 'update', 'dues'); const { association_id: _x, ...r } = d; return ok(r); },
    markUpiSent: (i) => { if (!isTreasurer(a)) return deny(); find(S.dues, i).upi_link_sent_at = iso(); return ok({ id: i }); },
    notices: () => { const blocks = myFlats(a).map(flatLabel).map((l) => l?.split('-')[0]); return ok(strip(mine(S.notices).filter((n) => isStaff(a) || n.audience === 'all' || blocks.includes(n.audience)))); },
    publishNotice: (n) => { if (!isStaff(a)) return deny(); const r = { id: uid(), association_id: a, published_at: iso(), ...n }; S.notices.unshift(r); log(a, 'insert', 'notices'); mirrorNotice(r); return ok({ id: r.id }); },
    meetings: () => ok(strip(mine(S.meetings))),
    createMeeting: (m) => { if (!isStaff(a)) return deny(); S.meetings.unshift({ id: uid(), association_id: a, minutes_approved: false, ...m }); log(a, 'insert', 'meetings'); return ok({ id: 'x' }); },
    approveMinutes: (i) => { if (!isStaff(a)) return deny(); find(S.meetings, i).minutes_approved = true; return ok({ id: i }); },
    decisions: () => ok(strip(mine(S.decisions)).map(({ created_at: _c, ...d }) => d)),
    createDecision: (d) => { if (!isStaff(a)) return deny(); S.decisions.unshift({ id: uid(), association_id: a, created_at: iso(), ...d }); return ok({ id: 'x' }); },
    documents: () => ok(strip(mine(S.docs).filter((d) => d.scope === 'all' || (d.scope === 'committee' && isStaff(a)) || (d.scope === 'treasurer' && isTreasurer(a))))),
    uploadDocument: (file, ext, scope, name) => { if (!isStaff(a)) return deny(); const id = uid(); const path = `${a}/${id}.${ext}`; blobs.set(path, URL.createObjectURL(file));
      S.docs.unshift({ id, association_id: a, name, source: 'Uploaded', scope, version: 1, storage_path: path, mime_type: file.type, size_bytes: file.size, created_at: iso() }); log(a, 'insert', 'documents'); return ok({ id }); },
    documentLink: (path) => { const u = blobs.get(path); return u ? Promise.resolve(u) : fail('This sample document has no file attached. Files you upload in the preview open here.'); },
    flats: () => ok(mine(S.flats).map((f) => ({ id: f.id, block: f.block, number: f.number }))),
    addFlats: () => fail('Add flats in Apartment setup → Floors & flats.'),
    directory: () => ok(isCommittee(a) ? mine(S.memberships).map((m) => { const u = S.users.find((x) => x.id === m.user_id); const f = S.flats.find((x) => x.id === m.flat_id);
      return { membership_id: m.id, user_id: m.user_id, full_name: u?.name ?? null, email: u?.phone ?? u?.email ?? null, block: f?.block ?? null, number: f?.number ?? null, role: m.role, portal: m.portal, occupancy: m.occupancy, status: m.status, correction_note: m.correction_note, created_at: m.created_at }; }) : []),
    setMember: (i, p) => { if (!isAdmin(a)) return deny(); const m = find(S.memberships, i);
      if (p.role && portalOf(p.role) !== m.portal) return fail('A role can only change within the same portal. Send a new invitation instead.');
      if (m.role === 'primary_admin' || p.role === 'primary_admin') return fail('Only the Niket platform team can change the primary administrator');
      if (m.user_id === S.session) return fail('You cannot change your own role or status');
      Object.assign(m, p); log(a, 'update', 'memberships'); return ok({ id: i }); },
    inviteCode: () => ok(isAdmin(a) ? ap().invite_code : (null as unknown as string)),
    rotateInvite: () => { if (!isAdmin(a)) return fail('Admins only'); ap().invite_code = hex(9); return ok(ap().invite_code); },
    association: () => ok({ id: a, name: ap().name, locality: ap().locality }),
    updateAssociation: (p) => { if (!isAdmin(a)) return deny(); Object.assign(ap(), p); log(a, 'update', 'associations'); return ok({ id: a }); },
    audit: () => ok(isAdmin(a) ? mine(S.audit).slice(0, 50).map(({ association_id: _x, ...r }) => r) : []),
    overview: async () => {
      if (!isStaff(a)) return null;
      const f = mine(S.flats).filter((x) => x.occupancy_status !== 'inactive'); const c = mine(S.complaints);
      return { towers: mine(S.blocks).length, floors: mine(S.floors).length, flats: f.length, residential: f.filter((x) => x.category === 'residential').length, commercial: f.filter((x) => x.category === 'commercial').length,
        occupied: f.filter((x) => x.occupancy_status === 'occupied').length, residents: mine(S.memberships).filter((m) => m.portal === 'resident' && m.status === 'active').length,
        committee: mine(S.memberships).filter((m) => m.portal === 'management' && m.status === 'active').length, pending_invitations: mine(S.invitations).filter((i) => invStatus(i) === 'sent').length,
        access_requests: mine(S.memberships).filter((m) => m.status === 'pending').length, open_complaints: c.filter((x) => x.status !== 'resolved').length,
        unassigned_complaints: c.filter((x) => x.status === 'unassigned').length, setup_step: ap().setup_step, setup_completed_at: ap().setup_completed_at };
    },
    associationFull: () => { const { invite_code: _i, ...x } = ap(); return ok(x); },
    updateProfile: (p) => { if (!isAdmin(a)) return deny(); Object.assign(ap(), p); log(a, 'update', 'associations'); return ok({ id: a }); },
    blocks: () => ok(strip(mine(S.blocks)).sort((x, y) => x.sort - y.sort)),
    addBlock: (name, sort) => { if (!isAdmin(a)) return deny(); if (mine(S.blocks).some((b) => b.name === name)) return fail('That already exists.'); const b = { id: uid(), association_id: a, name, sort }; S.blocks.push(b); log(a, 'insert', 'blocks'); return ok({ id: b.id, name, sort }); },
    renameBlock: (i, name) => { if (!isAdmin(a)) return deny(); if (mine(S.blocks).some((b) => b.name === name && b.id !== i)) return fail('That already exists.'); find(S.blocks, i).name = name; S.flats.filter((f) => f.block_id === i).forEach((f) => { f.block = name; }); return ok({ id: i }); },
    removeBlock: (i) => { if (!isAdmin(a)) return deny(); if (S.flats.some((f) => f.block_id === i)) return fail("This block has flats. Remove them first."); S.blocks = S.blocks.filter((b) => b.id !== i); S.floors = S.floors.filter((f) => f.block_id !== i); return ok([]); },
    floors: () => ok(strip(mine(S.floors)).sort((x, y) => x.level - y.level)),
    addFloors: (rows) => { if (!isAdmin(a)) return deny(); rows.forEach((r) => S.floors.push({ id: uid(), association_id: a, ...r })); return ok([]); },
    removeFloors: (ids) => { if (!isAdmin(a)) return deny(); if (S.flats.some((f) => f.floor_id && ids.includes(f.floor_id))) return fail('Those floors have flats. Remove the flats first.'); S.floors = S.floors.filter((f) => !ids.includes(f.id)); return ok([]); },
    flatsFull: () => ok(strip(mine(S.flats))),
    addFlatRows: (rows) => { if (!isAdmin(a)) return deny();
      for (const r of rows) { const b = find(S.blocks, r.block_id!); const n = r.number.toUpperCase(); if (S.flats.some((f) => f.block_id === r.block_id && f.number === n)) return fail(`Flat ${b.name}-${n} already exists.`); }
      rows.forEach((r) => S.flats.push({ id: uid(), association_id: a, ...r, number: r.number.toUpperCase(), block: find(S.blocks, r.block_id!).name })); log(a, 'insert', 'flats'); return ok([]); },
    updateFlat: (i, p) => { if (!isAdmin(a)) return deny(); Object.assign(find(S.flats, i), p); return ok({ id: i }); },
    removeFlat: (i) => { if (!isAdmin(a)) return deny(); if (S.memberships.some((m) => m.flat_id === i && m.status === 'active')) return fail('This flat has active residents. Remove them first or mark the flat inactive.'); S.flats = S.flats.filter((f) => f.id !== i); return ok([]); },
    invitations: () => ok(isAdmin(a) ? mine(S.invitations).map((i) => { const f = S.flats.find((x) => x.id === i.flat_id); return { id: i.id, role: i.role, portal: i.portal, full_name: i.full_name, phone: i.phone, email: i.email, block: f?.block ?? null, number: f?.number ?? null, status: invStatus(i), expires_at: i.expires_at, created_at: i.created_at }; }) : []),
    invite: async (x) => {
      if (!isAdmin(a)) throw new Error('Admins only');
      if (x.role === 'primary_admin') throw new Error('Only the Niket platform team can invite a primary administrator');
      const inv = newInvitation(a, x.role, x.flat ?? null, x.full_name, x.phone ?? null, x.email ?? null); save();
      return { invitation_id: inv.id, token: inv.token };
    },
    revokeInvitation: (i) => { if (!isAdmin(a)) return fail('Admins only'); const v = find(S.invitations, i); if (!v.accepted_at) v.revoked_at = iso(); return ok({ id: i }); },
    reissueInvitation: async (i) => {
      if (!isAdmin(a)) throw new Error('Admins only');
      const v = find(S.invitations, i); if (v.accepted_at) throw new Error('This invitation was already accepted');
      v.revoked_at = iso(); const n = newInvitation(a, v.role, v.flat_id, v.full_name, v.phone, v.email); save();
      return { invitation_id: n.id, token: n.token };
    },
    uploadLogo: (file, ext) => { if (!isAdmin(a)) return deny(); const path = `${a}/logo.${ext}`; blobs.set(path, URL.createObjectURL(file)); ap().logo_path = path; return ok(path); },
    logoLink: (path) => { const u = blobs.get(path); return u ? Promise.resolve(u) : fail('No logo yet.'); },
  };
}

// ---------------------------------------------------------------- the sample apartment
function blankApartment(name: string): Apartment {
  return { id: uid(), name, locality: null, apartment_code: 'NKT-' + hex(4).toUpperCase(), legal_name: null, address: null, city: null, district: null, state: null, pin_code: null,
    contact_email: null, contact_phone: null, logo_path: null, facilities: [], notify_email: true, notify_sms: false, setup_step: 0, setup_completed_at: null, invite_code: hex(9) };
}

function seed(): Store {
  const s: Store = { v: 3, session: null, users: [], platform: [], apartments: [], memberships: [], blocks: [], floors: [], flats: [], invitations: [], complaints: [], events: [],
    vendors: [], tasks: [], workOrders: [], meetings: [], decisions: [], expenses: [], dues: [], notices: [], docs: [], audit: [], applications: [], appDocs: [], appHistory: [],
    seq: { ticket: 1048, order: 214, receipt: 1206, audit: 1, hist: 1 } };
  const ap: Apartment = { ...blankApartment('Sunrise Residency'), apartment_code: 'NKT-5R2026AB', legal_name: 'Sunrise Residency Apartment Owners Association', locality: 'Whitefield',
    address: '14, ITPL Main Road, Whitefield', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', pin_code: '560066', contact_email: 'office@sunriseresidency.in',
    contact_phone: '+919845012345', facilities: ['Gym', "Children's play area", 'Garden', 'Lift', 'Power backup', 'Security guard', 'CCTV', 'Covered parking'], setup_step: 6, setup_completed_at: iso(-30) };
  const a = ap.id; s.apartments.push(ap);
  const user = (name: string, phone: string | null) => { const u = { id: uid(), name, phone, email: null }; s.users.push(u); return u; };
  const P = DEMO_PEOPLE.map((p) => user(p.name, p.phone));
  const [priya, meera, suresh, arjun, reviewer] = P;
  s.platform.push(reviewer.id);

  // towers, floors, flats: A 6 floors, B 5, C 4; four flats a floor; C ground floor is shops
  const layout: [string, number][] = [['A', 6], ['B', 5], ['C', 4]];
  layout.forEach(([name, floors], bi) => {
    const b = { id: uid(), association_id: a, name, sort: bi + 1 }; s.blocks.push(b);
    for (let l = 1; l <= floors; l++) {
      const f = { id: uid(), association_id: a, block_id: b.id, label: String(l), level: l }; s.floors.push(f);
      for (let n = 1; n <= 4; n++) {
        const shop = name === 'C' && l === 1;
        s.flats.push({ id: uid(), association_id: a, block: name, number: `${l}0${n}`, block_id: b.id, floor_id: f.id, category: shop ? 'commercial' : 'residential',
          unit_type: shop ? 'Shop' : n % 2 ? '2BHK' : '3BHK', size_sqft: shop ? 420 : n % 2 ? 1150 : 1480, occupancy_status: (l + n + bi) % 5 === 0 ? 'vacant' : 'occupied' });
      }
    }
  });
  const flat = (label: string) => s.flats.find((f) => `${f.block}-${f.number}` === label)!;
  const mem = (u: { id: string }, role: MemberRole, flatLabel: string | null, status: T.Member['status'] = 'active', daysAgo = 300) => {
    const f = flatLabel ? flat(flatLabel) : null; if (f) f.occupancy_status = 'occupied';
    s.memberships.push({ id: uid(), association_id: a, user_id: u.id, role, portal: portalOf(role), occupancy: role === 'owner' || role === 'tenant' ? role : null, status, flat_id: f?.id ?? null, correction_note: null, created_at: iso(-daysAgo) });
  };
  mem(priya, 'primary_admin', null, 'active', 400); mem(meera, 'treasurer', null, 'active', 380); mem(meera, 'owner', 'B-201', 'active', 380); mem(suresh, 'facility_manager', null, 'active', 200);
  mem(arjun, 'owner', 'A-302', 'active', 250);
  const residents: [string, MemberRole, string][] = [['Kavya Iyer', 'tenant', 'B-304'], ['Rohan Mehta', 'owner', 'A-101'], ['Fatima Khan', 'owner', 'A-204'], ['Vikram Nair', 'tenant', 'B-102'],
    ['Lakshmi Reddy', 'owner', 'C-302'], ['Daniel Thomas', 'owner', 'A-503'], ['Ananya Gupta', 'tenant', 'C-203'], ['Harish Patil', 'owner', 'B-401']];
  const R = residents.map(([n, r, f]) => { const u = user(n, null); mem(u, r, f); return u; });
  const rahul = user('Rahul Verma', null); mem(rahul, 'tenant', 'C-402', 'pending', 1);
  mem(user('Sneha Joshi', null), 'secretary', null, 'active', 360);

  // invitations: one waiting, one expired
  s.invitations.push({ id: uid(), association_id: a, role: 'owner', portal: 'resident', flat_id: flat('A-402').id, full_name: 'Neha Kapoor', phone: '+919811100022', email: null, token: hex(24), expires_at: iso(5), accepted_at: null, accepted_by: null, revoked_at: null, created_at: iso(-2) });
  s.invitations.push({ id: uid(), association_id: a, role: 'committee', portal: 'management', flat_id: null, full_name: 'Imran Sheikh', phone: '+919822200033', email: null, token: hex(24), expires_at: iso(-1), accepted_at: null, accepted_by: null, revoked_at: null, created_at: iso(-8) });

  // vendors, schedules, work orders
  const v = (name: string, service: string, amc: number | null) => { const x = { id: uid(), association_id: a, name, service, amc_ends_on: amc === null ? null : ymd(amc) }; s.vendors.push(x); return x; };
  const otis = v('Otis Elevators', 'Lift AMC', 48), aqua = v('AquaClean Services', 'Tank cleaning, per visit', null), volt = v('Voltline Electricals', 'Electrical repairs', 120);
  v('Raju', 'Plumber, staff', null);
  const t = (task: string, asset: string, every: number, due: number, vendor: string | null) => { const x = { id: uid(), association_id: a, task, asset, every_months: every, next_due_on: ymd(due), vendor_id: vendor }; s.tasks.push(x); return x; };
  const tankTask = t('Overhead tank cleaning', 'Tanks, blocks A–C', 6, 9, aqua.id); t('Lift safety inspection', 'Block A lift', 3, 4, otis.id); t('Fire extinguisher refill', 'All floors', 12, 75, null); t('DG set servicing', 'Generator', 6, 21, volt.id);

  // complaints with their updates
  const comp = (by: { id: string }, label: string | null, issue: string, location: string, status: T.Complaint['status'], days: number, assignee: string | null, updates: [string, boolean?][]) => {
    const f = label ? flat(label) : null;
    const c = { id: uid(), association_id: a, ticket_no: s.seq.ticket++, flat_id: f?.id ?? null, raised_by: by.id, issue, location, block: f?.block ?? null, assignee, status, sla_due_at: iso(-days + 1), resolved_at: status === 'resolved' ? iso(-days + 1) : null, created_at: iso(-days) };
    s.complaints.unshift(c);
    s.events.push({ id: uid(), association_id: a, complaint_id: c.id, kind: 'submitted', body: 'Submitted by the resident', internal: false, created_at: c.created_at });
    updates.forEach(([body, internal], i) => s.events.push({ id: uid(), association_id: a, complaint_id: c.id, kind: internal ? 'note' : 'update', body, internal: !!internal, created_at: iso(-days, (i + 1) * 3) }));
    return c;
  };
  comp(R[2], 'A-204', 'Bathroom ceiling leaking', 'A-204', 'resolved', 9, 'Raju', [['Plumber assigned: Raju'], ['Seal replaced on the flat above'], ['Resolved']]);
  const lift = comp(arjun, 'A-302', 'Lift stuck between 3rd and 4th floor', 'Lift', 'in_progress', 2, 'Otis Elevators', [['Assigned to Otis Elevators'], ['Otis says a part arrives tomorrow', true], ['Technician visiting tomorrow morning']]);
  comp(R[0], 'B-304', 'Water leak in basement parking', 'Parking', 'assigned', 1, 'Raju', [['Assigned to Raju']]);
  comp(arjun, 'A-302', 'Corridor light not working on 3rd floor', 'Corridor / staircase', 'unassigned', 0, null, []);
  comp(R[4], 'C-302', 'Low water pressure in kitchen', 'Water supply', 'resolved', 20, 'AquaClean Services', [['Valve cleaned'], ['Resolved']]);
  s.workOrders.push({ id: uid(), association_id: a, order_no: s.seq.order++, vendor_id: otis.id, complaint_id: lift.id, task_id: null, status: 'in_progress', job_link: 'sent', bill_inr: null, created_at: iso(-2) });
  s.workOrders.push({ id: uid(), association_id: a, order_no: s.seq.order++, vendor_id: aqua.id, complaint_id: null, task_id: tankTask.id, status: 'done', job_link: 'closed', bill_inr: 8500, created_at: iso(-170) });

  // meetings, decisions, money
  const m1 = { id: uid(), association_id: a, title: 'Monthly committee meeting', meets_on: ymd(-12), minutes_approved: true }; s.meetings.push(m1);
  s.meetings.push({ id: uid(), association_id: a, title: 'Annual general meeting', meets_on: ymd(18), minutes_approved: false });
  const d1 = { id: uid(), association_id: a, meeting_id: m1.id, title: 'Repaint Block A staircase', owner_name: 'Sneha Joshi', budget_inr: 65000, created_at: iso(-12) }; s.decisions.push(d1);
  s.decisions.push({ id: uid(), association_id: a, meeting_id: m1.id, title: 'Add two CCTV cameras at the gate', owner_name: 'Suresh Kumar', budget_inr: 18000, created_at: iso(-12) });
  s.expenses.push({ id: uid(), association_id: a, name: 'Tank cleaning, all blocks', work_order_id: null, decision_id: null, amount_inr: 8500, status: 'approved', created_by: priya.id, approved_at: iso(-160) });
  s.expenses.push({ id: uid(), association_id: a, name: 'Staircase paint, first instalment', work_order_id: null, decision_id: d1.id, amount_inr: 25000, status: 'pending', created_by: priya.id, approved_at: null });
  const holder = (fid: string) => { const m = s.memberships.find((x) => x.flat_id === fid && x.status === 'active'); return s.users.find((u) => u.id === m?.user_id)?.name ?? null; };
  for (const off of [-1, 0]) for (const f of s.flats) if (f.occupancy_status === 'occupied') {
    const paid = off === -1 || ['A-101', 'A-204', 'B-201', 'C-302'].includes(`${f.block}-${f.number}`);
    s.dues.push({ id: uid(), association_id: a, flat_id: f.id, period: month(off), billed_to: holder(f.id) ?? `Flat ${f.block}-${f.number}`, amount_inr: f.category === 'commercial' ? 2500 : 3500,
      status: paid ? 'paid' : 'due', mode: paid ? (f.number.endsWith('1') ? 'Cheque' : 'UPI') : null, receipt_no: paid ? s.seq.receipt++ : null, paid_at: paid ? iso(off * 30 + 4) : null, upi_link_sent_at: null });
  }
  s.notices.push({ id: uid(), association_id: a, title: 'Water supply off on Sunday, 10 am to 1 pm', body: 'The overhead tanks are being cleaned. Please store water on Saturday night.', audience: 'all', published_at: iso(-1) });
  s.notices.push({ id: uid(), association_id: a, title: 'Block A lift under repair', body: 'Otis is replacing a part. Please use the staircase or the Block B lift until it is fixed.', audience: 'A', published_at: iso(-2) });
  s.notices.push({ id: uid(), association_id: a, title: 'Annual general meeting', body: 'The AGM is in the clubhouse. The agenda and last year\'s accounts are in Documents.', audience: 'all', published_at: iso(-6) });
  s.docs.push({ id: uid(), association_id: a, name: 'Association bylaws', source: 'Uploaded', scope: 'all', version: 2, storage_path: null, mime_type: null, size_bytes: null, created_at: iso(-200) });
  s.docs.push({ id: uid(), association_id: a, name: 'Lift AMC contract, Otis', source: 'Contract', scope: 'committee', version: 1, storage_path: null, mime_type: null, size_bytes: null, created_at: iso(-90) });
  s.docs.push({ id: uid(), association_id: a, name: 'Bank statement, November', source: 'Finance report', scope: 'treasurer', version: 1, storage_path: null, mime_type: null, size_bytes: null, created_at: iso(-15) });

  // two registrations waiting for Niket
  const appl = (rep: string, mobile: string, name: string, pin: string, status: T.AppStatus, days: number) => {
    const applicant = user(rep, mobile);
    const x = { id: uid(), ref: `APP-${new Date().getFullYear()}-${hex(3).toUpperCase()}`, status, step: 5, admin_comment: null, association_id: null, submitted_at: iso(-days), updated_at: iso(-days), created_at: iso(-days - 1), applicant: applicant.id,
      data: { rep: { full_name: rep, mobile, email: `${rep.split(' ')[0].toLowerCase()}@example.com`, designation: 'Secretary' },
        apartment: { display_name: name, legal_name: `${name} Owners Association`, type: 'Apartment complex', address: '22, Lake Road', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', pin, country: 'India', official_email: '', official_phone: '' },
        association: { type: 'Registered society', designation: 'Secretary', reg_no: 'SOC/BLR/2019/4411', same_address: true },
        structure: { towers: [{ name: 'Tower 1', floors: '8', residential: '32', commercial: '0' }, { name: 'Tower 2', floors: '8', residential: '32', commercial: '2' }], occupied: '58', vacant: '8', facilities: { rec: ['Gym', 'Swimming pool'], svc: ['Lift'], safe: ['Security guard'] } },
        declarations: { authorised: true, true_info: true, verification: true, terms: true } } };
    s.applications.push(x);
    s.appHistory.push({ id: s.seq.hist++, application_id: x.id, from_status: 'draft', to_status: 'submitted', comment: null, at: x.submitted_at });
    if (status === 'under_review') s.appHistory.push({ id: s.seq.hist++, application_id: x.id, from_status: 'submitted', to_status: 'under_review', comment: null, at: iso(-days + 1) });
    for (const kind of ['authorisation', 'registration_certificate'] as const) s.appDocs.push({ id: uid(), application_id: x.id, kind, name: kind === 'authorisation' ? 'committee-resolution.pdf' : 'society-certificate.pdf', storage_path: `${x.id}/${uid()}.pdf`, mime_type: 'application/pdf', size_bytes: 412000, created_at: x.submitted_at });
  };
  appl('Ravi Menon', '9845098450', 'Lakeview Apartments', '560037', 'submitted', 1);
  appl('Shalini Das', '9886012345', 'Green Meadows', '560103', 'under_review', 3);
  // a short history for the overview's activity feed, newest first
  const act = (who: { id: string }, action: string, table: string, days: number, h = 0) => s.audit.push({ id: s.seq.audit++, association_id: a, actor: who.id, action, table_name: table, at: iso(-days, h) });
  act(arjun, 'insert', 'complaints', 0, -1); act(priya, 'update', 'complaints', 1, -3); act(meera, 'insert', 'dues', 1, -6); act(priya, 'insert', 'invitations', 2);
  act(suresh, 'update', 'work_orders', 2, -4); act(priya, 'insert', 'notices', 3); act(meera, 'insert', 'expenses', 4);
  s.audit.sort((x, y) => (x.at < y.at ? 1 : -1));
  return s;
}
