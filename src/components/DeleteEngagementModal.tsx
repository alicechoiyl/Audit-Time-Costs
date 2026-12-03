import React, { useState } from 'react';
import { AlertTriangle, ShieldAlert, Trash2, X } from 'lucide-react';
import type { AuditEngagement, StaffMember } from '../types/audit';
import { getDepartmentLabel, getEngagementJobReference, getStatusLabel } from '../utils/rpg7';
import { PartnerPasswordField } from './PartnerPasswordField';

interface DeleteEngagementModalProps {
  engagement: AuditEngagement;
  currentUser: StaffMember;
  mode: 'DRAFT' | 'PARTNER_SUBMITTED';
  linkedTimeEntriesCount?: number;
  partnerPasswordConfigured: boolean;
  onClaimPartnerPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onConfirm: (
    reason?: string,
    partnerPassword?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

export const DeleteEngagementModal: React.FC<DeleteEngagementModalProps> = ({
  engagement,
  currentUser,
  mode,
  linkedTimeEntriesCount = 0,
  partnerPasswordConfigured,
  onClaimPartnerPassword,
  onConfirm,
  onClose,
}) => {
  const [reason, setReason] = useState('');
  const [partnerPassword, setPartnerPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clientName = engagement.client_info.client_name || 'Untitled New Engagement';
  const jobRef = getEngagementJobReference(engagement);
  const isPartnerMode = mode === 'PARTNER_SUBMITTED';
  const canConfirm = isPartnerMode
    ? !currentUser.is_locked &&
      partnerPasswordConfigured &&
      reason.trim().length > 0 &&
      partnerPassword.length > 0
    : true;

  const handleConfirm = async () => {
    if (!canConfirm || isSubmitting) return;
    setAuthError('');
    setIsSubmitting(true);
    try {
      const result = await onConfirm(
        isPartnerMode ? reason.trim() : undefined,
        isPartnerMode ? partnerPassword : undefined
      );
      if (result.ok) {
        onClose();
      } else {
        setAuthError(result.error || 'Invalid Partner Password');
        setPartnerPassword('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/60 p-4"
      onClick={(e) => {
        e.stopPropagation();
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#FF5722]/45 bg-white shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between bg-[#303841] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            {isPartnerMode ? (
              <ShieldAlert className="h-4 w-4 text-[#FF5722]" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-[#FF5722]" />
            )}
            <h3 className="text-sm font-bold">
              {isPartnerMode ? 'Delete Submission (Partner Override)' : 'Delete Draft Engagement'}
            </h3>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded p-1 text-white/75 hover:bg-white/10 hover:text-white"
            aria-label="Close confirmation modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs text-[#303841]">
          {isPartnerMode ? (
            <>
              <p className="leading-relaxed text-[#303841]/85">
                You are exercising the exclusive <strong>Partner</strong> post-submission deletion override. This record will be removed from the active list and <strong>archived as a complete backup snapshot</strong> in the <strong>System Admin Deleted Submissions Backup Archive</strong>.
              </p>

              <div className="rounded-md border border-[#303841]/15 bg-[#EFE8DD]/35 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Client Name:</span>
                  <span className="font-bold text-[#303841] text-right">{clientName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Job Ref No.:</span>
                  <span className="font-mono font-semibold text-[#76ABAE]">{jobRef}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Status / Dept:</span>
                  <span className="font-semibold text-[#303841]">
                    {getStatusLabel(engagement.status)} · {getDepartmentLabel(engagement.department)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Partner Authorizing:</span>
                  <span className="font-semibold text-[#303841]">{currentUser.name}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#303841]">
                  Mandatory Deletion Reason <span className="text-[#FF5722]">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  disabled={isSubmitting || currentUser.is_locked}
                  placeholder="State the reason for removing this submitted engagement (e.g. duplicate file created, client disengaged prior to audit)..."
                  className="mt-1.5 w-full rounded-md border border-[#303841]/30 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#FF5722] focus:outline-none disabled:bg-[#EFE8DD]/50"
                />
              </div>

              <PartnerPasswordField
                currentUser={currentUser}
                partnerPasswordConfigured={partnerPasswordConfigured}
                password={partnerPassword}
                onPasswordChange={(val) => {
                  setPartnerPassword(val);
                  if (authError) setAuthError('');
                }}
                errorMessage={authError}
                onClaimPartnerPassword={onClaimPartnerPassword}
                disabled={isSubmitting}
              />
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-[#303841]">
                Delete this draft engagement and all unsaved time entries?
              </p>
              <div className="rounded-md border border-[#303841]/15 bg-[#EFE8DD]/35 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Draft Client:</span>
                  <span className="font-bold text-[#303841] text-right">{clientName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Reference:</span>
                  <span className="font-mono font-semibold text-[#76ABAE]">{jobRef}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#303841]/65">Linked Time Entries:</span>
                  <span className="font-mono font-semibold text-[#303841]">
                    {linkedTimeEntriesCount}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-[#303841]/65">
                This permanently removes your Draft submission. Once an engagement is submitted, only a Partner can delete it.
              </p>
            </>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 border-t border-[#EFE8DD] pt-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="rounded-md border border-[#303841]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD]/60 disabled:opacity-45"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canConfirm || isSubmitting}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isSubmitting
                ? 'Verifying & Deleting...'
                : isPartnerMode
                ? 'Verify & Delete Submission'
                : 'Delete Draft'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

