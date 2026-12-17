import React, { useState } from 'react';
import { Check, Copy, Download, FileText, Printer, X } from 'lucide-react';
import type { AuditEngagement } from '../types/audit';
import { getEngagementJobReference } from '../utils/rpg7';
import {
  buildProposedAuditFeeLetterData,
  downloadProposedAuditFeeDocx,
  downloadProposedAuditFeePdf,
  ING_WANG_LETTERHEAD,
} from '../utils/docxLetterExporter';

interface FeeIncreaseLetterModalProps {
  engagement: AuditEngagement;
  onClose: () => void;
}

export const FeeIncreaseLetterModal: React.FC<FeeIncreaseLetterModalProps> = ({
  engagement,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);

  if (engagement.department !== 'AUDIT') {
    return null;
  }

  const jobRef = getEngagementJobReference(engagement);
  const data = buildProposedAuditFeeLetterData(engagement, new Date());

  const plainTextLetter = `${ING_WANG_LETTERHEAD.firmName} | ${ING_WANG_LETTERHEAD.firmNo} | ${ING_WANG_LETTERHEAD.qualification}
${ING_WANG_LETTERHEAD.addressLine}
${ING_WANG_LETTERHEAD.contactLine}

Our Ref : ${data.ourRef}
Date: ${data.generationDate}

${data.clientName}
Company No.: ${data.registrationNo}${
    data.companyAddressLines.length > 0 ? `\n${data.companyAddressLines.join('\n')}` : ''
  }

Dear Sirs / Madam,

${data.clientName}
AUDIT FOR THE YEAR ENDED ${data.fyeUpper}

${data.paragraph1}

${data.paragraph2}

${data.paragraph3Prefix}${data.paragraph3Year}${data.paragraph3Suffix}

${data.paragraph4Prefix}${data.paragraph4AuditFee}${
    data.includeMbrsClause ? `${data.paragraph4Mid}${data.paragraph4MbrsFee}` : ''
  }${data.paragraph4Mid2}${data.paragraph4Fye}${data.paragraph4Suffix}${
    data.feeScheduleItems.length > 0
      ? `\n\nSummary of Proposed / Confirmed Fees:\n${data.feeScheduleItems
          .map((item) => `- ${item.label}: ${item.displayText}`)
          .join('\n')}\nTotal Confirmed Fee: ${data.totalConfirmedDisplay}`
      : ''
  }

${data.paragraph5}

${data.paragraph6}

Yours faithfully,                                    Acknowledge receipt


Ing Wang & Co.                                       ……………………………
                                                     Director
                                                     (Please chop and sign)`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(plainTextLetter);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadWord = async () => {
    setDownloadingDocx(true);
    try {
      await downloadProposedAuditFeeDocx(engagement);
    } finally {
      setDownloadingDocx(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-2xl">
        {/* Top Modal Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DD] bg-[#303841] px-6 py-3.5 text-white">
          <div>
            <h2 className="text-sm font-semibold">
              Letter of Proposed Audit Fee — Ing Wang &amp; Co. (Firm No. AF-1499)
            </h2>
            <p className="text-xs text-[#EFE8DD]/75">
              Chartered Accountants (M) · Official Audit Client Letter · {jobRef} · Dated {data.generationDate}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
              disabled={downloadingDocx}
              onClick={handleDownloadWord}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#76ABAE] px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-50 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              {downloadingDocx ? 'Generating...' : 'Download Word (.docx)'}
            </button>
            <button
              type="button"
              onClick={() => downloadProposedAuditFeePdf(engagement)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF (.pdf)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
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

        {/* Printable Document Body — Strictly Uniform #1A1A1A Single-Color Text */}
        <div className="overflow-y-auto bg-[#EFE8DD]/30 p-6 sm:p-8">
          <article className="mx-auto max-w-[740px] rounded border border-[#303841]/15 bg-white px-8 py-9 sm:px-12 sm:py-11 text-[13px] leading-[1.65] text-[#1A1A1A]">
            {/* Official Letterhead */}
            <header className="border-b border-[#1A1A1A] pb-4 text-center text-[#1A1A1A]">
              <p className="text-[14px] font-bold tracking-wide">
                {ING_WANG_LETTERHEAD.firmName} | {ING_WANG_LETTERHEAD.firmNo} |{' '}
                {ING_WANG_LETTERHEAD.qualification}
              </p>
              <p className="mt-1 text-[12px]">{ING_WANG_LETTERHEAD.addressLine}</p>
              <p className="text-[12px] whitespace-pre-wrap">{ING_WANG_LETTERHEAD.contactLine}</p>
            </header>

            {/* Reference & Current Generation Date */}
            <div className="mt-6 space-y-2 text-[#1A1A1A]">
              <p>Our Ref : {data.ourRef}</p>
              <p>Date: {data.generationDate}</p>
            </div>

            {/* Recipient Block */}
            <div className="mt-6 space-y-0.5 text-[#1A1A1A]">
              <p className="font-bold">{data.clientName}</p>
              <p>Company No.: {data.registrationNo}</p>
              {data.companyAddressLines.map((line, idx) => (
                <p key={idx}>{line}</p>
              ))}
            </div>

            {/* Salutation & Subject */}
            <div className="mt-6 space-y-5 text-[#1A1A1A]">
              <p>Dear Sirs / Madam,</p>

              <div className="font-bold leading-[1.45]">
                <p>{data.clientName}</p>
                <p className="underline underline-offset-4">
                  AUDIT FOR THE YEAR ENDED {data.fyeUpper}
                </p>
              </div>
            </div>

            {/* Exact Verbatim Body Paragraphs */}
            <div className="mt-6 space-y-4 text-justify text-[#1A1A1A]">
              <p>{data.paragraph1}</p>
              <p>{data.paragraph2}</p>
              <p>
                {data.paragraph3Prefix}
                <strong>{data.paragraph3Year}</strong>
                {data.paragraph3Suffix}
              </p>
              <p>
                {data.paragraph4Prefix}
                <strong>{data.paragraph4AuditFee}</strong>
                {data.includeMbrsClause && (
                  <>
                    {data.paragraph4Mid}
                    <strong>{data.paragraph4MbrsFee}</strong>
                  </>
                )}
                {data.paragraph4Mid2}
                <strong>{data.paragraph4Fye}</strong>
                {data.paragraph4Suffix}
              </p>
              {data.feeScheduleItems.length > 0 && (
                <div className="my-3 text-left">
                  <p className="mb-1.5 text-[12px] font-bold text-[#1A1A1A]">
                    Summary of Proposed / Confirmed Fees:
                  </p>
                  <table className="w-full border-collapse border border-[#1A1A1A] text-[12px] text-[#1A1A1A]">
                    <thead>
                      <tr className="border-b border-[#1A1A1A]">
                        <th className="px-3 py-1.5 text-left font-bold">Fee Description</th>
                        <th className="px-3 py-1.5 text-right font-bold">Proposed Fee (RM)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.feeScheduleItems.map((item) => (
                        <tr key={item.label} className="border-b border-[#1A1A1A]/40">
                          <td className="px-3 py-1.5">{item.label}</td>
                          <td className="px-3 py-1.5 text-right font-bold tabular-nums">
                            {item.displayText}
                          </td>
                        </tr>
                      ))}
                      <tr className="border-t border-[#1A1A1A] font-bold">
                        <td className="px-3 py-1.5">Total Confirmed Fee</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {data.totalConfirmedDisplay}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
              <p>{data.paragraph5}</p>
              <p>{data.paragraph6}</p>
            </div>

            {/* Two-Column Footer Sign-Off */}
            <div className="mt-10 grid grid-cols-2 gap-8 text-[#1A1A1A]">
              <div>
                <p>Yours faithfully,</p>
                <div className="h-16" />
                <p className="font-bold">Ing Wang &amp; Co.</p>
              </div>
              <div>
                <p>Acknowledge receipt</p>
                <div className="h-16" />
                <p className="tracking-widest select-none">……………………………</p>
                <p className="mt-1">Director</p>
                <p>(Please chop and sign)</p>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
};
