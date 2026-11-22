import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AiVerificationResult,
  AuditEngagement,
  TimeCostEntry,
} from '../types/audit';
import {
  calculateRpg7Summary,
  formatRM,
  getChargeRateForCapacity,
  getDepartmentLabel,
} from '../utils/rpg7';
import { verifyEngagementDocsWithAi } from '../utils/aiFinancialExtractor';

interface PartnerPricingDeskProps {
  engagement: AuditEngagement;
  timeEntries: TimeCostEntry[];
  canReview: boolean;
  isSelfApprovalBlocked: boolean;
  onUpdateAiVerification: (result: AiVerificationResult) => void;
  onApproveLevel2: (
    decidedCyFee: number,
    decidedMbrsFee: number,
    decidedNyFee: number | null,
    varianceReason: string
  ) => void;
  onReturnLevel2: (returnNote: string) => void;
  onOpenIndependenceModal: () => void;
}

export const PartnerPricingDesk: React.FC<PartnerPricingDeskProps> = ({
  engagement,
  timeEntries,
  canReview,
  isSelfApprovalBlocked,
  onUpdateAiVerification,
  onApproveLevel2,
  onReturnLevel2,
  onOpenIndependenceModal,
}) => {
  const isAudit = engagement.department === 'AUDIT';
  const defaultCy =
    engagement.approvals.decided_cy_audit_fee ??
    (engagement.quotation.quotation_issued && engagement.quotation.quotation_type === 'FIXED'
      ? engagement.quotation.fixed_audit_fee
      : engagement.prior_fees.py_audit_fee || 8000);

  const [cyFeeInput, setCyFeeInput] = useState<number>(defaultCy);
  const [mbrsFeeInput, setMbrsFeeInput] = useState<number>(
    engagement.approvals.decided_mbrs_fee ?? (isAudit ? 1500 : 0)
  );
  const [nyFeeInput, setNyFeeInput] = useState<string>(
    engagement.approvals.decided_ny_audit_fee
      ? String(engagement.approvals.decided_ny_audit_fee)
      : ''
  );
  const [reason, setReason] = useState<string>(engagement.approvals.fee_variance_reason || '');
  const [returnNote, setReturnNote] = useState<string>('');
  const [isVerifyingAi, setIsVerifyingAi] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [previewDocId, setPreviewDocId] = useState<string>(
    engagement.documents[0]?.id || ''
  );

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const engEntries = timeEntries.filter((e) => e.engagement_id === engagement.engagement_id);
  const actualCost = Math.round(engEntries.reduce((s, e) => s + e.cost_rm, 0));
  const actualHours = Math.round(engEntries.reduce((s, e) => s + e.hours, 0) * 10) / 10;
  const plannedCost = Math.round(
    engagement.time_budget.sections.reduce(
      (s, sec) => s + sec.planned_hours * getChargeRateForCapacity(sec.assigned_role),
      0
    )
  );

  const chartData = [
    { name: 'PY Fee', amount: engagement.prior_fees.py_audit_fee, color: '#303841' },
    { name: 'Planned Cost', amount: plannedCost, color: '#76ABAE' },
    { name: 'RPG 7 Min', amount: rpg7.highestBenchmark.recommendedFee, color: '#FF5722' },
    { name: 'Partner CY Fee', amount: cyFeeInput, color: '#303841' },
  ];

  const declarations = engagement.independence.declarations || [];
  const confirmedInd = declarations.filter((d) => d.status === 'CONFIRMED').length;

  const selectedDoc =
    engagement.documents.find((d) => d.id === previewDocId) || engagement.documents[0] || null;

  const handleRunAiVerify = async () => {
    setVerifyError('');
    setIsVerifyingAi(true);
    try {
      const result = await verifyEngagementDocsWithAi({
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
      onUpdateAiVerification(result);
    } catch (err: any) {
      setVerifyError(err?.message || 'Unable to run Gemini verification.');
    } finally {
      setIsVerifyingAi(false);
    }
  };

  const ai = engagement.ai_verification;

  return (
    <section className="rounded-lg border border-[#303841]/25 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#303841] px-6 py-4 text-white">
        <div>
          <h2 className="text-sm font-bold tracking-tight">
            Level 2 Partner Review &amp; Fee Decision Desk
          </h2>
          <p className="text-xs text-[#EFE8DD]/80">
            {getDepartmentLabel(engagement.department)} Department ·{' '}
            {isAudit ? 'Level 1 Verified · Ready for Final Fee Decision' : 'Direct Level 2 Routing (Level 1 Bypassed)'}
          </p>
        </div>
        <button
          type="button"
          disabled={isVerifyingAi || engagement.documents.length === 0}
          onClick={handleRunAiVerify}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#76ABAE] px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45 whitespace-nowrap"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {isVerifyingAi ? 'Verifying Docs...' : 'AI Document Cross-Check'}
        </button>
      </div>

      <div className="p-6 space-y-6">
        {isSelfApprovalBlocked && (
          <div className="flex items-start gap-2.5 rounded-md border border-[#FF5722]/45 bg-[#FF5722]/10 p-3.5 text-xs text-[#303841]">
            <ShieldAlert className="h-4 w-4 text-[#FF5722] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#FF5722]">Self-Approval Prevention Enforced</p>
              <p className="mt-0.5">
                You submitted or created this engagement. Dual-role separation blocks approving your
                own submission at Level 2. Another Partner must review and finalize this fee.
              </p>
            </div>
          </div>
        )}

        {/* AI Document Verification Status Banner */}
        {ai.status !== 'NOT_CHECKED' && (
          <div
            className={`rounded-md border p-4 text-xs space-y-2 ${
              ai.status === 'VALUE_MISMATCH_WARNING'
                ? 'border-[#FF5722]/50 bg-[#FF5722]/10 text-[#303841]'
                : 'border-[#76ABAE]/50 bg-[#76ABAE]/10 text-[#303841]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold">
                {ai.status === 'VALUE_MISMATCH_WARNING' ? (
                  <>
                    <AlertTriangle className="h-4 w-4 text-[#FF5722]" />
                    Value Mismatch Warning (AI Cross-Check Flag)
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-[#76ABAE]" />
                    Document Verified (Matches Supporting PDFs/Spreadsheets)
                  </>
                )}
              </span>
            </div>
            {ai.summary_note && <p className="text-[#303841]/85">{ai.summary_note}</p>}
            {ai.mismatches.length > 0 && (
              <div className="overflow-x-auto pt-1">
                <table className="w-full text-[11px] border border-[#FF5722]/30 bg-white">
                  <thead>
                    <tr className="bg-[#303841] text-white">
                      <th className="px-2.5 py-1 text-left">Field</th>
                      <th className="px-2.5 py-1 text-right">Submitted (RM)</th>
                      <th className="px-2.5 py-1 text-right">AI Extracted (RM)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DD] font-mono tabular-nums">
                    {ai.mismatches.map((m, i) => (
                      <tr key={i}>
                        <td className="px-2.5 py-1 font-sans font-medium">{m.field}</td>
                        <td className="px-2.5 py-1 text-right">{formatRM(m.submitted_value)}</td>
                        <td className="px-2.5 py-1 text-right font-bold text-[#FF5722]">
                          {formatRM(m.extracted_value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {verifyError && (
          <div className="rounded border border-[#FF5722]/40 bg-[#FF5722]/10 px-3 py-2 text-xs text-[#303841]">
            {verifyError}
          </div>
        )}

        {/* Side-by-Side Document Viewer + RPG 7 Chart */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Document Viewer */}
          <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                Side-by-Side Document Viewer ({engagement.documents.length})
              </h3>
              {selectedDoc && (
                <a
                  href={selectedDoc.data_url}
                  download={selectedDoc.file_name}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#303841] hover:text-[#FF5722]"
                >
                  <Download className="h-3 w-3" />
                  Download
                </a>
              )}
            </div>

            {engagement.documents.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded border border-dashed border-[#303841]/25 bg-white py-10 text-center text-xs text-[#303841]/60">
                <FileText className="mb-2 h-6 w-6 text-[#76ABAE]" />
                No documents uploaded on this engagement yet.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {engagement.documents.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setPreviewDocId(doc.id)}
                      className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        selectedDoc?.id === doc.id
                          ? 'bg-[#303841] text-white'
                          : 'bg-white border border-[#303841]/20 text-[#303841]'
                      }`}
                    >
                      {doc.category} · {doc.file_name}
                    </button>
                  ))}
                </div>
                {selectedDoc && (
                  <div className="rounded border border-[#303841]/15 bg-white overflow-hidden h-56 flex items-center justify-center">
                    {selectedDoc.mime_type.includes('image') ? (
                      <img
                        src={selectedDoc.data_url}
                        alt={selectedDoc.file_name}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : selectedDoc.mime_type.includes('pdf') ? (
                      <iframe
                        src={selectedDoc.data_url}
                        title={selectedDoc.file_name}
                        className="h-full w-full"
                      />
                    ) : (
                      <div className="p-4 text-center text-xs text-[#303841]/75">
                        <FileText className="mx-auto mb-1.5 h-6 w-6 text-[#76ABAE]" />
                        <p className="font-semibold">{selectedDoc.file_name}</p>
                        <p className="text-[11px]">Click Download above to open file locally.</p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* RPG 7 Benchmark Chart + Independence + Cost Summary */}
          <div className="space-y-4">
            <div className="rounded-md border border-[#EFE8DD] p-4">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-bold text-[#303841]">
                  Fee vs Cost vs MIA RPG 7 Benchmark (RM)
                </span>
                <span className="font-mono text-[#FF5722] font-bold tabular-nums">
                  RPG 7 Min: {formatRM(rpg7.highestBenchmark.recommendedFee)}
                </span>
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE8DD" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#303841' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#303841' }} />
                    <Tooltip formatter={(v: any) => formatRM(Number(v))} />
                    <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                      {chartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/35 p-3">
                <p className="text-[#303841]/65">Budget vs Actual Time Cost</p>
                <p className="mt-1 font-mono font-bold text-[#303841] tabular-nums">
                  Plan {formatRM(plannedCost)} · Actual {formatRM(actualCost)} ({actualHours.toFixed(1)}h)
                </p>
              </div>
              {isAudit && (
                <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/35 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[#303841]/65">Independence Sign-Off</p>
                    <p className="mt-1 font-mono font-bold text-[#303841] tabular-nums">
                      {confirmedInd} / {declarations.length} Confirmed
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenIndependenceModal}
                    className="rounded border border-[#303841]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#EFE8DD]"
                  >
                    Inspect
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Partner Fee Inputs & Approval Actions */}
        {canReview && !isSelfApprovalBlocked && (
          <div className="rounded-md border border-[#303841]/20 bg-[#EFE8DD]/30 p-5 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
              Partner Final Fee Determination (Mandatory Inputs)
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#303841]">
                  Current Year {isAudit ? 'Audit' : 'Engagement'} Fee (RM) *
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={cyFeeInput}
                  onChange={(e) => setCyFeeInput(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 font-mono text-sm font-bold tabular-nums text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#303841]">
                  MBRS Conversion Fee (RM) *
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={mbrsFeeInput}
                  onChange={(e) => setMbrsFeeInput(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 font-mono text-sm font-bold tabular-nums text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#303841]">
                  Indicative Next Year Fee (RM)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={nyFeeInput}
                  onChange={(e) => setNyFeeInput(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#303841]">
                Partner Fee Justification / Variance Rationale
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Document justification vs RPG 7 benchmark or PY fee..."
                className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-[#303841]/15 pt-4">
              <div className="flex-1 min-w-[240px] flex items-center gap-2">
                <input
                  type="text"
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="Optional reason if returning to Executor..."
                  className="flex-1 rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] focus:border-[#FF5722] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!returnNote.trim()}
                  onClick={() => onReturnLevel2(returnNote.trim())}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] disabled:opacity-45 whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#FF5722]" />
                  Return to Submitter
                </button>
              </div>

              <button
                type="button"
                disabled={cyFeeInput <= 0}
                onClick={() =>
                  onApproveLevel2(
                    cyFeeInput,
                    mbrsFeeInput,
                    nyFeeInput.trim() ? Number(nyFeeInput) : null,
                    reason.trim()
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-45 whitespace-nowrap"
              >
                <CheckCircle2 className="h-4 w-4" />
                Approve Level 2 &amp; Finalize Fee ({formatRM(cyFeeInput + mbrsFeeInput)})
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
