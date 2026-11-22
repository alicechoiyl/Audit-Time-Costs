import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Download,
  FileSignature,
  FileText,
  Lock,
  Printer,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AiVerificationResult,
  AuditEngagement,
  AuditLogEntry,
  AuditSection,
  Department,
  DocumentCategory,
  EngagementDocument,
  MilestoneStep,
  QuotationType,
  StaffMember,
  TimeCostEntry,
} from '../types/audit';
import {
  calculateHourBudgetBreakdown,
  calculateRpg7Summary,
  calculateWorkingDaysBetween,
  calculateYoYPercent,
  computeActiveEngagementFee,
  computeAutoMilestones,
  formatDateDisplay,
  formatPercent,
  formatRM,
  getDepartmentLabel,
  getExecutorRateForTier,
  getStatusLabel,
} from '../utils/rpg7';
import {
  createAccountsFinanceSections,
  createEmpty26Sections,
  INDUSTRY_OPTIONS,
} from '../data/roster';
import { evaluateEngagementAccess, hasAnyRole } from '../utils/permissions';
import {
  extractFinancialsFromEngagementDocs,
  verifyEngagementDocsWithAi,
} from '../utils/aiFinancialExtractor';
import { downloadProposedAuditFeeDocx } from '../utils/docxLetterExporter';
import { SectionHoursPlanner } from './SectionHoursPlanner';
import { PartnerPricingDesk } from './PartnerPricingDesk';
import { BudgetSummaryPdfModal } from './BudgetSummaryPdfModal';
import { FeeIncreaseLetterModal } from './FeeIncreaseLetterModal';
import { DangerZonePanel } from './DangerZonePanel';
import { AuditTrailPanel } from './AuditTrailPanel';

interface EngagementWorkspaceProps {
  engagement: AuditEngagement;
  currentUser: StaffMember;
  roster: StaffMember[];
  timeEntries: TimeCostEntry[];
  auditLogs: readonly AuditLogEntry[];
  onBack: () => void;
  onUpdateEngagement: (updated: AuditEngagement) => void;
  onSubmitEngagement: (eng: AuditEngagement) => void;
  onLevel1Approve: (eng: AuditEngagement, notes: string) => void;
  onLevel1Return: (eng: AuditEngagement, note: string) => void;
  onLevel2Approve: (
    eng: AuditEngagement,
    cyFee: number,
    mbrsFee: number,
    nyFee: number | null,
    reason: string
  ) => void;
  onLevel2Return: (eng: AuditEngagement, note: string) => void;
  onUpdateExtension: (
    eng: AuditEngagement,
    milestoneKey: MilestoneStep['key'],
    tier: 'FIRST' | 'SECOND' | 'ACTUAL',
    date: string,
    reason: string
  ) => void;
  onOpenIndependenceModal: (engagementId: string, targetUserId?: string) => void;
  onOpenTimeLedger: () => void;
  onAuditAdminDocxDownload: (eng: AuditEngagement, filename: string) => void;
  onAuditAdminToggleCompleted: (eng: AuditEngagement, completed: boolean) => void;
  onDeleteEngagement: (engagementId: string) => Promise<void>;
  onResetBudgetHours: (engagementId: string) => Promise<void>;
}

const DOC_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  CY_DRAFT_FS: '1. CY Draft Financial Statements / Trial Balance',
  PY_AUDITED_FS: '2. PY Audited Financial Statements',
  PY_INVOICE_FEE_NOTE: '3. PY Invoice / Fee Note',
  CY_QUOTATION: '4. CY Quotation',
  OTHER: '5. Other Supporting Document',
};

