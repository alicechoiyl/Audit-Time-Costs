import React, { useState } from 'react';
import { CheckCircle2, Clock, FileSignature, Printer, ShieldCheck, X } from 'lucide-react';
import type { AuditEngagement, StaffMember } from '../types/audit';
import { formatDateDisplay } from '../utils/rpg7';

interface IndependenceDeclarationModalProps {
  engagement: AuditEngagement;
  currentUser: StaffMember;
  targetUserId?: string;
  onConfirmESign: (engagementId: string, signerUserId: string) => void;
  onClose: () => void;
}

function teamRoleLabel(role: 'JOB_PIC' | 'FIRST_REVIEWER' | 'SECOND_REVIEWER'): string {
  switch (role) {
    case 'JOB_PIC':
      return 'Job PIC / Executor';
    case 'FIRST_REVIEWER':
      return '1st Reviewer';
    case 'SECOND_REVIEWER':
      return '2nd Reviewer';
  }
}

export const IndependenceDeclarationModal: React.FC<IndependenceDeclarationModalProps> = ({
  engagement,
  currentUser,
  targetUserId,
  onConfirmESign,
  onClose,
}) => {
  const [checked, setChecked] = useState(false);

  const declarations = engagement.independence.declarations || [];
  const confirmedCount = declarations.filter((d) => d.status === 'CONFIRMED').length;
  const totalCount = declarations.length;

  const actingSignerId = targetUserId || currentUser.id;
  const myPendingEntry = declarations.find(
    (d) => d.user_id === actingSignerId && d.status === 'PENDING'
  );
  const myConfirmedEntry = declarations.find(
    (d) => d.user_id === actingSignerId && d.status === 'CONFIRMED'
  );

  const allConfirmed = totalCount > 0 && confirmedCount === totalCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/55 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#303841]/20 bg-white shadow-2xl">
        {/* Top Action Bar */}
        <div className="no-print flex items-center justify-between border-b border-[#EFE8DD] bg-[#303841] px-6 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <FileSignature className="h-4 w-4 text-[#76ABAE]" />
            <div>
              <h2 className="text-sm font-semibold">
                Letter of Independence Declaration &amp; E-Signature
              </h2>
              <p className="text-[11px] text-[#EFE8DD]/80">
                {engagement.client_info.client_name || engagement.engagement_id} · FYE{' '}
                {formatDateDisplay(engagement.client_info.fye_date)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                allConfirmed
                  ? 'bg-[#76ABAE]/25 text-[#EFE8DD]'
                  : 'bg-[#FF5722]/25 text-white'
              }`}
            >
              {confirmedCount} / {totalCount} Confirmed
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Declaration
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

        {/* Printable Letter Content */}
        <div className="overflow-y-auto px-8 py-6 text-xs leading-relaxed text-[#303841] space-y-5">
          {/* Formal Letter Header */}
          <div className="border-b border-[#EFE8DD] pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-bold tracking-tight text-[#303841]">MERIDIAN AUDIT PLT</p>
              <p className="text-[11px] text-[#303841]/70">
                Annual Engagement Independence &amp; Conflict of Interest Declaration (MIA By-Laws / ISQM 1)
              </p>
            </div>
            <div className="text-right font-mono text-[11px] text-[#303841]/75 tabular-nums">
              <p>Job Ref: {engagement.engagement_id}</p>
              <p>
                Generated:{' '}
                {engagement.independence.generated_at
                  ? formatDateDisplay(engagement.independence.generated_at)
                  : 'Upon Submission'}
              </p>
            </div>
          </div>

          {/* Declaration Text */}
          <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/35 p-4 space-y-2.5 text-xs text-[#303841]">
            <p className="font-semibold text-[#303841]">
              Client: {engagement.client_info.client_name || 'Untitled Audit Engagement'} (
              {engagement.client_info.registration_no || '—'})
            </p>
            <p>
              In accordance with the Malaysian Institute of Accountants (MIA) By-Laws (On Professional
              Ethics, Conduct and Practice) and International Standard on Quality Management 1 (ISQM 1),
              each assigned engagement team member hereby declares and confirms that:
            </p>
            <ul className="list-disc pl-5 space-y-1 text-[11px] text-[#303841]/85">
              <li>
                Neither I nor any member of my immediate family holds any direct or material indirect
                financial interest, loan, or guarantee in the client or its related entities.
              </li>
              <li>
                I have no close personal, employment, or business relationships with any director,
                officer, or key management personnel of the client that impair objectivity.
              </li>
              <li>
                No significant non-audit service or contingent fee threat compromises our professional
                independence for the financial year ended{' '}
                {formatDateDisplay(engagement.client_info.fye_date)}.
              </li>
            </ul>
          </div>

          {/* Interactive E-Sign Action Box for Target / Current User */}
          {myPendingEntry && (
            <div className="no-print rounded-md border border-[#FF5722]/40 bg-[#FF5722]/5 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#303841]">
                  Pending Your Digital Signature — {myPendingEntry.user_name} (
                  {teamRoleLabel(myPendingEntry.team_role)})
                </p>
                <span className="font-mono text-[11px] font-semibold text-[#FF5722]">
                  Signature Required
                </span>
              </div>
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#FF5722]"
                />
                <span className="text-xs text-[#303841]">
                  I, <strong>{myPendingEntry.user_name}</strong>, confirm that I am independent of{' '}
                  <strong>{engagement.client_info.client_name}</strong> and consent to record my
                  binding electronic signature on this declaration.
                </span>
              </label>
              <div className="flex justify-end">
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
          )}

          {myConfirmedEntry && (
            <div className="rounded-md border border-[#76ABAE]/40 bg-[#76ABAE]/10 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-[#303841]">
                <CheckCircle2 className="h-4 w-4 text-[#76ABAE]" />
                <span>
                  E-Signature Recorded for <strong>{myConfirmedEntry.user_name}</strong>
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#303841]/75 tabular-nums">
                {myConfirmedEntry.signature_hash} · {formatDateDisplay(myConfirmedEntry.confirmed_at || '')}
              </span>
            </div>
          )}

          {/* Team E-Signature Ledger Table */}
          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#303841]">
              Assigned Audit Team Sign-Off Ledger ({confirmedCount} / {totalCount} Confirmed)
            </h3>
            <div className="overflow-hidden rounded-md border border-[#EFE8DD]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#303841] text-white">
                    <th className="px-3 py-2 text-left font-semibold">Team Member</th>
                    <th className="px-3 py-2 text-left font-semibold">Assigned Role</th>
                    <th className="px-3 py-2 text-left font-semibold">Status</th>
                    <th className="px-3 py-2 text-left font-semibold">E-Signature / Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DD]">
                  {declarations.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-[#303841]/60">
                        Letter of Independence will auto-generate upon Engagement Submission.
                      </td>
                    </tr>
                  ) : (
                    declarations.map((decl) => {
                      const isConfirmed = decl.status === 'CONFIRMED';
                      return (
                        <tr key={`${decl.user_id}-${decl.team_role}`} className="even:bg-[#EFE8DD]/25">
                          <td className="px-3 py-2.5">
                            <p className="font-semibold text-[#303841]">{decl.user_name}</p>
                            <p className="text-[11px] text-[#303841]/60">{decl.user_email}</p>
                          </td>
                          <td className="px-3 py-2.5 text-[#303841]">{teamRoleLabel(decl.team_role)}</td>
                          <td className="px-3 py-2.5">
                            {isConfirmed ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#76ABAE]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Confirmed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#FF5722]">
                                <Clock className="h-3.5 w-3.5" />
                                Pending Signature
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums">
                            {isConfirmed ? (
                              <div>
                                <p className="font-semibold italic text-[#303841]">
                                  /s/ {decl.user_name} ({decl.signature_hash})
                                </p>
                                <p className="text-[#303841]/60">
                                  {decl.confirmed_at
                                    ? new Date(decl.confirmed_at).toLocaleString('en-MY')
                                    : ''}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[#303841]/45">Awaiting email confirmation</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
