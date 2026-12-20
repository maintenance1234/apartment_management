import type { Role } from '../theme';

/** A role inside one apartment membership. Matches the database check constraint. */
export type MemberRole =
  | 'primary_admin' | 'president' | 'secretary' | 'treasurer' | 'committee' | 'facility_manager'
  | 'owner' | 'tenant' | 'family';
export type Portal = 'management' | 'resident';

export const ROLE_LABEL: Record<MemberRole, string> = {
  primary_admin: 'Primary administrator', president: 'President', secretary: 'Secretary', treasurer: 'Treasurer',
  committee: 'Committee member', facility_manager: 'Facility manager', owner: 'Owner', tenant: 'Tenant', family: 'Family member',
};

/** Roles an admin may hand out in each portal. The primary administrator is only ever set by Niket. */
export const ASSIGNABLE: Record<Portal, MemberRole[]> = {
  management: ['president', 'secretary', 'treasurer', 'committee', 'facility_manager'],
  resident: ['owner', 'tenant', 'family'],
};

export const portalOf = (r: MemberRole): Portal => (r === 'owner' || r === 'tenant' || r === 'family' ? 'resident' : 'management');

/** How the committee dashboard treats a management role. The database enforces the same rules. */
export function dashboardRole(r: MemberRole): Role {
  if (r === 'primary_admin' || r === 'president' || r === 'secretary') return 'admin';
  if (r === 'treasurer') return 'treasurer';
  if (r === 'committee') return 'committee';
  if (r === 'facility_manager') return 'facility';
  return 'resident';
}