export const EngagementWorkspace: React.FC<EngagementWorkspaceProps> = ({
  engagement,
  currentUser,
  roster,
  timeEntries,
  auditLogs,
  onBack,
  onUpdateEngagement,
  onSubmitEngagement,
  onLevel1Approve,
  onLevel1Return,
  onLevel2Approve,
  onLevel2Return,
  onUpdateExtension,
  onOpenIndependenceModal,
  onOpenTimeLedger,
  onAuditAdminDocxDownload,
  onAuditAdminToggleCompleted,
  onDeleteEngagement,
  onResetBudgetHours,
}) => {
  const [uploadCategory, setUploadCategory] = useState<DocumentCategory>('CY_DRAFT_FS');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [extractNotes, setExtractNotes] = useState('');
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [showLetterModal, setShowLetterModal] = useState(false);
  const [l1Notes, setL1Notes] = useState(engagement.approvals.manager_notes || '');
  const [l1ReturnNote, setL1ReturnNote] = useState('');
  const [l1Verifying, setL1Verifying] = useState(false);
  const [extEditing, setExtEditing] = useState<{
    key: MilestoneStep['key'];
    tier: 'FIRST' | 'SECOND' | 'ACTUAL';
    date: string;
    reason: string;
  } | null>(null);

  const isAudit = engagement.department === 'AUDIT';
  const isFinance = engagement.department === 'FINANCE';
  const access = evaluateEngagementAccess(currentUser, engagement);
  const readOnly = !access.canEditDraft;

  const isOverCap =
    isAudit &&
    engagement.time_budget.allowed_hours_cap > 0 &&
    engagement.time_budget.total_planned_hours > engagement.time_budget.allowed_hours_cap;

  const recalcWithBudget = (draft: AuditEngagement): AuditEngagement => {
    const rate = getExecutorRateForTier(draft.time_budget.executor_tier);
    const activeFee = computeActiveEngagementFee(draft);
    const breakdown = calculateHourBudgetBreakdown(activeFee, rate);
    return {
      ...draft,
      updated_at: new Date().toISOString(),
      time_budget: {
        ...draft.time_budget,
        charge_out_rate: rate,
        active_engagement_fee: activeFee,
        total_allowable_hours: breakdown.totalAllowableHours,
        clear_review_reserve_hours: breakdown.clearReviewReserveHours,
        allowed_hours_cap: breakdown.plannableSectionCapHours,
      },
    };
  };

  const handleDepartmentChange = (dept: Department) => {
    if (readOnly || engagement.status !== 'DRAFT') return;
    const sections =
      dept === 'AUDIT' ? createEmpty26Sections() : createAccountsFinanceSections(dept);
    const next = recalcWithBudget({
      ...engagement,
      department: dept,
      quotation:
        dept === 'FINANCE'
          ? {
              ...engagement.quotation,
              quotation_issued: false,
              quotation_type: 'NONE',
              fixed_audit_fee: 0,
            }
          : engagement.quotation,
      time_budget: {
        ...engagement.time_budget,
        total_planned_hours: 0,
        sections,
      },
    });
    onUpdateEngagement(next);
  };

  const handleUploadFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (file.size > 15 * 1024 * 1024) return;
      const reader = new FileReader();
      reader.onload = () => {
        const doc: EngagementDocument = {
          id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file_name: file.name,
          category: uploadCategory,
          mime_type: file.type || 'application/octet-stream',
          file_size_bytes: file.size,
          data_url: String(reader.result || ''),
          uploaded_by_id: currentUser.id,
          uploaded_by_name: currentUser.name,
          uploaded_at: new Date().toISOString(),
        };
        onUpdateEngagement({
          ...engagement,
          updated_at: new Date().toISOString(),
          documents: [...engagement.documents, doc],
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleAiAutoFill = async () => {
    if (engagement.documents.length === 0) return;
    setIsExtracting(true);
    setExtractError('');
    setExtractNotes('');
    try {
      const ext = await extractFinancialsFromEngagementDocs(engagement.documents);
      const next = recalcWithBudget({
        ...engagement,
        client_info: {
          ...engagement.client_info,
          client_name: ext.client_name || engagement.client_info.client_name,
          registration_no: ext.registration_no || engagement.client_info.registration_no,
          fye_date: ext.fye_date || engagement.client_info.fye_date,
        },
        financials: {
          cy_revenue: ext.cy_revenue || engagement.financials.cy_revenue,
          py_revenue: ext.py_revenue || engagement.financials.py_revenue,
          cy_assets: ext.cy_assets || engagement.financials.cy_assets,
          py_assets: ext.py_assets || engagement.financials.py_assets,
          cy_expenses: ext.cy_expenses || engagement.financials.cy_expenses,
          py_expenses: ext.py_expenses || engagement.financials.py_expenses,
        },
        prior_fees: {
          ...engagement.prior_fees,
          py_audit_fee:
            !engagement.prior_fees.newly_incorporated && ext.py_audit_fee
              ? ext.py_audit_fee
              : engagement.prior_fees.py_audit_fee,
          py_tax_fee:
            !engagement.prior_fees.tax_agent_external && ext.py_tax_fee
              ? ext.py_tax_fee
              : engagement.prior_fees.py_tax_fee,
        },
        quotation:
          !isFinance && ext.quoted_audit_fee && ext.quoted_audit_fee > 0
            ? {
                ...engagement.quotation,
                quotation_issued: true,
                quotation_type: 'FIXED',
                quotation_ref: ext.quotation_ref || engagement.quotation.quotation_ref,
                quotation_date: ext.quotation_date || engagement.quotation.quotation_date,
                fixed_audit_fee: ext.quoted_audit_fee,
                fixed_tax_fee: ext.quoted_tax_fee || engagement.quotation.fixed_tax_fee,
              }
            : engagement.quotation,
      });
      onUpdateEngagement(next);
      setExtractNotes(ext.extraction_notes || 'Financial figures extracted successfully via Gemini 2.5 Flash.');
    } catch (err: any) {
      setExtractError(err?.message || 'Unable to extract figures from uploaded files.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleL1VerifyDocs = async () => {
    setL1Verifying(true);
    try {
      const result: AiVerificationResult = await verifyEngagementDocsWithAi({
        documents: engagement.documents,
        submittedValues: {
          cy_revenue: engagement.financials.cy_revenue,
          py_revenue: engagement.financials.py_revenue,
          cy_assets: engagement.financials.cy_assets,
          py_assets: engagement.financials.py_assets,
          cy_expenses: engagement.financials.cy_expenses,
          py_expenses: engagement.financials.py_expenses,
          py_audit_fee: engagement.prior_fees.py_audit_fee,
          quoted_audit_fee: engagement.quotation.fixed_audit_fee,
        },
      });
      onUpdateEngagement({ ...engagement, ai_verification: result });
    } catch (err: any) {
      setExtractError(err?.message || 'AI verification check failed.');
    } finally {
      setL1Verifying(false);
    }
  };

  const toggleTeamMember = (
    field: 'pic_ids' | 'first_reviewer_ids' | 'second_reviewer_ids',
    memberId: string
  ) => {
    if (readOnly) return;
    const current = engagement.team_assignment[field] || [];
    const nextList = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];
    onUpdateEngagement({
      ...engagement,
      updated_at: new Date().toISOString(),
      team_assignment: {
        ...engagement.team_assignment,
        [field]: nextList,
      },
    });
  };

  const handleTargetDateChange = (newTarget: string) => {
    if (readOnly) return;
    const computed = computeAutoMilestones(newTarget, engagement.schedule.milestone_items);
    onUpdateEngagement({
      ...engagement,
      updated_at: new Date().toISOString(),
      schedule: {
        ...engagement.schedule,
        target_completion_date: newTarget,
        ...computed,
      },
    });
  };

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const engTimeEntries = timeEntries.filter(
    (t) => t.engagement_id === engagement.engagement_id
  );
  const actualHours =
    Math.round(engTimeEntries.reduce((s, e) => s + e.hours, 0) * 10) / 10;
  const actualCost = Math.round(engTimeEntries.reduce((s, e) => s + e.cost_rm, 0));

  const indDeclarations = engagement.independence.declarations || [];
  const confirmedInd = indDeclarations.filter((d) => d.status === 'CONFIRMED').length;

  const workingDays = calculateWorkingDaysBetween(
    engagement.schedule.commencement_date,
    engagement.schedule.target_completion_date
  );

  const availablePicStaff = roster.filter((s) => s.is_active && s.roles.includes('EXECUTOR'));
  const availableReviewerStaff = roster.filter(
    (s) => s.is_active && (s.roles.includes('REVIEWER') || s.roles.includes('MANAGER'))
  );

  const canSubmitValidation =
    Boolean(engagement.client_info.client_name.trim()) &&
    Boolean(engagement.client_info.fye_date) &&
    !isOverCap;

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#303841]/20 bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-md border border-[#303841]/20 p-2 text-[#303841] hover:bg-[#EFE8DD]"
            aria-label="Back to list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-[#303841]">
                {engagement.client_info.client_name || 'New Engagement Sheet'}
              </h1>
              <span className="font-mono text-xs text-[#76ABAE] font-bold">
                {engagement.engagement_id}
              </span>
            </div>
            <p className="text-xs text-[#303841]/70">
              {getDepartmentLabel(engagement.department)} Dept ·{' '}
              <strong>{getStatusLabel(engagement.status)}</strong> · Mode: {access.accessModeLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {engagement.status === 'DRAFT' && !readOnly && (
            <select
              value={engagement.department}
              onChange={(e) => handleDepartmentChange(e.target.value as Department)}
              className="rounded-md border border-[#303841]/25 bg-[#EFE8DD]/40 px-2.5 py-1.5 text-xs font-semibold text-[#303841]"
            >
              <option value="AUDIT">Department: Audit</option>
              <option value="ACCOUNTS">Department: Accounts</option>
              <option value="FINANCE">Department: Finance</option>
            </select>
          )}

          {isAudit && (
            <button
              type="button"
              onClick={() => onOpenIndependenceModal(engagement.engagement_id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
            >
              <FileSignature className="h-3.5 w-3.5 text-[#76ABAE]" />
              Independence ({confirmedInd}/{indDeclarations.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPdfModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5 text-[#76ABAE]" />
            Time Cost Sheet PDF
          </button>

          {engagement.status === 'APPROVED_COMPLETED' && (
            <button
              type="button"
              onClick={() => setShowLetterModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#76ABAE] px-3.5 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b] whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              Fee Proposal Letter
            </button>
          )}
        </div>
      </div>

      {/* Returned Banner */}
      {(engagement.status === 'RETURNED_BY_LEVEL_1' ||
        engagement.status === 'RETURNED_BY_LEVEL_2') &&
        engagement.approvals.last_return_note && (
          <div className="flex items-start gap-3 rounded-lg border border-[#FF5722]/45 bg-[#FF5722]/10 p-4 text-xs text-[#303841]">
            <RotateCcw className="h-4 w-4 text-[#FF5722] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#FF5722]">
                Returned by {engagement.approvals.last_returned_by}
              </p>
              <p className="mt-0.5">{engagement.approvals.last_return_note}</p>
              {engagement.approvals.return_origin === 'LEVEL_2' && (
                <p className="mt-1 font-semibold text-[#303841]">
                  Direct Resubmission Rule: Resubmitting routes directly back to Level 2 Partner (bypassing Level 1).
                </p>
              )}
            </div>
          </div>
        )}

      {/* 01. Client Profile, Financials, PY Fees & Quotation (8 Core Fields) */}
      <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
        <div className="bg-[#303841] px-6 py-3.5 text-white flex items-center justify-between">
          <h2 className="text-sm font-bold">
            01. Job Commencement Profile &amp; Comparative Financials
          </h2>
          <span className="font-mono text-xs text-[#76ABAE] tabular-nums">
            RPG 7 Min: {formatRM(rpg7.highestBenchmark.recommendedFee)}
          </span>
        </div>

        <div className="p-6 space-y-5">
          {/* Items 1 & 2 */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#303841]">
                1. Company&apos;s Name *
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={engagement.client_info.client_name}
                onChange={(e) =>
                  onUpdateEngagement({
                    ...engagement,
                    client_info: { ...engagement.client_info, client_name: e.target.value },
                  })
                }
                placeholder="e.g. ABC MANUFACTURING SDN. BHD."
                className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] disabled:bg-[#EFE8DD]/40"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#303841]">
                2. Financial Year End (FYE) *
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={engagement.client_info.fye_date}
                onChange={(e) =>
                  onUpdateEngagement({
                    ...engagement,
                    client_info: { ...engagement.client_info, fye_date: e.target.value },
                  })
                }
                className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs text-[#303841] disabled:bg-[#EFE8DD]/40"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#303841]">
                Registration / Industry
              </label>
              <select
                disabled={readOnly}
                value={engagement.client_info.industry}
                onChange={(e) =>
                  onUpdateEngagement({
                    ...engagement,
                    client_info: { ...engagement.client_info, industry: e.target.value },
                  })
                }
                className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] disabled:bg-[#EFE8DD]/40"
              >
                {INDUSTRY_OPTIONS.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Items 3, 4, 5 — Comparative Financials */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {/* 3. Revenue */}
            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#303841]">
                <span>3. Total Revenue</span>
                <span className="font-mono text-[#76ABAE] tabular-nums">
                  YoY {formatPercent(calculateYoYPercent(engagement.financials.cy_revenue, engagement.financials.py_revenue))}
                </span>
              </div>
              <div>
                <label className="block text-[11px] text-[#303841]/70">Current Year (CY RM)</label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={engagement.financials.cy_revenue}
                  onChange={(e) =>
                    onUpdateEngagement({
                      ...engagement,
                      financials: {
                        ...engagement.financials,
                        cy_revenue: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-[#303841]/20 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#303841]/70">
                  Prior Year (PY RM) {engagement.prior_fees.newly_incorporated && '(Optional — New Co.)'}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={engagement.financials.py_revenue}
                  onChange={(e) =>
                    onUpdateEngagement({
                      ...engagement,
                      financials: {
                        ...engagement.financials,
                        py_revenue: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-[#303841]/20 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            {/* 4. Assets */}
            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#303841]">
                <span>4. Total Assets (Excl. Intangibles)</span>
                <span className="font-mono text-[#76ABAE] tabular-nums">
                  YoY {formatPercent(calculateYoYPercent(engagement.financials.cy_assets, engagement.financials.py_assets))}
                </span>
              </div>
              <div>
                <label className="block text-[11px] text-[#303841]/70">Current Year (CY RM)</label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={engagement.financials.cy_assets}
                  onChange={(e) =>
                    onUpdateEngagement({
                      ...engagement,
                      financials: {
                        ...engagement.financials,
                        cy_assets: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-[#303841]/20 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#303841]/70">
                  Prior Year (PY RM) {engagement.prior_fees.newly_incorporated && '(Optional)'}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={engagement.financials.py_assets}
                  onChange={(e) =>
                    onUpdateEngagement({
                      ...engagement,
                      financials: {
                        ...engagement.financials,
                        py_assets: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-[#303841]/20 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            {/* 5. Operating Expenses */}
            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#303841]">
                <span>5. Total Operating Expenses</span>
                <span className="font-mono text-[#76ABAE] tabular-nums">
                  YoY {formatPercent(calculateYoYPercent(engagement.financials.cy_expenses, engagement.financials.py_expenses))}
                </span>
              </div>
              <div>
                <label className="block text-[11px] text-[#303841]/70">Current Year (CY RM)</label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={engagement.financials.cy_expenses}
                  onChange={(e) =>
                    onUpdateEngagement({
                      ...engagement,
                      financials: {
                        ...engagement.financials,
                        cy_expenses: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-[#303841]/20 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#303841]/70">
                  Prior Year (PY RM) {engagement.prior_fees.newly_incorporated && '(Optional)'}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={readOnly}
                  value={engagement.financials.py_expenses}
                  onChange={(e) =>
                    onUpdateEngagement({
                      ...engagement,
                      financials: {
                        ...engagement.financials,
                        py_expenses: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-[#303841]/20 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Items 6 & 7 — Prior Fees with Newly Incorporated & External Tax Toggles */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-[#EFE8DD] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#303841]">
                  6. Last Year {isAudit ? 'Audit' : 'Service'} Fee (RM)
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#76ABAE] cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={engagement.prior_fees.newly_incorporated}
                    onChange={(e) => {
                      const isNew = e.target.checked;
                      onUpdateEngagement(
                        recalcWithBudget({
                          ...engagement,
                          prior_fees: {
                            ...engagement.prior_fees,
                            newly_incorporated: isNew,
                            py_audit_fee: isNew ? 0 : engagement.prior_fees.py_audit_fee,
                          },
                        })
                      );
                    }}
                    className="accent-[#76ABAE]"
                  />
                  Newly Incorporated Company (N/A RM 0)
                </label>
              </div>
              <input
                type="number"
                min={0}
                disabled={readOnly || engagement.prior_fees.newly_incorporated}
                value={
                  engagement.prior_fees.newly_incorporated
                    ? 0
                    : engagement.prior_fees.py_audit_fee
                }
                onChange={(e) =>
                  onUpdateEngagement(
                    recalcWithBudget({
                      ...engagement,
                      prior_fees: {
                        ...engagement.prior_fees,
                        py_audit_fee: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  )
                }
                className="w-full rounded border border-[#303841]/25 px-3 py-1.5 font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
              />
            </div>

            <div className="rounded-md border border-[#EFE8DD] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#303841]">
                  7. Last Year Tax Fee (RM)
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#76ABAE] cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={engagement.prior_fees.tax_agent_external}
                    onChange={(e) => {
                      const ext = e.target.checked;
                      onUpdateEngagement(
                        recalcWithBudget({
                          ...engagement,
                          prior_fees: {
                            ...engagement.prior_fees,
                            tax_agent_external: ext,
                            tax_handled_by_firm: !ext,
                            py_tax_fee: ext ? 0 : engagement.prior_fees.py_tax_fee,
                          },
                        })
                      );
                    }}
                    className="accent-[#76ABAE]"
                  />
                  Tax Agent Not Us / External (N/A RM 0)
                </label>
              </div>
              <input
                type="number"
                min={0}
                disabled={readOnly || engagement.prior_fees.tax_agent_external}
                value={
                  engagement.prior_fees.tax_agent_external
                    ? 0
                    : engagement.prior_fees.py_tax_fee
                }
                onChange={(e) =>
                  onUpdateEngagement(
                    recalcWithBudget({
                      ...engagement,
                      prior_fees: {
                        ...engagement.prior_fees,
                        tax_handled_by_firm: true,
                        py_tax_fee: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  )
                }
                className="w-full rounded border border-[#303841]/25 px-3 py-1.5 font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
              />
            </div>
          </div>

          {/* Item 8 — CY Quotation Issued (Audit & Accounts ONLY; HIDDEN for Finance!) */}
          {!isFinance && (
            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#303841]">
                  8. Current Year Quotation Issued? (Audit &amp; Accounts)
                </span>
                <div className="flex items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="quote_issued"
                      disabled={readOnly}
                      checked={!engagement.quotation.quotation_issued}
                      onChange={() =>
                        onUpdateEngagement(
                          recalcWithBudget({
                            ...engagement,
                            quotation: {
                              ...engagement.quotation,
                              quotation_issued: false,
                              quotation_type: 'NONE',
                            },
                          })
                        )
                      }
                      className="accent-[#303841]"
                    />
                    <span>No</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="quote_issued"
                      disabled={readOnly}
                      checked={engagement.quotation.quotation_issued}
                      onChange={() =>
                        onUpdateEngagement(
                          recalcWithBudget({
                            ...engagement,
                            quotation: {
                              ...engagement.quotation,
                              quotation_issued: true,
                              quotation_type:
                                engagement.quotation.quotation_type === 'NONE'
                                  ? 'FIXED'
                                  : engagement.quotation.quotation_type,
                            },
                          })
                        )
                      }
                      className="accent-[#76ABAE]"
                    />
                    <span>Yes</span>
                  </label>
                </div>
              </div>

              {engagement.quotation.quotation_issued && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 border-t border-[#EFE8DD] pt-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#303841]">
                      Quote Type
                    </label>
                    <select
                      disabled={readOnly}
                      value={engagement.quotation.quotation_type}
                      onChange={(e) =>
                        onUpdateEngagement(
                          recalcWithBudget({
                            ...engagement,
                            quotation: {
                              ...engagement.quotation,
                              quotation_type: e.target.value as QuotationType,
                            },
                          })
                        )
                      }
                      className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="FIXED">Fixed Binding Fee</option>
                      <option value="GENERAL_RANGE">General Reference Range</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#303841]">
                      Quotation Ref
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={engagement.quotation.quotation_ref}
                      onChange={(e) =>
                        onUpdateEngagement({
                          ...engagement,
                          quotation: { ...engagement.quotation, quotation_ref: e.target.value },
                        })
                      }
                      placeholder="QTN/2026/..."
                      className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  {engagement.quotation.quotation_type === 'FIXED' ? (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#303841]">
                          Quoted Fee (RM)
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={readOnly}
                          value={engagement.quotation.fixed_audit_fee}
                          onChange={(e) =>
                            onUpdateEngagement(
                              recalcWithBudget({
                                ...engagement,
                                quotation: {
                                  ...engagement.quotation,
                                  fixed_audit_fee: Math.max(0, Number(e.target.value) || 0),
                                },
                              })
                            )
                          }
                          className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#303841]">
                          Quoted Date
                        </label>
                        <input
                          type="date"
                          disabled={readOnly}
                          value={engagement.quotation.quotation_date}
                          onChange={(e) =>
                            onUpdateEngagement({
                              ...engagement,
                              quotation: { ...engagement.quotation, quotation_date: e.target.value },
                            })
                          }
                          className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#303841]">
                          Range Min (RM)
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={readOnly}
                          value={engagement.quotation.range_audit_min}
                          onChange={(e) =>
                            onUpdateEngagement({
                              ...engagement,
                              quotation: {
                                ...engagement.quotation,
                                range_audit_min: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                          className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#303841]">
                          Range Max (RM)
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={readOnly}
                          value={engagement.quotation.range_audit_max}
                          onChange={(e) =>
                            onUpdateEngagement({
                              ...engagement,
                              quotation: {
                                ...engagement.quotation,
                                range_audit_max: Math.max(0, Number(e.target.value) || 0),
                              },
                            })
                          }
                          className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 02. Supporting Documents Upload & Gemini 2.5 Flash Auto-Fill */}
      <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#303841] px-6 py-3.5 text-white">
          <div>
            <h2 className="text-sm font-bold">02. Supporting Documents Upload &amp; AI Auto-Fill</h2>
            <p className="text-xs text-[#EFE8DD]/75">
              Attach Draft Financial Statements, PY Audited FS, PY Invoices, or Quotations (PDF, Excel, CSV, Image).
            </p>
          </div>
          <button
            type="button"
            disabled={readOnly || isExtracting || engagement.documents.length === 0}
            onClick={handleAiAutoFill}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-45 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isExtracting ? 'Extracting with Gemini 2.5 Flash...' : 'Auto-Fill from Uploaded Documents'}
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              disabled={readOnly}
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value as DocumentCategory)}
              className="rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs font-semibold text-[#303841]"
            >
              {(Object.keys(DOC_CATEGORY_LABELS) as DocumentCategory[])
                .filter((cat) => !(isFinance && cat === 'CY_QUOTATION'))
                .map((cat) => (
                  <option key={cat} value={cat}>
                    {DOC_CATEGORY_LABELS[cat]}
                  </option>
                ))}
            </select>

            <label
              className={`inline-flex items-center gap-1.5 rounded-md border border-[#303841]/30 bg-[#EFE8DD]/55 px-3.5 py-2 text-xs font-semibold text-[#303841] ${
                readOnly ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-[#EFE8DD]'
              }`}
            >
              <Upload className="h-3.5 w-3.5 text-[#76ABAE]" />
              Upload File(s)
              <input
                type="file"
                multiple
                disabled={readOnly}
                accept=".pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp,.txt"
                onChange={handleUploadFiles}
                className="hidden"
              />
            </label>
          </div>

          {extractNotes && (
            <div className="rounded-md border border-[#76ABAE]/45 bg-[#76ABAE]/10 p-3 text-xs text-[#303841]">
              <strong>AI Extraction Note:</strong> {extractNotes}
            </div>
          )}

          {extractError && (
            <div className="rounded-md border border-[#FF5722]/45 bg-[#FF5722]/10 p-3 text-xs text-[#303841]">
              {extractError}
            </div>
          )}

          {engagement.documents.length > 0 && (
            <div className="divide-y divide-[#EFE8DD] rounded-md border border-[#EFE8DD]">
              {engagement.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#303841]">{doc.file_name}</p>
                    <p className="text-[11px] text-[#303841]/60">
                      {DOC_CATEGORY_LABELS[doc.category]} · {(doc.file_size_bytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={doc.data_url}
                      download={doc.file_name}
                      className="rounded border border-[#303841]/25 px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#EFE8DD]"
                    >
                      Download
                    </a>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEngagement({
                            ...engagement,
                            documents: engagement.documents.filter((d) => d.id !== doc.id),
                          })
                        }
                        className="rounded p-1 text-[#FF5722] hover:bg-[#FF5722]/10"
                        aria-label="Delete uploaded file"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 03. AUDIT-ONLY SETUP MODULES (Strictly Hidden for Accounts & Finance!) */}
      {isAudit && (
        <>
          {/* A. Engagement Team Builder */}
          <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
            <div className="bg-[#303841] px-6 py-3.5 text-white flex items-center justify-between">
              <h2 className="text-sm font-bold">
                03A. Audit Engagement Team Builder &amp; Row-Level Access Privacy
              </h2>
              <span className="text-xs text-[#EFE8DD]/75">
                Assign multiple Job PIC(s), 1st Reviewer(s), and 2nd Reviewer(s)
              </span>
            </div>
            <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-3 text-xs">
              <div className="rounded-md border border-[#EFE8DD] p-3.5 space-y-2">
                <p className="font-bold text-[#303841]">Job PIC(s) (Executors)</p>
                {availablePicStaff.map((staff) => (
                  <label key={staff.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={engagement.team_assignment.pic_ids.includes(staff.id)}
                      onChange={() => toggleTeamMember('pic_ids', staff.id)}
                      className="accent-[#303841]"
                    />
                    <span>
                      {staff.name} ({staff.executor_tier})
                    </span>
                  </label>
                ))}
              </div>

              <div className="rounded-md border border-[#EFE8DD] p-3.5 space-y-2">
                <p className="font-bold text-[#303841]">1st Reviewer(s)</p>
                {availableReviewerStaff.map((staff) => (
                  <label key={staff.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={engagement.team_assignment.first_reviewer_ids.includes(staff.id)}
                      onChange={() => toggleTeamMember('first_reviewer_ids', staff.id)}
                      className="accent-[#76ABAE]"
                    />
                    <span>{staff.name}</span>
                  </label>
                ))}
              </div>

              <div className="rounded-md border border-[#EFE8DD] p-3.5 space-y-2">
                <p className="font-bold text-[#303841]">2nd Reviewer(s)</p>
                {availableReviewerStaff.map((staff) => (
                  <label key={staff.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={engagement.team_assignment.second_reviewer_ids.includes(staff.id)}
                      onChange={() => toggleTeamMember('second_reviewer_ids', staff.id)}
                      className="accent-[#FF5722]"
                    />
                    <span>{staff.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          {/* B. Section Time Budget Planner (70% Fieldwork / 10% Reserve / 90% Cap) */}
          <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
            <div className="bg-[#303841] px-6 py-3.5 text-white flex items-center justify-between">
              <h2 className="text-sm font-bold">
                03B. Audit Section Time Budget Planner (10% Clear Review Reserve &amp; 90% Cap)
              </h2>
              <span className="font-mono text-xs text-[#EFE8DD]/80 tabular-nums">
                Executor Rate: {engagement.time_budget.executor_tier} (RM{' '}
                {engagement.time_budget.charge_out_rate}/hr)
              </span>
            </div>
            <div className="p-6">
              <SectionHoursPlanner
                engagement={engagement}
                readOnly={readOnly}
                onChangeSections={(sections: AuditSection[], totalPlanned: number) =>
                  onUpdateEngagement({
                    ...engagement,
                    updated_at: new Date().toISOString(),
                    time_budget: {
                      ...engagement.time_budget,
                      sections,
                      total_planned_hours: totalPlanned,
                    },
                  })
                }
              />
            </div>
          </section>

          {/* C. Auto-Milestone Planner & Extensions */}
          <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
            <div className="bg-[#303841] px-6 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#76ABAE]" />
                <h2 className="text-sm font-bold">
                  03C. Sequential Working-Day Auto-Milestone Planner
                </h2>
              </div>
              <span className="font-mono text-xs text-[#EFE8DD]/80 tabular-nums">
                Fieldwork Duration: {workingDays} working days
              </span>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Commencement Date
                  </label>
                  <input
                    type="date"
                    disabled={readOnly}
                    value={engagement.schedule.commencement_date}
                    onChange={(e) =>
                      onUpdateEngagement({
                        ...engagement,
                        schedule: {
                          ...engagement.schedule,
                          commencement_date: e.target.value,
                        },
                      })
                    }
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs disabled:bg-[#EFE8DD]/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Target Completion Date (Triggers Auto Working-Day Chain)
                  </label>
                  <input
                    type="date"
                    disabled={readOnly}
                    value={engagement.schedule.target_completion_date}
                    onChange={(e) => handleTargetDateChange(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs disabled:bg-[#EFE8DD]/40"
                  />
                </div>
              </div>

              {engagement.schedule.milestone_items.length > 0 && (
                <div className="overflow-x-auto rounded-md border border-[#EFE8DD]">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#EFE8DD]/65 text-[#303841]">
                        <th className="px-3 py-2 text-left font-bold">Milestone Stage</th>
                        <th className="px-3 py-2 text-left font-bold">Expected (Next Work Day)</th>
                        <th className="px-3 py-2 text-left font-bold">1st Ext (Manager)</th>
                        <th className="px-3 py-2 text-left font-bold">2nd Ext (Partner)</th>
                        <th className="px-3 py-2 text-left font-bold">Actual Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE8DD] font-mono text-[11px] tabular-nums">
                      {engagement.schedule.milestone_items.map((m) => (
                        <tr key={m.key}>
                          <td className="px-3 py-2.5 font-sans font-semibold text-[#303841]">
                            {m.label}
                          </td>
                          <td className="px-3 py-2.5 text-[#303841]">
                            {formatDateDisplay(m.expected_date)}
                          </td>
                          <td className="px-3 py-2.5">
                            {m.first_extension_date ? (
                              <span>
                                {formatDateDisplay(m.first_extension_date)}{' '}
                                <span className="font-sans text-[#303841]/60">
                                  ({m.first_extension_reason})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[#303841]/40">—</span>
                            )}
                            {access.canManageFirstExtension && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExtEditing({
                                    key: m.key,
                                    tier: 'FIRST',
                                    date: m.first_extension_date || m.expected_date,
                                    reason: m.first_extension_reason || '',
                                  })
                                }
                                className="ml-2 font-sans text-[10px] font-semibold text-[#76ABAE] hover:underline"
                              >
                                Set 1st Ext
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {m.second_extension_date ? (
                              <span>
                                {formatDateDisplay(m.second_extension_date)}{' '}
                                <span className="font-sans text-[#303841]/60">
                                  ({m.second_extension_reason})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[#303841]/40">—</span>
                            )}
                            {access.canManageSecondExtension && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExtEditing({
                                    key: m.key,
                                    tier: 'SECOND',
                                    date: m.second_extension_date || m.expected_date,
                                    reason: m.second_extension_reason || '',
                                  })
                                }
                                className="ml-2 font-sans text-[10px] font-semibold text-[#FF5722] hover:underline"
                              >
                                Set 2nd Ext
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {m.actual_date ? (
                              formatDateDisplay(m.actual_date)
                            ) : (
                              <span className="text-[#303841]/40">—</span>
                            )}
                            {access.canLogTimeCost && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExtEditing({
                                    key: m.key,
                                    tier: 'ACTUAL',
                                    date: m.actual_date || m.expected_date,
                                    reason: '',
                                  })
                                }
                                className="ml-2 font-sans text-[10px] font-semibold text-[#303841] hover:underline"
                              >
                                Log Actual
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {extEditing && (
                <div className="rounded-md border border-[#76ABAE]/45 bg-[#EFE8DD]/40 p-4 flex flex-wrap items-end gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#303841]">
                      {extEditing.tier === 'FIRST'
                        ? '1st Extension Date'
                        : extEditing.tier === 'SECOND'
                        ? '2nd Extension Date'
                        : 'Actual Completion Date'}
                    </label>
                    <input
                      type="date"
                      value={extEditing.date}
                      onChange={(e) => setExtEditing({ ...extEditing, date: e.target.value })}
                      className="mt-1 rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  {extEditing.tier !== 'ACTUAL' && (
                    <div className="flex-1 min-w-[200px]">
                      <label className="block font-semibold text-[#303841]">Extension Reason</label>
                      <input
                        type="text"
                        value={extEditing.reason}
                        onChange={(e) => setExtEditing({ ...extEditing, reason: e.target.value })}
                        placeholder="State reason for extension..."
                        className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateExtension(
                        engagement,
                        extEditing.key,
                        extEditing.tier,
                        extEditing.date,
                        extEditing.reason
                      );
                      setExtEditing(null);
                    }}
                    className="rounded bg-[#FF5722] px-3.5 py-1.5 font-semibold text-white hover:bg-[#e64a19]"
                  >
                    Save Date
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtEditing(null)}
                    className="rounded border border-[#303841]/25 bg-white px-3 py-1.5 font-semibold text-[#303841]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* D. Letter of Independence Card */}
          <section className="rounded-lg border border-[#303841]/15 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#303841]">
                03D. Letter of Independence Declaration &amp; E-Signature Tracking
              </h3>
              <p className="mt-0.5 text-xs text-[#303841]/70">
                {indDeclarations.length > 0
                  ? `${confirmedInd} / ${indDeclarations.length} team members have confirmed e-signatures. Printable anytime.`
                  : 'Auto-generates upon Audit engagement submission and emails confirmation links to assigned team members.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenIndependenceModal(engagement.engagement_id)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a31] whitespace-nowrap"
            >
              <FileSignature className="h-3.5 w-3.5 text-[#76ABAE]" />
              Open &amp; E-Sign Declaration
            </button>
          </section>
        </>
      )}

      {/* Accounts & Finance Notice + Executor Pool Card */}
      {!isAudit && (
        <section className="rounded-lg border border-[#76ABAE]/45 bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#303841]">
                {getDepartmentLabel(engagement.department)} Direct Routing Policy
              </h3>
              <p className="text-xs text-[#303841]/70">
                Audit-only modules (26-section budget, working-day milestones, Independence declaration, L1 Manager review, and Audit Admin handover) are excluded. Submissions route directly to Level 2 Partner.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#76ABAE]">
              Active Pool: {formatRM(engagement.time_budget.active_engagement_fee)}
            </span>
          </div>
        </section>
      )}

      {/* 04. Actual Time Cost Entries Summary */}
      <section className="rounded-lg border border-[#303841]/15 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-[#303841]">
            04. Actual Recorded Time Costs ({engTimeEntries.length} entries)
          </h3>
          <p className="mt-0.5 text-xs text-[#303841]/70 font-mono tabular-nums">
            Actual Hours: <strong>{actualHours.toFixed(1)} hrs</strong> · Actual Time Cost:{' '}
            <strong>{formatRM(actualCost)}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenTimeLedger}
          className="rounded-md border border-[#303841]/25 bg-[#EFE8DD]/55 px-4 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
        >
          Log Time Entry / Open Ledger
        </button>
      </section>

      {/* 05. Submission & Two-Level Workflow Controls */}
      {access.canSubmit && (
        <section className="rounded-lg border border-[#FF5722]/35 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#303841]">
              {engagement.approvals.return_origin === 'LEVEL_2'
                ? 'Resubmit Directly to Level 2 Partner'
                : isAudit
                ? 'Submit to Level 1 Audit Manager'
                : `Submit Directly to Level 2 Partner (${getDepartmentLabel(engagement.department)})`}
            </h3>
            <p className="text-xs text-[#303841]/70">
              {isOverCap
                ? `Cannot submit: Planned hours (${engagement.time_budget.total_planned_hours.toFixed(
                    1
                  )}) exceed 90% cap (${engagement.time_budget.allowed_hours_cap.toFixed(1)}).`
                : engagement.approvals.return_origin === 'LEVEL_2'
                ? 'Previously returned by Partner (Level 2) — resubmission skips Level 1 directly back to Partner.'
                : isAudit
                ? 'Automatically generates Letter of Independence, notifies team members via Email Outbox, and routes to Level 1 Manager.'
                : 'Bypasses Level 1 Manager review and routes directly to Partner for CY Fee & MBRS Fee decision.'}
            </p>
          </div>
          <button
            type="button"
            disabled={!canSubmitValidation}
            onClick={() => onSubmitEngagement(engagement)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-45 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            {engagement.status === 'DRAFT' ? 'Submit Time Cost & Budget' : 'Resubmit Now'}
          </button>
        </section>
      )}

      {/* Level 1 Audit Manager Review Box (AUDIT ONLY) */}
      {isAudit && engagement.status === 'PENDING_LEVEL_1' && (
        <section className="rounded-lg border border-[#303841]/25 bg-white overflow-hidden">
          <div className="bg-[#303841] px-6 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">Level 1 Audit Manager Review Desk</h3>
              <p className="text-xs text-[#EFE8DD]/75">
                Verify section hour cap compliance, independence status, and attached financial statements before routing to Partner.
              </p>
            </div>
            <button
              type="button"
              disabled={l1Verifying || engagement.documents.length === 0}
              onClick={handleL1VerifyDocs}
              className="inline-flex items-center gap-1.5 rounded bg-[#76ABAE] px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {l1Verifying ? 'Checking Docs...' : 'AI Verify Documents'}
            </button>
          </div>

          <div className="p-6 space-y-4">
            {access.isSelfApprovalBlocked && (
              <div className="flex items-start gap-2.5 rounded-md border border-[#FF5722]/45 bg-[#FF5722]/10 p-3.5 text-xs text-[#303841]">
                <ShieldAlert className="h-4 w-4 text-[#FF5722] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#FF5722]">Self-Approval Prevention Enforced</p>
                  <p className="mt-0.5">
                    You submitted this engagement as Executor. Holding a dual Manager role does not permit approving your own submission at Level 1.
                  </p>
                </div>
              </div>
            )}

            {engagement.ai_verification.status !== 'NOT_CHECKED' && (
              <div
                className={`rounded-md border p-3 text-xs ${
                  engagement.ai_verification.status === 'VALUE_MISMATCH_WARNING'
                    ? 'border-[#FF5722]/45 bg-[#FF5722]/10'
                    : 'border-[#76ABAE]/45 bg-[#76ABAE]/10'
                }`}
              >
                <p className="font-bold flex items-center gap-1.5">
                  {engagement.ai_verification.status === 'VALUE_MISMATCH_WARNING' ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-[#FF5722]" />
                      AI Flag: Value Mismatch Warning
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#76ABAE]" />
                      AI Flag: Document Verified
                    </>
                  )}
                </p>
                <p className="mt-1 text-[#303841]/80">{engagement.ai_verification.summary_note}</p>
              </div>
            )}

            {access.canLevel1Review && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Level 1 Manager Review Notes (Forwarded to Partner)
                  </label>
                  <textarea
                    rows={2}
                    value={l1Notes}
                    onChange={(e) => setL1Notes(e.target.value)}
                    placeholder="Comment on staffing mix, 90% budget hours, and fieldwork scope..."
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                    <input
                      type="text"
                      value={l1ReturnNote}
                      onChange={(e) => setL1ReturnNote(e.target.value)}
                      placeholder="Return reason (if sending back to Executor)..."
                      className="flex-1 rounded-md border border-[#303841]/25 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!l1ReturnNote.trim()}
                      onClick={() => onLevel1Return(engagement, l1ReturnNote.trim())}
                      className="inline-flex items-center gap-1 rounded-md border border-[#303841]/30 bg-white px-3 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] disabled:opacity-45 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#FF5722]" />
                      Return Level 1
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLevel1Approve(engagement, l1Notes.trim())}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Level 1 → Route to Partner
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Level 2 Partner Pricing Desk */}
      {(engagement.status === 'PENDING_LEVEL_2' ||
        (engagement.status === 'APPROVED_COMPLETED' &&
          hasAnyRole(currentUser, ['PARTNER', 'SYSTEM_ADMIN']))) && (
        <PartnerPricingDesk
          engagement={engagement}
          timeEntries={timeEntries}
          canReview={access.canLevel2Review}
          isSelfApprovalBlocked={access.isSelfApprovalBlocked}
          onUpdateAiVerification={(res) =>
            onUpdateEngagement({ ...engagement, ai_verification: res })
          }
          onApproveLevel2={(cy, mbrs, ny, reason) =>
            onLevel2Approve(engagement, cy, mbrs, ny, reason)
          }
          onReturnLevel2={(note) => onLevel2Return(engagement, note)}
          onOpenIndependenceModal={() => onOpenIndependenceModal(engagement.engagement_id)}
        />
      )}

      {/* Audit Admin Stage-Gated Handover Card (AUDIT ONLY + APPROVED_COMPLETED) */}
      {isAudit &&
        engagement.status === 'APPROVED_COMPLETED' &&
        hasAnyRole(currentUser, ['AUDIT_ADMIN', 'SYSTEM_ADMIN', 'PARTNER']) && (
          <section className="rounded-lg border border-[#76ABAE] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#76ABAE]" />
                <h3 className="text-sm font-bold text-[#303841]">
                  Audit Admin Handover · Proposed Audit Fee Letter (.docx)
                </h3>
              </div>
              <p className="mt-1 text-xs text-[#303841]/75 font-mono tabular-nums">
                Decided CY Audit Fee: <strong>{formatRM(engagement.approvals.decided_cy_audit_fee)}</strong> · MBRS Conversion Fee:{' '}
                <strong>{formatRM(engagement.approvals.decided_mbrs_fee)}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const filename = await downloadProposedAuditFeeDocx(engagement);
                  onAuditAdminDocxDownload(engagement, filename);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a31] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-[#76ABAE]" />
                Download .docx Fee Letter
              </button>
              {access.canAuditAdminHandover && (
                <button
                  type="button"
                  onClick={() =>
                    onAuditAdminToggleCompleted(
                      engagement,
                      !engagement.approvals.audit_admin_work_completed
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
                    engagement.approvals.audit_admin_work_completed
                      ? 'border-[#76ABAE] bg-[#76ABAE]/15 text-[#303841]'
                      : 'border-[#FF5722]/45 bg-[#FF5722]/10 text-[#FF5722]'
                  }`}
                >
                  {engagement.approvals.audit_admin_work_completed ? (
                    <CheckSquare className="h-4 w-4 text-[#76ABAE]" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                  {engagement.approvals.audit_admin_work_completed
                    ? 'Work Completed'
                    : 'Mark Work Completed'}
                </button>
              )}
            </div>
          </section>
        )}

      {/* Danger Zone & Immutable Activity Audit Trail */}
      <DangerZonePanel
        engagementId={engagement.engagement_id}
        engagementName={engagement.client_info.client_name || engagement.engagement_id}
        userRole={currentUser.roles}
        engagementStatus={engagement.status}
        onDeleteEngagement={onDeleteEngagement}
        onResetBudgetHours={onResetBudgetHours}
      />

      <AuditTrailPanel
        logs={auditLogs}
        userRole={currentUser.roles.join(',')}
        engagementId={engagement.engagement_id}
      />

      {showPdfModal && (
        <BudgetSummaryPdfModal
          engagement={engagement}
          timeEntries={timeEntries}
          onClose={() => setShowPdfModal(false)}
        />
      )}

      {showLetterModal && (
        <FeeIncreaseLetterModal
          engagement={engagement}
          onClose={() => setShowLetterModal(false)}
        />
      )}
    </div>
  );
};
