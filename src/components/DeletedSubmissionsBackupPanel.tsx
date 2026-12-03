import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Eye,
  FileJson,
  FileText,
  KeyRound,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DeletedSubmissionBackup,
  Department,
  StaffMember,
} from '../types/audit';
import { canManageDeletedBackups } from '../utils/permissions';
import {
  calculateRpg7Summary,
  formatDateDisplay,
  formatRM,
  getCapacityShortLabel,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getStatusLabel,
} from '../utils/rpg7';
import {
  exportDeletedSubmissionBackupJson,
  exportDeletedSubmissionBackupPdf,
} from '../utils/backupExporter';
import { triggerDocumentDownload } from '../utils/documentStorage';

interface DeletedSubmissionsBackupPanelProps {
  currentUser: StaffMember;
  backups: DeletedSubmissionBackup[];
  onRestoreBackup: (backupId: string) => Promise<void>;
  onRequestPurgeOtp: (backupId: string) => Promise<{ ok: boolean; error?: string }>;
  onPurgeBackup: (
    backupId: string,
    otpCode: string,
    retentionNote: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onNotifyDownload?: (message: string) => void;
}

function isSafeDownloadDataUrl(url: string): boolean {
  return typeof url === 'string' && url.startsWith('data:');
}

export const DeletedSubmissionsBackupPanel: React.FC<DeletedSubmissionsBackupPanelProps> = ({
  currentUser,
  backups,
  onRestoreBackup,
  onRequestPurgeOtp,
  onPurgeBackup,
  onNotifyDownload,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'ALL' | Department>('ALL');
  const [inspectTarget, setInspectTarget] = useState<DeletedSubmissionBackup | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<DeletedSubmissionBackup | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<DeletedSubmissionBackup | null>(null);

  // Restore modal state
  const [isRestoring, setIsRestoring] = useState(false);

  // Purge 2FA + Retention modal state
  const [retentionNote, setRetentionNote] = useState('');
  const [typedConfirm, setTypedConfirm] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpRequesting, setOtpRequesting] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [purgeError, setPurgeError] = useState('');
  const [isPurging, setIsPurging] = useState(false);

  const isAuthorized = canManageDeletedBackups(currentUser.roles);

  const filtered = useMemo(() => {
    if (!isAuthorized) return [];
    return backups.filter((b) => {
      if (deptFilter !== 'ALL' && b.department !== deptFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchClient = b.client_name.toLowerCase().includes(q);
        const matchRef = b.job_ref.toLowerCase().includes(q);
        const matchPartner = b.deleted_by_name.toLowerCase().includes(q);
        const matchReason = b.deletion_reason.toLowerCase().includes(q);
        const matchId = b.backup_id.toLowerCase().includes(q);
        if (!matchClient && !matchRef && !matchPartner && !matchReason && !matchId) return false;
      }
      return true;
    });
  }, [isAuthorized, backups, deptFilter, search]);

  if (!isAuthorized) {
    return null;
  }

  const handleDownloadPdf = (backup: DeletedSubmissionBackup) => {
    const filename = exportDeletedSubmissionBackupPdf(backup);
    onNotifyDownload?.(`Downloaded PDF backup snapshot: ${filename}`);
  };

  const handleDownloadJson = (backup: DeletedSubmissionBackup) => {
    const filename = exportDeletedSubmissionBackupJson(backup);
    onNotifyDownload?.(`Downloaded JSON backup snapshot: ${filename}`);
  };

  const openPurgeModal = (backup: DeletedSubmissionBackup) => {
    setPurgeTarget(backup);
    setRetentionNote('');
    setTypedConfirm('');
    setOtpRequested(false);
    setOtpCode('');
    setPurgeError('');
  };

  const handleSendPurgeOtp = async () => {
    if (!purgeTarget || otpRequesting) return;
    setPurgeError('');
    setOtpRequesting(true);
    try {
      const res = await onRequestPurgeOtp(purgeTarget.backup_id);
      if (res.ok) {
        setOtpRequested(true);
      } else {
        setPurgeError(res.error || 'Failed to dispatch 2FA verification code.');
      }
    } finally {
      setOtpRequesting(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget || isRestoring) return;
    setIsRestoring(true);
    try {
      await onRestoreBackup(restoreTarget.backup_id);
      setRestoreTarget(null);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleConfirmPurge = async () => {
    if (!purgeTarget || isPurging) return;
    setPurgeError('');
    setIsPurging(true);
    try {
      const res = await onPurgeBackup(
        purgeTarget.backup_id,
        otpCode.trim(),
        retentionNote.trim()
      );
      if (res.ok) {
        setPurgeTarget(null);
      } else {
        setPurgeError(res.error || 'Permanent purge failed verification.');
      }
    } finally {
      setIsPurging(false);
    }
  };

  const inspectRpg7 = inspectTarget
    ? calculateRpg7Summary(
        inspectTarget.engagement_snapshot.financials.cy_revenue,
        inspectTarget.engagement_snapshot.financials.cy_assets,
        inspectTarget.engagement_snapshot.financials.cy_expenses,
        inspectTarget.engagement_snapshot.prior_fees.py_audit_fee
      )
    : null;

  const purgeConfirmMatch =
    purgeTarget !== null &&
    typedConfirm.trim().toLowerCase() === purgeTarget.job_ref.trim().toLowerCase();

  const canSubmitPurge =
    Boolean(purgeTarget) &&
    retentionNote.trim().length >= 5 &&
    purgeConfirmMatch &&
    otpRequested &&
    otpCode.trim().length === 6 &&
    !isPurging;

  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className="rounded-lg border border-[#303841]/20 bg-white p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-[#FF5722]" />
            <h2 className="text-sm font-bold text-[#303841]">
              Deleted Submissions Backup Archive (System Admin Only)
            </h2>
          </div>
          <p className="text-xs text-[#303841]/70 max-w-3xl">
            Every submitted engagement deleted by a Partner is automatically soft-deleted into this compliance archive with its complete financial profile, time entries, uploaded documents, approval history, Partner identity, deletion reason, and timestamp.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-md border border-[#303841]/15 bg-[#EFE8DD]/40 px-3.5 py-2 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#303841]/60">
              Archived Records
            </p>
            <p className="font-mono text-lg font-bold text-[#303841] tabular-nums">
              {backups.length}
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#303841]/15 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'AUDIT', 'ACCOUNTS', 'FINANCE'] as const).map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setDeptFilter(dept)}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                deptFilter === dept
                  ? 'bg-[#303841] text-white'
                  : 'bg-[#EFE8DD]/55 text-[#303841] hover:bg-[#EFE8DD]'
              }`}
            >
              {dept === 'ALL' ? 'All Departments' : getDepartmentLabel(dept)}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#303841]/50" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, ref, partner, reason..."
            className="rounded-md border border-[#303841]/25 bg-white pl-8 pr-3 py-1.5 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none min-w-[240px]"
          />
        </div>
      </div>

      {/* Backup Table */}
      <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#303841] text-white">
                <th className="px-4 py-3 text-left font-semibold">Client, Entity &amp; Backup ID</th>
                <th className="px-4 py-3 text-left font-semibold">Prior Status</th>
                <th className="px-4 py-3 text-left font-semibold">Deleted By &amp; Timestamp</th>
                <th className="px-4 py-3 text-left font-semibold">Mandatory Deletion Reason</th>
                <th className="px-4 py-3 text-right font-semibold">Snapshot Contents</th>
                <th className="px-4 py-3 text-right font-semibold">Admin Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-[#303841]/60">
                    {backups.length === 0
                      ? 'No Partner-deleted submissions in the Backup Archive. When a Partner deletes a submitted job from its bottom Danger Zone card, its complete snapshot will appear here.'
                      : 'No archived backups match your current search or department filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((backup) => {
                  const entity = getDepartmentFirmEntity(backup.department);
                  return (
                    <tr key={backup.backup_id} className="even:bg-[#EFE8DD]/25 align-top">
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-[#303841]">{backup.client_name}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#76ABAE] font-semibold">
                          {backup.job_ref} · {getDepartmentLabel(backup.department)}
                        </p>
                        <p className="text-[10px] text-[#303841]/65 font-mono">
                          {entity.displayWithReg} · ID: {backup.backup_id}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-block rounded border border-[#303841]/20 bg-[#EFE8DD]/60 px-2 py-0.5 text-[11px] font-semibold text-[#303841]">
                          {getStatusLabel(backup.previous_status)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <p className="font-semibold text-[#303841]">{backup.deleted_by_name}</p>
                        <p className="font-mono text-[10px] text-[#303841]/65">
                          {new Date(backup.deleted_at).toLocaleString('en-MY')}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 max-w-xs">
                        <p className="text-[#303841]/85 leading-relaxed">
                          {backup.deletion_reason}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[11px] tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-[#303841]">
                          {backup.time_entries_snapshot.length} time entries ({backup.total_actual_hours.toFixed(1)}h)
                        </p>
                        <p className="text-[#303841]/70">
                          {backup.engagement_snapshot.documents.length} docs ·{' '}
                          {formatRM(backup.proposed_fee ?? backup.engagement_snapshot.time_budget.active_engagement_fee)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectTarget(backup)}
                            className="inline-flex items-center gap-1 rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#303841] hover:bg-[#303841] hover:text-white transition-colors whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(backup)}
                            className="inline-flex items-center gap-1 rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-[11px] font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
                            title="Download PDF Backup"
                          >
                            <FileText className="h-3.5 w-3.5 text-[#FF5722]" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadJson(backup)}
                            className="inline-flex items-center gap-1 rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-[11px] font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
                            title="Download JSON Backup"
                          >
                            <FileJson className="h-3.5 w-3.5 text-[#76ABAE]" />
                            JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => setRestoreTarget(backup)}
                            className="inline-flex items-center gap-1 rounded bg-[#76ABAE] px-2.5 py-1.5 text-[11px] font-semibold text-[#303841] hover:bg-[#66989b] whitespace-nowrap"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => openPurgeModal(backup)}
                            className="inline-flex items-center gap-1 rounded bg-[#FF5722] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Purge
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 1. Read-Only Snapshot Inspector Modal */}
      {inspectTarget && inspectRpg7 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/60 p-4"
          onClick={() => setInspectTarget(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#303841]/30 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#303841] px-5 py-3.5 text-white">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#76ABAE]">
                  {getDepartmentFirmEntity(inspectTarget.department).displayWithReg} · Backup ID{' '}
                  {inspectTarget.backup_id}
                </p>
                <h3 className="text-sm font-bold">
                  Read-Only Backup Snapshot — {inspectTarget.client_name} ({inspectTarget.job_ref})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(inspectTarget)}
                  className="inline-flex items-center gap-1 rounded bg-[#FF5722] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e64a19]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadJson(inspectTarget)}
                  className="inline-flex items-center gap-1 rounded bg-[#76ABAE] px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b]"
                >
                  <FileJson className="h-3.5 w-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => setInspectTarget(null)}
                  className="rounded p-1 text-white/75 hover:bg-white/10 hover:text-white"
                  aria-label="Close snapshot modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Read-Only Content */}
            <div className="overflow-y-auto p-5 space-y-5 text-xs text-[#303841]">
              {/* Deletion Audit Header */}
              <div className="rounded-md border border-[#FF5722]/40 bg-[#FF5722]/5 p-4 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#FF5722]">
                  Partner Soft-Deletion Metadata
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div>
                    <span className="text-[#303841]/60">Deleted By (Partner):</span>
                    <p className="font-bold">{inspectTarget.deleted_by_name}</p>
                  </div>
                  <div>
                    <span className="text-[#303841]/60">Deletion Timestamp:</span>
                    <p className="font-mono font-semibold">
                      {new Date(inspectTarget.deleted_at).toLocaleString('en-MY')}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#303841]/60">Status Prior to Deletion:</span>
                    <p className="font-bold text-[#76ABAE]">
                      {getStatusLabel(inspectTarget.previous_status)}
                    </p>
                  </div>
                </div>
                <div className="border-t border-[#FF5722]/20 pt-2">
                  <span className="text-[#303841]/60 font-semibold">Mandatory Deletion Reason:</span>
                  <p className="mt-0.5 text-[#303841]">{inspectTarget.deletion_reason}</p>
                </div>
              </div>

              {/* Financial Figures & Fees */}
              <div className="rounded-md border border-[#303841]/15 overflow-hidden">
                <div className="bg-[#EFE8DD]/70 px-4 py-2 font-bold text-[#303841]">
                  1. Client Profile, Financials &amp; Fee Decisions
                </div>
                <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">FYE</p>
                    <p className="font-mono font-semibold">
                      {formatDateDisplay(inspectTarget.engagement_snapshot.client_info.fye_date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">Registration No.</p>
                    <p className="font-mono font-semibold">
                      {inspectTarget.engagement_snapshot.client_info.registration_no || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">CY Revenue</p>
                    <p className="font-mono font-bold">
                      {formatRM(inspectTarget.engagement_snapshot.financials.cy_revenue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">PY Revenue</p>
                    <p className="font-mono">
                      {formatRM(inspectTarget.engagement_snapshot.financials.py_revenue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">CY Assets</p>
                    <p className="font-mono font-bold">
                      {formatRM(inspectTarget.engagement_snapshot.financials.cy_assets)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">CY Operating Exp</p>
                    <p className="font-mono font-bold">
                      {formatRM(inspectTarget.engagement_snapshot.financials.cy_expenses)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">MIA RPG 7 Min</p>
                    <p className="font-mono font-bold text-[#76ABAE]">
                      {formatRM(inspectRpg7.highestBenchmark.recommendedFee)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#303841]/60">Active Fee Pool</p>
                    <p className="font-mono font-bold">
                      {formatRM(inspectTarget.engagement_snapshot.time_budget.active_engagement_fee)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Approval History */}
              <div className="rounded-md border border-[#303841]/15 overflow-hidden">
                <div className="bg-[#EFE8DD]/70 px-4 py-2 font-bold text-[#303841]">
                  2. Workflow &amp; Approval History
                </div>
                <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
                  <div className="rounded border border-[#EFE8DD] p-3">
                    <p className="text-[10px] uppercase font-bold text-[#303841]/60">Submitted By</p>
                    <p className="mt-1 font-semibold">
                      {inspectTarget.engagement_snapshot.approvals.submitted_by_name || '—'}
                    </p>
                    <p className="text-[11px] text-[#303841]/65 font-mono">
                      {inspectTarget.engagement_snapshot.approvals.submitted_at
                        ? formatDateDisplay(inspectTarget.engagement_snapshot.approvals.submitted_at)
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded border border-[#EFE8DD] p-3">
                    <p className="text-[10px] uppercase font-bold text-[#303841]/60">
                      Level 1 Manager
                    </p>
                    <p className="mt-1 font-semibold">
                      {inspectTarget.engagement_snapshot.approvals.manager_approved
                        ? inspectTarget.engagement_snapshot.approvals.manager_approver_name
                        : inspectTarget.department === 'AUDIT'
                        ? 'Pending / Not Approved'
                        : 'Bypassed (Non-Audit)'}
                    </p>
                    <p className="text-[11px] text-[#303841]/65">
                      {inspectTarget.engagement_snapshot.approvals.manager_notes || 'No notes'}
                    </p>
                  </div>
                  <div className="rounded border border-[#EFE8DD] p-3">
                    <p className="text-[10px] uppercase font-bold text-[#303841]/60">
                      Level 2 Partner Decision
                    </p>
                    <p className="mt-1 font-semibold">
                      {inspectTarget.engagement_snapshot.approvals.partner_approved
                        ? inspectTarget.engagement_snapshot.approvals.partner_approver_name
                        : 'Pending / Not Finalized'}
                    </p>
                    <p className="text-[11px] font-mono text-[#303841]/75">
                      CY: {formatRM(inspectTarget.engagement_snapshot.approvals.decided_cy_audit_fee)} · MBRS:{' '}
                      {formatRM(inspectTarget.engagement_snapshot.approvals.decided_mbrs_fee)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Time Entries Snapshot */}
              <div className="rounded-md border border-[#303841]/15 overflow-hidden">
                <div className="bg-[#EFE8DD]/70 px-4 py-2 font-bold text-[#303841] flex items-center justify-between">
                  <span>
                    3. Archived Time Cost Entries ({inspectTarget.time_entries_snapshot.length})
                  </span>
                  <span className="font-mono text-[11px] tabular-nums">
                    Total: {inspectTarget.total_actual_hours.toFixed(1)} hrs ·{' '}
                    {formatRM(inspectTarget.total_actual_cost_rm)}
                  </span>
                </div>
                {inspectTarget.time_entries_snapshot.length === 0 ? (
                  <p className="p-4 text-[#303841]/60">No recorded time entries in this snapshot.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="border-b border-[#EFE8DD] bg-slate-50 text-[#303841]/75">
                          <th className="px-3 py-2 text-left">Date</th>
                          <th className="px-3 py-2 text-left">Staff</th>
                          <th className="px-3 py-2 text-left">Capacity</th>
                          <th className="px-3 py-2 text-left">Section</th>
                          <th className="px-3 py-2 text-right">Hours</th>
                          <th className="px-3 py-2 text-right">Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8DD]">
                        {inspectTarget.time_entries_snapshot.map((entry) => (
                          <tr key={entry.id}>
                            <td className="px-3 py-2 font-mono">{formatDateDisplay(entry.work_date)}</td>
                            <td className="px-3 py-2 font-medium">{entry.user_name}</td>
                            <td className="px-3 py-2">{getCapacityShortLabel(entry.acting_capacity)}</td>
                            <td className="px-3 py-2">
                              {entry.section_code} · {entry.section_name}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {entry.hours.toFixed(1)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                              {formatRM(entry.cost_rm)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Uploaded Documents Snapshot */}
              <div className="rounded-md border border-[#303841]/15 overflow-hidden">
                <div className="bg-[#EFE8DD]/70 px-4 py-2 font-bold text-[#303841]">
                  4. Archived Supporting Documents ({inspectTarget.engagement_snapshot.documents.length})
                </div>
                {inspectTarget.engagement_snapshot.documents.length === 0 ? (
                  <p className="p-4 text-[#303841]/60">No supporting documents were uploaded.</p>
                ) : (
                  <div className="divide-y divide-[#EFE8DD]">
                    {inspectTarget.engagement_snapshot.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div>
                          <p className="font-semibold text-[#303841]">{doc.file_name}</p>
                          <p className="text-[10px] text-[#303841]/60">
                            {doc.category} · {(doc.file_size_bytes / 1024).toFixed(1)} KB · Uploaded by{' '}
                            {doc.uploaded_by_name}
                          </p>
                        </div>
                        {(doc.storage_key || isSafeDownloadDataUrl(doc.data_url)) && (
                          <button
                            type="button"
                            onClick={() =>
                              void triggerDocumentDownload(doc, inspectTarget.engagement_id)
                            }
                            className="rounded border border-[#303841]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#EFE8DD]"
                          >
                            Download File
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Restore Confirmation Modal */}
      {restoreTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/60 p-4"
          onClick={() => !isRestoring && setRestoreTarget(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-lg border border-[#76ABAE] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#303841] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-[#76ABAE]" />
                <h3 className="text-sm font-bold">Restore Submission from Backup</h3>
              </div>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => setRestoreTarget(null)}
                className="rounded p-1 text-white/75 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-[#303841]">
              <p className="leading-relaxed">
                This will restore <strong>{restoreTarget.client_name}</strong> ({restoreTarget.job_ref}) back into the active <strong>Client Engagements &amp; Budgets</strong> list along with all{' '}
                <strong>{restoreTarget.time_entries_snapshot.length}</strong> archived time entries and{' '}
                <strong>{restoreTarget.engagement_snapshot.documents.length}</strong> documents.
              </p>
              <div className="rounded-md border border-[#303841]/15 bg-[#EFE8DD]/40 p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#303841]/65">Restored Workflow Status:</span>
                  <span className="font-bold text-[#76ABAE]">
                    {getStatusLabel(restoreTarget.previous_status)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#303841]/65">Originally Deleted By:</span>
                  <span className="font-semibold">{restoreTarget.deleted_by_name}</span>
                </div>
              </div>
              <p className="text-[11px] text-[#303841]/65">
                This restoration event will be permanently recorded in the immutable System Admin Activity Audit Trail.
              </p>
              <div className="flex justify-end gap-2 border-t border-[#EFE8DD] pt-3">
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => setRestoreTarget(null)}
                  className="rounded-md border border-[#303841]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD]/60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={handleConfirmRestore}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#76ABAE] px-4 py-2 text-xs font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isRestoring ? 'Restoring...' : 'Confirm Restore'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Permanent Purge Modal (Retention Review + 2FA OTP Verification) */}
      {purgeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/65 p-4"
          onClick={() => !isPurging && setPurgeTarget(null)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-lg border border-[#FF5722]/50 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#303841] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#FF5722]" />
                <h3 className="text-sm font-bold">
                  Permanent Purge · Retention Review &amp; 2FA Verification
                </h3>
              </div>
              <button
                type="button"
                disabled={isPurging}
                onClick={() => setPurgeTarget(null)}
                className="rounded p-1 text-white/75 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-[#303841]">
              <div className="rounded-md border border-[#FF5722]/35 bg-[#FF5722]/5 p-3 space-y-1">
                <p className="font-bold text-[#FF5722]">Irreversible Archival Purge</p>
                <p className="text-[#303841]/85">
                  Permanently removes backup <strong>{purgeTarget.backup_id}</strong> for{' '}
                  <strong>{purgeTarget.client_name}</strong> ({purgeTarget.job_ref}). This cannot be undone. Export a PDF/JSON backup first if required for statutory retention. The purge event itself remains permanently in the immutable Audit Trail.
                </p>
              </div>

              <div>
                <label className="block font-bold text-[#303841]">
                  1. Retention Review Note <span className="text-[#FF5722]">*</span>
                </label>
                <textarea
                  rows={2}
                  value={retentionNote}
                  onChange={(e) => setRetentionNote(e.target.value)}
                  placeholder="Confirm retention review completed (e.g. Verified duplicate file; PDF/JSON backup exported offline)..."
                  className="mt-1 w-full rounded-md border border-[#303841]/30 px-3 py-2 text-xs focus:border-[#FF5722] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-[#303841]">
                  2. Type Job Reference{' '}
                  <span className="font-mono text-[#FF5722] select-all">
                    {purgeTarget.job_ref}
                  </span>{' '}
                  to Confirm <span className="text-[#FF5722]">*</span>
                </label>
                <input
                  type="text"
                  value={typedConfirm}
                  onChange={(e) => setTypedConfirm(e.target.value)}
                  placeholder={purgeTarget.job_ref}
                  className="mt-1 w-full rounded-md border border-[#303841]/30 px-3 py-2 font-mono text-xs focus:border-[#FF5722] focus:outline-none"
                />
              </div>

              <div className="rounded-md border border-[#303841]/20 bg-[#EFE8DD]/35 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-[#76ABAE]" />
                    <span className="font-bold text-[#303841]">
                      3. System Admin 2FA Verification Code <span className="text-[#FF5722]">*</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={otpRequesting}
                    onClick={handleSendPurgeOtp}
                    className="rounded bg-[#303841] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#232a31] disabled:opacity-45"
                  >
                    {otpRequesting
                      ? 'Sending Code...'
                      : otpRequested
                      ? 'Resend 2FA Code'
                      : 'Send 2FA Code to Outbox'}
                  </button>
                </div>

                {otpRequested ? (
                  <div className="space-y-2">
                    <p className="text-[11px] text-[#303841]/75">
                      A 6-digit verification code has been dispatched to your <strong>Outbox</strong> (top navigation bar, valid for 5 minutes). Enter it below to authorize permanent purge:
                    </p>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Enter 6-digit 2FA OTP"
                      className="w-full rounded-md border border-[#303841]/30 bg-white px-3 py-2 font-mono text-sm tracking-widest text-[#303841] focus:border-[#FF5722] focus:outline-none"
                    />
                  </div>
                ) : (
                  <p className="text-[11px] text-[#303841]/65">
                    Click &ldquo;Send 2FA Code to Outbox&rdquo; to generate a server-verified 6-digit OTP code.
                  </p>
                )}
              </div>

              {purgeError && (
                <div className="rounded-md border border-[#FF5722]/45 bg-[#FF5722]/10 px-3 py-2 text-xs font-semibold text-[#FF5722]">
                  {purgeError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-[#EFE8DD] pt-3">
                <button
                  type="button"
                  disabled={isPurging}
                  onClick={() => setPurgeTarget(null)}
                  className="rounded-md border border-[#303841]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD]/60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canSubmitPurge}
                  onClick={handleConfirmPurge}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isPurging ? 'Purging...' : 'Permanently Purge Backup'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
