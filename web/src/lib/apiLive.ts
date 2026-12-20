// One data layer for the whole app. Every call goes through the signed-in user's Supabase session,
// so the database's row-level security decides what comes back. Nothing here is trusted for access control.
import { supabase } from './supabase';
import type * as T from './types';
import type { MemberRole } from './roles';

function db() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}
async function q<R = { id: string }>(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<R> {
  const { data, error } = await p;
  if (error) throw error;
  return data as R;
}

export function makeLiveApi(assoc: string) {
  const from = (t: string) => db().from(t);
  return {
    // complaints
    complaints: () => q<T.Complaint[]>(from('complaints').select('*').eq('association_id', assoc).order('created_at', { ascending: false }).limit(500)),
    createComplaint: (c: { issue: string; location: string; block: string | null; flat_id: string | null }) =>
      q(from('complaints').insert({ ...c, association_id: assoc }).select('id').single()),
    updateComplaint: (id: string, patch: Partial<Pick<T.Complaint, 'status' | 'assignee'>>) => q(from('complaints').update(patch).eq('id', id).select('id').single()),
    events: (complaintId: string) => q<T.ComplaintEvent[]>(from('complaint_events').select('*').eq('complaint_id', complaintId).order('created_at')),
    addEvent: (complaintId: string, kind: string, body: string, internal = false) =>
      q(from('complaint_events').insert({ complaint_id: complaintId, association_id: assoc, kind, body, internal }).select('id').single()),

    // maintenance + vendors
    tasks: () => q<T.Task[]>(from('maintenance_tasks').select('*').eq('association_id', assoc).order('next_due_on')),
    createTask: (t: Omit<T.Task, 'id'>) => q(from('maintenance_tasks').insert({ ...t, association_id: assoc }).select('id').single()),
    vendors: () => q<T.Vendor[]>(from('vendors').select('*').eq('association_id', assoc).order('name')),
    createVendor: (v: Omit<T.Vendor, 'id'>) => q(from('vendors').insert({ ...v, association_id: assoc }).select('id').single()),
    workOrders: () => q<T.WorkOrder[]>(from('work_orders').select('*').eq('association_id', assoc).order('created_at', { ascending: false })),
    createWorkOrder: (w: { vendor_id?: string | null; complaint_id?: string | null; task_id?: string | null }) =>
      q<{ id: string; order_no: number }>(from('work_orders').insert({ ...w, association_id: assoc }).select('id, order_no').single()),
    updateWorkOrder: (id: string, patch: Partial<Pick<T.WorkOrder, 'status' | 'job_link' | 'bill_inr' | 'vendor_id'>>) =>
      q(from('work_orders').update(patch).eq('id', id).select('id').single()),

    // finance
    expenses: () => q<T.Expense[]>(from('expenses').select('*').eq('association_id', assoc).order('created_at', { ascending: false })),
    createExpense: (e: { name: string; amount_inr: number; work_order_id?: string | null; decision_id?: string | null }) =>
      q(from('expenses').insert({ ...e, association_id: assoc }).select('id').single()),
    decideExpense: (id: string, status: 'approved' | 'rejected') => q(from('expenses').update({ status }).eq('id', id).select('id').single()),
    dues: () => q<T.Due[]>(from('dues').select('*').eq('association_id', assoc).order('period', { ascending: false }).limit(1000)),
    generateDues: (period: string, amount: number) => q<number>(db().rpc('generate_dues', { p_association: assoc, p_period: period, p_amount: amount })),
    markPaid: (id: string, mode: 'UPI' | 'Cheque' | 'Cash') => q<T.Due>(from('dues').update({ status: 'paid', mode }).eq('id', id).select('*').single()),
    markUpiSent: (id: string) => q(from('dues').update({ upi_link_sent_at: new Date().toISOString() }).eq('id', id).select('id').single()),

    // notices + meetings
    notices: () => q<T.Notice[]>(from('notices').select('*').eq('association_id', assoc).order('published_at', { ascending: false }).limit(200)),
    publishNotice: (n: { title: string; body: string; audience: string }) => q(from('notices').insert({ ...n, association_id: assoc }).select('id').single()),
    meetings: () => q<T.Meeting[]>(from('meetings').select('*').eq('association_id', assoc).order('meets_on', { ascending: false })),
    createMeeting: (m: { title: string; meets_on: string }) => q(from('meetings').insert({ ...m, association_id: assoc }).select('id').single()),
    approveMinutes: (id: string) => q(from('meetings').update({ minutes_approved: true }).eq('id', id).select('id').single()),
    decisions: () => q<T.Decision[]>(from('decisions').select('*').eq('association_id', assoc).order('created_at', { ascending: false })),
    createDecision: (d: { meeting_id: string; title: string; owner_name: string | null; budget_inr: number | null }) =>
      q(from('decisions').insert({ ...d, association_id: assoc }).select('id').single()),

    // documents (files live in a private bucket; links expire after 60 seconds)
    documents: () => q<T.Doc[]>(from('documents').select('*').eq('association_id', assoc).order('created_at', { ascending: false })),
    uploadDocument: async (file: File, ext: string, scope: T.Doc['scope'], name: string) => {
      const id = crypto.randomUUID();
      const path = `${assoc}/${id}.${ext}`;
      const up = await db().storage.from('documents').upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw up.error;
      try {
        return await q(from('documents').insert({ id, association_id: assoc, name, scope, storage_path: path, mime_type: file.type, size_bytes: file.size }).select('id').single());
      } catch (e) {
        await db().storage.from('documents').remove([path]);
        throw e;
      }
    },
    documentLink: async (path: string) => {
      const { data, error } = await db().storage.from('documents').createSignedUrl(path, 60);
      if (error) throw error;
      return data.signedUrl;
    },

    // people
    flats: () => q<T.Flat[]>(from('flats').select('id, block, number').eq('association_id', assoc).order('block').order('number')),
    addFlats: (block: string, numbers: string[]) => q<{ id: string }[]>(from('flats').insert(numbers.map((number) => ({ association_id: assoc, block, number }))).select('id')),
    directory: () => q<T.Member[]>(db().rpc('member_directory', { p_association: assoc })),
    setMember: (membershipId: string, patch: { status?: T.Member['status']; role?: MemberRole; correction_note?: string | null }) =>
      q(from('memberships').update(patch).eq('id', membershipId).select('id').single()),
    inviteCode: () => q<string>(db().rpc('get_invite_code', { p_association: assoc })),
    rotateInvite: () => q<string>(db().rpc('rotate_invite_code', { p_association: assoc })),

    // settings
    association: () => q<T.Association>(from('associations').select('id, name, locality').eq('id', assoc).single()),
    updateAssociation: (p: { name: string; locality: string | null }) => q(from('associations').update(p).eq('id', assoc).select('id').single()),
    // apartment profile, setup wizard and overview
    overview: async (): Promise<T.Overview | null> => (await q<T.Overview[]>(db().rpc('apartment_overview', { p_association: assoc })))[0] ?? null,
    associationFull: () => q<T.AssociationFull>(from('associations').select('id, name, locality, apartment_code, legal_name, address, city, district, state, pin_code, contact_email, contact_phone, logo_path, facilities, notify_email, notify_sms, setup_step, setup_completed_at').eq('id', assoc).single()),
    updateProfile: (p: Partial<Omit<T.AssociationFull, 'id' | 'apartment_code' | 'locality'>>) => q(from('associations').update(p).eq('id', assoc).select('id').single()),
    blocks: () => q<T.Block[]>(from('blocks').select('id, name, sort').eq('association_id', assoc).order('sort').order('name')),
    addBlock: (name: string, sort: number) => q<T.Block>(from('blocks').insert({ association_id: assoc, name, sort }).select('id, name, sort').single()),
    renameBlock: (id: string, name: string) => q(from('blocks').update({ name }).eq('id', id).select('id').single()),
    removeBlock: (id: string) => q<unknown>(from('blocks').delete().eq('id', id).select('id')),
    floors: () => q<T.Floor[]>(from('floors').select('id, block_id, label, level').eq('association_id', assoc).order('level')),
    addFloors: (rows: { block_id: string; label: string; level: number }[]) => q<unknown>(from('floors').insert(rows.map((r) => ({ ...r, association_id: assoc }))).select('id')),
    removeFloors: (ids: string[]) => q<unknown>(from('floors').delete().in('id', ids).select('id')),
    flatsFull: () => q<T.FlatFull[]>(from('flats').select('id, block, number, block_id, floor_id, category, unit_type, size_sqft, occupancy_status').eq('association_id', assoc).order('block').order('number').limit(5000)),
    addFlatRows: (rows: Omit<T.FlatFull, 'id' | 'block'>[]) => q<{ id: string }[]>(from('flats').insert(rows.map((r) => ({ ...r, block: '?', association_id: assoc }))).select('id')),
    updateFlat: (id: string, patch: Partial<Pick<T.FlatFull, 'number' | 'category' | 'unit_type' | 'size_sqft' | 'occupancy_status'>>) => q(from('flats').update(patch).eq('id', id).select('id').single()),
    removeFlat: (id: string) => q<unknown>(from('flats').delete().eq('id', id).select('id')),
    invitations: () => q<T.Invitation[]>(db().rpc('list_invitations', { p_association: assoc })),
    invite: async (i: { role: MemberRole; full_name: string; phone?: string | null; email?: string | null; flat?: string | null; occupancy?: string | null }) =>
      (await q<{ invitation_id: string; token: string }[]>(db().rpc('create_invitation', { p_association: assoc, p_role: i.role, p_full_name: i.full_name, p_phone: i.phone ?? null, p_email: i.email ?? null, p_flat: i.flat ?? null, p_occupancy: i.occupancy ?? null })))[0],
    revokeInvitation: (id: string) => q(db().rpc('revoke_invitation', { p_invitation: id })),
    reissueInvitation: async (id: string) => (await q<{ invitation_id: string; token: string }[]>(db().rpc('reissue_invitation', { p_invitation: id })))[0],
    uploadLogo: async (file: File, ext: 'png' | 'jpg') => {
      const path = `${assoc}/logo.${ext}`;
      await db().storage.from('branding').remove([`${assoc}/logo.png`, `${assoc}/logo.jpg`]);
      const up = await db().storage.from('branding').upload(path, file, { contentType: file.type, upsert: false });
      if (up.error) throw up.error;
      await q(from('associations').update({ logo_path: path }).eq('id', assoc).select('id').single());
      return path;
    },
    logoLink: async (path: string) => {
      const { data, error } = await db().storage.from('branding').createSignedUrl(path, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
    myComplaints: () => q<T.Complaint[]>(from('complaints').select('*').eq('association_id', assoc).order('created_at', { ascending: false }).limit(100)),

    audit: () => q<T.AuditEntry[]>(from('audit_log').select('id, actor, action, table_name, at').eq('association_id', assoc).order('at', { ascending: false }).limit(50)),
  };
}

export type Api = ReturnType<typeof makeLiveApi>;

// ---------------------------------------------------------------- account-level calls (no association yet)

export async function myMemberships(): Promise<T.MyMembership[]> {
  const { data: u } = await db().auth.getUser();
  if (!u.user) return [];
  return q<T.MyMembership[]>(db().from('memberships').select('id, association_id, role, portal, status, flat_id, correction_note, association:associations(id, name, locality)').eq('user_id', u.user.id));
}
/** The server's answer to "which portals may I open?". Used for routing; every query is still checked by the database. */
export const myAccess = () => q<T.Access[]>(db().rpc('my_access'));
export const invitationPreview = async (token: string): Promise<T.InvitationPreview | null> => (await q<T.InvitationPreview[]>(db().rpc('invitation_preview', { p_token: token })))[0] ?? null;
export const acceptInvitation = (token: string) => q<string>(db().rpc('accept_invitation', { p_token: token }));
export const joinAssociation = (code: string, block: string, number: string, occupancy: 'owner' | 'tenant') =>
  q<string>(db().rpc('join_association', { p_code: code, p_block: block, p_number: number, p_occupancy: occupancy }));
export const updateMyName = async (full_name: string) => {
  const { data: u } = await db().auth.getUser();
  if (!u.user) throw new Error('Sign in first');
  return q(db().from('profiles').update({ full_name }).eq('id', u.user.id).select('id').single());
};

/** Link for an invitation token. The token is shown once; only its hash is stored. */
/** The site's own address without the #/route part, so links work at any base path (also './'). */
export const siteUrl = () => window.location.href.split('#')[0];
export const inviteLink = (token: string) => `${siteUrl()}#/invite/${token}`;

export const myName = async () => {
  const { data: u } = await db().auth.getUser();
  if (!u.user) return null;
  return (await q<{ full_name: string | null }>(db().from('profiles').select('full_name').eq('id', u.user.id).single())).full_name;
};

// ---------------------------------------------------------------- registration (the applicant)
const APP_COLS = 'id, ref, status, step, data, admin_comment, association_id, submitted_at, updated_at, created_at';
export const myApplications = () => q<T.Application[]>(db().from('apartment_applications').select(APP_COLS).order('created_at', { ascending: false }));
export const getApplication = (id: string) => q<T.Application>(db().from('apartment_applications').select(APP_COLS).eq('id', id).single());
export const createApplication = (data: T.AppData) => q<T.Application>(db().from('apartment_applications').insert({ data, step: 1 }).select(APP_COLS).single());
export const saveApplication = (id: string, data: T.AppData, step: number) =>
  q<T.Application>(db().from('apartment_applications').update({ data, step }).eq('id', id).select(APP_COLS).single());
export const submitApplication = (id: string) => q<string>(db().rpc('submit_application', { p_application: id }));
export const resubmitApplication = (id: string) => q(db().rpc('resubmit_application', { p_application: id }));
export const withdrawApplication = (id: string) => q(db().rpc('withdraw_application', { p_application: id }));
export const appHistory = (id: string) => q<T.AppHistory[]>(db().from('application_status_history').select('id, from_status, to_status, comment, at').eq('application_id', id).order('at'));
export const appDocuments = (id: string) => q<T.AppDocument[]>(db().from('application_documents').select('*').eq('application_id', id).order('created_at'));
export async function uploadAppDocument(appId: string, file: File, ext: string, kind: T.AppDocument['kind']) {
  const id = crypto.randomUUID();
  const path = `${appId}/${id}.${ext}`;
  const up = await db().storage.from('applications').upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw up.error;
  try {
    return await q(db().from('application_documents').insert({ application_id: appId, kind, name: file.name.slice(0, 120), storage_path: path, mime_type: file.type, size_bytes: file.size }).select('id').single());
  } catch (e) {
    await db().storage.from('applications').remove([path]);
    throw e;
  }
}
export async function removeAppDocument(doc: T.AppDocument) {
  await q(db().from('application_documents').delete().eq('id', doc.id).select('id'));
  await db().storage.from('applications').remove([doc.storage_path]);
}
export async function appDocumentLink(path: string) {
  const { data, error } = await db().storage.from('applications').createSignedUrl(path, 60);
  if (error) throw error;
  return data.signedUrl;
}

// ---------------------------------------------------------------- Niket platform review
export const amPlatformAdmin = () => q<boolean>(db().rpc('am_platform_admin'));
export const platformApplications = (status: string | null, search: string) => q<T.PlatformRow[]>(db().rpc('platform_applications', { p_status: status, p_search: search || null }));
export const applicationDuplicates = (id: string) => q<T.Duplicate[]>(db().rpc('application_duplicates', { p_application: id }));
export const reviewApplication = (id: string, action: 'start_review' | 'request_info' | 'reject', comment?: string) =>
  q(db().rpc('review_application', { p_application: id, p_action: action, p_comment: comment ?? null }));
export const approveApplication = async (id: string) => (await q<{ association_id: string; apartment_code: string; invite_token: string | null }[]>(db().rpc('approve_application', { p_application: id })))[0];
export const provisioningStatus = async (id: string): Promise<T.Provisioning | null> => (await q<T.Provisioning[]>(db().rpc('provisioning_status', { p_application: id })))[0] ?? null;
export const reissueAdminInvitation = (id: string) => q<string>(db().rpc('reissue_admin_invitation', { p_application: id }));
