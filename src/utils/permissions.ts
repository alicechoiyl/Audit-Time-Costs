import type {
  ActingCapacity,
  AdminSystemRole,
  AuditEngagement,
  Department,
  EngagementRole,
  StaffMember,
  SystemRole,
} from '../types/audit';
import { getExecutorCapacityForTier } from './rpg7';

export interface EngagementAccess {
  canView: boolean;
  canEditDraft: boolean;
  canEditAsApprover: boolean;
  canEditAuditLetterDetails: boolean;
  canSubmit: boolean;
  canDeleteDraft: boolean;
  canPartnerDeleteSubmitted: boolean;
  canLevel1Review: boolean;
  canLevel2Review: boolean;
  canAmendConfirmedFee: boolean;
  canManageFirstExtension: boolean;
  canManageSecondExtension: boolean;
  canAccessFeeLetterPanel: boolean;
  canLogTimeCost: boolean;
  isSelfApprovalBlocked: boolean;
  accessModeLabel: string;
}

export function hasEngagementRole(
  user: StaffMember | null | undefined,
  role: EngagementRole
): boolean {
  if (!user) return false;
  if (Array.isArray(user.engagement_roles)) {
    return user.engagement_roles.includes(role);
  }
  // Legacy fallback
  const legacy = Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : [];
  if (role === 'EXECUTOR') return legacy.includes('EXECUTOR');
  if (role === 'FIRST_REVIEWER') return legacy.includes('REVIEWER');
  if (role === 'SECOND_REVIEWER') return legacy.includes('MANAGER') || legacy.includes('REVIEWER');
  if (role === 'FINAL_REVIEWER') return legacy.includes('PARTNER');
  return false;
}

export function hasAnyEngagementRole(
  user: StaffMember | null | undefined,
  roles: EngagementRole[]
): boolean {
  return roles.some((r) => hasEngagementRole(user, r));
}

export function hasSystemRole(
  user: StaffMember | null | undefined,
  role: AdminSystemRole
): boolean {
  if (!user) return false;
  if (Array.isArray(user.system_roles)) {
    return user.system_roles.includes(role);
  }
  // Legacy fallback
  const legacy = Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : [];
  if (role === 'LEVEL_1_APPROVER') return legacy.includes('MANAGER');
  if (role === 'LEVEL_2_APPROVER') return legacy.includes('PARTNER');
  if (role === 'SYSTEM_ADMIN') return legacy.includes('SYSTEM_ADMIN');
  return false;
}

export function hasAnySystemRole(
  user: StaffMember | null | undefined,
  roles: AdminSystemRole[]
): boolean {
  return roles.some((r) => hasSystemRole(user, r));
}

export function isSystemAdminUser(user: StaffMember | null | undefined): boolean {
  return hasSystemRole(user, 'SYSTEM_ADMIN');
}

export function hasRole(user: StaffMember | null | undefined, role: SystemRole): boolean {
  if (!user) return false;
  if (role === 'SYSTEM_ADMIN') return hasSystemRole(user, 'SYSTEM_ADMIN');
  if (role === 'PARTNER') return hasSystemRole(user, 'LEVEL_2_APPROVER');
  if (role === 'MANAGER') return hasSystemRole(user, 'LEVEL_1_APPROVER');
  if (role === 'EXECUTOR') return hasEngagementRole(user, 'EXECUTOR');
  if (role === 'REVIEWER') {
    return hasEngagementRole(user, 'FIRST_REVIEWER') || hasEngagementRole(user, 'SECOND_REVIEWER');
  }
  return false;
}

export function hasAnyRole(user: StaffMember | null | undefined, roles: SystemRole[]): boolean {
  return roles.some((r) => hasRole(user, r));
}

export function getEngagementRolesLabel(user: StaffMember, compact = false): string {
  const roles = Array.isArray(user.engagement_roles) ? user.engagement_roles : [];
  if (roles.length === 0) return 'None';
  return roles
    .map((r) => {
      switch (r) {
        case 'EXECUTOR':
          return `Executor (${user.executor_tier || 'L1'})`;
        case 'FIRST_REVIEWER':
          return compact ? '1st Rev' : '1st Reviewer (Supervisor)';
        case 'SECOND_REVIEWER':
          return compact ? '2nd Rev' : '2nd Reviewer (Manager)';
        case 'FINAL_REVIEWER':
          return compact ? 'Final Rev' : 'Final Reviewer (Partner)';
      }
    })
    .join(', ');
}

