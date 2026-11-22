import React, { useState } from 'react';
import { Check, Copy, Download, Printer, X } from 'lucide-react';
import type { AuditEngagement } from '../types/audit';
import {
  calculateRpg7Summary,
  calculateYoYPercent,
  formatDateDisplay,
  formatPercent,
  formatRM,
} from '../utils/rpg7';
import { downloadProposedAuditFeeDocx } from '../utils/docxLetterExporter';

interface FeeIncreaseLetterModalProps {
  engagement: AuditEngagement;
  onClose: () => void;
}

export const FeeIncreaseLetterModal: React.FC<FeeIncreaseLetterModalProps> = ({
  engagement,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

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

  const decidedCy =
    engagement.approvals.decided_cy_audit_fee ?? engagement.prior_fees.py_audit_fee;
  const decidedMbrs = engagement.approvals.decided_mbrs_fee ?? 0;
  const decidedNy = engagement.approvals.decided_ny_audit_fee;
  const feeDelta = decidedCy - engagement.prior_fees.py_audit_fee;
  const feeDeltaPct =
    engagement.prior_fees.py_audit_fee > 0
      ? (feeDelta / engagement.prior_fees.py_audit_fee) * 100
      : 0;

  const letterDate = engagement.approvals.partner_approved_at
    ? formatDateDisplay(engagement.approvals.partner_approved_at)
    : formatDateDisplay(new Date().toISOString());

  const plainTextLetter = `MERIDIAN AUDIT PLT (Chartered Accountants, Malaysia)
Date: ${letterDate}
Ref: ${engagement.engagement_id}/FEE-REV

The Board of Directors
${engagement.client_info.client_name}
(${engagement.client_info.registration_no})

Dear Directors,

LETTER OF PROPOSED AUDIT FEE — FINANCIAL YEAR ENDED ${formatDateDisplay(
    engagement.client_info.fye_date
  ).toUpperCase()}

- Prior Year Audit Fee: ${engagement.prior_fees.newly_incorporated ? 'N/A (Newly Incorporated)' : formatRM(engagement.prior_fees.py_audit_fee)}
- Proposed Current Year Audit Fee: ${formatRM(decidedCy)}
- MBRS Conversion Fee: ${formatRM(decidedMbrs)}
- Total Current Year Statutory Fee: ${formatRM(decidedCy + decidedMbrs)}
${decidedNy ? `- Indicative Next Year Audit Fee: ${formatRM(decidedNy)}\n` : ''}${
    engagement.approvals.fee_variance_reason
      ? `\nBasis of Revision:\n${engagement.approvals.fee_variance_reason}\n`
      : ''
  }
Yours faithfully,
${engagement.approvals.partner_approver_name || engagement.team_assignment.partner_name || 'Managing Partner'}
Meridian Audit PLT`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainTextLetter);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-2xl">
        {/* Top Modal Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DD] bg-[#303841] px-6 py-3.5 text-white">
          <div>
            <h2 className="text-sm font-semibold">Letter of Proposed Audit Fee</h2>
            <p className="text-xs text-[#EFE8DD]/75">
              MIA RPG 7 Client Proposal · {engagement.engagement_id}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#76ABAE]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy Text'}
            </button>
            <button
              type="button"
              onClick={() => downloadProposedAuditFeeDocx(engagement)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#76ABAE] px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download .docx
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#EFE8DD]/75 hover:bg-white/15 hover:text-white"
              aria-label="Close letter preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="overflow-y-auto px-10 py-8 text-sm leading-relaxed text-[#303841]">
          <div className="flex items-start justify-between border-b border-[#EFE8DD] pb-5">
            <div>
              <p className="text-base font-bold tracking-tight text-[#303841]">
                MERIDIAN AUDIT PLT
              </p>
              <p className="text-xs text-[#303841]/70">
                Chartered Accountants (AF 002194) · Kuala Lumpur, Malaysia
              </p>
            </div>
            <div className="text-right font-mono text-xs text-[#303841]/75 tabular-nums">
              <p>Date: {letterDate}</p>
              <p>Ref: {engagement.engagement_id}/FEE-REV</p>
            </div>
          </div>

          <div className="mt-6 space-y-1 text-sm">
            <p className="font-semibold">The Board of Directors</p>
            <p className="font-semibold">{engagement.client_info.client_name}</p>
            <p className="text-xs text-[#303841]/65">
              Registration No: {engagement.client_info.registration_no || '—'}
            </p>
          </div>

          <p className="mt-5 font-semibold underline underline-offset-4">
            LETTER OF PROPOSED AUDIT FEE FOR THE FINANCIAL YEAR ENDED{' '}
            {formatDateDisplay(engagement.client_info.fye_date).toUpperCase()}
          </p>

          <table className="mt-4 w-full border-collapse border border-[#EFE8DD] text-xs">
            <thead>
              <tr className="bg-[#303841] text-white">
                <th className="px-3 py-2 text-left font-semibold">Financial Indicator</th>
                <th className="px-3 py-2 text-right font-semibold">Prior Year (RM)</th>
                <th className="px-3 py-2 text-right font-semibold">Current Year (RM)</th>
                <th className="px-3 py-2 text-right font-semibold">YoY Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD] font-mono tabular-nums">
              <tr>
                <td className="px-3 py-2 font-sans">Gross Revenue</td>
                <td className="px-3 py-2 text-right">{formatRM(engagement.financials.py_revenue)}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatRM(engagement.financials.cy_revenue)}</td>
                <td className="px-3 py-2 text-right">{formatPercent(revYoY)}</td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-sans">Total Assets (Excl. Intangibles)</td>
                <td className="px-3 py-2 text-right">{formatRM(engagement.financials.py_assets)}</td>
                <td className="px-3 py-2 text-right font-semibold">{formatRM(engagement.financials.cy_assets)}</td>
                <td className="px-3 py-2 text-right">{formatPercent(assetsYoY)}</td>
              </tr>
            </tbody>
          </table>

          <p className="mt-4 text-xs">
            MIA RPG 7 (Revised) governing minimum benchmark ({rpg7.highestBenchmark.basis}):{' '}
            <strong className="font-mono">{formatRM(rpg7.highestBenchmark.recommendedFee)}</strong>.
          </p>

          <div className="mt-4 rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/40 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-[#303841]/65">Current Year Audit Fee</p>
                <p className="mt-0.5 font-mono text-base font-bold text-[#303841] tabular-nums">
                  {formatRM(decidedCy)}
                </p>
                <p className="font-mono text-[11px] text-[#303841]/65 tabular-nums">
                  {feeDelta >= 0 ? '+' : ''}
                  {formatRM(feeDelta)} ({formatPercent(feeDeltaPct)})
                </p>
              </div>
              <div>
                <p className="text-xs text-[#303841]/65">MBRS Conversion Fee</p>
                <p className="mt-0.5 font-mono text-base font-bold text-[#76ABAE] tabular-nums">
                  {formatRM(decidedMbrs)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#303841]/65">Total CY Fee (Audit + MBRS)</p>
                <p className="mt-0.5 font-mono text-base font-bold text-[#FF5722] tabular-nums">
                  {formatRM(decidedCy + decidedMbrs)}
                </p>
              </div>
            </div>
            {engagement.approvals.fee_variance_reason && (
              <p className="mt-3 border-t border-[#EFE8DD] pt-2 text-xs text-[#303841]/80">
                <strong>Partner Basis:</strong> {engagement.approvals.fee_variance_reason}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
