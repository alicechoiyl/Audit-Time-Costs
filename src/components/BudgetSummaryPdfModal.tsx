import React, { useState } from 'react';
import { Check, Download, Printer, X } from 'lucide-react';
import type { ActingCapacity, AuditEngagement, TimeCostEntry } from '../types/audit';
import {
  ACTING_CAPACITY_RATES,
  calculateRpg7Summary,
  calculateWorkingDaysBetween,
  calculateYoYPercent,
  formatDateDisplay,
  formatPercent,
  formatRM,
  getCapacityShortLabel,
  getChargeRateForCapacity,
  getDepartmentLabel,
  getStatusLabel,
} from '../utils/rpg7';
import { exportEngagementBudgetPdf, getEngagementTeamLabels } from '../utils/budgetPdfExporter';

interface BudgetSummaryPdfModalProps {
  engagement: AuditEngagement;
  timeEntries: TimeCostEntry[];
  onClose: () => void;
}

export const BudgetSummaryPdfModal: React.FC<BudgetSummaryPdfModalProps> = ({
  engagement,
  timeEntries,
  onClose,
}) => {
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);

  const isAudit = engagement.department === 'AUDIT';
  const { picLabel, firstRevLabel, secondRevLabel, managerLabel, partnerLabel } =
    getEngagementTeamLabels(engagement);

  const engEntries = timeEntries.filter((e) => e.engagement_id === engagement.engagement_id);

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const revYoY = calculateYoYPercent(
    engagement.financials.cy_revenue,
    engagement.financials.py_revenue
  );
  const assetsYoY = calculateYoYPercent(
    engagement.financials.cy_assets,
    engagement.financials.py_assets
  );
  const opexYoY = calculateYoYPercent(
    engagement.financials.cy_expenses,
    engagement.financials.py_expenses
  );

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

  const isSubmittedState =
    engagement.status === 'PENDING_LEVEL_1' ||
    engagement.status === 'PENDING_LEVEL_2' ||
    engagement.status === 'APPROVED_COMPLETED';

  const handleDownloadPdf = () => {
    const filename = exportEngagementBudgetPdf(engagement, timeEntries);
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-2xl">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8DD] bg-[#303841] px-6 py-3.5 text-white">
          <div>
            <h2 className="text-sm font-semibold">
              Printable Time Cost &amp; Engagement Budget Sheet
            </h2>
            <p className="text-xs text-[#EFE8DD]/75">
              {getDepartmentLabel(engagement.department)} Department · {engagement.engagement_id} · Stage-Gated Signatures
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
        <div className="overflow-y-auto px-8 py-7 text-xs leading-relaxed text-[#303841] space-y-6">
          {/* Header */}
          <div className="border-t-4 border-[#303841] pt-3 pb-4 border-b border-[#EFE8DD] flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-base font-bold tracking-tight text-[#303841]">
                MERIDIAN AUDIT PLT · TIME COST SHEET
              </p>
              <p className="text-[11px] text-[#303841]/70">
                SS V4 &amp; V5 Guideline · {getDepartmentLabel(engagement.department)} Department
              </p>
            </div>
            <div className="text-right font-mono text-[11px] text-[#303841]/80 tabular-nums">
              <p className="font-bold text-[#303841]">{engagement.engagement_id}</p>
              <p>Status: {getStatusLabel(engagement.status)}</p>
            </div>
          </div>

          {/* 1. Fee & Hours Computation Summary */}
          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
              1. Fee Pool, MIA RPG 7 Benchmark &amp; Hours Formula Computation
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 border border-[#EFE8DD] text-xs">
              <div className="grid grid-cols-[135px_1fr] border-b border-[#EFE8DD] sm:border-r">
                <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">Client Company</span>
                <span className="px-3 py-1.5 font-semibold">
                  {engagement.client_info.client_name || 'Untitled'}
                </span>
              </div>
              <div className="grid grid-cols-[135px_1fr] border-b border-[#EFE8DD]">
                <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">FYE Date</span>
                <span className="px-3 py-1.5 font-mono tabular-nums">
                  {formatDateDisplay(engagement.client_info.fye_date)}
                </span>
              </div>
              {isAudit ? (
                <>
                  <div className="grid grid-cols-[135px_1fr] border-b border-[#EFE8DD] sm:border-r">
                    <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">Job PIC(s)</span>
                    <span className="px-3 py-1.5">{picLabel}</span>
                  </div>
                  <div className="grid grid-cols-[135px_1fr] border-b border-[#EFE8DD]">
                    <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">1st / 2nd Reviewers</span>
                    <span className="px-3 py-1.5">{firstRevLabel} / {secondRevLabel}</span>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-[135px_1fr] border-b border-[#EFE8DD] sm:col-span-2">
                  <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">Executors / Routing</span>
                  <span className="px-3 py-1.5">
                    {picLabel} · Routed Direct to Partner (Level 1 Bypassed)
                  </span>
                </div>
              )}
              <div className="grid grid-cols-[135px_1fr] border-b border-[#EFE8DD] sm:border-r">
                <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">Active Fee Pool (A)</span>
                <span className="px-3 py-1.5 font-mono font-semibold tabular-nums">
                  {formatRM(engagement.time_budget.active_engagement_fee)} (70%:{' '}
                  {formatRM(Math.round(engagement.time_budget.active_engagement_fee * 0.7))})
                </span>
              </div>
              <div className="grid grid-cols-[135px_1fr] border-b border-[#EFE8DD]">
                <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">Allowable Hours (C)</span>
                <span className="px-3 py-1.5 font-mono tabular-nums">
                  {engagement.time_budget.total_allowable_hours.toFixed(1)} hrs (Reserve 10%:{' '}
                  {engagement.time_budget.clear_review_reserve_hours.toFixed(1)}h · Cap 90%:{' '}
                  {engagement.time_budget.allowed_hours_cap.toFixed(1)}h)
                </span>
              </div>
              <div className="grid grid-cols-[135px_1fr] sm:border-r">
                <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">CY Financial Scale</span>
                <span className="px-3 py-1.5 font-mono tabular-nums">
                  Rev {formatRM(engagement.financials.cy_revenue)} ({formatPercent(revYoY)}) · Assets{' '}
                  {formatRM(engagement.financials.cy_assets)} ({formatPercent(assetsYoY)}) · OpEx{' '}
                  {formatRM(engagement.financials.cy_expenses)} ({formatPercent(opexYoY)})
                </span>
              </div>
              <div className="grid grid-cols-[135px_1fr]">
                <span className="bg-[#EFE8DD]/55 px-3 py-1.5 font-semibold">RPG 7 / Decided Fee</span>
                <span className="px-3 py-1.5 font-mono font-bold tabular-nums">
                  RPG 7: {formatRM(rpg7.highestBenchmark.recommendedFee)} · CY:{' '}
                  {engagement.approvals.decided_cy_audit_fee !== null
                    ? formatRM(engagement.approvals.decided_cy_audit_fee)
                    : 'Pending'}{' '}
                  · MBRS:{' '}
                  {engagement.approvals.decided_mbrs_fee !== null
                    ? formatRM(engagement.approvals.decided_mbrs_fee)
                    : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Audit Milestone Schedule (AUDIT ONLY) */}
          {isAudit && engagement.schedule.milestone_items.length > 0 && (
            <div>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
                2. Milestone Schedule ({workingDays} Fieldwork Working Days)
              </h3>
              <table className="w-full border-collapse border border-[#EFE8DD] text-xs">
                <thead>
                  <tr className="bg-[#303841] text-white">
                    <th className="px-3 py-1.5 text-left font-semibold">Stage</th>
                    <th className="px-3 py-1.5 text-left font-semibold">Expected</th>
                    <th className="px-3 py-1.5 text-left font-semibold">1st Ext (Mgr)</th>
                    <th className="px-3 py-1.5 text-left font-semibold">2nd Ext (Partner)</th>
                    <th className="px-3 py-1.5 text-left font-semibold">Actual</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DD] font-mono text-[11px] tabular-nums">
                  {engagement.schedule.milestone_items.map((m) => (
                    <tr key={m.key} className="even:bg-[#EFE8DD]/20">
                      <td className="px-3 py-1.5 font-sans font-semibold">{m.label}</td>
                      <td className="px-3 py-1.5">{formatDateDisplay(m.expected_date)}</td>
                      <td className="px-3 py-1.5">
                        {m.first_extension_date ? formatDateDisplay(m.first_extension_date) : '—'}
                      </td>
                      <td className="px-3 py-1.5">
                        {m.second_extension_date ? formatDateDisplay(m.second_extension_date) : '—'}
                      </td>
                      <td className="px-3 py-1.5">{formatDateDisplay(m.actual_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 3. Personnel Tier Breakdown */}
          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
              {isAudit ? '3.' : '2.'} Time Cost Breakdown by Personnel Tier (Planned vs Actual)
            </h3>
            <table className="w-full border-collapse border border-[#EFE8DD] text-xs">
              <thead>
                <tr className="bg-[#303841] text-white">
                  <th className="px-3 py-1.5 text-left">Tier</th>
                  <th className="px-3 py-1.5 text-right">Rate</th>
                  <th className="px-3 py-1.5 text-right">Plan Hrs</th>
                  <th className="px-3 py-1.5 text-right">Plan RM</th>
                  <th className="px-3 py-1.5 text-right">Actual Hrs</th>
                  <th className="px-3 py-1.5 text-right">Actual RM</th>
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
                  return (
                    <tr key={cap} className="even:bg-[#EFE8DD]/20">
                      <td className="px-3 py-1.5 font-sans font-medium">{meta.shortLabel}</td>
                      <td className="px-3 py-1.5 text-right">RM {meta.rate}/h</td>
                      <td className="px-3 py-1.5 text-right">{pH.toFixed(1)}</td>
                      <td className="px-3 py-1.5 text-right">{formatRM(pR)}</td>
                      <td className="px-3 py-1.5 text-right">{aH.toFixed(1)}</td>
                      <td className="px-3 py-1.5 text-right font-semibold">{formatRM(aR)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#EFE8DD]/65 font-mono font-bold tabular-nums">
                  <td colSpan={2} className="px-3 py-1.5 font-sans">
                    TOTAL
                  </td>
                  <td className="px-3 py-1.5 text-right">{totalPlannedHours.toFixed(1)}</td>
                  <td className="px-3 py-1.5 text-right">{formatRM(totalPlannedCost)}</td>
                  <td className="px-3 py-1.5 text-right">{totalActualHours.toFixed(1)}</td>
                  <td className="px-3 py-1.5 text-right">{formatRM(totalActualCost)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* 4. Work Area Planned vs Actual */}
          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
              {isAudit ? '4.' : '3.'} Work Area / Section Allocation
            </h3>
            <table className="w-full border-collapse border border-[#EFE8DD] text-[11px]">
              <thead>
                <tr className="bg-[#303841] text-white">
                  <th className="px-2 py-1.5 text-left">Code</th>
                  <th className="px-2 py-1.5 text-left">Section</th>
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
                  const secEntries = engEntries.filter((e) => e.section_code === sec.section_code);
                  const aH = secEntries.reduce((acc, e) => acc + e.hours, 0);
                  const aR = Math.round(secEntries.reduce((acc, e) => acc + e.cost_rm, 0));
                  return (
                    <tr key={sec.section_code} className="even:bg-[#EFE8DD]/20">
                      <td className="px-2 py-1 font-mono font-semibold">{sec.section_code}</td>
                      <td className="px-2 py-1">{sec.section_name}</td>
                      <td className="px-2 py-1">{getCapacityShortLabel(sec.assigned_role)}</td>
                      <td className="px-2 py-1 text-right font-mono">{sec.planned_hours.toFixed(1)}</td>
                      <td className="px-2 py-1 text-right font-mono">
                        {formatRM(Math.round(sec.planned_hours * rate))}
                      </td>
                      <td className="px-2 py-1 text-right font-mono">{aH.toFixed(1)}</td>
                      <td className="px-2 py-1 text-right font-mono font-semibold">{formatRM(aR)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 5. Stage-Gated Signatures */}
          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
              {isAudit ? '5.' : '4.'} Stage-Gated Authorization Sign-Offs
            </h3>
            <div className={`grid grid-cols-1 gap-4 ${isAudit ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              {/* Submitter */}
              <div className="rounded border border-[#303841]/25 p-3">
                <p className="text-[10px] font-bold uppercase text-[#303841]">
                  Submitted By (Executor)
                </p>
                {isSubmittedState && engagement.approvals.submitted_by_name ? (
                  <p className="mt-4 font-serif text-base italic text-[#76ABAE]">
                    /s/ {engagement.approvals.submitted_by_name}
                  </p>
                ) : (
                  <p className="mt-4 text-[11px] text-[#303841]/45">[ Blank — Awaiting Submission ]</p>
                )}
                <div className="mt-3 border-t border-[#EFE8DD] pt-1.5">
                  <p className="font-semibold">
                    {isSubmittedState ? engagement.approvals.submitted_by_name || picLabel : 'Pending'}
                  </p>
                  <p className="text-[10px] text-[#303841]/60">
                    {isSubmittedState && engagement.approvals.submitted_at
                      ? formatDateDisplay(engagement.approvals.submitted_at)
                      : 'Signature suppressed until submitted'}
                  </p>
                </div>
              </div>

              {/* Level 1 — Audit Only */}
              {isAudit && (
                <div className="rounded border border-[#303841]/25 p-3">
                  <p className="text-[10px] font-bold uppercase text-[#303841]">
                    Level 1 Approved By (Manager)
                  </p>
                  {engagement.approvals.manager_approved ? (
                    <p className="mt-4 font-serif text-base italic text-[#76ABAE]">
                      /s/ {engagement.approvals.manager_approver_name || managerLabel}
                    </p>
                  ) : (
                    <p className="mt-4 text-[11px] text-[#303841]/45">[ Pending Level 1 Review ]</p>
                  )}
                  <div className="mt-3 border-t border-[#EFE8DD] pt-1.5">
                    <p className="font-semibold">
                      {engagement.approvals.manager_approved
                        ? engagement.approvals.manager_approver_name || managerLabel
                        : 'Pending'}
                    </p>
                    <p className="text-[10px] text-[#303841]/60">
                      {engagement.approvals.manager_approved
                        ? formatDateDisplay(engagement.approvals.manager_approved_at)
                        : 'Not yet approved'}
                    </p>
                  </div>
                </div>
              )}

              {/* Level 2 Partner */}
              <div className="rounded border border-[#303841]/25 p-3">
                <p className="text-[10px] font-bold uppercase text-[#303841]">
                  Level 2 Approved By (Partner)
                </p>
                {engagement.approvals.partner_approved ? (
                  <p className="mt-4 font-serif text-base italic text-[#76ABAE]">
                    /s/ {engagement.approvals.partner_approver_name || partnerLabel}
                  </p>
                ) : (
                  <p className="mt-4 text-[11px] text-[#303841]/45">[ Pending Level 2 Approval ]</p>
                )}
                <div className="mt-3 border-t border-[#EFE8DD] pt-1.5">
                  <p className="font-semibold">
                    {engagement.approvals.partner_approved
                      ? engagement.approvals.partner_approver_name || partnerLabel
                      : 'Pending'}
                  </p>
                  <p className="text-[10px] text-[#303841]/60">
                    {engagement.approvals.partner_approved
                      ? `CY Fee ${formatRM(engagement.approvals.decided_cy_audit_fee)} · ${formatDateDisplay(
                          engagement.approvals.partner_approved_at
                        )}`
                      : 'Not yet approved'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