export function getSystemRolesLabel(user: StaffMember, compact = false): string {
  const roles = Array.isArray(user.system_roles) ? user.system_roles : [];
  if (roles.length === 0) return 'None';
  return roles
    .map((r) => {
      switch (r) {
        case 'LEVEL_1_APPROVER':
          return compact ? 'L1 Approver' : 'Level 1 Approver (Manager)';
        case 'LEVEL_2_APPROVER':
          return compact ? 'L2 Approver' : 'Level 2 Approver (Partner)';
        case 'SYSTEM_ADMIN':
          return 'System Admin';
      }
    })
    .join(', ');
}

export function getIdentityRoleSummary(user: StaffMember): string {
  const eng = getEngagementRolesLabel(user, true);
  const sys = getSystemRolesLabel(user, true);
  return `Eng: ${eng} | Sys: ${sys}`;
}

export function getPrimaryRoleLabel(user: StaffMember): string {
  const eng = getEngagementRolesLabel(user, true);
  const sys = getSystemRolesLabel(user, true);
  const parts: string[] = [];
  if (eng !== 'None') parts.push(`Eng: ${eng}`);
  if (sys !== 'None') parts.push(`Sys: ${sys}`);
  return parts.length > 0 ? parts.join(' · ') : 'Unassigned';
}

export function isUserOnEngagementTeam(
  user: StaffMember | null | undefined,
  engagement: AuditEngagement
): boolean {
  if (!user) return false;
  const ta = engagement.team_assignment;
  const isExecutor = (ta.pic_ids || []).includes(user.id) || ta.lead_pic_id === user.id;
  const is1stRev = (ta.first_reviewer_ids || []).includes(user.id);
  const is2ndRev = (ta.second_reviewer_ids || []).includes(user.id);
  const isFinalRev =
    ta.partner_id === user.id || (ta.final_reviewer_ids || []).includes(user.id);
  return isExecutor || is1stRev || is2ndRev || isFinalRev;
}

export function getAssignedEngagementSlotLabels(
  user: StaffMember | null | undefined,
  engagement: AuditEngagement
): string[] {
  if (!user || engagement.department !== 'AUDIT') return [];
  const ta = engagement.team_assignment;
  const slots: string[] = [];
  if ((ta.pic_ids || []).includes(user.id) || ta.lead_pic_id === user.id) {
    slots.push(`Executor (${user.executor_tier || 'L1'})`);
  }
  if ((ta.first_reviewer_ids || []).includes(user.id)) {
    slots.push('1st Reviewer (Supervisor)');
  }
  if ((ta.second_reviewer_ids || []).includes(user.id)) {
    slots.push('2nd Reviewer (Manager)');
  }
  if (ta.partner_id === user.id || (ta.final_reviewer_ids || []).includes(user.id)) {
    slots.push('Final Reviewer (Partner)');
  }
  return slots;
}

export function getRecommendedActingCapacityForEngagement(
  user: StaffMember,
  engagement: AuditEngagement | null | undefined
): ActingCapacity {
  if (engagement && engagement.department === 'AUDIT') {
    const ta = engagement.team_assignment;
    if (ta.partner_id === user.id || (ta.final_reviewer_ids || []).includes(user.id)) {
      return 'PARTNER';
    }
    if (
      (ta.first_reviewer_ids || []).includes(user.id) ||
      (ta.second_reviewer_ids || []).includes(user.id)
    ) {
      return 'REVIEWER';
    }
    if ((ta.pic_ids || []).includes(user.id) || ta.lead_pic_id === user.id) {
      return getExecutorCapacityForTier(user.executor_tier);
    }
  }
  if (
    hasEngagementRole(user, 'FINAL_REVIEWER') ||
    hasSystemRole(user, 'LEVEL_2_APPROVER')
  ) {
    return 'PARTNER';
  }
  if (
    (hasEngagementRole(user, 'FIRST_REVIEWER') ||
      hasEngagementRole(user, 'SECOND_REVIEWER')) &&
    !hasEngagementRole(user, 'EXECUTOR')
  ) {
    return 'REVIEWER';
  }
  return getExecutorCapacityForTier(user.executor_tier);
}

