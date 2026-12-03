import React, { useState } from 'react';
import {
  Archive,
  KeyRound,
  LockOpen,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import type {
  AuditLogEntry,
  DeletedSubmissionBackup,
  Department,
  ExecutorTier,
  StaffMember,
  SystemRole,
} from '../types/audit';
import {
  getStoredDepartmentRoster,
  saveDepartmentRoster,
} from '../data/roster';
import { getPrimaryRoleLabel, hasRole } from '../utils/permissions';
import { EXECUTOR_TIER_RATES } from '../utils/rpg7';
import { AuditTrailPanel } from './AuditTrailPanel';
import { DeletedSubmissionsBackupPanel } from './DeletedSubmissionsBackupPanel';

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

const ALL_ROLES: { key: SystemRole; label: string }[] = [
  { key: 'EXECUTOR', label: 'Executor' },
  { key: 'REVIEWER', label: 'Reviewer' },
  { key: 'MANAGER', label: 'Manager (L1)' },
  { key: 'PARTNER', label: 'Partner (L2)' },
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
  const [showAddForm, setShowAddForm] = useState(false);
  const [adminTab, setAdminTab] = useState<'staff_audit' | 'deleted_backups'>('staff_audit');

  // Add new staff state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newTitle, setNewTitle] = useState('Audit Associate');
  const [newTier, setNewTier] = useState<ExecutorTier>('L1');
  const [newRoles, setNewRoles] = useState<SystemRole[]>(['EXECUTOR']);
  const [newDepts, setNewDepts] = useState<Department[]>(['AUDIT']);

  const isSystemAdmin = hasRole(currentUser, 'SYSTEM_ADMIN');
  const effectiveTab = isSystemAdmin ? adminTab : 'staff_audit';

  const commitRoster = (next: StaffMember[], reason: string) => {
    setRoster(next);
    saveDepartmentRoster(next);
    onRosterUpdated(next, reason);
  };

  const toggleUserRole = (staffId: string, role: SystemRole) => {
    const next = roster.map((s) => {
      if (s.id !== staffId) return s;
      const exists = s.roles.includes(role);
      const updatedRoles = exists
        ? s.roles.filter((r) => r !== role)
        : [...s.roles, role];
      const safeRoles: SystemRole[] = updatedRoles.length > 0 ? updatedRoles : ['EXECUTOR'];
      return { ...s, roles: safeRoles, role: safeRoles[0] };
    });
    commitRoster(next, `Updated multi-role permissions`);
  };

  const toggleUserDept = (staffId: string, dept: Department) => {
    const next = roster.map((s) => {
      if (s.id !== staffId) return s;
      const exists = s.departments.includes(dept);
      const updated = exists
        ? s.departments.filter((d) => d !== dept)
        : [...s.departments, dept];
      const safeDepts: Department[] = updated.length > 0 ? updated : ['AUDIT'];
      return { ...s, departments: safeDepts };
    });
    commitRoster(next, `Updated department assignments`);
  };

  const changeExecutorTier = (staffId: string, tier: ExecutorTier) => {
    const next = roster.map((s) =>
      s.id === staffId ? { ...s, executor_tier: tier } : s
    );
    commitRoster(next, `Updated Executor Tier & Charge-Out Rate to ${tier}`);
  };

  const toggleActiveStatus = (staffId: string) => {
    const next = roster.map((s) => {
      if (s.id !== staffId) return s;
      const nextActive = !s.is_active;
      return {
        ...s,
        is_active: nextActive,
        account_status: nextActive ? ('ACTIVE' as const) : ('INACTIVE' as const),
      };
    });
    commitRoster(next, `Toggled staff Active/Non-Active account status`);
  };

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    const created: StaffMember = {
      id: `staff-${Date.now().toString(36)}`,
      name: newName.trim(),
      title: newTitle.trim() || 'Staff Member',
      roles: newRoles.length > 0 ? newRoles : ['EXECUTOR'],
      role: newRoles[0] || 'EXECUTOR',
      departments: newDepts.length > 0 ? newDepts : ['AUDIT'],
      executor_tier: newTier,
      email: newEmail.trim().toLowerCase(),
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    };
    commitRoster([created, ...roster], `Provisioned new user ${created.name}`);
    setNewName('');
    setNewEmail('');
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
            Configure multi-role permissions, department membership, Executor Tiers (L1 RM50 / L2 RM65 / L3 RM80), Active status, and unlock locked IDs.
          </p>
        </div>

        {isSystemAdmin && effectiveTab === 'staff_audit' && (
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

      {/* System Admin Console Tabs (Deleted Submissions Backup strictly hidden for non-System Admins) */}
      {isSystemAdmin && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#303841]/15 pb-3">
          <button
            type="button"
            onClick={() => setAdminTab('staff_audit')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              effectiveTab === 'staff_audit'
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
              effectiveTab === 'deleted_backups'
                ? 'bg-[#303841] text-white'
                : 'bg-white border border-[#303841]/20 text-[#303841] hover:bg-[#EFE8DD]/60'
            }`}
          >
            <Archive className="h-3.5 w-3.5 text-[#FF5722]" />
            Deleted Submissions Backup
            <span
              className={`ml-1 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                effectiveTab === 'deleted_backups'
                  ? 'bg-[#FF5722] text-white'
                  : 'bg-[#EFE8DD] text-[#303841]'
              }`}
            >
              {deletedBackups.length}
            </span>
          </button>
        </div>
      )}

      {effectiveTab === 'deleted_backups' && isSystemAdmin ? (
        <DeletedSubmissionsBackupPanel
          currentUser={currentUser}
          backups={deletedBackups}
          onRestoreBackup={onRestoreBackup}
          onRequestPurgeOtp={onRequestPurgeOtp}
          onPurgeBackup={onPurgeBackup}
          onNotifyDownload={onNotifyBackupDownload}
        />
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
          <p className="text-[#303841]/60 font-semibold">Reviewer Rate</p>
          <p className="font-mono text-base font-bold text-[#76ABAE] tabular-nums">RM 90 / hr</p>
        </div>
        <div className="rounded-md border border-[#303841]/15 bg-white p-3 text-xs">
          <p className="text-[#303841]/60 font-semibold">Partner Rate</p>
          <p className="font-mono text-base font-bold text-[#FF5722] tabular-nums">RM 100 / hr</p>
        </div>
      </div>

      {/* Add User Form */}
      {isSystemAdmin && showAddForm && (
        <form
          onSubmit={handleCreateUser}
          className="rounded-lg border border-[#76ABAE]/50 bg-white p-5 space-y-4"
        >
          <h2 className="text-sm font-bold text-[#303841]">Provision New Staff Profile</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#303841]">Full Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1 w-full rounded border border-[#303841]/25 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#303841]">Email</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="mt-1 w-full rounded border border-[#303841]/25 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#303841]">Designation</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="mt-1 w-full rounded border border-[#303841]/25 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#303841]">Executor Tier</label>
              <select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as ExecutorTier)}
                className="mt-1 w-full rounded border border-[#303841]/25 px-3 py-1.5 text-xs"
              >
                {(['L1', 'L2', 'L3'] as ExecutorTier[]).map((t) => (
                  <option key={t} value={t}>
                    {EXECUTOR_TIER_RATES[t].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#EFE8DD] pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-[#303841]">Roles:</span>
              {ALL_ROLES.map((r) => (
                <label key={r.key} className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={newRoles.includes(r.key)}
                    onChange={() =>
                      setNewRoles((prev) =>
                        prev.includes(r.key) ? prev.filter((x) => x !== r.key) : [...prev, r.key]
                      )
                    }
                    className="accent-[#303841]"
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-[#303841]">Departments:</span>
              {ALL_DEPARTMENTS.map((d) => (
                <label key={d.key} className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={newDepts.includes(d.key)}
                    onChange={() =>
                      setNewDepts((prev) =>
                        prev.includes(d.key) ? prev.filter((x) => x !== d.key) : [...prev, d.key]
                      )
                    }
                    className="accent-[#76ABAE]"
                  />
                  <span>{d.label}</span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="rounded-md bg-[#303841] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31]"
            >
              Create Account
            </button>
          </div>
        </form>
      )}

      {/* Roster Table */}
      <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#303841] text-white">
                <th className="px-4 py-3 text-left font-semibold">Staff Member</th>
                <th className="px-4 py-3 text-left font-semibold">Assigned Roles (Multi-Role)</th>
                <th className="px-4 py-3 text-left font-semibold">Departments</th>
                <th className="px-4 py-3 text-left font-semibold">Executor Tier</th>
                <th className="px-4 py-3 text-left font-semibold">Security &amp; Lockout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD]">
              {roster.map((staff) => (
                <tr key={staff.id} className="even:bg-[#EFE8DD]/25">
                  <td className="px-4 py-3 align-top">
                    <p className="font-semibold text-[#303841]">{staff.name}</p>
                    <p className="text-[11px] text-[#303841]/65">{staff.email}</p>
                    <p className="mt-0.5 text-[10px] font-medium text-[#76ABAE]">
                      {getPrimaryRoleLabel(staff)}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                      {ALL_ROLES.map((r) => (
                        <label
                          key={r.key}
                          className={`inline-flex items-center gap-1.5 text-[11px] ${
                            isSystemAdmin ? 'cursor-pointer' : 'opacity-75'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={!isSystemAdmin}
                            checked={staff.roles.includes(r.key)}
                            onChange={() => toggleUserRole(staff.id, r.key)}
                            className="accent-[#303841]"
                          />
                          <span>{r.label}</span>
                        </label>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="space-y-1">
                      {ALL_DEPARTMENTS.map((d) => (
                        <label
                          key={d.key}
                          className={`flex items-center gap-1.5 text-[11px] ${
                            isSystemAdmin ? 'cursor-pointer' : 'opacity-75'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={!isSystemAdmin}
                            checked={staff.departments.includes(d.key)}
                            onChange={() => toggleUserDept(staff.id, d.key)}
                            className="accent-[#76ABAE]"
                          />
                          <span>{d.label}</span>
                        </label>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <select
                      disabled={!isSystemAdmin}
                      value={staff.executor_tier}
                      onChange={(e) =>
                        changeExecutorTier(staff.id, e.target.value as ExecutorTier)
                      }
                      className="rounded border border-[#303841]/25 bg-white px-2 py-1 text-xs font-mono text-[#303841] disabled:bg-[#EFE8DD]/40"
                    >
                      <option value="L1">L1 · RM 50/h</option>
                      <option value="L2">L2 · RM 65/h</option>
                      <option value="L3">L3 · RM 80/h</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 align-top space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!isSystemAdmin}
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

                    {isSystemAdmin && (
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
                                      account_status: s.is_active ? ('ACTIVE' as const) : ('INACTIVE' as const),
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
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

          {/* Strictly System Admin Only Activity Audit Trail */}
          {isSystemAdmin ? (
            <AuditTrailPanel logs={auditLogs} userRole={currentUser.roles.join(',')} />
          ) : (
            <div className="rounded-md border border-[#303841]/15 bg-white p-4 text-xs text-[#303841]/70 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#76ABAE]" />
              Activity Audit Trail, Deleted Submissions Backup &amp; Role Modification Controls are restricted to System Admin profiles.
            </div>
          )}
        </>
      )}
    </div>
  );
};
