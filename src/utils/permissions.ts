import type { AuditEngagement, StaffMember, SystemRole } from '../types/audit';

export interface EngagementAccess {
  canView: boolean;
  canEditDraft: boolean;
  canSubmit: boolean;
  canLevel1Review: boolean;
  canLevel2Review: boolean;
  canManageFirstExtension: boolean;
  canManageSecondExtension: boolean;
  canAuditAdminHandover: boolean;
  canLogTimeCost: boolean;
  isSelfApprovalBlocked: boolean;
  accessModeLabel: string;
}

export function hasRole(user: StaffMember | null | undefined, role: SystemRole): boolean {
  if (!user) return false;
  if (Array.isArray(user.roles) && user.roles.includes(role)) return true;
  return user.role === role;
}

export function hasAnyRole(user: StaffMember | null | undefined, roles: SystemRole[]): boolean {
  return roles.some((r) => hasRole(user, r));
}

export function getPrimaryRoleLabel(user: StaffMember): string {
  const roles = user.roles?.length ? user.roles : user.role ? [user.role] : [];
  if (roles.length === 0) return 'Unassigned';
  const labels = roles.map((r) => {
    switch (r) {
      case 'EXECUTOR':
        return `Executor (${user.executor_tier || 'L1'})`;
      case 'REVIEWER':
        return 'Reviewer';
      case 'MANAGER':
        return 'Manager (L1)';
      case 'PARTNER':
        return 'Partner (L2)';
      case 'AUDIT_ADMIN':
        return 'Audit Admin';
      case 'SYSTEM_ADMIN':
        return 'System Admin';
    }
  });
  return labels.join(' + ');
}

export function evaluateEngagementAccess(
  user: StaffMember,
  engagement: AuditEngagement
): EngagementAccess {
  if (!user.is_active || user.is_locked) {
    return denyAll();
  }

  const isAudit = engagement.department === 'AUDIT';
  const ta = engagement.team_assignment;
  const isAssignedPic = ta.pic_ids.includes(user.id) || ta.lead_pic_id === user.id;
  const isAssigned1stRev = ta.first_reviewer_ids.includes(user.id);
  const isAssigned2ndRev = ta.second_reviewer_ids.includes(user.id);
  const isAssignedTeamMember = isAssignedPic || isAssigned1stRev || isAssigned2ndRev;

  const isSubmitter =
    (Boolean(engagement.approvals.submitted_by_id) &&
      engagement.approvals.submitted_by_id === user.id) ||
    engagement.created_by_id === user.id;

  const isDraftOrReturned =
    engagement.status === 'DRAFT' ||
    engagement.status === 'RETURNED_BY_LEVEL_1' ||
    engagement.status === 'RETURNED_BY_LEVEL_2';

  const isApproved = engagement.status === 'APPROVED_COMPLETED';

  const isExecutor = hasRole(user, 'EXECUTOR');
  const isReviewer = hasRole(user, 'REVIEWER');
  const isManager = hasRole(user, 'MANAGER');
  const isPartner = hasRole(user, 'PARTNER');
  const isAuditAdmin = hasRole(user, 'AUDIT_ADMIN');
  const isSystemAdmin = hasRole(user, 'SYSTEM_ADMIN');

  // Strict row-level visibility rules:
  // AUDIT: Assigned PIC(s), 1st Reviewer(s), 2nd Reviewer(s), Manager (L1), Partner (L2), System Admin,
  //        and stage-gated Audit Admin (ONLY once APPROVED_COMPLETED).
  // ACCOUNTS & FINANCE: Assigned PIC(s), Partner (L2), System Admin (NEVER Audit Admin, NEVER L1 Manager).
  let canView = false;
  if (isSystemAdmin || isPartner) {
    canView = true;
  } else if (isAudit) {
    if (isManager || isAssignedTeamMember || (isAuditAdmin && isApproved)) {
      canView = true;
    }
  } else {
    // Accounts or Finance
    if (isAssignedPic) {
      canView = true;
    }
  }

  if (!canView) {
    return denyAll();
  }

  // Self-approval prevention:
  // If user submitted/created the job AND also holds Manager/Partner role, block approving own job.
  const canActAsLevel1 = isAudit && engagement.status === 'PENDING_LEVEL_1' && (isManager || isSystemAdmin);
  const canActAsLevel2 = engagement.status === 'PENDING_LEVEL_2' && (isPartner || isSystemAdmin);
  const selfBlocked =
    isSubmitter && !isSystemAdmin && (canActAsLevel1 || canActAsLevel2);

  const canEditDraft =
    isDraftOrReturned && (isAssignedPic || (isExecutor && engagement.created_by_id === user.id) || isSystemAdmin);

  const canSubmit = canEditDraft;

  const canLevel1Review =
    isAudit &&
    engagement.status === 'PENDING_LEVEL_1' &&
    (isManager || isSystemAdmin) &&
    !selfBlocked;

  const canLevel2Review =
    engagement.status === 'PENDING_LEVEL_2' &&
    (isPartner || isSystemAdmin) &&
    !selfBlocked;

  const canManageFirstExtension =
    isAudit && isApproved && (isManager || isSystemAdmin);

  const canManageSecondExtension =
    isAudit && isApproved && (isPartner || isSystemAdmin);

  const canAuditAdminHandover =
    isAudit && isApproved && (isAuditAdmin || isSystemAdmin);

  const canLogTimeCost =
    !isApproved && (isAssignedTeamMember || isPartner || isManager || isSystemAdmin);

  let accessModeLabel = 'Team Read-Only';
  if (isSystemAdmin) accessModeLabel = 'System Admin Oversight';
  else if (isPartner && canLevel2Review) accessModeLabel = 'Level 2 Partner Review';
  else if (isPartner && selfBlocked) accessModeLabel = 'Self-Approval Blocked';
  else if (isPartner) accessModeLabel = 'Partner Oversight';
  else if (isManager && canLevel1Review) accessModeLabel = 'Level 1 Manager Review';
  else if (isManager && selfBlocked) accessModeLabel = 'Self-Approval Blocked';
  else if (isAuditAdmin && isApproved && isAudit) accessModeLabel = 'Audit Admin Handover';
  else if (canEditDraft) accessModeLabel = 'Executor Editor';
  else if (isAssigned1stRev || isAssigned2ndRev || isReviewer) accessModeLabel = 'Assigned Reviewer';

  return {
    canView,
    canEditDraft,
    canSubmit,
    canLevel1Review,
    canLevel2Review,
    canManageFirstExtension,
    canManageSecondExtension,
    canAuditAdminHandover,
    canLogTimeCost,
    isSelfApprovalBlocked: selfBlocked,
    accessModeLabel,
  };
}