export function canDeleteDraftEngagement(
  user: StaffMember | null | undefined,
  engagement: AuditEngagement
): boolean {
  if (!user || !user.is_active || user.is_locked) return false;
  if (engagement.status !== 'DRAFT') return false;
  const isCreatorOrSubmitter =
    engagement.created_by_id === user.id ||
    (Boolean(engagement.approvals.submitted_by_id) &&
      engagement.approvals.submitted_by_id === user.id);
  return isCreatorOrSubmitter;
}

export function canPartnerDeleteSubmittedEngagement(
  user: StaffMember | null | undefined,
  engagement: AuditEngagement
): boolean {
  if (!user || !user.is_active || user.is_locked) return false;
  if (engagement.status === 'DRAFT') return false;
  return (
    hasSystemRole(user, 'LEVEL_2_APPROVER') &&
    Array.isArray(user.departments) &&
    user.departments.includes(engagement.department)
  );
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
  const isAssignedExecutor =
    (ta.pic_ids || []).includes(user.id) || ta.lead_pic_id === user.id;
  const isAssigned1stRev = (ta.first_reviewer_ids || []).includes(user.id);
  const isAssigned2ndRev = (ta.second_reviewer_ids || []).includes(user.id);
  const isAssignedFinalRev =
    ta.partner_id === user.id || (ta.final_reviewer_ids || []).includes(user.id);
  const isAssignedTeamMember =
    isAssignedExecutor || isAssigned1stRev || isAssigned2ndRev || isAssignedFinalRev;

  const isSubmitter =
    (Boolean(engagement.approvals.submitted_by_id) &&
      engagement.approvals.submitted_by_id === user.id) ||
    engagement.created_by_id === user.id;

  const isDraftOrReturned =
    engagement.status === 'DRAFT' ||
    engagement.status === 'RETURNED_BY_LEVEL_1' ||
    engagement.status === 'RETURNED_BY_LEVEL_2';

  const isApproved = engagement.status === 'APPROVED_COMPLETED';

  const isL1Approver = hasSystemRole(user, 'LEVEL_1_APPROVER');
  const isL2Approver = hasSystemRole(user, 'LEVEL_2_APPROVER');
  const isSystemAdmin = hasSystemRole(user, 'SYSTEM_ADMIN');
  const isInUserDept =
    Array.isArray(user.departments) && user.departments.includes(engagement.department);

  // Relevant System Role visibility scopes:
  // - Level 1 Approver (Manager): submissions in their department(s) requiring or having undergone L1 review (Audit non-draft)
  // - Level 2 Approver (Partner): submissions in their department(s) requiring or having undergone L2 review
  // - System Admin: full oversight across all submissions
  const requiresOrHadL1 =
    isAudit &&
    (engagement.status === 'PENDING_LEVEL_1' ||
      engagement.status === 'RETURNED_BY_LEVEL_1' ||
      engagement.status === 'PENDING_LEVEL_2' ||
      engagement.status === 'RETURNED_BY_LEVEL_2' ||
      engagement.status === 'APPROVED_COMPLETED' ||
      engagement.approvals.manager_approved ||
      Boolean(engagement.approvals.manager_approver_id));

  const requiresOrHadL2 =
    engagement.status === 'PENDING_LEVEL_2' ||
    engagement.status === 'RETURNED_BY_LEVEL_2' ||
    engagement.status === 'APPROVED_COMPLETED' ||
    engagement.approvals.partner_approved ||
    Boolean(engagement.approvals.partner_approver_id);

  const canViewViaSystemRole =
    isSystemAdmin ||
    (isL1Approver && isInUserDept && requiresOrHadL1) ||
    (isL2Approver && isInUserDept && requiresOrHadL2);

  // Strict row-level visibility:
  // - Audit: Visible ONLY if assigned on the 4-slot Engagement Team OR holding a relevant System Role.
  // - Accounts & Finance (no Engagement Team slots): Visible to the creator/submitter, active users
  //   assigned to the matching department, and Level 1 Approver / Level 2 Approver / System Admin roles.
  const canView = isAudit
    ? isAssignedTeamMember || canViewViaSystemRole
    : isSubmitter || isInUserDept || isL1Approver || isL2Approver || isSystemAdmin;

  if (!canView) {
    return denyAll();
  }

  // Self-approval prevention:
  // If user submitted/created the job AND holds an Approver System Role, block approving own job.
  const canActAsLevel1 =
    engagement.status === 'PENDING_LEVEL_1' &&
    ((isL1Approver && isInUserDept) || isSystemAdmin);
  const canActAsLevel2 =
    engagement.status === 'PENDING_LEVEL_2' &&
    ((isL2Approver && isInUserDept) || isSystemAdmin);
  const selfBlocked =
    isSubmitter && !isSystemAdmin && (canActAsLevel1 || canActAsLevel2);

  const canEditDraft =
    isDraftOrReturned &&
    (isAudit
      ? isAssignedExecutor ||
        (hasEngagementRole(user, 'EXECUTOR') && engagement.created_by_id === user.id) ||
        isSystemAdmin
      : isSubmitter ||
        (isInUserDept && hasEngagementRole(user, 'EXECUTOR')) ||
        isSystemAdmin);

  const canLevel1Review =
    engagement.status === 'PENDING_LEVEL_1' &&
    ((isL1Approver && isInUserDept) || isSystemAdmin) &&
    !selfBlocked;

  const canLevel2Review =
    engagement.status === 'PENDING_LEVEL_2' &&
    ((isL2Approver && isInUserDept) || isSystemAdmin) &&
    !selfBlocked;

  const canEditAsApprover = (canLevel1Review || canLevel2Review) && !isApproved;

  // Strictly Level 2 Approver (Partner) in the engagement's department can revise confirmed fees post-approval
  const canAmendConfirmedFee = isApproved && isL2Approver && isInUserDept;

  // Client particulars (Company Registration Number, Year Started Handling Audit, Company Address)
  // remain always editable for authorized Audit viewers without altering locked fee figures.
  const canEditAuditLetterDetails = isAudit && canView;

  const canSubmit = canEditDraft;

  // Draft deletion: exclusively the creating Executor / Submitter
  const canDeleteDraft = canDeleteDraftEngagement(user, engagement);

  // Post-submission deletion: exclusively Level 2 Approver (Partner)
  const canPartnerDeleteSubmitted = canPartnerDeleteSubmittedEngagement(user, engagement);

  const canManageFirstExtension =
    isAudit && isApproved && ((isL1Approver && isInUserDept) || isSystemAdmin);

  const canManageSecondExtension =
    isAudit && isApproved && ((isL2Approver && isInUserDept) || isSystemAdmin);

  // Direct Engagement Team + Approvers Access to Proposed Audit Fee Letter (.docx & .pdf) + Mark Work Completed (Audit Only)
  const canAccessFeeLetterPanel =
    isAudit &&
    isApproved &&
    (isAssignedTeamMember ||
      (isL1Approver && isInUserDept) ||
      (isL2Approver && isInUserDept) ||
      isSystemAdmin);

  const canLogTimeCost = !isApproved && canView;

  let accessModeLabel = isAudit ? 'Team Read-Only' : 'Department Read-Only';
  if (isSystemAdmin) accessModeLabel = 'System Admin Oversight';
  else if (isL2Approver && canLevel2Review) accessModeLabel = 'Level 2 Approver Review';
  else if (isL2Approver && selfBlocked) accessModeLabel = 'Self-Approval Blocked';
  else if (isL1Approver && canLevel1Review) accessModeLabel = 'Level 1 Approver Review';
  else if (isL1Approver && selfBlocked) accessModeLabel = 'Self-Approval Blocked';
  else if (canEditDraft) accessModeLabel = isAudit ? 'Assigned Executor' : 'Department Submitter';
  else if (isAudit && isAssignedFinalRev) accessModeLabel = 'Final Reviewer (Partner)';
  else if (isAudit && isAssigned2ndRev) accessModeLabel = '2nd Reviewer (Manager)';
  else if (isAudit && isAssigned1stRev) accessModeLabel = '1st Reviewer (Supervisor)';
  else if (isL2Approver) accessModeLabel = 'Level 2 Approver Oversight';
  else if (isL1Approver) accessModeLabel = 'Level 1 Approver Oversight';
  else if (!isAudit && isInUserDept) {
    accessModeLabel = `${engagement.department === 'ACCOUNTS' ? 'Accounts' : 'Finance'} Dept Member`;
  }

  return {
    canView,
    canEditDraft,
    canEditAsApprover,
    canEditAuditLetterDetails,
    canSubmit,
    canDeleteDraft,
    canPartnerDeleteSubmitted,
    canLevel1Review,
    canLevel2Review,
    canAmendConfirmedFee,
    canManageFirstExtension,
    canManageSecondExtension,
    canAccessFeeLetterPanel,
    canLogTimeCost,
    isSelfApprovalBlocked: selfBlocked,
    accessModeLabel,
  };
}

