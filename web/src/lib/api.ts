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
export const invitationPreview = async (token: string) => (await q<T.InvitationPreview[]>(db().rpc('invitation_preview', { p_token: token })))[0] ?? null;
export const acceptInvitation = (token: string) => q<string>(db().rpc('accept_invitation', { p_token: token }));
export const joinAssociation = (code: string, block: string, number: string, occupancy: 'owner' | 'tenant') =>
  q<string>(db().rpc('join_association', { p_code: code, p_block: block, p_number: number, p_occupancy: occupancy }));
export const updateMyName = async (full_name: string) => {
  const { data: u } = await db().auth.getUser();
  if (!u.user) throw new Error('Sign in first');
  return q(db().from('profiles').update({ full_name }).eq('id', u.user.id).select('id').single());
};
