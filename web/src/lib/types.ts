import type { MemberRole, Portal } from './roles';

export interface Flat { id: string; block: string; number: string }
export interface Complaint {
  id: string; ticket_no: number; flat_id: string | null; raised_by: string | null; issue: string; location: string; block: string | null;
  assignee: string | null; status: 'unassigned' | 'assigned' | 'in_progress' | 'resolved'; sla_due_at: string; resolved_at: string | null; created_at: string;
}
export interface ComplaintEvent { id: string; complaint_id: string; kind: string; body: string; internal: boolean; created_at: string }
export interface Vendor { id: string; name: string; service: string; amc_ends_on: string | null }
export interface Task { id: string; task: string; asset: string; every_months: number; next_due_on: string; vendor_id: string | null }
export interface WorkOrder {
  id: string; order_no: number; vendor_id: string | null; complaint_id: string | null; task_id: string | null;
  status: 'open' | 'in_progress' | 'on_hold' | 'done'; job_link: 'sent' | 'revoked' | 'closed'; bill_inr: number | null; created_at: string;
}
export interface Meeting { id: string; title: string; meets_on: string; minutes_approved: boolean }
export interface Decision { id: string; meeting_id: string; title: string; owner_name: string | null; budget_inr: number | null }
export interface Expense { id: string; name: string; work_order_id: string | null; decision_id: string | null; amount_inr: number; status: 'pending' | 'approved' | 'rejected'; created_by: string | null; approved_at: string | null }
export interface Due { id: string; flat_id: string; period: string; billed_to: string | null; amount_inr: number; status: 'due' | 'paid'; mode: string | null; receipt_no: number | null; paid_at: string | null; upi_link_sent_at: string | null }
export interface Notice { id: string; title: string; body: string; audience: string; published_at: string }
export interface Doc { id: string; name: string; source: string; scope: 'all' | 'committee' | 'treasurer'; version: number; storage_path: string | null; mime_type: string | null; size_bytes: number | null; created_at: string }
export interface Member {
  membership_id: string; user_id: string; full_name: string | null; email: string | null; block: string | null; number: string | null;
  role: MemberRole; portal: Portal; occupancy: 'owner' | 'tenant' | null; status: 'pending' | 'active' | 'rejected' | 'left' | 'suspended' | 'revoked'; correction_note: string | null; created_at: string;
}
export interface Association { id: string; name: string; locality: string | null }
export interface AuditEntry { id: number; actor: string | null; action: string; table_name: string; at: string }

export interface MyMembership {
  id: string; association_id: string; role: MemberRole; portal: Portal; status: Member['status']; flat_id: string | null; correction_note: string | null;
  association?: Association | null;
}

/** One row of my_access(): what the server says this person may open. */
export interface Access {
  association_id: string; apartment_name: string; apartment_code: string; portal: Portal; role: MemberRole;
  status: Member['status']; flat_id: string | null; block: string | null; number: string | null;
  setup_step: number | null; setup_completed_at: string | null;
}
export interface InvitationPreview {
  apartment_name: string; role: MemberRole; portal: Portal; block: string | null; number: string | null;
  full_name: string; status: 'sent' | 'accepted' | 'pending_activation' | 'active' | 'expired' | 'revoked'; matches_you: boolean;
}