const ALL_DEPARTMENTS: Department[] = ['AUDIT', 'ACCOUNTS', 'FINANCE'];

export function getAllowedDepartmentsForCreation(
  user: StaffMember | null | undefined
): Department[] {
  if (!user || !user.is_active || user.is_locked) return [];
  if (hasSystemRole(user, 'SYSTEM_ADMIN')) {
    return [...ALL_DEPARTMENTS];
  }
  const assigned = Array.isArray(user.departments)
    ? user.departments.filter((d): d is Department => ALL_DEPARTMENTS.includes(d))
    : [];
  return Array.from(new Set(assigned));
}

export function isDepartmentAllowedForUser(
  user: StaffMember | null | undefined,
  department: Department
): boolean {
  return getAllowedDepartmentsForCreation(user).includes(department);
}

export function canUserCreateEngagement(user: StaffMember): boolean {
  if (!user.is_active || user.is_locked) return false;
  return hasEngagementRole(user, 'EXECUTOR') || hasSystemRole(user, 'SYSTEM_ADMIN');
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
    canEditAsApprover: false,
    canEditAuditLetterDetails: false,
    canSubmit: false,
    canDeleteDraft: false,
    canPartnerDeleteSubmitted: false,
    canLevel1Review: false,
    canLevel2Review: false,
    canAmendConfirmedFee: false,
    canManageFirstExtension: false,
    canManageSecondExtension: false,
    canAccessFeeLetterPanel: false,
    canLogTimeCost: false,
    isSelfApprovalBlocked: false,
    accessModeLabel: 'Restricted',
  };
}

