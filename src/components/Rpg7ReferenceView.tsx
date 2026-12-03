import React, { useState } from 'react';
import type { ExecutorTier } from '../types/audit';
import {
  calculateHourBudgetBreakdown,
  calculateRpg7Summary,
  EXECUTOR_TIER_RATES,
  formatRM,
  getExecutorRateForTier,
} from '../utils/rpg7';

export const Rpg7ReferenceView: React.FC = () => {
  const [revenue, setRevenue] = useState<number>(6_850_000);
  const [assets, setAssets] = useState<number>(4_320_000);
  const [expenses, setExpenses] = useState<number>(1_940_000);
  const [pyFee, setPyFee] = useState<number>(11_500);
  const [executorTier, setExecutorTier] = useState<ExecutorTier>('L1');

  const summary = calculateRpg7Summary(revenue, assets, expenses, pyFee);
  const executorRate = getExecutorRateForTier(executorTier);
  const fieldworkBudget = Math.round(summary.recommendedMinFee * 0.7);
  const hourBreakdown = calculateHourBudgetBreakdown(summary.recommendedMinFee, executorRate);

  const getRank = (
    basis: 'Gross Revenue' | 'Total Assets (Excl. Intangibles)' | 'Total Expenses'
  ): 1 | 2 | null => {
    if (summary.recommendedMinFee <= 0) return null;
    if (summary.topTwoBases[0].basis === basis) return 1;
    if (summary.topTwoBases[1].basis === basis) return 2;
    return null;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#303841]">
          MIA RPG 7 (Revised) Progressive Fee Calculator
        </h1>
        <p className="mt-1 text-xs text-[#303841]/70">
          Interactive statutory audit fee benchmark simulator across Gross Revenue, Total Assets (excl. intangibles), and Total Expenses using the Average of the Highest 2 Bases formula.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-[#303841]/15 bg-white p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#303841]">Test Financial Inputs (RM)</h2>
          <div>
            <label className="block text-xs font-semibold text-[#303841]">Total Gross Revenue (RM)</label>
            <input
              type="number"
              min={0}
              value={revenue}
              onChange={(e) => setRevenue(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#76ABAE] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#303841]">
              Total Assets, excl. Intangibles (RM)
            </label>
            <input
              type="number"
              min={0}
              value={assets}
              onChange={(e) => setAssets(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#76ABAE] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#303841]">
              Total Expenses (RM)
            </label>
            <input
              type="number"
              min={0}
              value={expenses}
              onChange={(e) => setExpenses(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#76ABAE] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <label className="block text-xs font-semibold text-[#303841]">
                Prior-Year Audit Fee (RM)
              </label>
              <input
                type="number"
                min={0}
                value={pyFee}
                onChange={(e) => setPyFee(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#76ABAE] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#303841]">
                Executor Charge-Out Rate
              </label>
              <select
                value={executorTier}
                onChange={(e) => setExecutorTier(e.target.value as ExecutorTier)}
                className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs font-semibold text-[#303841] focus:border-[#76ABAE] focus:outline-none"
              >
                {(['L1', 'L2', 'L3'] as ExecutorTier[]).map((t) => (
                  <option key={t} value={t}>
                    {EXECUTOR_TIER_RATES[t].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DD] bg-[#303841] px-6 py-4 text-white">
            <div>
              <h2 className="text-sm font-semibold">Computed MIA RPG 7 Benchmarks</h2>
              <p className="text-xs text-[#EFE8DD]/75">
                Average of the highest 2 applicable sliding scale bases governs the recommended minimum audit fee.
              </p>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#76ABAE]">
              Active Basis: {summary.activeBasisLabel}
            </span>
          </div>
          <div className="grid grid-cols-1 divide-y divide-[#E2DDD5] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className={`p-5 ${getRank('Gross Revenue') === 1 ? 'bg-[#FFF5F2]/70' : getRank('Gross Revenue') === 2 ? 'bg-[#76ABAE]/8' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs text-[#64748B]">Gross Revenue Scale</p>
                {getRank('Gross Revenue') && (
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      getRank('Gross Revenue') === 1
                        ? 'border-[#FF5722]/35 bg-[#FFF5F2] text-[#FF5722]'
                        : 'border-[#76ABAE]/50 bg-[#76ABAE]/15 text-[#303841]'
                    }`}
                  >
                    Top {getRank('Gross Revenue')}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <p className="font-mono text-xl font-bold text-[#1E293B] tabular-nums">
                  {formatRM(summary.revenue.recommendedFee)}
                </p>
                {summary.revenue.isMinFloorApplied && (
                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309]">
                    Min RM 800 Floor
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                {summary.revenue.isMinFloorApplied
                  ? 'Min RM 800 floor applied'
                  : summary.revenue.isNegotiableFloor
                  ? 'Min floor (> RM 10M)'
                  : 'Progressive scale'}
              </p>
            </div>
            <div className={`p-5 ${getRank('Total Assets (Excl. Intangibles)') === 1 ? 'bg-[#FFF5F2]/70' : getRank('Total Assets (Excl. Intangibles)') === 2 ? 'bg-[#76ABAE]/8' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs text-[#64748B]">Total Assets Scale</p>
                {getRank('Total Assets (Excl. Intangibles)') && (
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      getRank('Total Assets (Excl. Intangibles)') === 1
                        ? 'border-[#FF5722]/35 bg-[#FFF5F2] text-[#FF5722]'
                        : 'border-[#76ABAE]/50 bg-[#76ABAE]/15 text-[#303841]'
                    }`}
                  >
                    Top {getRank('Total Assets (Excl. Intangibles)')}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <p className="font-mono text-xl font-bold text-[#1E293B] tabular-nums">
                  {formatRM(summary.assets.recommendedFee)}
                </p>
                {summary.assets.isMinFloorApplied && (
                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309]">
                    Min RM 800 Floor
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                {summary.assets.isMinFloorApplied
                  ? 'Min RM 800 floor applied'
                  : summary.assets.isNegotiableFloor
                  ? 'Min floor (> RM 10M)'
                  : 'Progressive scale'}
              </p>
            </div>
            <div className={`p-5 ${getRank('Total Expenses') === 1 ? 'bg-[#FFF5F2]/70' : getRank('Total Expenses') === 2 ? 'bg-[#76ABAE]/8' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs text-[#64748B]">Total Expenses Basis Fee</p>
                {getRank('Total Expenses') && (
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      getRank('Total Expenses') === 1
                        ? 'border-[#FF5722]/35 bg-[#FFF5F2] text-[#FF5722]'
                        : 'border-[#76ABAE]/50 bg-[#76ABAE]/15 text-[#303841]'
                    }`}
                  >
                    Top {getRank('Total Expenses')}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <p className="font-mono text-xl font-bold text-[#1E293B] tabular-nums">
                  {formatRM(summary.expenses.recommendedFee)}
                </p>
                {summary.expenses.isMinFloorApplied && (
                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309]">
                    Min RM 800 Floor
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#64748B]">
                {summary.expenses.isMinFloorApplied
                  ? 'Min RM 800 floor applied'
                  : 'Progressive scale'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-[#E2DDD5] bg-[#F8F6F2] p-6 sm:grid-cols-3">
            <div className="rounded-md border border-[#FF5722]/35 border-l-4 border-l-[#FF5722] bg-[#FFF5F2] p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#303841]">
                MIA RPG 7 Recommended Min Fee
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <p className="font-mono text-lg font-bold text-[#FF5722] tabular-nums">
                  {formatRM(summary.recommendedMinFee)}
                </p>
                {summary.isMinFloorApplied && (
                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#B45309]">
                    Min RM 800 Floor
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Average of highest 2 bases ({summary.topTwoShortLabels[0]} &amp; {summary.topTwoShortLabels[1]})
              </p>
            </div>
            <div className="rounded-md border border-[#E2DDD5] bg-white p-3.5">
              <p className="text-xs text-[#64748B]">Fee Shortfall vs PY</p>
              <p
                className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                  summary.shortfallVsPy > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {formatRM(summary.shortfallVsPy)}
              </p>
              <p className="text-xs text-[#64748B]">
                {summary.shortfallVsPy > 0 ? 'Below RPG 7 guideline' : 'Within RPG 7 guideline'}
              </p>
            </div>
            <div className="rounded-md border border-[#E2DDD5] bg-white p-3.5">
              <p className="text-xs text-[#64748B]">Current Recovery Rate</p>
              <p
                className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                  summary.recoveryPercent >= 100
                    ? 'text-[#15803D]'
                    : summary.recoveryPercent >= 80
                    ? 'text-[#B45309]'
                    : 'text-[#B91C1C]'
                }`}
              >
                {summary.recoveryPercent.toFixed(1)}%
              </p>
              <p className="text-xs text-[#64748B]">PY {formatRM(pyFee)} ÷ Benchmark</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-[#E2DDD5] bg-[#76ABAE]/8 px-6 py-4 sm:grid-cols-4">
            <div className="rounded-md border border-[#E2DDD5] bg-white px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                70% Fieldwork Budget
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#1E293B] tabular-nums">
                {formatRM(fieldworkBudget)}
              </p>
              <p className="text-[10px] text-[#64748B]">
                70% × {formatRM(summary.recommendedMinFee)}
              </p>
            </div>
            <div className="rounded-md border border-[#76ABAE]/55 bg-white px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                Allowable Hours
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#303841] tabular-nums">
                {hourBreakdown.totalAllowableHours.toFixed(1)} hrs
              </p>
              <p className="text-[10px] text-[#64748B] font-mono">
                @ RM {executorRate}/hr
              </p>
            </div>
            <div className="rounded-md border border-[#E2DDD5] bg-white px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                90% Section Cap
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#1E293B] tabular-nums">
                {hourBreakdown.plannableSectionCapHours.toFixed(1)} hrs
              </p>
              <p className="text-[10px] text-[#64748B]">26 audit sections</p>
            </div>
            <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB]/60 px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#B45309]">
                10% Clear Review
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#B45309] tabular-nums">
                {hourBreakdown.clearReviewReserveHours.toFixed(1)} hrs
              </p>
              <p className="text-[10px] text-[#64748B]">Review reserve</p>
            </div>
          </div>
        </div>
      </div>

      {/* Reference Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-hidden rounded-lg border border-[#E2DDD5] bg-white">
          <div className="bg-[#303841] px-5 py-3.5 text-white">
            <h3 className="text-sm font-semibold">
              Scale 1 &amp; 2: Gross Revenue &amp; Total Assets (Excl. Intangibles)
            </h3>
          </div>
          <table className="w-full text-xs text-[#1E293B]">
            <thead>
              <tr className="border-b border-[#E2DDD5] bg-[#F8F6F2] text-[#303841]">
                <th className="px-5 py-2.5 text-left font-semibold">Tier Band</th>
                <th className="px-5 py-2.5 text-right font-semibold">Rate / Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DDD5] font-mono tabular-nums">
              <tr><td className="px-5 py-2 font-sans">First RM 100,000</td><td className="px-5 py-2 text-right">1.000% (RM 1,000)</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 100,001 – RM 250,000</td><td className="px-5 py-2 text-right">0.438%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 250,001 – RM 500,000</td><td className="px-5 py-2 text-right">0.313%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 500,001 – RM 1,000,000</td><td className="px-5 py-2 text-right">0.188%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 1,000,001 – RM 2,500,000</td><td className="px-5 py-2 text-right">0.125%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 2,500,001 – RM 5,000,000</td><td className="px-5 py-2 text-right">0.100%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 5,000,001 – RM 10,000,000</td><td className="px-5 py-2 text-right">0.094%</td></tr>
              <tr className="bg-[#FFF5F2]"><td className="px-5 py-2 font-sans font-bold text-[#303841]">Above RM 10,000,000</td><td className="px-5 py-2 text-right font-bold text-[#FF5722]">Negotiable (Min RM 20,000)</td></tr>
            </tbody>
          </table>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#E2DDD5] bg-white">
          <div className="bg-[#303841] px-5 py-3.5 text-white">
            <h3 className="text-sm font-semibold">
              Scale 3: Total Expenses
            </h3>
          </div>
          <table className="w-full text-xs text-[#1E293B]">
            <thead>
              <tr className="border-b border-[#E2DDD5] bg-[#F8F6F2] text-[#303841]">
                <th className="px-5 py-2.5 text-left font-semibold">Tier Band</th>
                <th className="px-5 py-2.5 text-right font-semibold">Rate / Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DDD5] font-mono tabular-nums">
              <tr><td className="px-5 py-2 font-sans">First RM 50,000</td><td className="px-5 py-2 text-right">2.500% (RM 1,250)</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 50,001 – RM 200,000</td><td className="px-5 py-2 text-right">1.250%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 200,001 – RM 1,000,000</td><td className="px-5 py-2 text-right">0.625%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 1,000,001 – RM 2,000,000</td><td className="px-5 py-2 text-right">0.250%</td></tr>
              <tr><td className="px-5 py-2 font-sans">Above RM 2,000,000</td><td className="px-5 py-2 text-right">0.125%</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
