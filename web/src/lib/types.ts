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

// ---------------------------------------------------------------- registration and review
export type AppStatus = 'draft' | 'submitted' | 'under_review' | 'more_info' | 'approved' | 'provisioning' | 'active' | 'rejected' | 'withdrawn';
export interface Tower { name: string; floors: string; residential: string; commercial: string }
export interface AppData {
  rep?: { full_name?: string; mobile?: string; email?: string; designation?: string; alt_contact?: string };
  apartment?: { display_name?: string; legal_name?: string; type?: string; address?: string; city?: string; district?: string; state?: string;
    pin?: string; country?: string; map_link?: string; official_email?: string; official_phone?: string };
  association?: { type?: string; reg_no?: string; reg_date?: string; same_address?: boolean; registered_address?: string; designation?: string };
  structure?: { towers?: Tower[]; occupied?: string; vacant?: string; facilities?: Record<string, string[]>; other_facilities?: string };
  declarations?: { authorised?: boolean; true_info?: boolean; verification?: boolean; terms?: boolean };
}
export interface Application {
  id: string; ref: string | null; status: AppStatus; step: number; data: AppData; admin_comment: string | null;
  association_id: string | null; submitted_at: string | null; updated_at: string; created_at: string;
}
export interface AppDocument { id: string; application_id: string; kind: 'authorisation' | 'registration_certificate' | 'association_document'; name: string; storage_path: string; mime_type: string; size_bytes: number; created_at: string }
export interface AppHistory { id: number; from_status: AppStatus | null; to_status: AppStatus; comment: string | null; at: string }
export interface PlatformRow {
  id: string; ref: string; status: AppStatus; apartment_name: string | null; city: string | null; pin: string | null; applicant_name: string | null;
  submitted_at: string | null; updated_at: string; possible_duplicates: number; apartment_code: string | null;
}
export interface Duplicate { id: string | null; ref: string; name: string; status: string; reason: string }
export interface Provisioning { apartment_code: string; admin_invitation: string | null; admin_active: boolean }

// ---------------------------------------------------------------- apartment setup and overview
export interface Block { id: string; name: string; sort: number }
export interface Floor { id: string; block_id: string; label: string; level: number }
export interface FlatFull {
  id: string; block: string; number: string; block_id: string | null; floor_id: string | null; category: 'residential' | 'commercial';
  unit_type: string | null; size_sqft: number | null; occupancy_status: 'occupied' | 'vacant' | 'inactive';
}
export interface Invitation {
  id: string; role: import('./roles').MemberRole; portal: import('./roles').Portal; full_name: string; phone: string | null; email: string | null;
  block: string | null; number: string | null; status: InvitationPreview['status']; expires_at: string; created_at: string;
}
export interface Overview {
  towers: number; floors: number; flats: number; residential: number; commercial: number; occupied: number; residents: number; committee: number;
  pending_invitations: number; access_requests: number; open_complaints: number; unassigned_complaints: number; setup_step: number; setup_completed_at: string | null;
}
export interface AssociationFull {
  id: string; name: string; locality: string | null; apartment_code: string; legal_name: string | null; address: string | null; city: string | null;
  district: string | null; state: string | null; pin_code: string | null; contact_email: string | null; contact_phone: string | null;
  logo_path: string | null; facilities: string[]; notify_email: boolean; notify_sms: boolean; setup_step: number; setup_completed_at: string | null;
}
