import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  FileSignature,
  FileText,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AuditEngagement, StaffMember } from '../types/audit';
import {
  buildEffectiveIndependenceDeclarations,
  downloadIndependenceDeclarationDocx,
  downloadIndependenceDeclarationPdf,
  formatLongMalaysiaDate,
  getDeclarationDateString,
  getEngagementPositionTitle,
  getSignatureDisplayDate,
  INDEPENDENCE_FIRM_ADDRESS,
  INDEPENDENCE_THREAT_BULLETS,
} from '../utils/independenceExporter';
import { getEngagementJobReference } from '../utils/rpg7';

interface IndependenceDeclarationModalProps {
  engagement: AuditEngagement;
  roster: StaffMember[];
  currentUser: StaffMember;
  targetUserId?: string;
  onConfirmESign: (engagementId: string, signerUserId: string) => void;
  onClose: () => void;
}

export const IndependenceDeclarationModal: React.FC<IndependenceDeclarationModalProps> = ({
  engagement,
  roster,
  currentUser,
  targetUserId,
  onConfirmESign,
  onClose,
}) => {
  const [checked, setChecked] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [isDownloadingDocx, setIsDownloadingDocx] = useState(false);

  // Strictly Audit department only; never applicable to Accounts or Finance
  if (engagement.department !== 'AUDIT') {
    return null;
  }

  const declarations = buildEffectiveIndependenceDeclarations(engagement, roster);
  const signedCount = declarations.filter((d) => d.status === 'CONFIRMED').length;
  const totalCount = declarations.length;
  const allSigned = totalCount > 0 && signedCount === totalCount;

  const actingSignerId = targetUserId || currentUser.id;
  const myPendingEntry = declarations.find(
    (d) => d.user_id === actingSignerId && d.status === 'PENDING'
  );
  const myConfirmedEntry = declarations.find(
    (d) => d.user_id === actingSignerId && d.status === 'CONFIRMED'
  );

  const clientName = engagement.client_info.client_name || 'CLIENT COMPANY SDN. BHD.';
  const clientNameUpper = clientName.toUpperCase();
  const fyeLong = formatLongMalaysiaDate(engagement.client_info.fye_date);
  const declarationDate = getDeclarationDateString(engagement);

  const handleDownloadPdf = () => {
    const filename = downloadIndependenceDeclarationPdf(engagement, roster);
    setDownloadNotice(`Saved ${filename}`);
    setTimeout(() => setDownloadNotice(null), 4000);
  };

  const handleDownloadDocx = async () => {
    setIsDownloadingDocx(true);
    try {
      const filename = await downloadIndependenceDeclarationDocx(engagement, roster);
      setDownloadNotice(`Saved ${filename}`);
      setTimeout(() => setDownloadNotice(null), 4000);
    } finally {
      setIsDownloadingDocx(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[93vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#303841]/25 bg-white shadow-2xl">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE8DD] bg-[#303841] px-6 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <FileSignature className="h-4 w-4 text-[#76ABAE] shrink-0" />
            <div>
              <h2 className="text-sm font-semibold">
                Letter of Independence Declaration &amp; E-Signature
              </h2>
              <p className="text-[11px] text-[#EFE8DD]/80">
                Ing Wang &amp; Co. (Firm No. AF-1499) · Chartered Accountants (M) · {getEngagementJobReference(engagement)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded px-2.5 py-1 font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                allSigned
                  ? 'bg-[#76ABAE] text-[#303841]'
                  : 'bg-[#FF5722]/25 text-white border border-[#FF5722]/50'
              }`}
            >
              {signedCount} / {totalCount} Team Members Signed
            </span>

            {downloadNotice && (
              <span className="inline-flex items-center gap-1 rounded bg-[#76ABAE]/20 px-2 py-1 text-[11px] text-[#EFE8DD]">
                <Check className="h-3 w-3 text-[#76ABAE]" />
                Saved
              </span>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded bg-[#76ABAE] px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>

            <button
              type="button"
              disabled={isDownloadingDocx}
              onClick={handleDownloadDocx}
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              {isDownloadingDocx ? 'Generating...' : 'Download .docx'}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded p-1.5 text-[#EFE8DD]/75 hover:bg-white/15 hover:text-white"
              aria-label="Close independence modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Interactive E-Signature Confirmation Bar (Hidden on Print) */}
        <div className="no-print border-b border-[#EFE8DD] bg-[#EFE8DD]/45 px-6 py-4 space-y-3">
          {myPendingEntry ? (
            <div className="rounded-md border border-[#FF5722]/45 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="font-bold text-[#303841]">
                  Action Required — Electronic Confirmation for {myPendingEntry.user_name} (
                  {myPendingEntry.position_title ||
                    getEngagementPositionTitle(myPendingEntry.team_role)}
                  )
                </p>
                <span className="font-mono text-[11px] font-semibold text-[#FF5722]">
                  Pending Confirmation
                </span>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#303841]/30 accent-[#FF5722]"
                />
                <span className="text-xs font-medium text-[#303841]">
                  I confirm my independence in accordance with the declaration above
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[#303841]/65">
                  Clicking Confirm &amp; E-Sign records your digital e-signature dated{' '}
                  <strong className="text-[#303841]">{declarationDate}</strong> above your signature line below.
                </span>
                <button
                  type="button"
                  disabled={!checked}
                  onClick={() => {
                    onConfirmESign(engagement.engagement_id, myPendingEntry.user_id);
                    setChecked(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Confirm &amp; E-Sign
                </button>
              </div>
            </div>
          ) : myConfirmedEntry ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#76ABAE]/50 bg-white px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-[#303841]">
                <CheckCircle2 className="h-4 w-4 text-[#76ABAE]" />
                Confirmed &amp; E-Signed by {myConfirmedEntry.user_name} (
                {myConfirmedEntry.position_title ||
                  getEngagementPositionTitle(myConfirmedEntry.team_role)}
                )
              </span>
              <span className="font-mono text-[11px] text-[#303841]/70 tabular-nums">
                Declaration Date: {getSignatureDisplayDate(engagement, myConfirmedEntry)}
                {myConfirmedEntry.signature_hash ? ` · ${myConfirmedEntry.signature_hash}` : ''}
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs text-[#303841]/75">
              <span>
                Viewing official declaration ({signedCount} / {totalCount} Team Members Signed).
                Assigned team members can e-sign via their Email Outbox confirmation link or while signed in under their profile.
              </span>
            </div>
          )}
        </div>

        {/* Official Printable Letter Document Body */}
        <div className="overflow-y-auto bg-[#EFE8DD]/30 p-6 sm:p-8">
          <article className="mx-auto max-w-[740px] rounded border border-[#303841]/15 bg-white px-8 py-9 sm:px-12 sm:py-11 text-[13px] leading-[1.65] text-[#1e232a] shadow-xs">
            {/* Top-Left Date & Firm Address Block */}
            <div className="space-y-5">
              <p className="font-normal">Date: {declarationDate}</p>

              <div className="leading-[1.45]">
                {INDEPENDENCE_FIRM_ADDRESS.map((line, idx) => (
                  <p key={idx} className={idx === 0 ? 'font-bold' : 'font-normal'}>
                    {line}
                  </p>
                ))}
              </div>
            </div>

            {/* Salutation & Bold Subject Title */}
            <div className="mt-7 space-y-5">
              <p>Dear Sirs / Madam,</p>

              <div className="font-bold leading-[1.45] text-[#111827]">
                <p>{clientNameUpper}</p>
                <p>INDEPENDENCE DECLARATION</p>
              </div>
            </div>

            {/* Opening Body Clause */}
            <p className="mt-6 text-justify">
              In connection with the audit of <strong>{clientName}</strong> for the year ending{' '}
              <strong>{fyeLong}</strong>, We are not aware of any relationships between{' '}
              <strong>{clientName}</strong> and us that, in our professional judgment, may create
              any threat from the beginning of the year to <strong>{fyeLong}</strong>, including:
            </p>

            {/* 5 Verbatim Bulleted Threat Definitions */}
            <ul className="mt-4 list-disc space-y-2.5 pl-6 text-justify">
              {INDEPENDENCE_THREAT_BULLETS.map((clause, idx) => (
                <li key={idx} className="pl-1">
                  {clause}
                </li>
              ))}
            </ul>

            {/* Closing Clause */}
            <p className="mt-5 text-justify">
              We hereby confirm that we will promptly notify Ing Wang &amp; Co. of any occurrence
              of the threats specified above when we become aware.
            </p>

            {/* Multi-Column Declared by : E-Signature Grid */}
            <div className="mt-9">
              <p className="font-normal">Declared by :</p>

              {declarations.length === 0 ? (
                <p className="mt-4 text-xs text-[#303841]/60 italic">
                  No Audit team members are assigned yet. Assign Job PIC(s), Reviewer(s), and Partner to populate the signature block.
                </p>
              ) : (
                <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-9 sm:grid-cols-3">
                  {declarations.map((decl) => {
                    const isSigned = decl.status === 'CONFIRMED';
                    const positionLabel =
                      decl.position_title || getEngagementPositionTitle(decl.team_role);

                    return (
                      <div key={decl.user_id} className="flex flex-col justify-end">
                        {/* Signature space directly above dotted line */}
                        <div className="min-h-[48px] flex flex-col justify-end pb-1">
                          {isSigned ? (
                            <>
                              <p className="font-serif text-[17px] italic leading-tight text-[#303841]">
                                {decl.user_name}
                              </p>
                              <p className="mt-0.5 font-mono text-[10px] text-[#76ABAE] tabular-nums">
                                Date: {getSignatureDisplayDate(engagement, decl)}
                              </p>
                            </>
                          ) : (
                            <span className="no-print text-[10px] font-medium tracking-wide text-[#303841]/40 italic">
                              Pending Confirmation
                            </span>
                          )}
                        </div>

                        {/* Dotted Signature Line */}
                        <p className="font-mono text-xs tracking-widest text-[#303841] select-none">
                          …………………………….
                        </p>

                        {/* Name & Position Lines */}
                        <div className="mt-1.5 space-y-0.5 text-[12px] leading-snug text-[#1e232a]">
                          <p>
                            <span className="font-normal">Name : </span>
                            <span className="font-medium">{decl.user_name}</span>
                          </p>
                          <p>
                            <span className="font-normal">Position : </span>
                            <span>{positionLabel}</span>
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </article>
        </div>
      </div>
    </div>
  );
};
