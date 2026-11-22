import React, { useState } from 'react';
import {
  CAN_DELETE_AUDIT_LOGS,
  CAN_PURGE_AUDIT_LOGS,
  canAccessDangerZone,
  canDeleteEngagement,
} from '../utils/permissions';

interface DangerZonePanelProps {
  engagementId: string;
  engagementName: string;
  userRole: string | string[];
  engagementStatus?: string;
  onDeleteEngagement: (engagementId: string) => Promise<void>;
  onResetBudgetHours: (engagementId: string) => Promise<void>;
}

export const DangerZonePanel: React.FC<DangerZonePanelProps> = ({
  engagementId,
  engagementName,
  userRole,
  engagementStatus = 'DRAFT',
  onDeleteEngagement,
  onResetBudgetHours,
}) => {
  const [confirmText, setConfirmText] = useState('');
  const [activeModal, setActiveModal] = useState<'RESET_HOURS' | 'DELETE_ENGAGEMENT' | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!canAccessDangerZone(userRole)) {
    return null;
  }

  const allowDelete = canDeleteEngagement(userRole, engagementStatus);
  const isConfirmed =
    confirmText.trim() === engagementName.trim() && engagementName.trim().length > 0;

  const handleConfirmAction = async () => {
    if (!isConfirmed || !activeModal) return;
    setIsSubmitting(true);
    try {
      if (activeModal === 'RESET_HOURS') {
        await onResetBudgetHours(engagementId);
      } else if (activeModal === 'DELETE_ENGAGEMENT') {
        if (!allowDelete) return;
        await onDeleteEngagement(engagementId);
      }
      setActiveModal(null);
      setConfirmText('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="border border-[#FF5722]/40 rounded-lg bg-[#FF5722]/5 p-5 space-y-4">
      <div className="border-b border-[#FF5722]/25 pb-3">
        <h3 className="text-sm font-bold text-[#FF5722] uppercase tracking-wide">Danger Zone</h3>
        <p className="text-xs text-[#303841]/80 mt-1">
          Irreversible engagement actions. All actions executed here are permanently recorded in the immutable Activity Audit Trail.
        </p>
      </div>

      {/* Action 1: Reset Section Hours */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[#FF5722]/20">
        <div>
          <p className="text-sm font-semibold text-[#303841]">Reset Planned Section Hours</p>
          <p className="text-xs text-[#303841]/70">
            Clears all budgeted fieldwork hours across sections and reverts approval status to Draft.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setConfirmText('');
            setActiveModal('RESET_HOURS');
          }}
          className="px-3 py-1.5 text-xs font-semibold text-[#FF5722] bg-white border border-[#FF5722]/45 rounded hover:bg-[#FF5722]/10 whitespace-nowrap"
        >
          Reset Hours
        </button>
      </div>

      {/* Action 2: Delete Engagement */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[#FF5722]/20">
        <div>
          <p className="text-sm font-semibold text-[#303841]">Delete This Engagement</p>
          <p className="text-xs text-[#303841]/70">
            Permanently removes this engagement record, fee calculations, and section plans.
            {!allowDelete && ' (Approved engagements can only be deleted by the Partner.)'}
          </p>
        </div>
        {allowDelete ? (
          <button
            type="button"
            onClick={() => {
              setConfirmText('');
              setActiveModal('DELETE_ENGAGEMENT');
            }}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#FF5722] rounded hover:bg-[#e64a19] whitespace-nowrap"
          >
            Delete Engagement
          </button>
        ) : (
          <span className="px-3 py-1.5 text-xs font-semibold text-[#303841]/60 bg-[#EFE8DD] border border-[#303841]/20 rounded whitespace-nowrap">
            Partner Only (Approved)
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

      {activeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/55 p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-5 shadow-xl border border-[#FF5722]/40 space-y-4">
            <h4 className="text-base font-bold text-[#FF5722]">
              {activeModal === 'DELETE_ENGAGEMENT'
                ? 'Confirm Permanent Engagement Deletion'
                : 'Confirm Section Hours Reset'}
            </h4>
            <p className="text-xs text-[#303841]/80 leading-relaxed">
              This action cannot be undone and will be logged under your user account. To proceed, type{' '}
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
              className="w-full px-3 py-2 text-sm border border-[#303841]/30 rounded focus:outline-none focus:border-[#FF5722]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setActiveModal(null);
                  setConfirmText('');
                }}
                className="px-3 py-1.5 text-xs font-medium text-[#303841] bg-[#EFE8DD] rounded hover:bg-[#EFE8DD]/80"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!isConfirmed || isSubmitting}
                onClick={handleConfirmAction}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#FF5722] rounded hover:bg-[#e64a19] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Processing…' : 'Confirm & Log Action'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
