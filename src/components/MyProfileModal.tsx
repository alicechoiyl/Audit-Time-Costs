import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Save,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type { StaffMember } from '../types/audit';
import { resolveStaffPosition } from '../data/roster';
import { getDepartmentLabel, getExecutorRateForTier } from '../utils/rpg7';
import {
  getEngagementRolesLabel,
  getSystemRolesLabel,
  hasEngagementRole,
  hasSystemRole,
} from '../utils/permissions';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface MyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: StaffMember;
  roster: StaffMember[];
  onSaveProfile: (updates: {
    name: string;
    email: string;
    default_landing_view: 'engagements' | 'time_ledger';
  }) => { ok: boolean; error?: string };
  onChangePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const MyProfileModal: React.FC<MyProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  roster,
  onSaveProfile,
  onChangePassword,
}) => {
  const [displayName, setDisplayName] = useState(currentUser.name);
  const [workEmail, setWorkEmail] = useState(currentUser.email);
  const [defaultLandingView, setDefaultLandingView] = useState<'engagements' | 'time_ledger'>(
    currentUser.default_landing_view || 'engagements'
  );
  const [profileError, setProfileError] = useState('');
  const [profileSavedMsg, setProfileSavedMsg] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDisplayName(currentUser.name);
    setWorkEmail(currentUser.email);
    setDefaultLandingView(currentUser.default_landing_view || 'engagements');
    setProfileError('');
    setProfileSavedMsg('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError('');
    setPasswordSuccess('');
  }, [isOpen, currentUser]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isExecutor = hasEngagementRole(currentUser, 'EXECUTOR');
  const isPartner = hasSystemRole(currentUser, 'LEVEL_2_APPROVER');
  const hasExistingPassword = Boolean(currentUser.password_hash && currentUser.password_salt);
  const executorRate = getExecutorRateForTier(currentUser.executor_tier);

  const departmentsText =
    currentUser.departments && currentUser.departments.length > 0
      ? currentUser.departments.map((d) => getDepartmentLabel(d)).join(' · ')
      : 'Unassigned';

  const systemRolesText = getSystemRolesLabel(currentUser, false);
  const engagementRolesText = getEngagementRolesLabel(currentUser, false);

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileSavedMsg('');

    const trimmedName = displayName.trim();
    const normalizedEmail = workEmail.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setProfileError('Display Name must be at least 2 characters.');
      return;
    }

    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      setProfileError('Please enter a valid Work Email address (e.g. name@ingwang.my).');
      return;
    }

    const duplicateOwner = roster.find(
      (s) => s.id !== currentUser.id && s.email.trim().toLowerCase() === normalizedEmail
    );
    if (duplicateOwner) {
      setProfileError(
        `Work Email "${normalizedEmail}" is already assigned to another staff account (${duplicateOwner.name}).`
      );
      return;
    }

    const result = onSaveProfile({
      name: trimmedName,
      email: normalizedEmail,
      default_landing_view: defaultLandingView,
    });
    if (!result.ok) {
      setProfileError(result.error || 'Unable to save profile preferences.');
      return;
    }
    setWorkEmail(normalizedEmail);
    setProfileSavedMsg('Personal profile preferences and Work Email saved.');
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (hasExistingPassword && !currentPassword) {
      setPasswordError('Please enter your current password to verify this change.');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('New password / approval PIN must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const result = await onChangePassword(currentPassword, newPassword);
      if (!result.ok) {
        setPasswordError(result.error || 'Unable to update password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(
        isPartner
          ? 'Login password and Partner L2 approval PIN updated securely.'
          : 'Personal login password updated securely. Use your new password on future sign-ins.'
      );
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/60 p-4 sm:p-6 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-profile-modal-title"
    >
      <div
        className="flex w-full max-w-2xl max-h-[88vh] flex-col overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 bg-[#303841] px-6 py-4 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#76ABAE]/40 bg-[#76ABAE]/20 text-[#76ABAE]">
              <User className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="my-profile-modal-title" className="text-sm font-bold tracking-tight truncate">
                My Profile &amp; Security
              </h2>
              <p className="text-[11px] font-mono text-[#76ABAE] truncate">
                {currentUser.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close My Profile modal"
            className="rounded-md p-1.5 text-[#EFE8DD]/75 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* 1. Read-Only Role & Governance Summary */}
          <section className="rounded-md border border-[#E2DDD5] bg-[#F8F6F2] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2DDD5] pb-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#76ABAE]" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                  Assigned Governance &amp; Roles
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#303841]/60">
                <Lock className="h-3 w-3" />
                Managed by System Admin
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#303841]/55">
                  Departments
                </p>
                <p className="mt-0.5 font-semibold text-[#303841]">{departmentsText}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#303841]/55">
                  Position
                </p>
                <p className="mt-0.5 font-semibold text-[#303841]">
                  {resolveStaffPosition(currentUser) || 'Unassigned'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#303841]/55">
                  System Roles
                </p>
                <p className="mt-0.5 font-semibold text-[#303841]">
                  {systemRolesText === 'None' ? 'No System Role' : systemRolesText}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#303841]/55">
                  Engagement Roles
                </p>
                <p className="mt-0.5 font-semibold text-[#303841]">
                  {engagementRolesText === 'None' ? 'No Engagement Role' : engagementRolesText}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#303841]/55">
                  Executor Tier &amp; Hourly Rate
                </p>
                <p className="mt-0.5 font-mono font-semibold text-[#303841] tabular-nums">
                  {isExecutor
                    ? `Tier ${currentUser.executor_tier || 'L1'} · RM ${executorRate}/hr`
                    : 'Not Assigned as Executor'}
                </p>
              </div>
            </div>
          </section>

          {/* 2. Editable Personal Profile Preferences */}
          <form onSubmit={handleProfileSubmit} className="space-y-4">
            <div className="border-b border-[#E2DDD5] pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                Personal Profile &amp; Workspace Preferences
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-display-name"
                  className="block text-xs font-semibold text-[#303841] mb-1"
                >
                  Display Name *
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setProfileError('');
                    setProfileSavedMsg('');
                  }}
                  required
                  className="w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-work-email"
                  className="block text-xs font-semibold text-[#303841] mb-1"
                >
                  Work Email *
                </label>
                <input
                  id="profile-work-email"
                  type="email"
                  value={workEmail}
                  onChange={(e) => {
                    setWorkEmail(e.target.value);
                    setProfileError('');
                    setProfileSavedMsg('');
                  }}
                  required
                  placeholder="name@ingwang.my"
                  className="w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
                <p className="mt-1 text-[10px] text-[#303841]/60">
                  Used as your unique Work Email login ID across the system.
                </p>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#303841] mb-1.5">
                Default Landing View
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label
                  className={`flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                    defaultLandingView === 'engagements'
                      ? 'border-[#76ABAE] bg-[#76ABAE]/10 font-semibold text-[#303841]'
                      : 'border-[#E2DDD5] bg-white text-[#303841]/80 hover:bg-[#F8F6F2]'
                  }`}
                >
                  <input
                    type="radio"
                    name="default_landing_view"
                    value="engagements"
                    checked={defaultLandingView === 'engagements'}
                    onChange={() => {
                      setDefaultLandingView('engagements');
                      setProfileSavedMsg('');
                    }}
                    className="accent-[#303841]"
                  />
                  <div>
                    <p className="leading-tight">Engagements</p>
                    <p className="text-[10px] font-normal text-[#303841]/60">
                      Open active client submissions &amp; review queue
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-xs cursor-pointer transition-colors ${
                    defaultLandingView === 'time_ledger'
                      ? 'border-[#76ABAE] bg-[#76ABAE]/10 font-semibold text-[#303841]'
                      : 'border-[#E2DDD5] bg-white text-[#303841]/80 hover:bg-[#F8F6F2]'
                  }`}
                >
                  <input
                    type="radio"
                    name="default_landing_view"
                    value="time_ledger"
                    checked={defaultLandingView === 'time_ledger'}
                    onChange={() => {
                      setDefaultLandingView('time_ledger');
                      setProfileSavedMsg('');
                    }}
                    className="accent-[#303841]"
                  />
                  <div>
                    <p className="leading-tight">Time Cost Ledger</p>
                    <p className="text-[10px] font-normal text-[#303841]/60">
                      Open daily time logging &amp; section budget tracker
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {profileError && (
              <p className="text-xs font-semibold text-[#FF5722]">{profileError}</p>
            )}
            {profileSavedMsg && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E7D6F]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {profileSavedMsg}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a31] transition-colors"
              >
                <Save className="h-3.5 w-3.5 text-[#76ABAE]" />
                Save Profile Preferences
              </button>
            </div>
          </form>

          {/* 3. Change Password / Approval PIN */}
          <form
            id="my-profile-password-form"
            onSubmit={handlePasswordSubmit}
            className="border-t border-[#E2DDD5] pt-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 text-[#FF5722]" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                  {isPartner
                    ? 'Change Password & Partner Approval PIN'
                    : 'Change Login Password / Approval PIN'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#303841]/70 hover:text-[#303841]"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    Show
                  </>
                )}
              </button>
            </div>

            <p className="text-[11px] text-[#303841]/70">
              {isPartner
                ? 'Updating this credential updates both your personal login password and your Level 2 Partner authorization PIN used for Danger Zone controls.'
                : 'Verify your current password to set a new personal login password (minimum 6 characters). Your new password will be enforced on all subsequent sign-ins.'}
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {hasExistingPassword && (
                <div>
                  <label
                    htmlFor="profile-current-password"
                    className="block text-xs font-semibold text-[#303841] mb-1"
                  >
                    Current Password *
                  </label>
                  <input
                    id="profile-current-password"
                    type={showPasswords ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      setPasswordError('');
                      setPasswordSuccess('');
                    }}
                    autoComplete="current-password"
                    className="w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="profile-new-password"
                  className="block text-xs font-semibold text-[#303841] mb-1"
                >
                  New Password / PIN *
                </label>
                <input
                  id="profile-new-password"
                  type={showPasswords ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPasswordError('');
                    setPasswordSuccess('');
                  }}
                  placeholder="Min. 6 characters"
                  autoComplete="new-password"
                  className="w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>

              <div className={hasExistingPassword ? '' : 'sm:col-span-2'}>
                <label
                  htmlFor="profile-confirm-password"
                  className="block text-xs font-semibold text-[#303841] mb-1"
                >
                  Confirm New Password *
                </label>
                <input
                  id="profile-confirm-password"
                  type={showPasswords ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setPasswordError('');
                    setPasswordSuccess('');
                  }}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  className="w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>
            </div>

            {passwordError && (
              <p className="text-xs font-semibold text-[#FF5722]">{passwordError}</p>
            )}
            {passwordSuccess && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E7D6F]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {passwordSuccess}
              </p>
            )}
          </form>
        </div>

        {/* Fixed Bottom Action Bar (Never Clipped) */}
        <div className="shrink-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E2DDD5] bg-[#F8F6F2] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#303841]/25 bg-white px-4 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD]/50 transition-colors"
          >
            Close
          </button>
          <button
            type="submit"
            form="my-profile-password-form"
            disabled={isUpdatingPassword}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-50 transition-colors"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {isUpdatingPassword ? 'Updating...' : 'Update Password / PIN'}
          </button>
        </div>
      </div>
    </div>
  );
};
