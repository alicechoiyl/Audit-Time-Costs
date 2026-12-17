import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Briefcase,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import type {
  AdminSystemRole,
  AuditLogEntry,
  DeletedSubmissionBackup,
  Department,
  EngagementRole,
  ExecutorTier,
  StaffMember,
} from '../types/audit';
import {
  deriveLegacyRoles,
  getStoredDepartmentRoster,
  getStoredPositionDescriptions,
  resolveStaffPosition,
  saveDepartmentRoster,
  savePositionDescriptions,
} from '../data/roster';
import {
  getEngagementRolesLabel,
  getSystemRolesLabel,
  hasSystemRole,
} from '../utils/permissions';
import { EXECUTOR_TIER_RATES } from '../utils/rpg7';
import { generateSalt, hashPassword } from '../utils/authCrypto';
import { AuditTrailPanel } from './AuditTrailPanel';
import { DeletedSubmissionsBackupPanel } from './DeletedSubmissionsBackupPanel';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface RosterViewProps {
  currentUser: StaffMember;
  auditLogs: readonly AuditLogEntry[];
  deletedBackups: DeletedSubmissionBackup[];
  onRosterUpdated: (nextRoster: StaffMember[], reason?: string) => void;
  onUnlockAccount: (target: StaffMember) => void;
  onTriggerPasswordReset: (target: StaffMember) => void;
  onRestoreBackup: (backupId: string) => Promise<void>;
  onRequestPurgeOtp: (backupId: string) => Promise<{ ok: boolean; error?: string }>;
  onPurgeBackup: (
    backupId: string,
    otpCode: string,
    retentionNote: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onNotifyBackupDownload?: (message: string) => void;
}

const ENGAGEMENT_ROLE_OPTIONS: { key: EngagementRole; label: string }[] = [
  { key: 'EXECUTOR', label: 'Executor' },
  { key: 'FIRST_REVIEWER', label: '1st Reviewer (Supervisor)' },
  { key: 'SECOND_REVIEWER', label: '2nd Reviewer (Manager)' },
  { key: 'FINAL_REVIEWER', label: 'Final Reviewer (Partner)' },
];

const SYSTEM_ROLE_OPTIONS: { key: AdminSystemRole; label: string }[] = [
  { key: 'LEVEL_1_APPROVER', label: 'Level 1 Approver (Manager)' },
  { key: 'LEVEL_2_APPROVER', label: 'Level 2 Approver (Partner)' },
  { key: 'SYSTEM_ADMIN', label: 'System Admin' },
];

const ALL_DEPARTMENTS: { key: Department; label: string }[] = [
  { key: 'AUDIT', label: 'Audit' },
  { key: 'ACCOUNTS', label: 'Accounts' },
  { key: 'FINANCE', label: 'Finance' },
];

export const RosterView: React.FC<RosterViewProps> = ({
  currentUser,
  auditLogs,
  deletedBackups,
  onRosterUpdated,
  onUnlockAccount,
  onTriggerPasswordReset,
  onRestoreBackup,
  onRequestPurgeOtp,
  onPurgeBackup,
  onNotifyBackupDownload,
}) => {
  const [roster, setRoster] = useState<StaffMember[]>(() => getStoredDepartmentRoster());
  const [positions, setPositions] = useState<string[]>(() => getStoredPositionDescriptions());
  const [showAddForm, setShowAddForm] = useState(false);
  const [adminTab, setAdminTab] = useState<'staff_audit' | 'deleted_backups' | 'positions'>('staff_audit');
  const [roleGuardNotice, setRoleGuardNotice] = useState('');

  // Positions manager state
  const [newPositionInput, setNewPositionInput] = useState('');
  const [editingPositionOld, setEditingPositionOld] = useState<string | null>(null);
  const [editingPositionValue, setEditingPositionValue] = useState('');
  const [positionNotice, setPositionNotice] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  // Add new staff state (default: Executor engagement role, 0 System Roles)
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [provisionError, setProvisionError] = useState('');
  const [newPosition, setNewPosition] = useState<string>(
    () => getStoredPositionDescriptions()[0] || 'Audit Associate'
  );
  const [newTier, setNewTier] = useState<ExecutorTier>('L1');
  const [newEngagementRoles, setNewEngagementRoles] = useState<EngagementRole[]>(['EXECUTOR']);
  const [newSystemRoles, setNewSystemRoles] = useState<AdminSystemRole[]>([]);
  const [newDepts, setNewDepts] = useState<Department[]>(['AUDIT']);

  const isSystemAdmin =
    currentUser.is_active &&
    !currentUser.is_locked &&
    hasSystemRole(currentUser, 'SYSTEM_ADMIN');

  useEffect(() => {
    setRoster(getStoredDepartmentRoster());
  }, [currentUser.id, currentUser.email, currentUser.name]);

  // Strict System Admin gate: non-System Admins cannot access Staff & Admin or modify roles
  if (!isSystemAdmin) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-[#FECACA] bg-white p-8 text-center space-y-3">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF2F2] text-[#B91C1C]">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-lg font-bold text-[#303841]">
          Access Restricted · System Admin Only
        </h1>
        <p className="text-xs text-[#303841]/75">
          Only users assigned the <strong>System Admin</strong> system role can access{' '}
          <strong>Staff &amp; Admin</strong> or modify Engagement Roles, System Roles, and security governance settings.
        </p>
      </div>
    );
  }

  const commitRoster = (next: StaffMember[], reason: string) => {
    setRoster(next);
    saveDepartmentRoster(next);
    onRosterUpdated(next, reason);
  };

  const toggleEngagementRole = (staffId: string, role: EngagementRole) => {
    setRoleGuardNotice('');
    const target = roster.find((s) => s.id === staffId);
    if (!target) return;

    const exists = target.engagement_roles.includes(role);
    const updatedEngagementRoles = exists
      ? target.engagement_roles.filter((r) => r !== role)
      : [...target.engagement_roles, role];

    // Prevent leaving a user with zero Engagement Roles AND zero System Roles
    if (updatedEngagementRoles.length === 0 && target.system_roles.length === 0) {
      setRoleGuardNotice(
        `${target.name} must hold at least one Engagement Role or System Role.`
      );
      return;
    }

    const next = roster.map((s) => {
      if (s.id !== staffId) return s;
      const derived = deriveLegacyRoles(updatedEngagementRoles, s.system_roles);
      return {
        ...s,
        engagement_roles: updatedEngagementRoles,
        roles: derived,
        role: derived[0] || null,
      };
    });
    commitRoster(next, `Updated Engagement Roles for ${target.name}`);
  };

  const toggleSystemRole = (staffId: string, role: AdminSystemRole) => {
    setRoleGuardNotice('');
    const target = roster.find((s) => s.id === staffId);
    if (!target) return;

    const exists = target.system_roles.includes(role);
    if (exists && role === 'SYSTEM_ADMIN') {
      const otherActiveAdmins = roster.filter(
        (s) =>
          s.id !== staffId &&
          s.is_active &&
          !s.is_locked &&
          s.system_roles.includes('SYSTEM_ADMIN')
      );
      if (otherActiveAdmins.length === 0) {
        setRoleGuardNotice(
          'At least one active, unlocked System Admin account must remain assigned.'
        );
        return;
      }
    }

    const updatedSystemRoles = exists
      ? target.system_roles.filter((r) => r !== role)
      : [...target.system_roles, role];

    // Users may freely hold 0 System Roles as long as they retain at least 1 Engagement Role
    const safeEngagementRoles: EngagementRole[] =
      updatedSystemRoles.length === 0 && target.engagement_roles.length === 0
        ? ['EXECUTOR']
        : target.engagement_roles;

    const next = roster.map((s) => {
      if (s.id !== staffId) return s;
      const derived = deriveLegacyRoles(safeEngagementRoles, updatedSystemRoles);
      return {
        ...s,
        engagement_roles: safeEngagementRoles,
        system_roles: updatedSystemRoles,
        roles: derived,
        role: derived[0] || null,
      };
    });
    commitRoster(next, `Updated System Roles for ${target.name}`);
  };

  const toggleUserDept = (staffId: string, dept: Department) => {
    const target = roster.find((s) => s.id === staffId);
    const next = roster.map((s) => {
      if (s.id !== staffId) return s;
      const exists = s.departments.includes(dept);
      const updated = exists
        ? s.departments.filter((d) => d !== dept)
        : [...s.departments, dept];
      const safeDepts: Department[] = updated.length > 0 ? updated : ['AUDIT'];
      return { ...s, departments: safeDepts };
    });
    commitRoster(
      next,
      `Updated department assignments${target ? ` for ${target.name}` : ''}`
    );
  };

  const changeExecutorTier = (staffId: string, tier: ExecutorTier) => {
    const target = roster.find((s) => s.id === staffId);
    const next = roster.map((s) =>
      s.id === staffId ? { ...s, executor_tier: tier } : s
    );
    commitRoster(
      next,
      `Updated Executor Tier & Charge-Out Rate to ${tier}${target ? ` for ${target.name}` : ''}`
    );
  };

  const changeStaffPosition = (staffId: string, nextPosition: string) => {
    const trimmed = nextPosition.trim();
    if (!trimmed) return;
    const target = roster.find((s) => s.id === staffId);
    const next = roster.map((s) =>
      s.id === staffId ? { ...s, position: trimmed, title: trimmed } : s
    );
    commitRoster(
      next,
      `Updated Position Description to "${trimmed}"${target ? ` for ${target.name}` : ''}`
    );
  };

  const handleAddPosition = (e: React.FormEvent) => {
    e.preventDefault();
    setPositionNotice(null);
    const trimmed = newPositionInput.trim();
    if (!trimmed) {
      setPositionNotice({ type: 'error', text: 'Please enter a Position Description.' });
      return;
    }
    if (positions.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setPositionNotice({
        type: 'error',
        text: `Position "${trimmed}" already exists in the master list.`,
      });
      return;
    }
    const nextPositions = [...positions, trimmed];
    setPositions(nextPositions);
    savePositionDescriptions(nextPositions);
    setNewPositionInput('');
    setPositionNotice({
      type: 'success',
      text: `Added "${trimmed}" to the Position Descriptions master list.`,
    });
  };

  const handleSaveRenamePosition = (oldName: string) => {
    setPositionNotice(null);
    const trimmed = editingPositionValue.trim();
    if (!trimmed) {
      setPositionNotice({ type: 'error', text: 'Position Description cannot be empty.' });
      return;
    }
    if (
      trimmed.toLowerCase() !== oldName.toLowerCase() &&
      positions.some((p) => p.toLowerCase() === trimmed.toLowerCase())
    ) {
      setPositionNotice({
        type: 'error',
        text: `Position "${trimmed}" already exists in the master list.`,
      });
      return;
    }

    const nextPositions = positions.map((p) => (p === oldName ? trimmed : p));
    setPositions(nextPositions);
    savePositionDescriptions(nextPositions);
    if (newPosition === oldName) {
      setNewPosition(trimmed);
    }

    const affectedCount = roster.filter((s) => resolveStaffPosition(s) === oldName).length;
    if (affectedCount > 0) {
      const nextRoster = roster.map((s) =>
        resolveStaffPosition(s) === oldName
          ? { ...s, position: trimmed, title: trimmed }
          : s
      );
      commitRoster(
        nextRoster,
        `Renamed position "${oldName}" to "${trimmed}" (${affectedCount} staff updated)`
      );
    }

    setEditingPositionOld(null);
    setEditingPositionValue('');
    setPositionNotice({
      type: 'success',
      text:
        affectedCount > 0
          ? `Renamed "${oldName}" to "${trimmed}" and automatically updated ${affectedCount} assigned staff member${affectedCount === 1 ? '' : 's'}.`
          : `Renamed "${oldName}" to "${trimmed}".`,
    });
  };

  const handleDeletePosition = (targetPosition: string) => {
    setPositionNotice(null);
    const activeAssigned = roster.filter(
      (s) => s.is_active && resolveStaffPosition(s) === targetPosition
    );
    if (activeAssigned.length > 0) {
      const names = activeAssigned.map((s) => s.name).join(', ');
      setPositionNotice({
        type: 'warning',
        text: `Cannot delete "${targetPosition}" because ${activeAssigned.length} active staff member${
          activeAssigned.length === 1 ? ' is' : 's are'
        } currently assigned to it (${names}). Reassign ${
          activeAssigned.length === 1 ? 'them' : 'these staff members'
        } to another position first.`,
      });
      return;
    }
    if (positions.length <= 1) {
      setPositionNotice({
        type: 'warning',
        text: 'At least one Position Description must remain in the master list.',
      });
      return;
    }
    const nextPositions = positions.filter((p) => p !== targetPosition);
    setPositions(nextPositions);
    savePositionDescriptions(nextPositions);
    if (newPosition === targetPosition) {
      setNewPosition(nextPositions[0] || 'Audit Associate');
    }
    setPositionNotice({
      type: 'success',
      text: `Removed "${targetPosition}" from the Position Descriptions master list.`,
    });
  };

  const toggleActiveStatus = (staffId: string) => {
    setRoleGuardNotice('');
    const target = roster.find((s) => s.id === staffId);
    if (!target) return;
    if (target.is_active && target.system_roles.includes('SYSTEM_ADMIN')) {
      const otherActiveAdmins = roster.filter(
        (s) =>
          s.id !== staffId &&
          s.is_active &&
          !s.is_locked &&
          s.system_roles.includes('SYSTEM_ADMIN')
      );
      if (otherActiveAdmins.length === 0) {
        setRoleGuardNotice(
          'Cannot deactivate the last active System Admin account.'
        );
        return;
      }
    }
    const next = roster.map((s) => {
      if (s.id !== staffId) return s;
      const nextActive = !s.is_active;
      return {
        ...s,
        is_active: nextActive,
        account_status: nextActive ? ('ACTIVE' as const) : ('INACTIVE' as const),
      };
    });
    commitRoster(next, `Toggled Active/Non-Active account status for ${target.name}`);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setProvisionError('');
    const trimmedName = newName.trim();
    const normalizedEmail = newEmail.trim().toLowerCase();
    if (!trimmedName || !normalizedEmail) {
      setProvisionError('Full Name and Work Email are required.');
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setProvisionError('Please enter a valid Work Email address.');
      return;
    }
    if (roster.some((s) => s.email.trim().toLowerCase() === normalizedEmail)) {
      setProvisionError(`Work Email "${normalizedEmail}" is already assigned to an existing staff account.`);
      return;
    }
    if (newPassword.length < 6) {
      setProvisionError('Initial Password must be at least 6 characters long.');
      return;
    }
    const chosenPosition = newPosition.trim();
    if (!chosenPosition) {
      setProvisionError('Please select a Position from the maintained master list.');
      return;
    }

    const salt = generateSalt();
    const hash = await hashPassword(newPassword, salt);
    const safeEngagementRoles: EngagementRole[] =
      newEngagementRoles.length === 0 && newSystemRoles.length === 0
        ? ['EXECUTOR']
        : newEngagementRoles;
    const derived = deriveLegacyRoles(safeEngagementRoles, newSystemRoles);
    const created: StaffMember = {
      id: `staff-${Date.now().toString(36)}`,
      name: trimmedName,
      title: chosenPosition,
      position: chosenPosition,
      engagement_roles: safeEngagementRoles,
      system_roles: newSystemRoles,
      roles: derived,
      role: derived[0] || null,
      departments: newDepts.length > 0 ? newDepts : ['AUDIT'],
      executor_tier: newTier,
      email: normalizedEmail,
      password_salt: salt,
      password_hash: hash,
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    };
    commitRoster(
      [created, ...roster],
      `Provisioned new user ${created.name} (${created.email}) as ${chosenPosition}`
    );
    setNewName('');
    setNewEmail('');
    setNewPassword('');
    setNewPosition(positions[0] || 'Audit Associate');
    setProvisionError('');
    setNewEngagementRoles(['EXECUTOR']);
    setNewSystemRoles([]);
    setShowAddForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#303841]">
            System Admin · Staff, Roles &amp; Security Governance
          </h1>
          <p className="mt-1 text-xs text-[#303841]/70">
            Configure Engagement Roles (team assignment slots), System Roles (approval &amp; admin authority), department membership, Executor Tiers, and account security.
          </p>
        </div>

        {adminTab === 'staff_audit' && (
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" />
            {showAddForm ? 'Close Provision Form' : 'Provision Staff User'}
          </button>
        )}
      </div>

      {/* System Admin Console Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#303841]/15 pb-3">
        <button
          type="button"
          onClick={() => setAdminTab('staff_audit')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            adminTab === 'staff_audit'
              ? 'bg-[#303841] text-white'
              : 'bg-white border border-[#303841]/20 text-[#303841] hover:bg-[#EFE8DD]/60'
          }`}
        >
          <Users className="h-3.5 w-3.5 text-[#76ABAE]" />
          Staff, Roles &amp; Audit Trail
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('deleted_backups')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            adminTab === 'deleted_backups'
              ? 'bg-[#303841] text-white'
              : 'bg-white border border-[#303841]/20 text-[#303841] hover:bg-[#EFE8DD]/60'
          }`}
        >
          <Archive className="h-3.5 w-3.5 text-[#FF5722]" />
          Deleted Submissions Backup
          <span
            className={`ml-1 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
              adminTab === 'deleted_backups'
                ? 'bg-[#FF5722] text-white'
                : 'bg-[#EFE8DD] text-[#303841]'
            }`}
          >
            {deletedBackups.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setAdminTab('positions');
            setPositionNotice(null);
          }}
          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            adminTab === 'positions'
              ? 'bg-[#303841] text-white'
              : 'bg-white border border-[#303841]/20 text-[#303841] hover:bg-[#EFE8DD]/60'
          }`}
        >
          <Briefcase className="h-3.5 w-3.5 text-[#76ABAE]" />
          Positions
          <span
            className={`ml-1 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
              adminTab === 'positions'
                ? 'bg-[#76ABAE] text-white'
                : 'bg-[#EFE8DD] text-[#303841]'
            }`}
          >
            {positions.length}
          </span>
        </button>
      </div>

      {adminTab === 'deleted_backups' ? (
        <DeletedSubmissionsBackupPanel
          currentUser={currentUser}
          backups={deletedBackups}
          onRestoreBackup={onRestoreBackup}
          onRequestPurgeOtp={onRequestPurgeOtp}
          onPurgeBackup={onPurgeBackup}
          onNotifyDownload={onNotifyBackupDownload}
        />
      ) : adminTab === 'positions' ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#303841]/15 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#303841]">
                  Position Descriptions Master List
                </h2>
                <p className="mt-0.5 text-xs text-[#303841]/70">
                  Maintain standardized firm job titles. Assigned positions appear on staff profiles and automatically populate in the Letter of Independence Declaration.
                </p>
              </div>
            </div>

            {positionNotice && (
              <div
                className={`flex items-start gap-2 rounded-md border px-3.5 py-2.5 text-xs font-medium ${
                  positionNotice.type === 'success'
                    ? 'border-[#76ABAE]/50 bg-[#76ABAE]/10 text-[#303841]'
                    : positionNotice.type === 'warning'
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                    : 'border-[#FF5722]/40 bg-[#FF5722]/10 text-[#303841]'
                }`}
              >
                {positionNotice.type === 'warning' && (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" />
                )}
                <span>{positionNotice.text}</span>
              </div>
            )}

            <form
              onSubmit={handleAddPosition}
              className="flex flex-wrap items-center gap-2 border-t border-[#EFE8DD] pt-4"
            >
              <input
                type="text"
                value={newPositionInput}
                onChange={(e) => {
                  setNewPositionInput(e.target.value);
                  if (positionNotice) setPositionNotice(null);
                }}
                placeholder="Add new position description (e.g. Tax Associate, Audit Director)"
                className="flex-1 min-w-[240px] rounded border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a31] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Position
              </button>
            </form>

            <div className="overflow-hidden rounded-md border border-[#303841]/15">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#303841] text-white">
                    <th className="px-4 py-2.5 text-left font-semibold">Position Description</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Assigned Staff</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DD]">
                  {positions.map((pos) => {
                    const assignedAll = roster.filter((s) => resolveStaffPosition(s) === pos);
                    const assignedActive = assignedAll.filter((s) => s.is_active);
                    const isEditing = editingPositionOld === pos;

                    return (
                      <tr key={pos} className="even:bg-[#F8F6F2]/75">
                        <td className="px-4 py-3 align-middle">
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={editingPositionValue}
                                onChange={(e) => setEditingPositionValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveRenamePosition(pos);
                                  } else if (e.key === 'Escape') {
                                    setEditingPositionOld(null);
                                    setEditingPositionValue('');
                                  }
                                }}
                                autoFocus
                                className="w-full max-w-xs rounded border border-[#76ABAE] bg-white px-2.5 py-1 text-xs font-medium text-[#303841] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveRenamePosition(pos)}
                                className="inline-flex items-center gap-1 rounded bg-[#76ABAE] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#5e9699]"
                              >
                                <Check className="h-3 w-3" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPositionOld(null);
                                  setEditingPositionValue('');
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#303841]/25 bg-white px-2 py-1 text-[11px] font-medium text-[#303841] hover:bg-[#EFE8DD]"
                              >
                                <X className="h-3 w-3" />
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <span className="font-semibold text-[#303841]">{pos}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-middle">
                          {assignedAll.length === 0 ? (
                            <span className="text-[11px] italic text-[#303841]/50">
                              Unassigned
                            </span>
                          ) : (
                            <div className="space-y-0.5">
                              <span className="font-mono text-[11px] font-semibold text-[#303841] tabular-nums">
                                {assignedActive.length} active
                                {assignedAll.length > assignedActive.length
                                  ? ` · ${assignedAll.length - assignedActive.length} inactive`
                                  : ''}
                              </span>
                              <p className="text-[11px] text-[#303841]/70">
                                {assignedAll
                                  .map((s) => `${s.name}${s.is_active ? '' : ' (Inactive)'}`)
                                  .join(', ')}
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-middle text-right">
                          {!isEditing && (
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPositionOld(pos);
                                  setEditingPositionValue(pos);
                                  setPositionNotice(null);
                                }}
                                className="inline-flex items-center gap-1 rounded border border-[#303841]/25 bg-white px-2.5 py-1 text-[11px] font-medium text-[#303841] hover:bg-[#EFE8DD]"
                              >
                                <Pencil className="h-3 w-3 text-[#76ABAE]" />
                                Rename
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePosition(pos)}
                                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium ${
                                  assignedActive.length > 0
                                    ? 'border-[#303841]/15 bg-[#F8F6F2] text-[#303841]/50 hover:bg-[#FFFBEB] hover:text-[#B45309]'
                                    : 'border-[#FF5722]/35 bg-white text-[#FF5722] hover:bg-[#FF5722]/10'
                                }`}
                              >
                                <Trash2 className="h-3 w-3" />
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Tier Rate Legend */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-md border border-[#303841]/15 bg-white p-3 text-xs">
              <p className="text-[#303841]/60 font-semibold">Executor L1</p>
              <p className="font-mono text-base font-bold text-[#303841] tabular-nums">RM 50 / hr</p>
            </div>
            <div className="rounded-md border border-[#303841]/15 bg-white p-3 text-xs">
              <p className="text-[#303841]/60 font-semibold">Executor L2</p>
              <p className="font-mono text-base font-bold text-[#303841] tabular-nums">RM 65 / hr</p>
            </div>
            <div className="rounded-md border border-[#303841]/15 bg-white p-3 text-xs">
              <p className="text-[#303841]/60 font-semibold">Executor L3</p>
              <p className="font-mono text-base font-bold text-[#303841] tabular-nums">RM 80 / hr</p>
            </div>
            <div className="rounded-md border border-[#303841]/15 bg-white p-3 text-xs">
              <p className="text-[#303841]/60 font-semibold">1st / 2nd Reviewer</p>
              <p className="font-mono text-base font-bold text-[#76ABAE] tabular-nums">RM 90 / hr</p>
            </div>
            <div className="rounded-md border border-[#303841]/15 bg-white p-3 text-xs">
              <p className="text-[#303841]/60 font-semibold">Final Reviewer (Partner)</p>
              <p className="font-mono text-base font-bold text-[#FF5722] tabular-nums">RM 100 / hr</p>
            </div>
          </div>

          {roleGuardNotice && (
            <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs font-medium text-[#B45309]">
              {roleGuardNotice}
            </div>
          )}

          {/* Add User Form */}
          {showAddForm && (
            <form
              onSubmit={handleCreateUser}
              className="rounded-lg border border-[#76ABAE]/50 bg-white p-5 space-y-4"
            >
              <h2 className="text-sm font-bold text-[#303841]">Provision New Staff Profile</h2>
              {provisionError && (
                <div className="rounded-md border border-[#FF5722]/40 bg-[#FF5722]/10 px-3 py-2 text-xs font-medium text-[#303841]">
                  {provisionError}
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      setProvisionError('');
                    }}
                    className="mt-1 w-full rounded border border-[#303841]/25 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Work Email *</label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => {
                      setNewEmail(e.target.value);
                      setProvisionError('');
                    }}
                    placeholder="name@ingwang.my"
                    className="mt-1 w-full rounded border border-[#303841]/25 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Password *</label>
                  <div className="relative mt-1">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setProvisionError('');
                      }}
                      placeholder="Min. 6 characters"
                      className="w-full rounded border border-[#303841]/25 px-3 py-1.5 pr-8 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#303841]/55 hover:text-[#303841]"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">Position *</label>
                  <select
                    required
                    value={newPosition}
                    onChange={(e) => {
                      setNewPosition(e.target.value);
                      setProvisionError('');
                    }}
                    className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-3 py-1.5 text-xs text-[#303841]"
                  >
                    {positions.map((pos) => (
                      <option key={pos} value={pos}>
                        {pos}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-[#EFE8DD] pt-3 text-xs md:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <p className="font-semibold text-[#303841]">Departments</p>
                  <div className="space-y-1">
                    {ALL_DEPARTMENTS.map((d) => (
                      <label key={d.key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newDepts.includes(d.key)}
                          onChange={() =>
                            setNewDepts((prev) =>
                              prev.includes(d.key)
                                ? prev.filter((x) => x !== d.key)
                                : [...prev, d.key]
                            )
                          }
                          className="accent-[#76ABAE]"
                        />
                        <span>{d.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="font-semibold text-[#303841]">
                    System Roles <span className="font-normal text-[#303841]/60">(Optional)</span>
                  </p>
                  <div className="space-y-1">
                    {SYSTEM_ROLE_OPTIONS.map((r) => (
                      <label key={r.key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newSystemRoles.includes(r.key)}
                          onChange={() =>
                            setNewSystemRoles((prev) =>
                              prev.includes(r.key)
                                ? prev.filter((x) => x !== r.key)
                                : [...prev, r.key]
                            )
                          }
                          className="accent-[#FF5722]"
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="font-semibold text-[#303841]">Engagement Roles (Multi-Select)</p>
                  <div className="space-y-1">
                    {ENGAGEMENT_ROLE_OPTIONS.map((r) => (
                      <label key={r.key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newEngagementRoles.includes(r.key)}
                          onChange={() =>
                            setNewEngagementRoles((prev) =>
                              prev.includes(r.key)
                                ? prev.filter((x) => x !== r.key)
                                : [...prev, r.key]
                            )
                          }
                          className="accent-[#303841]"
                        />
                        <span>{r.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <label className="block font-semibold text-[#303841]">Executor Tier</label>
                    <select
                      value={newTier}
                      onChange={(e) => setNewTier(e.target.value as ExecutorTier)}
                      className="w-full rounded border border-[#303841]/25 bg-white px-3 py-1.5 text-xs font-mono text-[#303841]"
                    >
                      {(['L1', 'L2', 'L3'] as ExecutorTier[]).map((t) => (
                        <option key={t} value={t}>
                          {EXECUTOR_TIER_RATES[t].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="rounded-md bg-[#303841] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31]"
                    >
                      Create Account
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* Roster Table: Staff Member -> Departments -> System Roles -> Engagement Roles -> Executor Tier -> Security & Lockout */}
          <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#303841] text-white">
                    <th className="px-4 py-3 text-left font-semibold">Staff Member</th>
                    <th className="px-4 py-3 text-left font-semibold">Departments</th>
                    <th className="px-4 py-3 text-left font-semibold">
                      System Roles
                      <span className="block text-[10px] font-normal text-[#EFE8DD]/75">
                        Optional · Multi-Select
                      </span>
                    </th>
                    <th className="px-4 py-3 text-left font-semibold">
                      Engagement Roles
                      <span className="block text-[10px] font-normal text-[#EFE8DD]/75">
                        Multi-Select · Team Slots
                      </span>
                    </th>
                    <th className="px-4 py-3 text-left font-semibold">Executor Tier</th>
                    <th className="px-4 py-3 text-left font-semibold">Security &amp; Lockout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DD]">
                  {roster.map((staff) => (
                    <tr key={staff.id} className="even:bg-[#F8F6F2]/75">
                      <td className="px-4 py-3 align-top">
                        <p className="font-semibold text-[#303841]">{staff.name}</p>
                        <p className="text-[11px] text-[#303841]/65">{staff.email}</p>
                        <div className="mt-2">
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#303841]/55">
                            Position
                          </label>
                          <select
                            aria-label={`Position for ${staff.name}`}
                            value={resolveStaffPosition(staff)}
                            onChange={(e) => changeStaffPosition(staff.id, e.target.value)}
                            className="mt-0.5 w-full max-w-[200px] rounded border border-[#303841]/25 bg-white px-2 py-1 text-[11px] font-medium text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                          >
                            {!positions.includes(resolveStaffPosition(staff)) &&
                              resolveStaffPosition(staff) && (
                                <option value={resolveStaffPosition(staff)}>
                                  {resolveStaffPosition(staff)}
                                </option>
                              )}
                            {positions.map((pos) => (
                              <option key={pos} value={pos}>
                                {pos}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-[10px]">
                          <p className="text-[#303841]/75">
                            <span className="font-semibold text-[#FF5722]">Sys:</span>{' '}
                            {getSystemRolesLabel(staff, true)}
                          </p>
                          <p className="text-[#303841]/75">
                            <span className="font-semibold text-[#76ABAE]">Eng:</span>{' '}
                            {getEngagementRolesLabel(staff, true)}
                          </p>
                        </div>
                      </td>

                      {/* Departments Column */}
                      <td className="px-4 py-3 align-top">
                        <div className="space-y-1.5">
                          {ALL_DEPARTMENTS.map((d) => (
                            <label
                              key={d.key}
                              className="flex items-center gap-1.5 text-[11px] cursor-pointer whitespace-nowrap"
                            >
                              <input
                                type="checkbox"
                                checked={staff.departments.includes(d.key)}
                                onChange={() => toggleUserDept(staff.id, d.key)}
                                className="accent-[#76ABAE]"
                              />
                              <span>{d.label}</span>
                            </label>
                          ))}
                        </div>
                      </td>

                      {/* System Roles Column */}
                      <td className="px-4 py-3 align-top">
                        <div className="space-y-1.5">
                          {SYSTEM_ROLE_OPTIONS.map((r) => (
                            <label
                              key={r.key}
                              className="flex items-center gap-1.5 text-[11px] cursor-pointer whitespace-nowrap"
                            >
                              <input
                                type="checkbox"
                                checked={staff.system_roles.includes(r.key)}
                                onChange={() => toggleSystemRole(staff.id, r.key)}
                                className="accent-[#FF5722]"
                              />
                              <span className="text-[#303841]">{r.label}</span>
                            </label>
                          ))}
                          {staff.system_roles.length === 0 && (
                            <p className="text-[10px] italic text-[#303841]/50">
                              No system role assigned
                            </p>
                          )}
                        </div>
                      </td>

                      {/* Engagement Roles Column */}
                      <td className="px-4 py-3 align-top">
                        <div className="space-y-1.5">
                          {ENGAGEMENT_ROLE_OPTIONS.map((r) => (
                            <label
                              key={r.key}
                              className="flex items-center gap-1.5 text-[11px] cursor-pointer whitespace-nowrap"
                            >
                              <input
                                type="checkbox"
                                checked={staff.engagement_roles.includes(r.key)}
                                onChange={() => toggleEngagementRole(staff.id, r.key)}
                                className="accent-[#303841]"
                              />
                              <span className="text-[#303841]">{r.label}</span>
                            </label>
                          ))}
                        </div>
                      </td>

                      {/* Executor Tier Column */}
                      <td className="px-4 py-3 align-top">
                        <select
                          value={staff.executor_tier}
                          onChange={(e) =>
                            changeExecutorTier(staff.id, e.target.value as ExecutorTier)
                          }
                          className="rounded border border-[#303841]/25 bg-white px-2 py-1 text-xs font-mono text-[#303841]"
                        >
                          <option value="L1">L1 · RM 50/h</option>
                          <option value="L2">L2 · RM 65/h</option>
                          <option value="L3">L3 · RM 80/h</option>
                        </select>
                      </td>

                      {/* Security & Lockout Column */}
                      <td className="px-4 py-3 align-top space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleActiveStatus(staff.id)}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold ${
                              staff.is_active
                                ? 'border-[#76ABAE] bg-[#76ABAE]/15 text-[#303841]'
                                : 'border-[#303841]/30 bg-slate-100 text-[#303841]/60'
                            }`}
                          >
                            {staff.is_active ? (
                              <UserCheck className="h-3 w-3 text-[#76ABAE]" />
                            ) : (
                              <UserX className="h-3 w-3" />
                            )}
                            {staff.is_active ? 'Active' : 'Non-Active'}
                          </button>

                          {staff.is_locked && (
                            <span className="font-mono text-[10px] font-bold text-[#FF5722]">
                              LOCKED ({staff.failed_login_attempts}/5)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {staff.is_locked && (
                            <button
                              type="button"
                              onClick={() => {
                                const unlocked = roster.map((s) =>
                                  s.id === staff.id
                                    ? {
                                        ...s,
                                        is_locked: false,
                                        failed_login_attempts: 0,
                                        account_status: s.is_active
                                          ? ('ACTIVE' as const)
                                          : ('INACTIVE' as const),
                                      }
                                    : s
                                );
                                setRoster(unlocked);
                                saveDepartmentRoster(unlocked);
                                onUnlockAccount(staff);
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[#FF5722] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#e64a19]"
                            >
                              <LockOpen className="h-3 w-3" />
                              Unlock ID
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onTriggerPasswordReset(staff)}
                            className="inline-flex items-center gap-1 rounded border border-[#303841]/25 bg-white px-2 py-1 text-[11px] font-medium text-[#303841] hover:bg-[#EFE8DD]"
                          >
                            <KeyRound className="h-3 w-3 text-[#76ABAE]" />
                            Reset Password
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Strictly System Admin Only Activity Audit Trail */}
          <AuditTrailPanel logs={auditLogs} userRole={currentUser.roles.join(',')} />
        </>
      )}
    </div>
  );
};
