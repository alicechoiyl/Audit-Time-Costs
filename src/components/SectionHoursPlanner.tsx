import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, Sparkles } from 'lucide-react';
import type { ActingCapacity, AuditEngagement, AuditSection, SectionCategory } from '../types/audit';
import {
  ACTING_CAPACITY_RATES,
  calculateHourBudgetBreakdown,
  computeActiveFeePoolBreakdown,
  formatRM,
  getChargeRateForCapacity,
} from '../utils/rpg7';

interface SectionHoursPlannerProps {
  engagement: AuditEngagement;
  readOnly: boolean;
  onChangeSections: (sections: AuditSection[], totalPlanned: number) => void;
}

const CATEGORIES: SectionCategory[] = [
  'Planning & Review',
  'Assets',
  'Liabilities',
  'Equity',
  'Income Statement',
  'Accounts & Finance',
];

export const SectionHoursPlanner: React.FC<SectionHoursPlannerProps> = ({
  engagement,
  readOnly,
  onChangeSections,
}) => {
  const [activeCategory, setActiveCategory] = useState<SectionCategory | 'ALL'>('ALL');

  const tb = engagement.time_budget;
  const sections = tb.sections || [];
  const poolBreakdown = computeActiveFeePoolBreakdown(engagement);
  const activeFeePool = poolBreakdown.activeFeePool;
  const liveHours = calculateHourBudgetBreakdown(activeFeePool, tb.charge_out_rate);
  const totalAllowableC = liveHours.totalAllowableHours;
  const reserve10 = liveHours.clearReviewReserveHours;
  const plannableCap90 = liveHours.plannableSectionCapHours;

  const totalPlanned =
    Math.round(sections.reduce((acc, s) => acc + s.planned_hours, 0) * 10) / 10;
  const remainingCap = Math.round((plannableCap90 - totalPlanned) * 10) / 10;
  const isOverCap = plannableCap90 > 0 ? totalPlanned > plannableCap90 : totalPlanned > 0;

  const progressPct =
    plannableCap90 > 0 ? Math.min(100, Math.round((totalPlanned / plannableCap90) * 100)) : 0;

  const totalWeightedCost = Math.round(
    sections.reduce(
      (acc, s) => acc + s.planned_hours * getChargeRateForCapacity(s.assigned_role),
      0
    )
  );

  const displayedSections =
    activeCategory === 'ALL'
      ? sections
      : sections.filter((s) => s.category === activeCategory);

  const visibleCategories = CATEGORIES.filter((cat) =>
    sections.some((s) => s.category === cat)
  );

  const handleUpdateRow = (
    code: string,
    patch: Partial<Pick<AuditSection, 'planned_hours' | 'assigned_role'>>
  ) => {
    const next = sections.map((sec) => {
      if (sec.section_code !== code) return sec;
      return {
        ...sec,
        ...patch,
        planned_hours:
          patch.planned_hours !== undefined
            ? Math.max(0, Math.round(patch.planned_hours * 10) / 10)
            : sec.planned_hours,
      };
    });
    const nextTotal = Math.round(next.reduce((acc, s) => acc + s.planned_hours, 0) * 10) / 10;
    onChangeSections(next, nextTotal);
  };

  const handleAutoScaleToCap = () => {
    if (plannableCap90 <= 0) return;
    if (totalPlanned <= 0) {
      // Distribute evenly across available sections up to 85% of cap
      const target = Math.floor(plannableCap90 * 0.85 * 10) / 10;
      const perSec = Math.round((target / Math.max(1, sections.length)) * 10) / 10;
      const next = sections.map((s) => ({ ...s, planned_hours: perSec }));
      const sum = Math.round(next.reduce((acc, s) => acc + s.planned_hours, 0) * 10) / 10;
      onChangeSections(next, sum);
      return;
    }

    const ratio = (plannableCap90 * 0.98) / totalPlanned;
    const next = sections.map((s) => ({
      ...s,
      planned_hours: Math.round(s.planned_hours * ratio * 10) / 10,
    }));
    const sum = Math.round(next.reduce((acc, s) => acc + s.planned_hours, 0) * 10) / 10;
    onChangeSections(next, sum);
  };

  return (
    <div className="space-y-4">
      {/* Formula & 90% / 10% Reserve Breakdown */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/40 p-3.5 text-xs">
        <div title={poolBreakdown.detailTooltip}>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
            Active Fee Pool · 70%
          </p>
          <p className="mt-0.5 font-mono font-bold text-[#303841] tabular-nums">
            {formatRM(activeFeePool)} → {formatRM(Math.round(activeFeePool * 0.7))}
          </p>
          <p className="mt-0.5 text-[10px] font-medium text-[#303841]/80 tabular-nums">
            {poolBreakdown.breakdownText}
          </p>
          <p className="text-[10px] text-[#303841]/60">
            ÷ RM {tb.charge_out_rate}/hr Executor Rate · {poolBreakdown.serviceSourceLabel}
          </p>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
            Total Allowable (C)
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-[#303841] tabular-nums">
            {totalAllowableC.toFixed(1)} hrs
          </p>
          <p className="text-[10px] text-[#303841]/60">100% Engagement Fieldwork Pool</p>
        </div>

        <div>
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
            <Lock className="h-3 w-3 text-[#76ABAE]" />
            Clear Review Reserve (10%)
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-[#76ABAE] tabular-nums">
            {reserve10.toFixed(1)} hrs
          </p>
          <p className="text-[10px] text-[#303841]/60">Locked Mandatory Buffer</p>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
            Plannable Section Cap (90%)
          </p>
          <p
            className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
              isOverCap ? 'text-[#B91C1C]' : 'text-[#1E293B]'
            }`}
          >
            {totalPlanned.toFixed(1)} / {plannableCap90.toFixed(1)} hrs
          </p>
          <p className="text-[10px] font-mono text-[#64748B] tabular-nums">
            Cost Est: {formatRM(totalWeightedCost)}
          </p>
        </div>
      </div>

      {/* Live Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {isOverCap ? (
              <span className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-semibold text-[#B91C1C]">
                <AlertTriangle className="h-3.5 w-3.5" />
                Exceeds 90% Plannable Cap by {Math.abs(remainingCap).toFixed(1)} hrs (Submit Blocked)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 font-semibold text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Within 90% Budget Cap · {remainingCap.toFixed(1)} hrs unallocated
              </span>
            )}
          </div>
          {!readOnly && plannableCap90 > 0 && (
            <button
              type="button"
              onClick={handleAutoScaleToCap}
              className="inline-flex items-center gap-1 rounded border border-[#E2DDD5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#F8F6F2] whitespace-nowrap"
            >
              <Sparkles className="h-3 w-3 text-[#76ABAE]" />
              {totalPlanned > 0 ? 'Auto-Scale to Fit 90% Cap' : 'Auto-Allocate Sections'}
            </button>
          )}
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE8DD]">
          <div
            className={`h-full transition-all duration-200 ${
              isOverCap ? 'bg-[#B91C1C]' : 'bg-[#15803D]'
            }`}
            style={{ width: `${Math.min(100, isOverCap ? 100 : progressPct)}%` }}
          />
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EFE8DD] pb-2">
        <button
          type="button"
          onClick={() => setActiveCategory('ALL')}
          className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeCategory === 'ALL'
              ? 'bg-[#303841] text-white'
              : 'bg-[#EFE8DD]/50 text-[#303841] hover:bg-[#EFE8DD]'
          }`}
        >
          All Sections ({sections.length})
        </button>
        {visibleCategories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeCategory === cat
                ? 'bg-[#303841] text-white'
                : 'bg-[#EFE8DD]/50 text-[#303841] hover:bg-[#EFE8DD]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Section Hours Grid */}
      <div className="overflow-hidden rounded-md border border-[#EFE8DD]">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#303841] text-white">
              <th className="px-3 py-2 text-left font-semibold">Code</th>
              <th className="px-3 py-2 text-left font-semibold">Section / Work Area</th>
              <th className="px-3 py-2 text-left font-semibold">Assigned Capacity</th>
              <th className="px-3 py-2 text-right font-semibold">Rate</th>
              <th className="px-3 py-2 text-right font-semibold">Planned Hrs</th>
              <th className="px-3 py-2 text-right font-semibold">Cost (RM)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE8DD]">
            {displayedSections.map((sec) => {
              const rate = getChargeRateForCapacity(sec.assigned_role);
              const cost = Math.round(sec.planned_hours * rate);
              return (
                <tr key={sec.section_code} className="even:bg-[#EFE8DD]/20">
                  <td className="px-3 py-2 font-mono font-semibold text-[#303841]">
                    {sec.section_code}
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-medium text-[#303841]">{sec.section_name}</p>
                    <p className="text-[10px] text-[#303841]/55">{sec.category}</p>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      disabled={readOnly}
                      value={sec.assigned_role}
                      onChange={(e) =>
                        handleUpdateRow(sec.section_code, {
                          assigned_role: e.target.value as ActingCapacity,
                        })
                      }
                      className="rounded border border-[#303841]/20 bg-white px-2 py-1 text-xs text-[#303841] disabled:bg-[#EFE8DD]/30"
                    >
                      {(Object.keys(ACTING_CAPACITY_RATES) as ActingCapacity[]).map((cap) => (
                        <option key={cap} value={cap}>
                          {ACTING_CAPACITY_RATES[cap].shortLabel} (RM {ACTING_CAPACITY_RATES[cap].rate})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[#303841]/70 tabular-nums">
                    RM {rate}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      disabled={readOnly}
                      value={sec.planned_hours}
                      onChange={(e) =>
                        handleUpdateRow(sec.section_code, {
                          planned_hours: Number(e.target.value) || 0,
                        })
                      }
                      className="w-20 rounded border border-[#303841]/25 bg-white px-2 py-1 text-right font-mono text-xs tabular-nums text-[#303841] focus:border-[#76ABAE] focus:outline-none disabled:bg-[#EFE8DD]/30"
                    />
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-[#303841] tabular-nums">
                    {formatRM(cost)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
