import React, { useState } from 'react';
import { Check, Download, Lock, Printer, X } from 'lucide-react';
import type { ActingCapacity, AuditEngagement, TimeCostEntry } from '../types/audit';
import {
  ACTING_CAPACITY_RATES,
  calculateFinancialVariance,
  calculateHourBudgetBreakdown,
  calculateRpg7Summary,
  calculateWorkingDaysBetween,
  formatDateDisplay,
  formatRM,
  getCapacityShortLabel,
  getChargeRateForCapacity,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getEngagementJobReference,
  getExecutorRateForTier,
  getRpg7BasisRank,
  getSelectedTargetFeeCategories,
  getStatusLabel,
  getTargetFeeCategoryLabel,
  isAccountsDoneByTu,
} from '../utils/rpg7';
import {
  exportAuditFeeComputationPdf,
  exportTimeCostsSheetPdf,
  formatVariancePercentOnly,
  getEngagementTeamLabels,
  getPartnerFeeDeterminationSummary,
  getSideBySideFeeMatrixRows,
  getStageGatedSignatureBoxes,
  type PdfDocumentMode,
} from '../utils/budgetPdfExporter';
import { getMaterialAmendments } from '../utils/approverAmendments';

interface BudgetSummaryPdfModalProps {
  engagement: AuditEngagement;
  timeEntries: TimeCostEntry[];
  mode: PdfDocumentMode;
  onClose: () => void;
}