export function canUserCreateEngagement(user: StaffMember): boolean {
  if (!user.is_active || user.is_locked) return false;
  return hasAnyRole(user, ['EXECUTOR', 'SYSTEM_ADMIN']);
}

export function getVisibleEngagements(
  user: StaffMember,
  engagements: AuditEngagement[]
): AuditEngagement[] {
  return engagements.filter((eng) => evaluateEngagementAccess(user, eng).canView);
}

export function countLockedOrHiddenEngagements(
  user: StaffMember,
  engagements: AuditEngagement[]
): number {
  return engagements.filter((eng) => !evaluateEngagementAccess(user, eng).canView).length;
}

function denyAll(): EngagementAccess {
  return {
    canView: false,
    canEditDraft: false,
    canSubmit: false,
    canLevel1Review: false,
    canLevel2Review: false,
    canManageFirstExtension: false,
    canManageSecondExtension: false,
    canAuditAdminHandover: false,
    canLogTimeCost: false,
    isSelfApprovalBlocked: false,
    accessModeLabel: 'Restricted',
  };
}

export function canAccessDangerZone(role: string | string[] | null | undefined): boolean {
  if (!role) return false;
  const list = Array.isArray(role) ? role : [role];
  return list.some((r) => ['PARTNER', 'SYSTEM_ADMIN', 'AUDIT_PARTNER', 'Partner', 'Admin'].includes(r));
}

export function canDeleteEngagement(
  role: string | string[] | null | undefined,
  status: string | null | undefined
): boolean {
  if (!role || !status) return false;
  const list = Array.isArray(role) ? role : [role];
  const isPartner = list.some((r) => ['PARTNER', 'AUDIT_PARTNER', 'Partner'].includes(r));
  const isAdmin = list.some((r) => ['SYSTEM_ADMIN', 'Admin'].includes(r));
  const isApproved = status === 'APPROVED_COMPLETED' || status === 'APPROVED_ACTIVE' || status === 'APPROVED';
  if (isApproved && !isPartner) return false;
  return isPartner || isAdmin;
}

export const CAN_PURGE_AUDIT_LOGS = false as const;

export function canViewAuditTrail(role: string | string[] | null | undefined): boolean {
  if (!role) return false;
  const list = Array.isArray(role) ? role : [role];
  return list.some((r) => r === 'SYSTEM_ADMIN' || r === 'Admin');
}

export const CAN_DELETE_AUDIT_LOGS = false as const;
