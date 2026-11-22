import React, { useState } from 'react';
import { CheckSquare, Download, FileText, Lock, Square } from 'lucide-react';
import type { AuditEngagement, StaffMember } from '../types/audit';
import { calculateRpg7Summary, formatDateDisplay, formatRM } from '../utils/rpg7';
import { downloadProposedAuditFeeDocx } from '../utils/docxLetterExporter';
import { hasAnyRole } from '../utils/permissions';

interface AuditAdminHandoverViewProps {
  currentUser: StaffMember;
  engagements: AuditEngagement[];
  onDocxDownloaded: (engagement: AuditEngagement, filename: string) => void;
  onToggleWorkCompleted: (engagement: AuditEngagement, completed: boolean) => void;
  onOpenEngagement: (engagementId: string) => void;
}

export const AuditAdminHandoverView: React.FC<AuditAdminHandoverViewProps> = ({
  currentUser,
  engagements,
  onDocxDownloaded,
  onToggleWorkCompleted,
  onOpenEngagement,
}) => {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const canAccess = hasAnyRole(currentUser, ['AUDIT_ADMIN', 'SYSTEM_ADMIN']);

  // Strictly stage-gated: ONLY Audit engagements that have reached APPROVED_COMPLETED
  // Never Accounts, never Finance, never Draft/Pending engagements
  const approvedAuditJobs = engagements.filter(
    (eng) => eng.department === 'AUDIT' && eng.status === 'APPROVED_COMPLETED'
  );

  const handleDownload = async (eng: AuditEngagement) => {
    setDownloadingId(eng.engagement_id);
    try {
      const filename = await downloadProposedAuditFeeDocx(eng);
      onDocxDownloaded(eng, filename);
    } finally {
      setDownloadingId(null);
    }
  };

  if (!canAccess) {
    return (
      <div className="rounded-lg border border-[#303841]/20 bg-white p-8 text-center">
        <Lock className="mx-auto h-7 w-7 text-[#FF5722]" />
        <h2 className="mt-3 text-base font-bold text-[#303841]">
          Audit Admin Handover Restricted
        </h2>
        <p className="mt-1 text-xs text-[#303841]/70">
          Only Audit Admin and System Admin profiles can access client Letter of Proposed Audit Fee (.docx) handover records.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#303841]">
            Audit Admin Handover Desk
          </h1>
          <p className="mt-1 text-xs text-[#303841]/70">
            Stage-gated release of Partner-approved Audit engagements for statutory fee letter issuance (.docx) and final completion sign-off.
          </p>
        </div>
        <div className="font-mono text-xs text-[#303841]/75 tabular-nums">
          Approved Audit Queue: <strong>{approvedAuditJobs.length}</strong> · Completed:{' '}
          <strong className="text-[#76ABAE]">
            {approvedAuditJobs.filter((g) => g.approvals.audit_admin_work_completed).length}
          </strong>
        </div>
      </div>

      {/* Stage-Gated Visibility Assurance Banner */}
      <div className="rounded-md border border-[#76ABAE]/40 bg-white px-4 py-3 text-xs text-[#303841] flex items-center gap-3">
        <FileText className="h-4 w-4 text-[#76ABAE] shrink-0" />
        <span>
          <strong>Stage-Gated Visibility Enforced:</strong> Accounts &amp; Finance engagements and
          unapproved Audit drafts remain hidden until Partner Level 2 finalization marks an Audit
          engagement as <strong>Approved Completed</strong>.
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#303841] text-white">
                <th className="px-4 py-3 text-left font-semibold">Client &amp; FYE</th>
                <th className="px-4 py-3 text-right font-semibold">RPG 7 Benchmark</th>
                <th className="px-4 py-3 text-right font-semibold">Decided CY Fee</th>
                <th className="px-4 py-3 text-right font-semibold">MBRS Fee</th>
                <th className="px-4 py-3 text-left font-semibold">Partner Sign-Off</th>
                <th className="px-4 py-3 text-left font-semibold">Fee Letter (.docx)</th>
                <th className="px-4 py-3 text-left font-semibold">Work Completed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD]">
              {approvedAuditJobs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-[#303841]/60">
                    No Approved Completed Audit engagements are waiting for Audit Admin handover.
                  </td>
                </tr>
              ) : (
                approvedAuditJobs.map((eng) => {
                  const rpg7 = calculateRpg7Summary(
                    eng.financials.cy_revenue,
                    eng.financials.cy_assets,
                    eng.financials.cy_expenses,
                    eng.prior_fees.py_audit_fee
                  );
                  const completed = Boolean(eng.approvals.audit_admin_work_completed);

                  return (
                    <tr key={eng.engagement_id} className="even:bg-[#EFE8DD]/25 hover:bg-[#EFE8DD]/45">
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => onOpenEngagement(eng.engagement_id)}
                          className="text-left font-semibold text-[#303841] hover:text-[#FF5722]"
                        >
                          {eng.client_info.client_name}
                        </button>
                        <p className="mt-0.5 text-[11px] text-[#303841]/60 font-mono">
                          {eng.engagement_id} · FYE {formatDateDisplay(eng.client_info.fye_date)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[#303841]/80 tabular-nums">
                        {formatRM(rpg7.highestBenchmark.recommendedFee)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-[#303841] tabular-nums">
                        {formatRM(eng.approvals.decided_cy_audit_fee)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-[#76ABAE] tabular-nums">
                        {formatRM(eng.approvals.decided_mbrs_fee)}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-[#303841]">
                          {eng.approvals.partner_approver_name || eng.team_assignment.partner_name}
                        </p>
                        <p className="text-[11px] font-mono text-[#303841]/60">
                          {formatDateDisplay(eng.approvals.partner_approved_at)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          disabled={downloadingId === eng.engagement_id}
                          onClick={() => handleDownload(eng)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31] disabled:opacity-50 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5 text-[#76ABAE]" />
                          {downloadingId === eng.engagement_id ? 'Generating...' : 'Download .docx'}
                        </button>
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => onToggleWorkCompleted(eng, !completed)}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                            completed
                              ? 'border-[#76ABAE] bg-[#76ABAE]/15 text-[#303841]'
                              : 'border-[#FF5722]/40 bg-[#FF5722]/10 text-[#FF5722] hover:bg-[#FF5722]/20'
                          }`}
                        >
                          {completed ? (
                            <CheckSquare className="h-3.5 w-3.5 text-[#76ABAE]" />
                          ) : (
                            <Square className="h-3.5 w-3.5" />
                          )}
                          {completed ? 'Work Completed' : 'Mark Completed'}
                        </button>
                        {completed && eng.approvals.audit_admin_completed_at && (
                          <p className="mt-1 font-mono text-[10px] text-[#303841]/60">
                            {formatDateDisplay(eng.approvals.audit_admin_completed_at)} ·{' '}
                            {eng.approvals.audit_admin_completed_by}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