export const BudgetSummaryPdfModal: React.FC<BudgetSummaryPdfModalProps> = ({
  engagement,
  timeEntries,
  mode,
  onClose,
}) => {
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);

  const isAudit = engagement.department === 'AUDIT';
  // Strictly exclude Time Costs Sheet for Accounts & Finance departments
  const effectiveMode: PdfDocumentMode =
    mode === 'TIME_COSTS_SHEET' && isAudit ? 'TIME_COSTS_SHEET' : 'FEE_COMPUTATION';
  const isTimeCostsMode = effectiveMode === 'TIME_COSTS_SHEET';

  const firmEntity = getDepartmentFirmEntity(engagement.department);
  const jobRef = getEngagementJobReference(engagement);
  const { picLabel } = getEngagementTeamLabels(engagement);

  const engEntries = timeEntries.filter((e) => e.engagement_id === engagement.engagement_id);

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const liveExecutorRate =
    engagement.time_budget.charge_out_rate ||
    getExecutorRateForTier(engagement.time_budget.executor_tier);
  const rpg7FieldworkBudget = Math.round(rpg7.recommendedMinFee * 0.7);
  const rpg7Hours = calculateHourBudgetBreakdown(rpg7.recommendedMinFee, liveExecutorRate);

  const revVariance = calculateFinancialVariance(
    engagement.financials.cy_revenue,
    engagement.financials.py_revenue
  );
  const assetsVariance = calculateFinancialVariance(
    engagement.financials.cy_assets,
    engagement.financials.py_assets
  );
  const opexVariance = calculateFinancialVariance(
    engagement.financials.cy_expenses,
    engagement.financials.py_expenses
  );

  const selectedFeeCategories = getSelectedTargetFeeCategories(engagement);
  const matrixRows = getSideBySideFeeMatrixRows(engagement);
  const partnerSummary = getPartnerFeeDeterminationSummary(engagement, rpg7);
  const savedRationale = engagement.approvals.fee_variance_reason?.trim() || '';
  const amendments = getMaterialAmendments(engagement.amendment_history);

  const isNewCo = Boolean(engagement.prior_fees.newly_incorporated);
  const quotationIssued = Boolean(engagement.quotation.quotation_issued);
  const tuDoneByDept = isAccountsDoneByTu(engagement.tu_confirmed_fees);

  const totalPlannedHours =
    Math.round(
      engagement.time_budget.sections.reduce((sum, s) => sum + s.planned_hours, 0) * 10
    ) / 10;
  const totalPlannedCost = Math.round(
    engagement.time_budget.sections.reduce(
      (sum, s) => sum + s.planned_hours * getChargeRateForCapacity(s.assigned_role),
      0
    )
  );
  const totalActualHours =
    Math.round(engEntries.reduce((sum, e) => sum + e.hours, 0) * 10) / 10;
  const totalActualCost = Math.round(engEntries.reduce((sum, e) => sum + e.cost_rm, 0));

  const workingDays = calculateWorkingDaysBetween(
    engagement.schedule.commencement_date,
    engagement.schedule.target_completion_date
  );

  const reserveHours = engagement.time_budget.clear_review_reserve_hours;
  const reserveCost = Math.round(reserveHours * engagement.time_budget.charge_out_rate);

  const signatureBoxes = getStageGatedSignatureBoxes(engagement);

  const handleDownloadPdf = () => {
    const filename = isTimeCostsMode
      ? exportTimeCostsSheetPdf(engagement, timeEntries)
      : exportAuditFeeComputationPdf(engagement);
    setDownloadedFile(filename);
    setTimeout(() => setDownloadedFile(null), 4000);
  };

  const capacities: ActingCapacity[] = [
    'EXECUTOR_L1',
    'EXECUTOR_L2',
    'EXECUTOR_L3',
    'REVIEWER',
    'PARTNER',
  ];

  const modalTitle = isTimeCostsMode
    ? 'Printable Time Costs Sheet (Execution & Hours)'
    : isAudit
    ? 'Audit Fee Computation & Approval Working Paper'
    : 'Fee Computation & Approval Working Paper';

  const statusBadgeClass =
    engagement.status === 'APPROVED_COMPLETED'
      ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
      : engagement.status === 'PENDING_LEVEL_1' || engagement.status === 'PENDING_LEVEL_2'
      ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
      : engagement.status === 'RETURNED_BY_LEVEL_1' ||
        engagement.status === 'RETURNED_BY_LEVEL_2'
      ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
      : 'border-[#E2DDD5] bg-[#F1F5F9] text-[#64748B]';

  const comparisonBadgeClass =
    partnerSummary.rpg7ComparisonTone === 'ABOVE' || partnerSummary.rpg7ComparisonTone === 'EQUAL'
      ? 'text-[#15803D]'
      : partnerSummary.rpg7ComparisonTone === 'BELOW'
      ? 'text-[#B91C1C]'
      : 'text-[#64748B]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-2xl">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8DD] bg-[#303841] px-6 py-3.5 text-white">
          <div>
            <h2 className="text-sm font-semibold">{modalTitle}</h2>
            <p className="text-xs text-[#EFE8DD]/75">
              {firmEntity.displayWithReg} · {getDepartmentLabel(engagement.department)} Department ·{' '}
              {jobRef} · A4 Portrait Working Paper
            </p>
          </div>
          <div className="flex items-center gap-2">
            {downloadedFile && (
              <span className="inline-flex items-center gap-1 rounded bg-[#76ABAE]/25 px-2.5 py-1 text-xs font-medium text-white">
                <Check className="h-3.5 w-3.5" />
                PDF Saved
              </span>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Sheet
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#EFE8DD]/75 hover:bg-white/15 hover:text-white"
              aria-label="Close PDF preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Preview Document */}
        <div className="overflow-y-auto px-8 py-6 text-xs leading-relaxed text-[#303841] space-y-5">
          {/* DOCUMENT 1: AUDIT FEE COMPUTATION (Audit, Accounts & Finance) */}
          {!isTimeCostsMode && (
            <>
              {/* 1. CLEAN LETTERHEAD & CLIENT PROFILE STRIP */}
              <div className="print-avoid-break">
                <div className="border-t-4 border-[#303841] pt-3 pb-3.5 border-b border-[#303841]/20 flex flex-wrap items-start justify-between gap-4">
                  {/* Left: Firm Letterhead */}
                  <div className="min-w-0">
                    <p className="text-base font-extrabold tracking-tight text-[#303841]">
                      {isAudit ? 'ING WANG & CO.' : 'TJW GROUP'}
                    </p>
                    <p className="text-[11px] font-semibold tracking-wide uppercase text-[#303841]/70">
                      {isAudit
                        ? '(FIRM NO. AF-1499) · CHARTERED ACCOUNTANTS (M)'
                        : 'ACCOUNTS & FINANCE DEPARTMENT'}
                    </p>
                  </div>

                  {/* Right: Working Paper Title, Job Ref / FYE / Dept, Approval Status Badge */}
                  <div className="shrink-0 text-right space-y-1">
                    <p className="text-xs font-extrabold tracking-wide uppercase text-[#303841]">
                      FEE COMPUTATION &amp; APPROVAL WORKING PAPER
                    </p>
                    <p className="font-mono text-[11px] text-[#303841]/75 tabular-nums">
                      Job Ref: <span className="font-semibold text-[#303841]">{jobRef}</span>
                      {' · '}FYE:{' '}
                      <span className="font-semibold text-[#303841]">
                        {formatDateDisplay(engagement.client_info.fye_date)}
                      </span>
                      {' · '}
                      <span className="font-sans font-semibold text-[#303841]">
                        {getDepartmentLabel(engagement.department)}
                      </span>
                    </p>
                    <div className="flex justify-end">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${statusBadgeClass}`}
                      >
                        {getStatusLabel(engagement.status)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2-Row Compact Client Metadata Box */}
                <div className="mt-3.5 overflow-hidden rounded border border-[#E2DDD5] bg-white">
                  <div
                    className={`grid grid-cols-1 divide-y sm:divide-y-0 sm:divide-x divide-[#E2DDD5] ${
                      isAudit ? 'sm:grid-cols-4' : 'sm:grid-cols-2'
                    }`}
                  >
                    <div className="px-3 py-2">
                      <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
                        Company&apos;s Name
                      </p>
                      <p className="mt-0.5 text-xs font-bold text-[#1E293B] break-words">
                        {engagement.client_info.client_name || 'Untitled Engagement'}
                      </p>
                    </div>
                    {isAudit && (
                      <div className="px-3 py-2">
                        <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
                          Company Registration No.
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[#1E293B] tabular-nums">
                          {engagement.client_info.registration_no || '—'}
                        </p>
                      </div>
                    )}
                    <div className="px-3 py-2">
                      <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
                        Industry Classification
                      </p>
                      <p className="mt-0.5 text-xs text-[#1E293B]">
                        {engagement.client_info.industry || '—'}
                      </p>
                    </div>
                    {isAudit && (
                      <div className="px-3 py-2">
                        <p className="text-[9.5px] font-bold uppercase tracking-wider text-[#64748B]">
                          Year Started Handling Audit
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[#1E293B] tabular-nums">
                          {engagement.client_info.audit_start_year || '—'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Row 2: Fee Types to be Confirmed */}
                  <div className="border-t border-[#E2DDD5] bg-[#F8F6F2] px-3 py-2 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Fee Types to be Confirmed:
                    </span>
                    {selectedFeeCategories.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedFeeCategories.map((cat) => (
                          <span
                            key={cat}
                            className="inline-flex items-center rounded border border-[#E2DDD5] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#1E293B]"
                          >
                            {getTargetFeeCategoryLabel(
                              cat,
                              engagement.client_info.other_fee_description
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] italic text-[#64748B]">Not Selected</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. PART A — COMPARATIVE FINANCIAL FIGURES & MIA RPG 7 BENCHMARK */}
              <div className="print-avoid-break space-y-2.5">
                <h3 className="print-section-heading flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[#303841]">
                  <span className="inline-block h-3.5 w-1 bg-[#76ABAE]" />
                  PART A — COMPARATIVE FINANCIAL FIGURES &amp; MIA RPG 7 BENCHMARK
                </h3>

                <div className="overflow-x-auto rounded border border-[#E2DDD5]">
                  <table className="w-full border-collapse text-xs text-[#1E293B]">
                    <thead>
                      <tr className="border-b-2 border-[#303841] border-l-4 border-l-[#303841] bg-[#F8FAFC] text-[#303841]">
                        <th className="px-3 py-2 text-left font-bold">Description</th>
                        <th className="px-3 py-2 text-right font-bold">Current Year (RM)</th>
                        <th className="px-3 py-2 text-right font-bold">Prior Year (RM)</th>
                        <th className="px-3 py-2 text-right font-bold">Variance (%)</th>
                        <th className="px-3 py-2 text-right font-bold">RPG 7 Basis Fee (RM)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2DDD5] tabular-nums">
                      {[
                        {
                          label: 'Total Revenue',
                          cy: engagement.financials.cy_revenue,
                          py: engagement.financials.py_revenue,
                          variance: revVariance,
                          benchmarkFee: rpg7.revenue.recommendedFee,
                          rank: getRpg7BasisRank(rpg7, 'Gross Revenue'),
                          isMinFloor: Boolean(rpg7.revenue.isMinFloorApplied),
                        },
                        {
                          label: 'Total Assets (Excl. Intangibles)',
                          cy: engagement.financials.cy_assets,
                          py: engagement.financials.py_assets,
                          variance: assetsVariance,
                          benchmarkFee: rpg7.assets.recommendedFee,
                          rank: getRpg7BasisRank(rpg7, 'Total Assets (Excl. Intangibles)'),
                          isMinFloor: Boolean(rpg7.assets.isMinFloorApplied),
                        },
                        {
                          label: 'Total Expenses',
                          cy: engagement.financials.cy_expenses,
                          py: engagement.financials.py_expenses,
                          variance: opexVariance,
                          benchmarkFee: rpg7.expenses.recommendedFee,
                          rank: getRpg7BasisRank(rpg7, 'Total Expenses'),
                          isMinFloor: Boolean(rpg7.expenses.isMinFloorApplied),
                        },
                      ].map((row) => (
                        <tr key={row.label} className="even:bg-[#F8F6F2]">
                          <td className="px-3 py-2 font-semibold text-[#1E293B] align-middle">
                            {row.label}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-[#1E293B] align-middle whitespace-nowrap">
                            {formatRM(row.cy)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[#1E293B]/80 align-middle whitespace-nowrap">
                            {formatRM(row.py)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono font-semibold align-middle whitespace-nowrap ${
                              row.variance.direction === 'INCREASE'
                                ? 'text-[#15803D]'
                                : row.variance.direction === 'DECREASE'
                                ? 'text-[#B91C1C]'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {formatVariancePercentOnly(row.variance)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono align-middle">
                            <div className="flex flex-col items-end gap-1">
                              <span className="font-bold text-[#1E293B] whitespace-nowrap">
                                {formatRM(row.benchmarkFee)}
                              </span>
                              {(row.isMinFloor || row.rank) && (
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                  {row.isMinFloor && (
                                    <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-sans text-[9px] font-semibold text-[#B45309] whitespace-nowrap">
                                      Min RM 800 Floor
                                    </span>
                                  )}
                                  {row.rank && (
                                    <span
                                      className={`inline-flex items-center rounded px-1.5 py-0.5 font-sans text-[9px] font-bold uppercase tracking-wider whitespace-nowrap ${
                                        row.rank === 1
                                          ? 'border border-[#FF5722]/40 bg-[#FFF5F2] text-[#FF5722]'
                                          : 'border border-[#76ABAE]/50 bg-[#EDF6F6] text-[#303841]'
                                      }`}
                                    >
                                      TOP {row.rank}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Highlighted Benchmark Summary Callout Box (2-Column Grid with Vertical Divider) */}
                <div
                  className={`grid grid-cols-1 overflow-hidden rounded border border-[#E2DDD5] border-l-4 border-l-[#FF5722] divide-y sm:divide-y-0 ${
                    isAudit ? 'sm:grid-cols-[55%_45%] sm:divide-x divide-[#76ABAE]/70' : ''
                  }`}
                >
                  {/* Left Column (Left-Aligned) */}
                  <div className="bg-[#FFF5F2] px-3.5 py-2.5">
                    <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#303841]">
                      MIA RPG 7 RECOMMENDED MIN FEE
                    </p>
                    <p className="mt-0.5 text-[10px] text-[#64748B]">
                      Avg of highest 2 bases: {rpg7.topTwoShortLabels[0]} &amp;{' '}
                      {rpg7.topTwoShortLabels[1]}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[17px] leading-tight font-extrabold text-[#FF5722] tabular-nums">
                        {formatRM(rpg7.recommendedMinFee)}
                      </span>
                      {rpg7.isMinFloorApplied && (
                        <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[9.5px] font-semibold text-[#B45309]">
                          Min RM 800 Floor
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Column (Right-Aligned, Audit only) */}
                  {isAudit && (
                    <div className="bg-[#F8FAFC] px-3.5 py-2.5 text-left sm:text-right">
                      <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#303841]">
                        70% ALLOWABLE FIELDWORK BUDGET
                      </p>
                      <p className="mt-0.5 text-[10px] text-[#64748B]">
                        Calculated @ RM {liveExecutorRate}/hr
                      </p>
                      <p className="mt-1.5 font-mono text-[17px] leading-tight font-extrabold text-[#1E293B] tabular-nums">
                        {formatRM(rpg7FieldworkBudget)}{' '}
                        <span className="text-[15px] font-bold text-[#1E293B]">
                          ({rpg7Hours.totalAllowableHours.toFixed(1)} hrs)
                        </span>
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. UNIFIED 6-FEE COMPARISON MATRIX (PARTS B, C & D SIDE-BY-SIDE) */}
              <div className="print-avoid-break space-y-2">
                <h3 className="print-section-heading flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[#303841]">
                  <span className="inline-block h-3.5 w-1 bg-[#76ABAE]" />
                  PARTS B, C &amp; D — UNIFIED FEE COMPARISON MATRIX
                </h3>

                <div className="overflow-hidden rounded border border-[#E2DDD5]">
                  {/* Status Strip Above Table */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#E2DDD5] bg-[#F8F6F2] px-3.5 py-2 text-[11px] text-[#1E293B]">
                    <span>
                      <span className="font-semibold text-[#64748B]">Newly Incorporated:</span>{' '}
                      <strong className="font-bold">{isNewCo ? 'Yes' : 'No'}</strong>
                    </span>
                    <span className="text-[#94A3B8]">·</span>
                    <span>
                      <span className="font-semibold text-[#64748B]">Quotation Issued:</span>{' '}
                      <strong className="font-bold">{quotationIssued ? 'Yes' : 'No'}</strong>
                    </span>
                    <span className="text-[#94A3B8]">·</span>
                    <span>
                      <span className="font-semibold text-[#64748B]">
                        Accounts done by TU dept?:
                      </span>{' '}
                      <strong className="font-bold">{tuDoneByDept ? 'Yes' : 'No'}</strong>
                    </span>
                  </div>

                  <table className="w-full border-collapse text-xs text-[#1E293B]">
                    <thead>
                      <tr className="border-b-2 border-[#303841] border-l-4 border-l-[#303841] bg-[#F8FAFC] text-[#303841]">
                        <th className="px-3 py-2 text-left font-bold">Fee Type</th>
                        <th className="px-3 py-2 text-right font-bold">Last Year (Part B)</th>
                        <th className="px-3 py-2 text-right font-bold">Quotation (Part C)</th>
                        <th className="px-3 py-2 text-right font-bold">
                          TU Confirmed (Part D)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2DDD5] tabular-nums">
                      {matrixRows.map((row) => (
                        <tr key={row.key} className="even:bg-[#F8F6F2]">
                          <td className="px-3 py-2 font-semibold text-[#1E293B]">{row.label}</td>
                          <td
                            className={`px-3 py-2 text-right whitespace-nowrap ${
                              row.lastYearIsExternalTax
                                ? 'italic text-[#64748B] text-[11px]'
                                : row.lastYearIsEmpty
                                ? 'font-mono text-[#64748B]'
                                : 'font-mono font-semibold text-[#1E293B]'
                            }`}
                          >
                            {row.lastYearDisplay}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono whitespace-nowrap ${
                              row.quotationIsEmpty
                                ? 'text-[#64748B]'
                                : 'font-semibold text-[#1E293B]'
                            }`}
                          >
                            {row.quotationDisplay}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono whitespace-nowrap ${
                              row.tuConfirmedIsEmpty
                                ? 'text-[#64748B]'
                                : 'font-semibold text-[#1E293B]'
                            }`}
                          >
                            {row.tuConfirmedDisplay}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 4. PARTNER FINAL FEE DETERMINATION & VARIANCE RATIONALE (#FF5722 ACCENT BOX) */}
              <div className="print-avoid-break overflow-hidden rounded border-2 border-[#FF5722] bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FF5722]/30 bg-[#FFF5F2] px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-3.5 w-1 bg-[#FF5722]" />
                    <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#303841]">
                      PARTNER FINAL FEE DETERMINATION &amp; VARIANCE RATIONALE
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      partnerSummary.breakdown.isApproved
                        ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                        : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                    }`}
                  >
                    {partnerSummary.breakdown.isApproved && <Lock className="h-3 w-3" />}
                    {partnerSummary.breakdown.isApproved ? 'Finalized & Locked' : 'Awaiting Approval'}
                  </span>
                </div>

                <table className="w-full border-collapse text-xs text-[#1E293B]">
                  <thead>
                    <tr className="border-b-2 border-[#FF5722]/60 border-l-4 border-l-[#FF5722] bg-[#F8FAFC] text-[#303841]">
                      <th className="px-3.5 py-2 text-left font-bold">Fee Type</th>
                      <th className="px-3.5 py-2 text-center font-bold">Selection Basis</th>
                      <th className="px-3.5 py-2 text-right font-bold">
                        Confirmed Fee / Range
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DDD5] tabular-nums">
                    {partnerSummary.rows.map((row) => (
                      <tr key={row.key} className="even:bg-[#F8F6F2]">
                        <td className="px-3.5 py-2 font-semibold text-[#1E293B]">
                          {row.feeTypeLabel}
                        </td>
                        <td className="px-3.5 py-2 text-center">
                          <span
                            className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${
                              row.isDeferred
                                ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                                : row.isMuted
                                ? 'border-[#E2DDD5] bg-[#F1F5F9] text-[#64748B]'
                                : 'border-[#E2DDD5] bg-[#F8F6F2] text-[#303841]'
                            }`}
                          >
                            {row.selectionBasis}
                          </span>
                        </td>
                        <td
                          className={`px-3.5 py-2 text-right whitespace-nowrap ${
                            row.isDeferred
                              ? 'font-semibold text-[#B45309]'
                              : row.isMuted
                              ? 'font-mono text-[#64748B]'
                              : 'font-mono font-bold text-[#1E293B]'
                          }`}
                        >
                          {row.confirmedDisplay}
                        </td>
                      </tr>
                    ))}
                    {/* Bold Total Row with RPG 7 Comparison Indicator */}
                    <tr className="bg-[#FFF5F2] border-t-2 border-[#FF5722]/35">
                      <td className="px-3.5 py-2.5 text-xs font-extrabold text-[#303841]">
                        Total Confirmed Fee
                      </td>
                      <td className="px-3.5 py-2.5 text-center">
                        <span className={`text-[11px] font-bold ${comparisonBadgeClass}`}>
                          {partnerSummary.rpg7ComparisonLabel}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-sm font-extrabold text-[#FF5722] whitespace-nowrap">
                        {partnerSummary.totalFeeDisplay}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Partner Fee Justification / Variance Rationale Box */}
                <div className="border-t border-[#FF5722]/25 bg-white px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Partner Fee Justification / Variance Rationale
                  </p>
                  <p
                    className={`mt-1 text-xs leading-relaxed ${
                      savedRationale
                        ? 'text-[#1E293B] whitespace-pre-wrap'
                        : 'italic text-[#64748B]'
                    }`}
                  >
                    {savedRationale || 'No variance rationale recorded.'}
                  </p>
                </div>
              </div>

              {/* 5. COMPACT STAGE-GATED AUTHORIZATION & AMENDMENT AUDIT TRAIL */}
              <div className="print-signature-block print-avoid-break space-y-2.5">
                <h3 className="print-section-heading flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-[#303841]">
                  <span className="inline-block h-3.5 w-1 bg-[#76ABAE]" />
                  STAGE-GATED AUTHORIZATION &amp; AMENDMENT AUDIT TRAIL
                </h3>

                {/* 3-Column Sign-Off Strip (2 columns for Accounts & Finance) */}
                <div
                  className={`grid grid-cols-1 gap-3 ${
                    isAudit ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                  }`}
                >
                  {signatureBoxes.map((box) => (
                    <div
                      key={box.key}
                      className="flex flex-col overflow-hidden rounded border border-[#E2DDD5] bg-white"
                    >
                      <div
                        className={`border-b border-[#E2DDD5] border-l-4 bg-[#F8FAFC] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-[#303841] ${
                          box.key === 'LEVEL_2' ? 'border-l-[#FF5722]' : 'border-l-[#303841]'
                        }`}
                      >
                        {box.header}
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div className="relative flex min-h-[38px] flex-col justify-end pb-1.5">
                          {box.showApprovedStamp && (
                            <span className="absolute right-0 top-0 inline-block rounded border border-[#BBF7D0] bg-[#F0FDF4] px-1.5 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-widest text-[#15803D]">
                              APPROVED
                            </span>
                          )}
                          {box.signed ? (
                            <p className="font-serif text-sm italic text-[#15803D] pr-1">
                              {box.signatureStamp}
                            </p>
                          ) : (
                            <p className="text-[11px] italic text-[#94A3B8]">
                              {box.blankStatusLabel}
                            </p>
                          )}
                        </div>
                        <div className="border-t border-[#E2DDD5] pt-1.5 space-y-0.5">
                          <p
                            className={`text-xs font-bold ${
                              box.signed ? 'text-[#1E293B]' : 'text-[#64748B]'
                            }`}
                          >
                            {box.signerName}
                          </p>
                          <p className="text-[10px] text-[#64748B]">{box.roleTierLine}</p>
                          <p className="font-mono text-[10px] text-[#64748B] tabular-nums">
                            {box.timestampLine}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Concise Single-Line Post-Submission Amendments Summary */}
                <div className="rounded border border-[#E2DDD5] bg-[#F8F6F2] px-3.5 py-2 text-[11px] text-[#1E293B]">
                  <span className="font-bold text-[#303841]">Post-Submission Amendments:</span>{' '}
                  {amendments.length > 0 ? (
                    <span>
                      {amendments.length} field(s) adjusted during review (Full log recorded in
                      system Approval &amp; Amendment History).
                    </span>
                  ) : (
                    <span className="italic text-[#64748B]">None.</span>
                  )}
                </div>
              </div>
            </>
          )}

          {/* DOCUMENT 2: TIME COSTS SHEET (AUDIT DEPARTMENT ONLY) */}
          {isTimeCostsMode && isAudit && (
            <>
              {/* Header for Time Costs Sheet */}
              <div className="border-t-4 border-[#303841] pt-3">
                <div className="pb-3 border-b border-[#303841]/25">
                  <p className="text-base font-extrabold tracking-tight text-[#303841]">
                    ING WANG &amp; CO.
                  </p>
                  <p className="text-[11px] font-semibold tracking-wide uppercase text-[#303841]/70">
                    FIRM NO. AF-1499 · CHARTERED ACCOUNTANTS (M)
                  </p>
                </div>

                <div className="pt-3 pb-4 border-b border-[#EFE8DD] flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold tracking-tight uppercase text-[#303841]">
                      TIME COSTS SHEET
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#303841]/70">
                      Audit Execution &amp; Time Cost Record
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums space-y-0.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#76ABAE]">
                      AUDIT DEPARTMENT
                    </p>
                    <p className="font-mono text-[11px] font-semibold text-[#303841]">
                      Ref: {jobRef}
                    </p>
                    <p className="font-mono text-[11px] text-[#303841]/75">
                      Status: {getStatusLabel(engagement.status)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Compact Engagement Reference Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border border-[#EFE8DD] text-xs">
                <div className="grid grid-cols-[130px_1fr] border-b border-[#EFE8DD] sm:border-r">
                  <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">Client Company</span>
                  <span className="px-3 py-1.5 font-semibold">
                    {engagement.client_info.client_name || 'Untitled'}
                  </span>
                </div>
                <div className="grid grid-cols-[130px_1fr] border-b border-[#EFE8DD]">
                  <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">FYE Date</span>
                  <span className="px-3 py-1.5 font-mono tabular-nums">
                    {formatDateDisplay(engagement.client_info.fye_date)}
                  </span>
                </div>
                <div className="grid grid-cols-[130px_1fr] border-b border-[#EFE8DD] sm:border-b-0 sm:border-r">
                  <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">Job PIC(s)</span>
                  <span className="px-3 py-1.5">{picLabel}</span>
                </div>
                <div className="grid grid-cols-[130px_1fr]">
                  <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">
                    Hours Cap / Reserve
                  </span>
                  <span className="px-3 py-1.5 font-mono tabular-nums">
                    90% Cap: {engagement.time_budget.allowed_hours_cap.toFixed(1)}h · 10% Reserve:{' '}
                    {reserveHours.toFixed(1)}h
                  </span>
                </div>
              </div>

              {/* Audit Milestone Schedule */}
              {engagement.schedule.milestone_items.length > 0 && (
                <div>
                  <h3 className="print-section-heading mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
                    Audit Job Milestone Schedule (Sequential Working Days)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse border border-[#EFE8DD] text-xs">
                      <thead>
                        <tr className="bg-[#303841] text-white">
                          <th className="px-3 py-1.5 text-left font-semibold">Milestone Stage</th>
                          <th className="min-w-[180px] px-3 py-1.5 text-left font-semibold">
                            Expected Date
                          </th>
                          <th className="px-3 py-1.5 text-left font-semibold">1st Ext (Mgr)</th>
                          <th className="px-3 py-1.5 text-left font-semibold">2nd Ext (Partner)</th>
                          <th className="px-3 py-1.5 text-left font-semibold">Actual Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8DD] font-mono text-[11px] tabular-nums">
                        <tr className="bg-[#EFE8DD]/25">
                          <td className="px-3 py-1.5 font-sans font-semibold">
                            Fieldwork ({workingDays} work days)
                          </td>
                          <td className="px-3 py-1.5 whitespace-normal break-words">
                            {engagement.schedule.commencement_date ||
                            engagement.schedule.target_completion_date
                              ? `${formatDateDisplay(
                                  engagement.schedule.commencement_date
                                )} to ${formatDateDisplay(
                                  engagement.schedule.target_completion_date
                                )}`
                              : '—'}
                          </td>
                          <td className="px-3 py-1.5">—</td>
                          <td className="px-3 py-1.5">—</td>
                          <td className="px-3 py-1.5">—</td>
                        </tr>
                        {engagement.schedule.milestone_items.map((m) => (
                          <tr key={m.key} className="even:bg-[#EFE8DD]/20">
                            <td className="px-3 py-1.5 font-sans font-semibold">{m.label}</td>
                            <td className="px-3 py-1.5 whitespace-normal">
                              {formatDateDisplay(m.expected_date)}
                            </td>
                            <td className="px-3 py-1.5 whitespace-normal">
                              {m.first_extension_date
                                ? formatDateDisplay(m.first_extension_date)
                                : '—'}
                            </td>
                            <td className="px-3 py-1.5 whitespace-normal">
                              {m.second_extension_date
                                ? formatDateDisplay(m.second_extension_date)
                                : '—'}
                            </td>
                            <td className="px-3 py-1.5 whitespace-normal">
                              {formatDateDisplay(m.actual_date)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Personnel Tier Breakdown */}
              <div>
                <h3 className="print-section-heading mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
                  Time Cost Breakdown by Personnel Tier (Planned vs Actual)
                </h3>
                <table className="w-full border-collapse border border-[#EFE8DD] text-xs">
                  <thead>
                    <tr className="bg-[#303841] text-white">
                      <th className="px-3 py-1.5 text-left">Personnel Tier</th>
                      <th className="px-3 py-1.5 text-right">Rate</th>
                      <th className="px-3 py-1.5 text-right">Planned Hrs</th>
                      <th className="px-3 py-1.5 text-right">Planned RM</th>
                      <th className="px-3 py-1.5 text-right">Actual Hrs</th>
                      <th className="px-3 py-1.5 text-right">Actual RM</th>
                      <th className="px-3 py-1.5 text-right">Var. Hrs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DD] font-mono tabular-nums">
                    {capacities.map((cap) => {
                      const meta = ACTING_CAPACITY_RATES[cap];
                      const pH = engagement.time_budget.sections
                        .filter((s) => s.assigned_role === cap)
                        .reduce((acc, s) => acc + s.planned_hours, 0);
                      const pR = Math.round(pH * meta.rate);
                      const aH = engEntries
                        .filter((e) => e.acting_capacity === cap)
                        .reduce((acc, e) => acc + e.hours, 0);
                      const aR = Math.round(
                        engEntries
                          .filter((e) => e.acting_capacity === cap)
                          .reduce((acc, e) => acc + e.cost_rm, 0)
                      );
                      const variance = Math.round((pH - aH) * 10) / 10;
                      return (
                        <tr key={cap} className="even:bg-[#EFE8DD]/20">
                          <td className="px-3 py-1.5 text-left font-sans font-medium">
                            {meta.shortLabel}
                          </td>
                          <td className="px-3 py-1.5 text-right">RM {meta.rate}/hr</td>
                          <td className="px-3 py-1.5 text-right">{pH.toFixed(1)}</td>
                          <td className="px-3 py-1.5 text-right">{formatRM(pR)}</td>
                          <td className="px-3 py-1.5 text-right">{aH.toFixed(1)}</td>
                          <td className="px-3 py-1.5 text-right font-semibold">{formatRM(aR)}</td>
                          <td className="px-3 py-1.5 text-right">
                            {variance >= 0 ? '+' : ''}
                            {variance.toFixed(1)}h
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#EFE8DD]/65 font-mono font-bold tabular-nums">
                      <td colSpan={2} className="px-3 py-1.5 text-left font-sans">
                        TOTAL ALL PERSONNEL TIERS
                      </td>
                      <td className="px-3 py-1.5 text-right">{totalPlannedHours.toFixed(1)}</td>
                      <td className="px-3 py-1.5 text-right">{formatRM(totalPlannedCost)}</td>
                      <td className="px-3 py-1.5 text-right">{totalActualHours.toFixed(1)}</td>
                      <td className="px-3 py-1.5 text-right">{formatRM(totalActualCost)}</td>
                      <td className="px-3 py-1.5 text-right">
                        {(Math.round((totalPlannedHours - totalActualHours) * 10) / 10).toFixed(1)}h
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Audit Area / Section Planned vs Actual */}
              <div>
                <h3 className="print-section-heading mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
                  Time Cost Breakdown by Audit Area / Section
                </h3>
                <table className="w-full border-collapse border border-[#EFE8DD] text-[11px]">
                  <thead>
                    <tr className="bg-[#303841] text-white">
                      <th className="px-2 py-1.5 text-left">Code</th>
                      <th className="px-2 py-1.5 text-left">Audit Area / Section</th>
                      <th className="px-2 py-1.5 text-left">Tier</th>
                      <th className="px-2 py-1.5 text-right">Plan Hrs</th>
                      <th className="px-2 py-1.5 text-right">Plan RM</th>
                      <th className="px-2 py-1.5 text-right">Act Hrs</th>
                      <th className="px-2 py-1.5 text-right">Act RM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DD] tabular-nums">
                    {engagement.time_budget.sections.map((sec) => {
                      const rate = getChargeRateForCapacity(sec.assigned_role);
                      const secEntries = engEntries.filter(
                        (e) => e.section_code === sec.section_code
                      );
                      const aH = secEntries.reduce((acc, e) => acc + e.hours, 0);
                      const aR = Math.round(secEntries.reduce((acc, e) => acc + e.cost_rm, 0));
                      return (
                        <tr key={sec.section_code} className="even:bg-[#EFE8DD]/20">
                          <td className="px-2 py-1 text-left font-mono font-semibold">
                            {sec.section_code}
                          </td>
                          <td className="px-2 py-1 text-left">{sec.section_name}</td>
                          <td className="px-2 py-1 text-left">
                            {getCapacityShortLabel(sec.assigned_role)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono">
                            {sec.planned_hours.toFixed(1)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono">
                            {formatRM(Math.round(sec.planned_hours * rate))}
                          </td>
                          <td className="px-2 py-1 text-right font-mono">{aH.toFixed(1)}</td>
                          <td className="px-2 py-1 text-right font-mono font-semibold">
                            {formatRM(aR)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="divide-y divide-[#EFE8DD] font-mono font-bold tabular-nums">
                    <tr className="bg-[#EFE8DD]/65">
                      <td className="px-2 py-1.5 text-left" />
                      <td className="px-2 py-1.5 text-left font-sans">
                        TOTAL AUDIT AREAS (90% PLANNABLE CAP)
                      </td>
                      <td className="px-2 py-1.5 text-left font-sans text-[10px]">
                        Cap {engagement.time_budget.allowed_hours_cap.toFixed(1)}h
                      </td>
                      <td className="px-2 py-1.5 text-right">{totalPlannedHours.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right">{formatRM(totalPlannedCost)}</td>
                      <td className="px-2 py-1.5 text-right">{totalActualHours.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right">{formatRM(totalActualCost)}</td>
                    </tr>
                    <tr className="bg-[#76ABAE]/15">
                      <td className="px-2 py-1.5 text-left">RES</td>
                      <td className="px-2 py-1.5 text-left font-sans">
                        10% CLEAR REVIEW RESERVE (BUFFER)
                      </td>
                      <td className="px-2 py-1.5 text-left font-sans text-[10px]">
                        @ RM {engagement.time_budget.charge_out_rate}/hr
                      </td>
                      <td className="px-2 py-1.5 text-right">{reserveHours.toFixed(1)}</td>
                      <td className="px-2 py-1.5 text-right">{formatRM(reserveCost)}</td>
                      <td className="px-2 py-1.5 text-right">—</td>
                      <td className="px-2 py-1.5 text-right">—</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Stage-Gated Digital Signature Block for Time Costs Sheet */}
              <div className="break-inside-avoid print-signature-block">
                <h3 className="print-section-heading mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
                  Stage-Gated Digital Authorization &amp; Signature Record
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#303841]/30 divide-y sm:divide-y-0 sm:divide-x divide-[#303841]/25">
                  {signatureBoxes.map((box) => (
                    <div key={box.key} className="flex flex-col bg-white">
                      <div className="bg-[#303841] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        {box.header}
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div className="relative flex min-h-[56px] flex-col justify-end pb-2">
                          {box.showApprovedStamp && (
                            <span className="absolute right-0 top-0 inline-block rounded border-2 border-[#76ABAE] bg-[#76ABAE]/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-widest text-[#76ABAE]">
                              APPROVED
                            </span>
                          )}
                          {box.signed ? (
                            <p className="font-serif text-base italic text-[#76ABAE] pr-1">
                              {box.signatureStamp}
                            </p>
                          ) : (
                            <p className="text-[11px] italic text-[#303841]/45">
                              {box.blankStatusLabel}
                            </p>
                          )}
                        </div>
                        <div className="border-t border-[#EFE8DD] pt-2 space-y-0.5">
                          <p
                            className={`text-xs font-semibold ${
                              box.signed ? 'text-[#303841]' : 'text-[#303841]/60'
                            }`}
                          >
                            {box.signerName}
                          </p>
                          <p className="text-[10px] text-[#303841]/70">{box.roleTierLine}</p>
                          <p className="font-mono text-[10px] text-[#303841]/65 tabular-nums">
                            {box.timestampLine}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