export function canAccessDangerZone(role: string | string[] | null | undefined): boolean {
  if (!role) return false;
  const list = Array.isArray(role) ? role : [role];
  return list.some((r) =>
    ['PARTNER', 'LEVEL_2_APPROVER', 'SYSTEM_ADMIN', 'AUDIT_PARTNER', 'Partner', 'Admin'].includes(r)
  );
}

export function canDeleteEngagement(
  role: string | string[] | null | undefined,
  status: string | null | undefined,
  isCreator: boolean = false
): boolean {
  if (!status) return false;
  // Draft status: only the creating Executor / Submitter can delete their own draft
  if (status === 'DRAFT') {
    return Boolean(isCreator);
  }
  // Post-submission (any status other than DRAFT): exclusively Level 2 Approver (Partner)
  if (!role) return false;
  const list = Array.isArray(role) ? role : [role];
  return list.some((r) => ['PARTNER', 'LEVEL_2_APPROVER', 'AUDIT_PARTNER', 'Partner'].includes(r));
}

export const CAN_PURGE_AUDIT_LOGS = false as const;

export function canViewAuditTrail(role: string | string[] | null | undefined): boolean {
  if (!role) return false;
  const list = Array.isArray(role) ? role : [role];
  return list.some((r) => r === 'SYSTEM_ADMIN' || r === 'Admin');
}

export function canManageDeletedBackups(role: string | string[] | null | undefined): boolean {
  return canViewAuditTrail(role);
}

export const CAN_DELETE_AUDIT_LOGS = false as const;
