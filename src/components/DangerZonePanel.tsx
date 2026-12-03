import React, { useState } from 'react';
import { RotateCcw, ShieldAlert, Trash2, X } from 'lucide-react';
import type { AuditEngagement, StaffMember } from '../types/audit';
import {
  CAN_DELETE_AUDIT_LOGS,
  CAN_PURGE_AUDIT_LOGS,
  canAccessDangerZone,
  evaluateEngagementAccess,
  hasAnyRole,
} from '../utils/permissions';
import { getEngagementJobReference, getStatusLabel } from '../utils/rpg7';
import { DeleteEngagementModal } from './DeleteEngagementModal';
import { PartnerPasswordField } from './PartnerPasswordField';

interface DangerZonePanelProps {
  engagement: AuditEngagement;
  currentUser: StaffMember;
  linkedTimeEntriesCount?: number;
  partnerPasswordConfigured: boolean;
  onClaimPartnerPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteEngagement: (
    engagementId: string,
    reason?: string,
    partnerPassword?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onResetBudgetHours: (
    engagementId: string,
    reason: string,
    partnerPassword?: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const DangerZonePanel: React.FC<DangerZonePanelProps> = ({
  engagement,
  currentUser,
  linkedTimeEntriesCount = 0,
  partnerPasswordConfigured,
  onClaimPartnerPassword,
  onDeleteEngagement,
  onResetBudgetHours,
}) => {
  const [confirmText, setConfirmText] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [showResetModal, setShowResetModal] = useState(false);
  const [deleteModalMode, setDeleteModalMode] = useState<'DRAFT' | 'PARTNER_SUBMITTED' | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const access = evaluateEngagementAccess(currentUser, engagement);
  const hasDangerZoneAdminAccess = canAccessDangerZone(currentUser.roles);
  const isPartnerUser = hasAnyRole(currentUser, ['PARTNER']);
  const canSeeCard =
    hasDangerZoneAdminAccess || access.canDeleteDraft || access.canPartnerDeleteSubmitted;

  if (!canSeeCard) {
    return null;
  }

  const engagementName = engagement.client_info.client_name || engagement.engagement_id;
  const jobRef = getEngagementJobReference(engagement);
  const isDraft = engagement.status === 'DRAFT';

  const isConfirmed = isPartnerUser
    ? !currentUser.is_locked &&
      partnerPasswordConfigured &&
      resetReason.trim().length > 0 &&
      resetPassword.length > 0
    : resetReason.trim().length > 0 &&
      confirmText.trim() === engagementName.trim() &&
      engagementName.trim().length > 0;

  const closeResetModal = () => {
    setShowResetModal(false);
    setConfirmText('');
    setResetReason('');
    setResetPassword('');
    setResetError('');
  };

  const handleConfirmReset = async () => {
    if (!isConfirmed || isSubmitting) return;
    setResetError('');
    setIsSubmitting(true);
    try {
      const result = await onResetBudgetHours(
        engagement.engagement_id,
        resetReason.trim(),
        isPartnerUser ? resetPassword : undefined
      );
      if (result.ok) {
        closeResetModal();
      } else {
        setResetError(result.error || 'Invalid Partner Password');
        setResetPassword('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="border border-[#FF5722]/40 rounded-lg bg-[#FF5722]/5 p-5 space-y-4">
      <div className="border-b border-[#FF5722]/25 pb-3">
        <h3 className="text-sm font-bold text-[#FF5722] uppercase tracking-wide">
          Danger Zone / Record Deletion
        </h3>
        <p className="text-xs text-[#303841]/80 mt-1">
          High-impact engagement controls placed at the bottom of the sheet to prevent accidental clicks. Partner resets and deletions require a mandatory written reason and Partner Password verification, permanently recorded in the immutable Activity Audit Trail.
        </p>
      </div>

      {/* Action 1: Reset Section Hours (Partner / System Admin only) */}
      {hasDangerZoneAdminAccess && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[#FF5722]/20">
          <div>
            <p className="text-sm font-semibold text-[#303841]">Reset Planned Section Hours</p>
            <p className="text-xs text-[#303841]/70">
              Clears all budgeted fieldwork hours across sections and reverts approval status to Draft.
              {isPartnerUser ? ' Requires a written reason and Partner Password verification.' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmText('');
              setResetReason('');
              setResetPassword('');
              setResetError('');
              setShowResetModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#FF5722] bg-white border border-[#FF5722]/45 rounded hover:bg-[#FF5722]/10 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Hours
          </button>
        </div>
      )}

      {/* Action 2: Role-Restricted Engagement Deletion */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[#FF5722]/20">
        <div>
          <p className="text-sm font-semibold text-[#303841]">
            {isDraft ? 'Delete Draft Engagement' : 'Delete Submitted Engagement (Partner Override)'}
          </p>
          <p className="text-xs text-[#303841]/70">
            {isDraft
              ? access.canDeleteDraft
                ? 'Permanently removes your Draft engagement and any unsaved time entries.'
                : 'Draft deletion is restricted exclusively to the creating Executor / Submitter.'
              : access.canPartnerDeleteSubmitted
              ? 'Soft-deletes this submitted engagement into the System Admin Deleted Submissions Backup Archive (preserving full financials, time entries, documents & approval history). Requires a mandatory Deletion Reason and Partner Password verification.'
              : 'Post-submission deletion is restricted exclusively to the Partner role. Partner-deleted records are archived for System Admin review in Staff & Admin → Deleted Submissions Backup.'}
          </p>
        </div>
        {isDraft && access.canDeleteDraft ? (
          <button
            type="button"
            onClick={() => setDeleteModalMode('DRAFT')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#FF5722] rounded hover:bg-[#e64a19] whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Draft
          </button>
        ) : !isDraft && access.canPartnerDeleteSubmitted ? (
          <button
            type="button"
            onClick={() => setDeleteModalMode('PARTNER_SUBMITTED')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#FF5722] rounded hover:bg-[#e64a19] whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Submission (Partner)
          </button>
        ) : (
          <span className="px-3 py-1.5 text-xs font-semibold text-[#303841]/60 bg-[#EFE8DD] border border-[#303841]/20 rounded whitespace-nowrap">
            {isDraft ? 'Draft Creator Only' : 'Locked · Partner Only'}
          </span>
        )}
      </div>

      {/* Protected Notice */}
      <div className="flex items-center justify-between gap-3 pt-1 text-xs text-[#303841]/70">
        <span>
          <strong>Activity Audit Trail Protection:</strong> Historical audit logs are immutable and cannot be purged or deleted.
        </span>
        <span
          aria-disabled={!CAN_PURGE_AUDIT_LOGS || !CAN_DELETE_AUDIT_LOGS}
          className="px-2 py-0.5 bg-[#303841] text-white rounded font-mono text-[11px] shrink-0"
        >
          LOCKED
        </span>
      </div>

      {showResetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/60 p-4"
          onClick={(e) => {
            e.stopPropagation();
            if (!isSubmitting) closeResetModal();
          }}
        >
          <div
            className="bg-white rounded-lg max-w-md w-full shadow-xl border border-[#FF5722]/45 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#303841] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#FF5722]" />
                <h4 className="text-sm font-bold">
                  {isPartnerUser
                    ? 'Reset Planned Section Hours (Partner Verification)'
                    : 'Confirm Section Hours Reset'}
                </h4>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={closeResetModal}
                className="rounded p-1 text-white/75 hover:bg-white/10 hover:text-white"
                aria-label="Close reset confirmation modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-[#303841]">
              <p className="leading-relaxed text-[#303841]/85">
                This will clear all budgeted section hours and revert this engagement to{' '}
                <strong>Draft</strong>. This action cannot be undone and is permanently recorded in the Activity Audit Trail.
              </p>

              <div className="rounded-md border border-[#303841]/15 bg-[#EFE8DD]/35 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Client Name:</span>
                  <span className="font-bold text-[#303841] text-right">{engagementName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Job Ref No.:</span>
                  <span className="font-mono font-semibold text-[#76ABAE]">{jobRef}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Current Status:</span>
                  <span className="font-semibold text-[#303841]">
                    {getStatusLabel(engagement.status)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Authorizing User:</span>
                  <span className="font-semibold text-[#303841]">{currentUser.name}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#303841]">
                  Reason for Resetting Hours <span className="text-[#FF5722]">*</span>
                </label>
                <textarea
                  rows={3}
                  value={resetReason}
                  onChange={(e) => setResetReason(e.target.value)}
                  disabled={isSubmitting || (isPartnerUser && currentUser.is_locked)}
                  placeholder="State why section hours are being reset (e.g. revised audit scope, client changed FYE, re-allocating fieldwork team)..."
                  className="mt-1.5 w-full rounded-md border border-[#303841]/30 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#FF5722] focus:outline-none disabled:bg-[#EFE8DD]/50"
                />
              </div>

              {isPartnerUser ? (
                <PartnerPasswordField
                  currentUser={currentUser}
                  partnerPasswordConfigured={partnerPasswordConfigured}
                  password={resetPassword}
                  onPasswordChange={(val) => {
                    setResetPassword(val);
                    if (resetError) setResetError('');
                  }}
                  errorMessage={resetError}
                  onClaimPartnerPassword={onClaimPartnerPassword}
                  disabled={isSubmitting}
                />
              ) : (
                <div className="space-y-1.5">
                  <p className="text-xs text-[#303841]/80 leading-relaxed">
                    To confirm as System Admin, type{' '}
                    <span className="font-mono font-semibold text-[#303841] select-all">
                      {engagementName}
                    </span>{' '}
                    below:
                  </p>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder={engagementName}
                    className="w-full px-3 py-2 text-xs border border-[#303841]/30 rounded focus:outline-none focus:border-[#FF5722]"
                  />
                  {resetError && (
                    <p className="text-[11px] font-bold text-[#FF5722]">{resetError}</p>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#EFE8DD] pt-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={closeResetModal}
                  className="px-3.5 py-2 text-xs font-semibold text-[#303841] bg-white border border-[#303841]/25 rounded-md hover:bg-[#EFE8DD]/60 disabled:opacity-45"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!isConfirmed || isSubmitting}
                  onClick={handleConfirmReset}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#FF5722] rounded-md hover:bg-[#e64a19] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {isSubmitting
                    ? 'Verifying & Resetting...'
                    : isPartnerUser
                    ? 'Verify & Reset Hours'
                    : 'Confirm & Reset Hours'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteModalMode && (
        <DeleteEngagementModal
          engagement={engagement}
          currentUser={currentUser}
          mode={deleteModalMode}
          linkedTimeEntriesCount={linkedTimeEntriesCount}
          partnerPasswordConfigured={partnerPasswordConfigured}
          onClaimPartnerPassword={onClaimPartnerPassword}
          onConfirm={(reason, partnerPassword) =>
            onDeleteEngagement(engagement.engagement_id, reason, partnerPassword)
          }
          onClose={() => setDeleteModalMode(null)}
        />
      )}
    </section>
  );
};

