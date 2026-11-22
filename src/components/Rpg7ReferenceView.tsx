import React, { useState } from 'react';
import { calculateRpg7Summary, formatRM } from '../utils/rpg7';

export const Rpg7ReferenceView: React.FC = () => {
  const [revenue, setRevenue] = useState<number>(6_850_000);
  const [assets, setAssets] = useState<number>(4_320_000);
  const [expenses, setExpenses] = useState<number>(1_940_000);
  const [pyFee, setPyFee] = useState<number>(11_500);

  const summary = calculateRpg7Summary(revenue, assets, expenses, pyFee);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#303841]">
          MIA RPG 7 (Revised) Progressive Fee Calculator
        </h1>
        <p className="mt-1 text-xs text-[#303841]/70">
          Interactive statutory audit fee benchmark simulator across Gross Revenue, Total Assets (excl. intangibles), and Total Operating Expenses.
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
              Total Operating Expenses (RM)
            </label>
            <input
              type="number"
              min={0}
              value={expenses}
              onChange={(e) => setExpenses(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#76ABAE] focus:outline-none"
            />
          </div>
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
        </div>

        <div className="lg:col-span-2 rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
          <div className="border-b border-[#EFE8DD] bg-[#303841] px-6 py-4 text-white">
            <h2 className="text-sm font-semibold">Computed MIA RPG 7 Benchmarks</h2>
            <p className="text-xs text-[#EFE8DD]/75">
              Highest applicable sliding scale benchmark governs the minimum recommended statutory audit fee.
            </p>
          </div>
          <div className="grid grid-cols-1 divide-y divide-[#EFE8DD] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-5">
              <p className="text-xs text-[#303841]/65">Gross Revenue Scale</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#303841] tabular-nums">
                {formatRM(summary.revenue.recommendedFee)}
              </p>
              <p className="mt-1 text-xs text-[#303841]/60">
                {summary.revenue.isNegotiableFloor ? 'Min floor (> RM 10M)' : 'Progressive scale'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#303841]/65">Total Assets Scale</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#303841] tabular-nums">
                {formatRM(summary.assets.recommendedFee)}
              </p>
              <p className="mt-1 text-xs text-[#303841]/60">
                {summary.assets.isNegotiableFloor ? 'Min floor (> RM 10M)' : 'Progressive scale'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#303841]/65">Operating Expenses Scale</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#303841] tabular-nums">
                {formatRM(summary.expenses.recommendedFee)}
              </p>
              <p className="mt-1 text-xs text-[#303841]/60">Progressive OpEx scale</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 border-t border-[#EFE8DD] bg-[#EFE8DD]/40 p-6 sm:grid-cols-3">
            <div>
              <p className="text-xs text-[#303841]/65">Governing Benchmark</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#303841] tabular-nums">
                {formatRM(summary.highestBenchmark.recommendedFee)}
              </p>
              <p className="text-xs text-[#76ABAE] font-semibold">{summary.highestBenchmark.basis}</p>
            </div>
            <div>
              <p className="text-xs text-[#303841]/65">Fee Shortfall vs PY</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#FF5722] tabular-nums">
                {formatRM(summary.shortfallVsPy)}
              </p>
              <p className="text-xs text-[#303841]/65">Below RPG 7 guideline</p>
            </div>
            <div>
              <p className="text-xs text-[#303841]/65">Current Recovery Rate</p>
              <p className="mt-1 font-mono text-lg font-bold text-[#303841] tabular-nums">
                {summary.recoveryPercent.toFixed(1)}%
              </p>
              <p className="text-xs text-[#303841]/65">PY {formatRM(pyFee)} ÷ Benchmark</p>
            </div>
          </div>
        </div>
      </div>

      {/* Reference Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
          <div className="bg-[#303841] px-5 py-3.5 text-white">
            <h3 className="text-sm font-semibold">
              Scale 1 &amp; 2: Gross Revenue &amp; Total Assets (Excl. Intangibles)
            </h3>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#EFE8DD] bg-[#EFE8DD]/45 text-[#303841]">
                <th className="px-5 py-2.5 text-left font-semibold">Tier Band</th>
                <th className="px-5 py-2.5 text-right font-semibold">Rate / Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD] font-mono tabular-nums">
              <tr><td className="px-5 py-2 font-sans">First RM 100,000</td><td className="px-5 py-2 text-right">1.000% (RM 1,000)</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 100,001 – RM 250,000</td><td className="px-5 py-2 text-right">0.438%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 250,001 – RM 500,000</td><td className="px-5 py-2 text-right">0.313%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 500,001 – RM 1,000,000</td><td className="px-5 py-2 text-right">0.188%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 1,000,001 – RM 2,500,000</td><td className="px-5 py-2 text-right">0.125%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 2,500,001 – RM 5,000,000</td><td className="px-5 py-2 text-right">0.100%</td></tr>
              <tr><td className="px-5 py-2 font-sans">RM 5,000,001 – RM 10,000,000</td><td className="px-5 py-2 text-right">0.094%</td></tr>
              <tr className="bg-[#EFE8DD]/45"><td className="px-5 py-2 font-sans font-bold">Above RM 10,000,000</td><td className="px-5 py-2 text-right font-bold text-[#FF5722]">Negotiable (Min RM 20,000)</td></tr>
            </tbody>
          </table>
        </div>

        <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
          <div className="bg-[#303841] px-5 py-3.5 text-white">
            <h3 className="text-sm font-semibold">
              Scale 3: Total Operating Expenses
            </h3>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#EFE8DD] bg-[#EFE8DD]/45 text-[#303841]">
                <th className="px-5 py-2.5 text-left font-semibold">Tier Band</th>
                <th className="px-5 py-2.5 text-right font-semibold">Rate / Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD] font-mono tabular-nums">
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
