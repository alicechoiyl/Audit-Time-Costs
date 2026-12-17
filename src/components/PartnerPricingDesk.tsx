import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calculator,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Unlock,
  X,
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
  OptionalFeeStatus,
  PartnerFeeDecisionPayload,
  PartnerFeeSourceTag,
  TimeCostEntry,
} from '../types/audit';
import {
  calculateRpg7Summary,
  formatDateTimeDisplay,
  formatRM,
  getChargeRateForCapacity,
  getConfirmedFeeBreakdown,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getOtherFeeDisplayLabel,
  getPriorFeesRowBreakdown,
  getQuotationRowBreakdown,
  getRpg7BasisRank,
  getSelectedTargetFeeCategories,
  getTargetFeeCategoriesLabel,
  getTuConfirmedFeesRowBreakdown,
  isAccountsDoneByTu,
} from '../utils/rpg7';
import { verifyEngagementDocsWithAi } from '../utils/aiFinancialExtractor';
import { buildEffectiveIndependenceDeclarations } from '../utils/independenceExporter';
import { getStoredDepartmentRoster } from '../data/roster';
import {
  getEngagementFileBlob,
  hydrateDocumentsWithDataUrls,
  triggerDocumentDownload,
} from '../utils/documentStorage';
import { downloadAllEngagementDocsAsZip } from '../utils/zipExporter';

interface PartnerPricingDeskProps {
  engagement: AuditEngagement;
  timeEntries: TimeCostEntry[];
  canReview: boolean;
  canAmendConfirmedFee: boolean;
  isSelfApprovalBlocked: boolean;
  onUpdateAiVerification: (result: AiVerificationResult) => void;
  onApproveLevel2: (payload: PartnerFeeDecisionPayload) => void;
  onReviseConfirmedFee: (payload: PartnerFeeDecisionPayload, revisionReason: string) => void;
  onReturnLevel2: (returnNote: string) => void;
  onOpenIndependenceModal: () => void;
}

export const PartnerPricingDesk: React.FC<PartnerPricingDeskProps> = ({
  engagement,
  timeEntries,
  canReview,
  canAmendConfirmedFee,
  isSelfApprovalBlocked,
  onUpdateAiVerification,
  onApproveLevel2,
  onReviseConfirmedFee,
  onReturnLevel2,
  onOpenIndependenceModal,
}) => {
  const isAudit = engagement.department === 'AUDIT';
  const selectedFeeTypes = getSelectedTargetFeeCategories(engagement);
  const firmEntity = getDepartmentFirmEntity(engagement.department);

  const showAuditInput =
    selectedFeeTypes.includes('AUDIT_FEE') || selectedFeeTypes.length === 0;
  const showAccountancyInput = selectedFeeTypes.includes('ACCOUNTANCY_FEE');
  const showCompilationInput = selectedFeeTypes.includes('COMPILATION_FEE');
  const showMbrsInput = selectedFeeTypes.includes('MBRS_CONVERSION_FEE');
  const showTaxInput = selectedFeeTypes.includes('TAX_FEE');
  const showMitrsInput = selectedFeeTypes.includes('MITRS_SUBMISSION_FEE');
  const showOtherInput = selectedFeeTypes.includes('OTHER_FEE');
  const otherFeeLabel = getOtherFeeDisplayLabel(engagement.client_info.other_fee_description);

  const isAlreadyApproved = engagement.status === 'APPROVED_COMPLETED';

  type PartnerFeeKey =
    | 'audit'
    | 'accountancy'
    | 'compilation'
    | 'mbrs'
    | 'tax'
    | 'mitrs'
    | 'other';
  type PartnerFeeMode = 'FIXED' | 'SUGGESTED' | 'RANGE' | 'TO_BE_DECIDED';
  type SuggestedFeeSource = 'PART_B' | 'PART_C' | 'PART_D';

  interface PartnerFeeInputState {
    mode: PartnerFeeMode;
    fixedValue: string;
    rangeMin: string;
    rangeMax: string;
    suggestedSource: SuggestedFeeSource | null;
    suggestedIsRange: boolean;
  }

  const createEmptyFeeInputs = (): Record<PartnerFeeKey, PartnerFeeInputState> => ({
    audit: {
      mode: 'FIXED',
      fixedValue: '',
      rangeMin: '',
      rangeMax: '',
      suggestedSource: null,
      suggestedIsRange: false,
    },
    accountancy: {
      mode: 'FIXED',
      fixedValue: '',
      rangeMin: '',
      rangeMax: '',
      suggestedSource: null,
      suggestedIsRange: false,
    },
    compilation: {
      mode: 'FIXED',
      fixedValue: '',
      rangeMin: '',
      rangeMax: '',
      suggestedSource: null,
      suggestedIsRange: false,
    },
    mbrs: {
      mode: 'FIXED',
      fixedValue: '',
      rangeMin: '',
      rangeMax: '',
      suggestedSource: null,
      suggestedIsRange: false,
    },
    tax: {
      mode: 'FIXED',
      fixedValue: '',
      rangeMin: '',
      rangeMax: '',
      suggestedSource: null,
      suggestedIsRange: false,
    },
    mitrs: {
      mode: 'FIXED',
      fixedValue: '',
      rangeMin: '',
      rangeMax: '',
      suggestedSource: null,
      suggestedIsRange: false,
    },
    other: {
      mode: 'FIXED',
      fixedValue: '',
      rangeMin: '',
      rangeMax: '',
      suggestedSource: null,
      suggestedIsRange: false,
    },
  });

  const [feeInputs, setFeeInputs] =
    useState<Record<PartnerFeeKey, PartnerFeeInputState>>(createEmptyFeeInputs);
  const [feeValidationError, setFeeValidationError] = useState<string>('');
  const [reason, setReason] = useState<string>(engagement.approvals.fee_variance_reason || '');
  const [returnNote, setReturnNote] = useState<string>('');
  const [isRevisingApprovedFee, setIsRevisingApprovedFee] = useState<boolean>(false);
  const [revisionReason, setRevisionReason] = useState<string>('');

  useEffect(() => {
    setFeeInputs(createEmptyFeeInputs());
    setFeeValidationError('');
    setReason(engagement.approvals.fee_variance_reason || '');
    setReturnNote('');
    setIsRevisingApprovedFee(false);
    setRevisionReason('');
  }, [engagement.engagement_id, engagement.status]);

  const updateFeeInput = (key: PartnerFeeKey, patch: Partial<PartnerFeeInputState>) => {
    setFeeInputs((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  };

  const parseFeeState = (state: PartnerFeeInputState) => {
    const fixedNum = state.fixedValue.trim() ? Math.max(0, Number(state.fixedValue) || 0) : 0;
    const minNum = state.rangeMin.trim() ? Math.max(0, Number(state.rangeMin) || 0) : 0;
    const maxNum = state.rangeMax.trim() ? Math.max(0, Number(state.rangeMax) || 0) : 0;

    const isFixedValid =
      (state.mode === 'FIXED' && state.fixedValue.trim() !== '' && fixedNum > 0) ||
      (state.mode === 'SUGGESTED' &&
        state.suggestedSource !== null &&
        !state.suggestedIsRange &&
        fixedNum > 0);

    const isRangeValid =
      (state.mode === 'RANGE' &&
        state.rangeMin.trim() !== '' &&
        state.rangeMax.trim() !== '' &&
        minNum > 0 &&
        maxNum >= minNum) ||
      (state.mode === 'SUGGESTED' &&
        state.suggestedSource !== null &&
        state.suggestedIsRange &&
        minNum > 0 &&
        maxNum >= minNum);

    const isRangeInverted =
      state.mode === 'RANGE' &&
      state.rangeMin.trim() !== '' &&
      state.rangeMax.trim() !== '' &&
      minNum > 0 &&
      maxNum > 0 &&
      maxNum < minNum;

    const isDeferred = state.mode === 'TO_BE_DECIDED';
    const isValid = isFixedValid || isRangeValid || isDeferred;
    const chartPreviewNum = isFixedValid
      ? fixedNum
      : isRangeValid
      ? Math.round((minNum + maxNum) / 2)
      : 0;
    return {
      fixedNum,
      minNum,
      maxNum,
      isFixedValid,
      isRangeValid,
      isRangeInverted,
      isDeferred,
      isValid,
      chartPreviewNum,
    };
  };

  const parsedAudit = parseFeeState(feeInputs.audit);
  const parsedAccountancy = parseFeeState(feeInputs.accountancy);
  const parsedCompilation = parseFeeState(feeInputs.compilation);
  const parsedMbrs = parseFeeState(feeInputs.mbrs);
  const parsedTax = parseFeeState(feeInputs.tax);
  const parsedMitrs = parseFeeState(feeInputs.mitrs);
  const parsedOther = parseFeeState(feeInputs.other);

  const confirmedAuditNumeric = showAuditInput && parsedAudit.isFixedValid ? parsedAudit.fixedNum : 0;
  const confirmedAccountancyNumeric =
    showAccountancyInput && parsedAccountancy.isFixedValid ? parsedAccountancy.fixedNum : 0;
  const confirmedCompilationNumeric =
    showCompilationInput && parsedCompilation.isFixedValid ? parsedCompilation.fixedNum : 0;
  const confirmedMbrsNumeric = showMbrsInput && parsedMbrs.isFixedValid ? parsedMbrs.fixedNum : 0;
  const confirmedTaxNumeric = showTaxInput && parsedTax.isFixedValid ? parsedTax.fixedNum : 0;
  const confirmedMitrsNumeric = showMitrsInput && parsedMitrs.isFixedValid ? parsedMitrs.fixedNum : 0;
  const confirmedOtherNumeric = showOtherInput && parsedOther.isFixedValid ? parsedOther.fixedNum : 0;
  const totalConfirmedPreview =
    confirmedAuditNumeric +
    confirmedAccountancyNumeric +
    confirmedCompilationNumeric +
    confirmedMbrsNumeric +
    confirmedTaxNumeric +
    confirmedMitrsNumeric +
    confirmedOtherNumeric;
  const [isVerifyingAi, setIsVerifyingAi] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [previewDocId, setPreviewDocId] = useState<string>(
    engagement.documents[0]?.id || ''
  );
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [isZippingDocs, setIsZippingDocs] = useState(false);
  const [isRefHovered, setIsRefHovered] = useState(false);
  const [isRefPinned, setIsRefPinned] = useState(false);
  const refContainerRef = useRef<HTMLDivElement | null>(null);

  const showRefPopover = isRefHovered || isRefPinned;

  useEffect(() => {
    setIsRefHovered(false);
    setIsRefPinned(false);
  }, [engagement.engagement_id]);

  useEffect(() => {
    if (!isRefPinned) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (refContainerRef.current && !refContainerRef.current.contains(event.target as Node)) {
        setIsRefPinned(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsRefPinned(false);
        setIsRefHovered(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isRefPinned]);

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );
  const revRank = getRpg7BasisRank(rpg7, 'Gross Revenue');
  const assetsRank = getRpg7BasisRank(rpg7, 'Total Assets (Excl. Intangibles)');
  const opexRank = getRpg7BasisRank(rpg7, 'Total Expenses');

  const engEntries = timeEntries.filter((e) => e.engagement_id === engagement.engagement_id);
  const actualCost = Math.round(engEntries.reduce((s, e) => s + e.cost_rm, 0));
  const actualHours = Math.round(engEntries.reduce((s, e) => s + e.hours, 0) * 10) / 10;
  const plannedCost = Math.round(
    engagement.time_budget.sections.reduce(
      (s, sec) => s + sec.planned_hours * getChargeRateForCapacity(sec.assigned_role),
      0
    )
  );

  const approvedAuditChartAmount =
    engagement.approvals.decided_cy_audit_status === 'RANGE'
      ? Math.round(
          ((engagement.approvals.decided_cy_audit_range_min ?? 0) +
            (engagement.approvals.decided_cy_audit_range_max ?? 0)) /
            2
        )
      : engagement.approvals.decided_cy_audit_fee ?? 0;

  const approvedAccountancyChartAmount =
    engagement.approvals.decided_cy_accountancy_status === 'RANGE'
      ? Math.round(
          ((engagement.approvals.decided_cy_accountancy_range_min ?? 0) +
            (engagement.approvals.decided_cy_accountancy_range_max ?? 0)) /
            2
        )
      : engagement.approvals.decided_cy_accountancy_fee ?? 0;

  const approvedCompilationChartAmount =
    engagement.approvals.decided_cy_compilation_status === 'RANGE'
      ? Math.round(
          ((engagement.approvals.decided_cy_compilation_range_min ?? 0) +
            (engagement.approvals.decided_cy_compilation_range_max ?? 0)) /
            2
        )
      : engagement.approvals.decided_cy_compilation_fee ?? 0;

  const approvedPrimaryFallback =
    approvedAuditChartAmount + approvedAccountancyChartAmount + approvedCompilationChartAmount;

  const chartPartnerAmount =
    isAlreadyApproved && !isRevisingApprovedFee
      ? approvedPrimaryFallback || getConfirmedFeeBreakdown(engagement).totalConfirmed
      : showAuditInput || showAccountancyInput || showCompilationInput
      ? (showAuditInput ? parsedAudit.chartPreviewNum : 0) +
        (showAccountancyInput ? parsedAccountancy.chartPreviewNum : 0) +
        (showCompilationInput ? parsedCompilation.chartPreviewNum : 0)
      : totalConfirmedPreview;

  const chartData = [
    { name: 'PY Fee', amount: engagement.prior_fees.py_audit_fee, color: '#303841' },
    ...(isAudit ? [{ name: 'Planned Cost', amount: plannedCost, color: '#76ABAE' }] : []),
    { name: 'RPG 7 Min', amount: rpg7.highestBenchmark.recommendedFee, color: '#FF5722' },
    { name: 'Partner CY Fee', amount: chartPartnerAmount, color: '#303841' },
  ];

  const declarations = buildEffectiveIndependenceDeclarations(
    engagement,
    getStoredDepartmentRoster()
  );
  const confirmedInd = declarations.filter((d) => d.status === 'CONFIRMED').length;

  const selectedDoc =
    engagement.documents.find((d) => d.id === previewDocId) || engagement.documents[0] || null;

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setPreviewObjectUrl(null);

    if (!selectedDoc) return;

    getEngagementFileBlob(selectedDoc, engagement.engagement_id)
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewObjectUrl(createdUrl);
      })
      .catch(() => {
        // Fallback handled gracefully in viewer
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [selectedDoc, engagement.engagement_id]);

  const handleRunAiVerify = async () => {
    setVerifyError('');
    setIsVerifyingAi(true);
    try {
      const hydratedDocs = await hydrateDocumentsWithDataUrls(
        engagement.engagement_id,
        engagement.documents
      );
      const result = await verifyEngagementDocsWithAi({
        documents: hydratedDocs,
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
    <section className="rounded-lg border border-[#303841]/25 bg-white overflow-visible">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-lg bg-[#303841] px-6 py-4 text-white">
        <div>
          <h2 className="text-sm font-bold tracking-tight">
            Level 2 Partner Review &amp; Fee Decision Desk — {firmEntity.displayWithReg}
          </h2>
          <p className="text-xs text-[#EFE8DD]/80">
            {getDepartmentLabel(engagement.department)} Department ·{' '}
            {isAudit
              ? 'Chartered Accountants (M) · Level 1 Verified · Ready for Final Fee Decision'
              : 'TJW Group Direct Level 2 Routing (Level 1 Bypassed)'}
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                Side-by-Side Document Viewer ({engagement.documents.length})
              </h3>
              <div className="flex items-center gap-2">
                {engagement.documents.length > 0 && (
                  <button
                    type="button"
                    disabled={isZippingDocs}
                    onClick={async () => {
                      setIsZippingDocs(true);
                      try {
                        await downloadAllEngagementDocsAsZip(engagement);
                      } finally {
                        setIsZippingDocs(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded border border-[#303841]/25 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#303841] hover:bg-[#EFE8DD]"
                  >
                    <Archive className="h-3 w-3 text-[#76ABAE]" />
                    {isZippingDocs ? 'Zipping...' : 'Download All (.zip)'}
                  </button>
                )}
                {selectedDoc && (
                  <button
                    type="button"
                    onClick={() => void triggerDocumentDownload(selectedDoc, engagement.engagement_id)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#303841] hover:text-[#FF5722]"
                  >
                    <Download className="h-3 w-3" />
                    Download
                  </button>
                )}
              </div>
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
                    {selectedDoc.mime_type.includes('image') && (previewObjectUrl || selectedDoc.data_url) ? (
                      <img
                        src={previewObjectUrl || selectedDoc.data_url}
                        alt={selectedDoc.file_name}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : selectedDoc.mime_type.includes('pdf') && (previewObjectUrl || selectedDoc.data_url) ? (
                      <iframe
                        src={previewObjectUrl || selectedDoc.data_url}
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
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#303841]">
                  Fee vs Cost vs MIA RPG 7 Benchmark (RM)
                </span>
                <span className="inline-flex flex-wrap items-center gap-1.5 font-mono text-[#FF5722] font-bold tabular-nums">
                  <span>
                    RPG 7 Min: {formatRM(rpg7.recommendedMinFee)} ({rpg7.activeBasisLabel})
                  </span>
                  {rpg7.isMinFloorApplied && (
                    <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-sans text-[9px] font-semibold uppercase tracking-wide text-[#B45309]">
                      Min RM 800 Floor
                    </span>
                  )}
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

            {isAudit && (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/35 p-3">
                  <p className="text-[#303841]/65">Budget vs Actual Time Cost</p>
                  <p className="mt-1 font-mono font-bold text-[#303841] tabular-nums">
                    Plan {formatRM(plannedCost)} · Actual {formatRM(actualCost)} ({actualHours.toFixed(1)}h)
                  </p>
                </div>
                <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/35 p-3 flex items-center justify-between">
                  <div>
                    <p className="text-[#303841]/65">Independence Declaration</p>
                    <p className="mt-1 font-mono font-bold text-[#303841] tabular-nums">
                      {confirmedInd} / {declarations.length} Team Members Signed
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
              </div>
            )}
          </div>
        </div>

        {/* Partner Fee Inputs & Approval Actions (or Locked Read-Only Record after Approval) */}
        {((canReview && !isSelfApprovalBlocked) || isAlreadyApproved) && (() => {
          const otherFeeBreakdownOpts = {
            includeOther: showOtherInput,
            otherFeeDescription: engagement.client_info.other_fee_description,
          };
          const priorFeeRows = getPriorFeesRowBreakdown(
            engagement.prior_fees,
            otherFeeBreakdownOpts
          );
          const quotationRows = getQuotationRowBreakdown(
            engagement.quotation,
            otherFeeBreakdownOpts
          );
          const quotationStatusText = !engagement.quotation.quotation_issued
            ? 'Not Issued'
            : 'Issued';
          const tuAccountsDoneByDept = isAccountsDoneByTu(engagement.tu_confirmed_fees);
          const tuFeeRows = getTuConfirmedFeesRowBreakdown(
            engagement.tu_confirmed_fees,
            otherFeeBreakdownOpts
          );

          interface SuggestedFeeOption {
            source: SuggestedFeeSource;
            shortSource: string;
            label: string;
            isRange: boolean;
            fixedAmount?: number;
            rangeMin?: number;
            rangeMax?: number;
          }

          const getSuggestedOptionsForFee = (feeKey: PartnerFeeKey): SuggestedFeeOption[] => {
            const options: SuggestedFeeOption[] = [];

            // Part B (Last Year)
            if (!engagement.prior_fees.newly_incorporated) {
              const priorRow = priorFeeRows.find((r) => r.key === feeKey);
              if (priorRow && !priorRow.isNa && priorRow.amount > 0) {
                options.push({
                  source: 'PART_B',
                  shortSource: 'PY',
                  label: `PY: ${formatRM(priorRow.amount)}`,
                  isRange: false,
                  fixedAmount: priorRow.amount,
                });
              }
            }

            // Part C (Current Year Quotation)
            if (engagement.quotation.quotation_issued) {
              const quoteRow = quotationRows.find((r) => r.key === feeKey);
              if (quoteRow) {
                if (quoteRow.isRange && (quoteRow.rangeMin > 0 || quoteRow.rangeMax > 0)) {
                  const minVal = quoteRow.rangeMin;
                  const maxVal = Math.max(minVal, quoteRow.rangeMax);
                  options.push({
                    source: 'PART_C',
                    shortSource: 'Quote',
                    label: `Quote: ${formatRM(minVal)} ~ ${formatRM(maxVal)}`,
                    isRange: true,
                    rangeMin: minVal,
                    rangeMax: maxVal,
                  });
                } else if (!quoteRow.isRange && quoteRow.fixedAmount > 0) {
                  options.push({
                    source: 'PART_C',
                    shortSource: 'Quote',
                    label: `Quote: ${formatRM(quoteRow.fixedAmount)}`,
                    isRange: false,
                    fixedAmount: quoteRow.fixedAmount,
                  });
                }
              }
            }

            // Part D (TU Confirmed — All Departments)
            if (tuAccountsDoneByDept) {
              const tuRow = tuFeeRows.find((r) => r.key === feeKey);
              if (tuRow && !tuRow.isNa && tuRow.amount > 0) {
                options.push({
                  source: 'PART_D',
                  shortSource: 'TU',
                  label: `TU: ${formatRM(tuRow.amount)}`,
                  isRange: false,
                  fixedAmount: tuRow.amount,
                });
              }
            }

            return options;
          };

          const visibleFeeEntries: Array<{
            key: PartnerFeeKey;
            label: string;
            isPrimary: boolean;
            parsed: ReturnType<typeof parseFeeState>;
          }> = [
            ...(showAuditInput
              ? [
                  {
                    key: 'audit' as const,
                    label: 'Current Year Audit Fee (RM) *',
                    isPrimary: true,
                    parsed: parsedAudit,
                  },
                ]
              : []),
            ...(showAccountancyInput
              ? [
                  {
                    key: 'accountancy' as const,
                    label: 'Current Year Accountancy Fee (RM)',
                    isPrimary: false,
                    parsed: parsedAccountancy,
                  },
                ]
              : []),
            ...(showCompilationInput
              ? [
                  {
                    key: 'compilation' as const,
                    label: 'Current Year Compilation Fee (Unaudit) (RM) *',
                    isPrimary: true,
                    parsed: parsedCompilation,
                  },
                ]
              : []),
            ...(showMbrsInput
              ? [
                  {
                    key: 'mbrs' as const,
                    label: 'MBRS Conversion Fee (RM)',
                    isPrimary: false,
                    parsed: parsedMbrs,
                  },
                ]
              : []),
            ...(showTaxInput
              ? [
                  {
                    key: 'tax' as const,
                    label: 'Tax Fee (RM)',
                    isPrimary: false,
                    parsed: parsedTax,
                  },
                ]
              : []),
            ...(showMitrsInput
              ? [
                  {
                    key: 'mitrs' as const,
                    label: 'MITRS Submission Fee (RM)',
                    isPrimary: false,
                    parsed: parsedMitrs,
                  },
                ]
              : []),
            ...(showOtherInput
              ? [
                  {
                    key: 'other' as const,
                    label: `${otherFeeLabel} (RM)`,
                    isPrimary: false,
                    parsed: parsedOther,
                  },
                ]
              : []),
          ];

          const visibleFieldCount = visibleFeeEntries.length;

          const gridColsClass =
            visibleFieldCount === 1
              ? 'grid-cols-1 sm:max-w-sm'
              : visibleFieldCount === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

          const toEffectiveStatus = (
            visible: boolean,
            parsed: ReturnType<typeof parseFeeState>
          ): OptionalFeeStatus => {
            if (!visible) return 'N_A';
            if (parsed.isRangeValid) return 'RANGE';
            if (parsed.isDeferred) return 'TO_BE_DECIDED';
            return 'CONFIRMED';
          };

          const toSourceTag = (
            visible: boolean,
            state: PartnerFeeInputState,
            parsed: ReturnType<typeof parseFeeState>
          ): PartnerFeeSourceTag | undefined => {
            if (!visible) return undefined;
            if (parsed.isDeferred) return 'DEFERRED';
            if (state.mode === 'SUGGESTED') {
              if (state.suggestedSource === 'PART_B') return 'PY_SUGGESTED';
              if (state.suggestedSource === 'PART_C') return 'QUOTE_SUGGESTED';
              if (state.suggestedSource === 'PART_D') return 'TU_SUGGESTED';
            }
            if (parsed.isRangeValid) return 'MANUAL_RANGE';
            return 'MANUAL_FIXED';
          };

          const allVisibleValid = visibleFeeEntries.every((entry) => entry.parsed.isValid);
          const hasAnyValidRange = visibleFeeEntries.some((entry) => entry.parsed.isRangeValid);

          const buildFeeInputFromSaved = (
            feeKey: PartnerFeeKey,
            savedStatus: OptionalFeeStatus | undefined,
            savedAmount: number | null | undefined,
            savedRangeMin: number | null | undefined,
            savedRangeMax: number | null | undefined,
            savedSource: PartnerFeeSourceTag | undefined
          ): PartnerFeeInputState => {
            if (savedStatus === 'TO_BE_DECIDED') {
              return {
                mode: 'TO_BE_DECIDED',
                fixedValue: '',
                rangeMin: '',
                rangeMax: '',
                suggestedSource: null,
                suggestedIsRange: false,
              };
            }

            const mappedSource: SuggestedFeeSource | null =
              savedSource === 'PY_SUGGESTED'
                ? 'PART_B'
                : savedSource === 'QUOTE_SUGGESTED'
                ? 'PART_C'
                : savedSource === 'TU_SUGGESTED'
                ? 'PART_D'
                : null;

            const availableSuggestions = getSuggestedOptionsForFee(feeKey);
            const matchedSuggestion = mappedSource
              ? availableSuggestions.find((s) => s.source === mappedSource) ?? null
              : null;

            if (matchedSuggestion) {
              return {
                mode: 'SUGGESTED',
                fixedValue: matchedSuggestion.isRange
                  ? ''
                  : String(matchedSuggestion.fixedAmount ?? savedAmount ?? ''),
                rangeMin: matchedSuggestion.isRange
                  ? String(matchedSuggestion.rangeMin ?? savedRangeMin ?? '')
                  : '',
                rangeMax: matchedSuggestion.isRange
                  ? String(matchedSuggestion.rangeMax ?? savedRangeMax ?? '')
                  : '',
                suggestedSource: matchedSuggestion.source,
                suggestedIsRange: matchedSuggestion.isRange,
              };
            }

            if (savedStatus === 'RANGE') {
              return {
                mode: 'RANGE',
                fixedValue: '',
                rangeMin:
                  savedRangeMin !== null && savedRangeMin !== undefined
                    ? String(savedRangeMin)
                    : '',
                rangeMax:
                  savedRangeMax !== null && savedRangeMax !== undefined
                    ? String(savedRangeMax)
                    : '',
                suggestedSource: null,
                suggestedIsRange: false,
              };
            }

            const numericVal = savedAmount ?? 0;
            return {
              mode: 'FIXED',
              fixedValue: numericVal > 0 ? String(numericVal) : '',
              rangeMin: '',
              rangeMax: '',
              suggestedSource: null,
              suggestedIsRange: false,
            };
          };

          const handleStartRevisionMode = () => {
            const ap = engagement.approvals;
            setFeeInputs({
              audit: buildFeeInputFromSaved(
                'audit',
                ap.decided_cy_audit_status,
                ap.decided_cy_audit_fee,
                ap.decided_cy_audit_range_min,
                ap.decided_cy_audit_range_max,
                ap.decided_cy_audit_source
              ),
              accountancy: buildFeeInputFromSaved(
                'accountancy',
                ap.decided_cy_accountancy_status,
                ap.decided_cy_accountancy_fee,
                ap.decided_cy_accountancy_range_min,
                ap.decided_cy_accountancy_range_max,
                ap.decided_cy_accountancy_source
              ),
              compilation: buildFeeInputFromSaved(
                'compilation',
                ap.decided_cy_compilation_status,
                ap.decided_cy_compilation_fee,
                ap.decided_cy_compilation_range_min,
                ap.decided_cy_compilation_range_max,
                ap.decided_cy_compilation_source
              ),
              mbrs: buildFeeInputFromSaved(
                'mbrs',
                ap.decided_mbrs_status,
                ap.decided_mbrs_fee,
                ap.decided_mbrs_range_min,
                ap.decided_mbrs_range_max,
                ap.decided_mbrs_source
              ),
              tax: buildFeeInputFromSaved(
                'tax',
                ap.decided_tax_status,
                ap.decided_tax_fee,
                ap.decided_tax_range_min,
                ap.decided_tax_range_max,
                ap.decided_tax_source
              ),
              mitrs: buildFeeInputFromSaved(
                'mitrs',
                ap.decided_mitrs_status,
                ap.decided_mitrs_fee,
                ap.decided_mitrs_range_min,
                ap.decided_mitrs_range_max,
                ap.decided_mitrs_source
              ),
              other: buildFeeInputFromSaved(
                'other',
                ap.decided_other_status,
                ap.decided_other_fee,
                ap.decided_other_range_min,
                ap.decided_other_range_max,
                ap.decided_other_source
              ),
            });
            setReason(ap.fee_variance_reason || '');
            setRevisionReason('');
            setFeeValidationError('');
            setIsRevisingApprovedFee(true);
          };

          const handleCancelRevisionMode = () => {
            setIsRevisingApprovedFee(false);
            setRevisionReason('');
            setFeeValidationError('');
            setReason(engagement.approvals.fee_variance_reason || '');
          };

          const buildDecisionPayload = (): PartnerFeeDecisionPayload => ({
            cyAuditFee:
              showAuditInput && parsedAudit.isFixedValid ? parsedAudit.fixedNum : null,
            cyAuditStatus: toEffectiveStatus(showAuditInput, parsedAudit),
            cyAuditRangeMin:
              showAuditInput && parsedAudit.isRangeValid ? parsedAudit.minNum : null,
            cyAuditRangeMax:
              showAuditInput && parsedAudit.isRangeValid ? parsedAudit.maxNum : null,
            cyAuditSource: toSourceTag(showAuditInput, feeInputs.audit, parsedAudit),
            cyAccountancyFee:
              showAccountancyInput && parsedAccountancy.isFixedValid
                ? parsedAccountancy.fixedNum
                : null,
            cyAccountancyStatus: toEffectiveStatus(showAccountancyInput, parsedAccountancy),
            cyAccountancyRangeMin:
              showAccountancyInput && parsedAccountancy.isRangeValid
                ? parsedAccountancy.minNum
                : null,
            cyAccountancyRangeMax:
              showAccountancyInput && parsedAccountancy.isRangeValid
                ? parsedAccountancy.maxNum
                : null,
            cyAccountancySource: toSourceTag(
              showAccountancyInput,
              feeInputs.accountancy,
              parsedAccountancy
            ),
            cyCompilationFee:
              showCompilationInput && parsedCompilation.isFixedValid
                ? parsedCompilation.fixedNum
                : null,
            cyCompilationStatus: toEffectiveStatus(showCompilationInput, parsedCompilation),
            cyCompilationRangeMin:
              showCompilationInput && parsedCompilation.isRangeValid
                ? parsedCompilation.minNum
                : null,
            cyCompilationRangeMax:
              showCompilationInput && parsedCompilation.isRangeValid
                ? parsedCompilation.maxNum
                : null,
            cyCompilationSource: toSourceTag(
              showCompilationInput,
              feeInputs.compilation,
              parsedCompilation
            ),
            mbrsFee: showMbrsInput && parsedMbrs.isFixedValid ? parsedMbrs.fixedNum : 0,
            mbrsStatus: toEffectiveStatus(showMbrsInput, parsedMbrs),
            mbrsRangeMin: showMbrsInput && parsedMbrs.isRangeValid ? parsedMbrs.minNum : null,
            mbrsRangeMax: showMbrsInput && parsedMbrs.isRangeValid ? parsedMbrs.maxNum : null,
            mbrsSource: toSourceTag(showMbrsInput, feeInputs.mbrs, parsedMbrs),
            taxFee: showTaxInput && parsedTax.isFixedValid ? parsedTax.fixedNum : 0,
            taxStatus: toEffectiveStatus(showTaxInput, parsedTax),
            taxRangeMin: showTaxInput && parsedTax.isRangeValid ? parsedTax.minNum : null,
            taxRangeMax: showTaxInput && parsedTax.isRangeValid ? parsedTax.maxNum : null,
            taxSource: toSourceTag(showTaxInput, feeInputs.tax, parsedTax),
            mitrsFee: showMitrsInput && parsedMitrs.isFixedValid ? parsedMitrs.fixedNum : 0,
            mitrsStatus: toEffectiveStatus(showMitrsInput, parsedMitrs),
            mitrsRangeMin: showMitrsInput && parsedMitrs.isRangeValid ? parsedMitrs.minNum : null,
            mitrsRangeMax: showMitrsInput && parsedMitrs.isRangeValid ? parsedMitrs.maxNum : null,
            mitrsSource: toSourceTag(showMitrsInput, feeInputs.mitrs, parsedMitrs),
            otherFee: showOtherInput && parsedOther.isFixedValid ? parsedOther.fixedNum : 0,
            otherStatus: toEffectiveStatus(showOtherInput, parsedOther),
            otherRangeMin: showOtherInput && parsedOther.isRangeValid ? parsedOther.minNum : null,
            otherRangeMax: showOtherInput && parsedOther.isRangeValid ? parsedOther.maxNum : null,
            otherSource: toSourceTag(showOtherInput, feeInputs.other, parsedOther),
            varianceReason: reason.trim(),
          });

          const validateVisibleFees = (): boolean => {
            const invalidRangeLabels = visibleFeeEntries
              .filter((e) => e.parsed.isRangeInverted)
              .map((e) => e.label.replace(/\s*\*$/, ''));

            if (invalidRangeLabels.length > 0) {
              setFeeValidationError(
                `Range Max (RM) must be greater than or equal to Range Min (RM) for: ${invalidRangeLabels.join(
                  ', '
                )}.`
              );
              return false;
            }

            const incompleteLabels = visibleFeeEntries
              .filter((e) => !e.parsed.isValid)
              .map((e) => e.label.replace(/\s*\*$/, ''));

            if (incompleteLabels.length > 0) {
              setFeeValidationError(
                `Please pick a suggested fee, enter a valid fixed/range amount, or tick "To be decided later" for: ${incompleteLabels.join(
                  ', '
                )}.`
              );
              return false;
            }

            return true;
          };

          const handleFinalizeClick = () => {
            if (!validateVisibleFees()) return;
            setFeeValidationError('');
            onApproveLevel2(buildDecisionPayload());
          };

          const handleSaveRevisionClick = () => {
            if (!validateVisibleFees()) return;
            const trimmedRevisionReason = revisionReason.trim();
            if (!trimmedRevisionReason) {
              setFeeValidationError(
                'Please provide a Fee Revision Reason before saving and re-locking the confirmed fee.'
              );
              return;
            }
            setFeeValidationError('');
            onReviseConfirmedFee(
              { ...buildDecisionPayload(), revisionReason: trimmedRevisionReason },
              trimmedRevisionReason
            );
            setIsRevisingApprovedFee(false);
            setRevisionReason('');
          };

          const approveButtonSuffix = !allVisibleValid
            ? ''
            : totalConfirmedPreview > 0 && hasAnyValidRange
            ? ` (${formatRM(totalConfirmedPreview)} + Range)`
            : totalConfirmedPreview > 0
            ? ` (${formatRM(totalConfirmedPreview)})`
            : '';

          const renderStandardFeeCard = (opts: {
            feeKey: PartnerFeeKey;
            label: string;
            isPrimary: boolean;
            parsed: ReturnType<typeof parseFeeState>;
          }) => {
            const state = feeInputs[opts.feeKey];
            const suggestions = getSuggestedOptionsForFee(opts.feeKey);
            const activeSuggestion =
              state.mode === 'SUGGESTED' && state.suggestedSource
                ? suggestions.find((s) => s.source === state.suggestedSource) ?? null
                : null;

            return (
              <div key={opts.feeKey}>
                <label className="block text-xs font-semibold text-[#303841]">{opts.label}</label>

                {state.mode === 'SUGGESTED' ? (
                  <div className="mt-1 space-y-2">
                    <div
                      className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm ${
                        activeSuggestion
                          ? 'border-[#76ABAE] bg-[#F4F8F8] text-[#303841]'
                          : 'border-dashed border-[#303841]/30 bg-[#EFE8DD]/35 text-[#303841]/55'
                      }`}
                    >
                      {activeSuggestion ? (
                        <>
                          <span className="font-mono font-bold tabular-nums whitespace-nowrap">
                            {activeSuggestion.isRange
                              ? `${formatRM(activeSuggestion.rangeMin ?? 0)} ~ ${formatRM(
                                  activeSuggestion.rangeMax ?? 0
                                )}`
                              : formatRM(activeSuggestion.fixedAmount ?? 0)}
                          </span>
                          <span className="inline-flex items-center rounded border border-[#76ABAE]/50 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#303841] whitespace-nowrap">
                            {activeSuggestion.shortSource} ·{' '}
                            {activeSuggestion.isRange ? 'Range' : 'Fixed'}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs italic">
                          Select a suggested fee source below
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.map((option) => {
                        const isSelected = state.suggestedSource === option.source;
                        return (
                          <button
                            key={option.source}
                            type="button"
                            onClick={() => {
                              updateFeeInput(opts.feeKey, {
                                mode: 'SUGGESTED',
                                suggestedSource: option.source,
                                suggestedIsRange: option.isRange,
                                fixedValue: option.isRange ? '' : String(option.fixedAmount ?? ''),
                                rangeMin: option.isRange ? String(option.rangeMin ?? '') : '',
                                rangeMax: option.isRange ? String(option.rangeMax ?? '') : '',
                              });
                              setFeeValidationError('');
                            }}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap transition-colors ${
                              isSelected
                                ? 'border-[#303841] bg-[#303841] text-white shadow-xs'
                                : 'border-[#76ABAE]/60 bg-[#76ABAE]/15 text-[#303841] hover:border-[#76ABAE] hover:bg-[#76ABAE]/25'
                            }`}
                          >
                            {isSelected && <CheckCircle2 className="h-3 w-3 text-[#76ABAE]" />}
                            <span>{option.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : state.mode === 'RANGE' ? (
                  <div className="mt-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`${opts.label} Min (RM)`}
                        value={state.rangeMin}
                        placeholder="Min (RM)"
                        onChange={(e) => {
                          updateFeeInput(opts.feeKey, {
                            mode: 'RANGE',
                            rangeMin: e.target.value,
                            suggestedSource: null,
                            suggestedIsRange: false,
                          });
                          setFeeValidationError('');
                        }}
                        className={`w-full rounded-md border px-2.5 py-2 font-mono text-sm font-bold tabular-nums text-[#1E293B] placeholder:font-sans placeholder:font-normal placeholder:text-[#94A3B8] focus:outline-none ${
                          opts.parsed.isRangeInverted ||
                          (feeValidationError && !opts.parsed.isValid)
                            ? 'border-[#B91C1C] bg-white ring-1 ring-[#B91C1C]/35'
                            : 'border-[#E2DDD5] bg-white focus:border-[#76ABAE]'
                        }`}
                      />
                      <span className="shrink-0 font-mono text-xs font-bold text-[#64748B]">
                        ~
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        aria-label={`${opts.label} Max (RM)`}
                        value={state.rangeMax}
                        placeholder="Max (RM)"
                        onChange={(e) => {
                          updateFeeInput(opts.feeKey, {
                            mode: 'RANGE',
                            rangeMax: e.target.value,
                            suggestedSource: null,
                            suggestedIsRange: false,
                          });
                          setFeeValidationError('');
                        }}
                        className={`w-full rounded-md border px-2.5 py-2 font-mono text-sm font-bold tabular-nums text-[#1E293B] placeholder:font-sans placeholder:font-normal placeholder:text-[#94A3B8] focus:outline-none ${
                          opts.parsed.isRangeInverted ||
                          (feeValidationError && !opts.parsed.isValid)
                            ? 'border-[#B91C1C] bg-white ring-1 ring-[#B91C1C]/35'
                            : 'border-[#E2DDD5] bg-white focus:border-[#76ABAE]'
                        }`}
                      />
                    </div>

                    {opts.parsed.isRangeInverted && (
                      <p className="mt-1 text-[10px] font-medium text-[#B91C1C]">
                        Max (RM) must be greater than or equal to Min (RM).
                      </p>
                    )}
                  </div>
                ) : (
                  <input
                    type="number"
                    min={0}
                    step={100}
                    disabled={state.mode === 'TO_BE_DECIDED'}
                    value={state.mode === 'TO_BE_DECIDED' ? '' : state.fixedValue}
                    placeholder={
                      state.mode === 'TO_BE_DECIDED' ? 'To be decided later' : 'Enter amount'
                    }
                    onChange={(e) => {
                      updateFeeInput(opts.feeKey, {
                        mode: 'FIXED',
                        fixedValue: e.target.value,
                        suggestedSource: null,
                        suggestedIsRange: false,
                      });
                      setFeeValidationError('');
                    }}
                    className={`mt-1 w-full rounded-md border px-3 py-2 font-mono text-sm tabular-nums placeholder:font-sans placeholder:font-normal focus:outline-none ${
                      state.mode === 'TO_BE_DECIDED'
                        ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] placeholder:text-[#B45309] cursor-not-allowed'
                        : feeValidationError && !opts.parsed.isValid
                        ? 'border-[#B91C1C] bg-white font-bold text-[#1E293B] placeholder:text-[#94A3B8] ring-1 ring-[#B91C1C]/35'
                        : 'border-[#E2DDD5] bg-white font-bold text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#76ABAE]'
                    }`}
                  />
                )}

                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#303841]">
                  {suggestions.length > 0 && (
                    <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={state.mode === 'SUGGESTED'}
                        onChange={(e) => {
                          if (e.target.checked) {
                            updateFeeInput(opts.feeKey, {
                              mode: 'SUGGESTED',
                              fixedValue: '',
                              rangeMin: '',
                              rangeMax: '',
                              suggestedSource: null,
                              suggestedIsRange: false,
                            });
                          } else {
                            updateFeeInput(opts.feeKey, {
                              mode: 'FIXED',
                              fixedValue: '',
                              rangeMin: '',
                              rangeMax: '',
                              suggestedSource: null,
                              suggestedIsRange: false,
                            });
                          }
                          setFeeValidationError('');
                        }}
                        className="h-3.5 w-3.5 rounded border-[#303841]/35 accent-[#303841]"
                      />
                      <span
                        className={
                          state.mode === 'SUGGESTED' ? 'font-semibold text-[#303841]' : ''
                        }
                      >
                        Use Suggested
                      </span>
                    </label>
                  )}

                  <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={state.mode === 'RANGE'}
                      onChange={(e) => {
                        if (e.target.checked) {
                          updateFeeInput(opts.feeKey, {
                            mode: 'RANGE',
                            fixedValue: '',
                            rangeMin: '',
                            rangeMax: '',
                            suggestedSource: null,
                            suggestedIsRange: false,
                          });
                        } else {
                          updateFeeInput(opts.feeKey, {
                            mode: 'FIXED',
                            rangeMin: '',
                            rangeMax: '',
                            suggestedSource: null,
                            suggestedIsRange: false,
                          });
                        }
                        setFeeValidationError('');
                      }}
                      className="h-3.5 w-3.5 rounded border-[#303841]/35 accent-[#76ABAE]"
                    />
                    <span className={state.mode === 'RANGE' ? 'font-semibold text-[#303841]' : ''}>
                      Range Fee
                    </span>
                  </label>

                  <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={state.mode === 'TO_BE_DECIDED'}
                      onChange={(e) => {
                        if (e.target.checked) {
                          updateFeeInput(opts.feeKey, {
                            mode: 'TO_BE_DECIDED',
                            fixedValue: '',
                            rangeMin: '',
                            rangeMax: '',
                            suggestedSource: null,
                            suggestedIsRange: false,
                          });
                        } else {
                          updateFeeInput(opts.feeKey, {
                            mode: 'FIXED',
                            fixedValue: '',
                            suggestedSource: null,
                            suggestedIsRange: false,
                          });
                        }
                        setFeeValidationError('');
                      }}
                      className="h-3.5 w-3.5 rounded border-[#303841]/35 accent-[#FF5722]"
                    />
                    <span
                      className={
                        state.mode === 'TO_BE_DECIDED' ? 'font-semibold text-[#FF5722]' : ''
                      }
                    >
                      To be decided later
                    </span>
                  </label>
                </div>
              </div>
            );
          };

          const feeComparisonRows: Array<{
            key: PartnerFeeKey;
            label: string;
            partB: { text: string; isEmpty: boolean; isNote?: boolean };
            partC: { text: string; isEmpty: boolean };
            partD: { text: string; isEmpty: boolean };
          }> = (
            [
              { key: 'audit' as const, label: 'Audit Fee' },
              { key: 'accountancy' as const, label: 'Accountancy Fee' },
              { key: 'compilation' as const, label: 'Compilation Fee (Unaudit)' },
              { key: 'mbrs' as const, label: 'MBRS Conversion Fee' },
              { key: 'tax' as const, label: 'Tax Fee' },
              { key: 'mitrs' as const, label: 'MITRS Submission Fee' },
              ...(showOtherInput ? [{ key: 'other' as const, label: otherFeeLabel }] : []),
            ]
          ).map(({ key, label }) => {
            const priorRow = priorFeeRows.find((r) => r.key === key);
            const quoteRow = quotationRows.find((r) => r.key === key);
            const tuRow = tuFeeRows.find((r) => r.key === key);

            const isTaxAgentNotUs =
              !engagement.prior_fees.newly_incorporated &&
              Boolean(engagement.prior_fees.tax_agent_external) &&
              (key === 'tax' || key === 'mitrs');

            const partB = engagement.prior_fees.newly_incorporated
              ? { text: '—', isEmpty: true }
              : isTaxAgentNotUs
              ? { text: 'Tax Agent Not Us', isEmpty: false, isNote: true }
              : priorRow && priorRow.amount > 0
              ? { text: formatRM(priorRow.amount), isEmpty: false }
              : { text: '—', isEmpty: true };

            const partC = !engagement.quotation.quotation_issued || !quoteRow
              ? { text: '—', isEmpty: true }
              : quoteRow.isRange
              ? quoteRow.rangeMin > 0 || quoteRow.rangeMax > 0
                ? {
                    text: `${formatRM(quoteRow.rangeMin)} ~ ${formatRM(quoteRow.rangeMax)}`,
                    isEmpty: false,
                  }
                : { text: '—', isEmpty: true }
              : quoteRow.fixedAmount > 0
              ? { text: formatRM(quoteRow.fixedAmount), isEmpty: false }
              : { text: '—', isEmpty: true };

            const partD =
              !tuAccountsDoneByDept || !tuRow || tuRow.isNa || tuRow.amount <= 0
                ? { text: '—', isEmpty: true }
                : { text: formatRM(tuRow.amount), isEmpty: false };

            return { key, label, partB, partC, partD };
          });

          return (
            <div
              id="section-partner-fee"
              className="scroll-mt-6 relative rounded-xl border-2 border-[#FF5722] border-l-[6px] bg-[#FFF5F2]/55"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-[10px] border-b border-[#FF5722]/25 bg-[#FFF5F2] px-4 py-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#FF5722]">
                  Partner Final Fee Determination
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Hover & Click-to-Pin Fee Reference Summary Popover */}
                  <div
                    ref={refContainerRef}
                    className="relative"
                    onMouseEnter={() => setIsRefHovered(true)}
                    onMouseLeave={() => setIsRefHovered(false)}
                  >
                    <button
                      type="button"
                      onClick={() => setIsRefPinned((prev) => !prev)}
                      aria-expanded={showRefPopover}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                        isRefPinned
                          ? 'border-[#303841] bg-[#303841] text-white'
                          : 'border-[#E2DDD5] bg-white text-[#303841] hover:border-[#76ABAE] hover:bg-[#F8F6F2]'
                      }`}
                    >
                      <Calculator className="h-3 w-3 text-[#76ABAE]" />
                      <span>Fee Reference Summary</span>
                    </button>

                    {showRefPopover && (
                      <div className="absolute right-0 top-full z-50 pt-1.5">
                        <div className="w-[540px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#E2DDD5] bg-white shadow-xl text-[11px] text-[#1E293B] overflow-hidden">
                          <div className="flex items-center justify-between gap-2 border-b border-[#303841]/15 bg-[#303841] px-3.5 py-2 text-white">
                            <div className="flex items-center gap-1.5">
                              <Calculator className="h-3.5 w-3.5 text-[#76ABAE]" />
                              <span className="text-[11px] font-bold tracking-wide uppercase">
                                Fee Reference Summary
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] text-[#EFE8DD]/75">
                                {isRefPinned ? 'Pinned' : 'Click to pin'}
                              </span>
                              <button
                                type="button"
                                aria-label="Close fee reference summary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsRefPinned(false);
                                  setIsRefHovered(false);
                                }}
                                className="rounded p-0.5 text-[#EFE8DD]/80 hover:bg-white/10 hover:text-white"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="divide-y divide-[#E2DDD5] px-3.5 py-2.5 space-y-2.5">
                            {/* PART A — MIA RPG 7 Benchmark */}
                            <div className="space-y-1.5">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-[#76ABAE]">
                                Part A — MIA RPG 7 Benchmark
                              </p>
                              {[
                                {
                                  label: 'Revenue Basis Fee',
                                  amount: rpg7.revenue.recommendedFee,
                                  rank: revRank,
                                  isMinFloor: Boolean(rpg7.revenue.isMinFloorApplied),
                                },
                                {
                                  label: 'Total Assets Basis Fee',
                                  amount: rpg7.assets.recommendedFee,
                                  rank: assetsRank,
                                  isMinFloor: Boolean(rpg7.assets.isMinFloorApplied),
                                },
                                {
                                  label: 'Total Expenses Basis Fee',
                                  amount: rpg7.expenses.recommendedFee,
                                  rank: opexRank,
                                  isMinFloor: Boolean(rpg7.expenses.isMinFloorApplied),
                                },
                              ].map((row) => (
                                <div
                                  key={row.label}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <span className="inline-flex flex-wrap items-center gap-1 text-[#1E293B]">
                                    <span>{row.label}</span>
                                    {row.rank && (
                                      <span
                                        className={`inline-flex items-center rounded border px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wide ${
                                          row.rank === 1
                                            ? 'border-[#FF5722]/35 bg-[#FFF5F2] text-[#FF5722]'
                                            : 'border-[#76ABAE]/50 bg-[#76ABAE]/15 text-[#303841]'
                                        }`}
                                      >
                                        TOP {row.rank}
                                      </span>
                                    )}
                                    {row.isMinFloor && (
                                      <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.2 text-[9px] font-semibold text-[#B45309] whitespace-nowrap">
                                        Min RM 800 Floor
                                      </span>
                                    )}
                                  </span>
                                  <span className="font-mono font-semibold text-[#1E293B] tabular-nums whitespace-nowrap">
                                    {formatRM(row.amount)}
                                  </span>
                                </div>
                              ))}
                              <div className="mt-1.5 flex items-center justify-between gap-3 rounded-md border border-[#FF5722]/35 border-l-4 border-l-[#FF5722] bg-[#FFF5F2] px-2.5 py-1.5">
                                <div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="font-bold text-[#303841]">
                                      MIA RPG 7 Recommended Min Fee
                                    </p>
                                    {rpg7.isMinFloorApplied && (
                                      <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-[#B45309] whitespace-nowrap">
                                        Min RM 800 Floor
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] text-[#64748B]">
                                    Average of highest 2 bases
                                  </p>
                                </div>
                                <span className="font-mono text-xs font-bold text-[#FF5722] tabular-nums whitespace-nowrap">
                                  {formatRM(rpg7.recommendedMinFee)}
                                </span>
                              </div>
                            </div>

                            {/* PART B, PART C & PART D — Side-by-Side Comparison Table */}
                            <div className="pt-2.5 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#76ABAE]">
                                  Fee Comparison
                                </p>
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-[#64748B]">
                                  <span>
                                    Newly Inc.:{' '}
                                    <strong className="font-semibold text-[#1E293B]">
                                      {engagement.prior_fees.newly_incorporated ? 'Yes' : 'No'}
                                    </strong>
                                  </span>
                                  <span className="text-[#94A3B8]">·</span>
                                  <span>
                                    Quotation:{' '}
                                    <strong className="font-semibold text-[#1E293B]">
                                      {quotationStatusText}
                                    </strong>
                                  </span>
                                  <span className="text-[#94A3B8]">·</span>
                                  <span>
                                    TU Accounts:{' '}
                                    <strong className="font-semibold text-[#1E293B]">
                                      {tuAccountsDoneByDept ? 'Yes' : 'No'}
                                    </strong>
                                  </span>
                                </div>
                              </div>

                              <div className="overflow-x-auto rounded-md border border-[#E2DDD5]">
                                <table className="w-full border-collapse text-[11px]">
                                  <thead>
                                    <tr className="border-b border-[#E2DDD5] bg-[#F8F6F2] text-[10px] font-bold text-[#303841]">
                                      <th className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                        Fee Type
                                      </th>
                                      <th className="px-2 py-1.5 text-right whitespace-nowrap">
                                        Last Year
                                      </th>
                                      <th className="px-2 py-1.5 text-right whitespace-nowrap">
                                        Quotation
                                      </th>
                                      <th className="px-2.5 py-1.5 text-right whitespace-nowrap">
                                        TU Confirmed
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#E2DDD5]">
                                    {feeComparisonRows.map((row) => (
                                      <tr
                                        key={row.key}
                                        className="odd:bg-white even:bg-[#F8F6F2]/55"
                                      >
                                        <td className="px-2.5 py-1.5 font-medium text-[#1E293B] whitespace-nowrap">
                                          {row.label}
                                        </td>
                                        <td
                                          className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${
                                            row.partB.isEmpty
                                              ? 'font-mono text-[#64748B]'
                                              : row.partB.isNote
                                              ? 'text-[10px] font-medium text-[#64748B]'
                                              : 'font-mono font-semibold text-[#1E293B]'
                                          }`}
                                        >
                                          {row.partB.isNote ? (
                                            <span className="inline-block rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                                              {row.partB.text}
                                            </span>
                                          ) : (
                                            row.partB.text
                                          )}
                                        </td>
                                        <td
                                          className={`px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                                            row.partC.isEmpty
                                              ? 'text-[#64748B]'
                                              : 'font-semibold text-[#1E293B]'
                                          }`}
                                        >
                                          {row.partC.text}
                                        </td>
                                        <td
                                          className={`px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                                            row.partD.isEmpty
                                              ? 'text-[#64748B]'
                                              : 'font-semibold text-[#1E293B]'
                                          }`}
                                        >
                                          {row.partD.text}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {isAlreadyApproved && !isRevisingApprovedFee && (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 text-[11px] font-bold text-[#15803D] whitespace-nowrap">
                        <Lock className="h-3 w-3 text-[#15803D]" />
                        Finalized &amp; Locked
                      </span>

                      {canAmendConfirmedFee && (
                        <button
                          type="button"
                          onClick={handleStartRevisionMode}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#FF5722]/55 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#FF5722] hover:bg-[#FF5722] hover:text-white transition-colors whitespace-nowrap"
                        >
                          <Edit3 className="h-3 w-3" />
                          Amend Confirmed Fee
                        </button>
                      )}
                    </>
                  )}

                  {isAlreadyApproved && isRevisingApprovedFee && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-bold text-[#B45309] whitespace-nowrap">
                      <Unlock className="h-3 w-3 text-[#B45309]" />
                      Revision Mode Unlocked
                    </span>
                  )}

                  <span className="inline-flex items-center rounded-md border border-[#FF5722]/40 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#303841]">
                    {selectedFeeTypes.length > 1 ? 'Fee Types: ' : 'Fee Type: '}
                    {getTargetFeeCategoriesLabel(
                      selectedFeeTypes,
                      engagement.client_info.other_fee_description
                    )}
                  </span>
                </div>
              </div>

              {isAlreadyApproved && !isRevisingApprovedFee ? (
                (() => {
                  const approvedBreakdown = getConfirmedFeeBreakdown(engagement);
                  const approvingPartnerName =
                    engagement.approvals.partner_approver_name ||
                    engagement.team_assignment.partner_name ||
                    'Managing Partner';
                  const approvedDateTimeStr = engagement.approvals.partner_approved_at
                    ? formatDateTimeDisplay(engagement.approvals.partner_approved_at)
                    : '—';
                  const hasRevision = Boolean(engagement.approvals.partner_revised_at);
                  const revisingPartnerName =
                    engagement.approvals.partner_revised_by_name || approvingPartnerName;
                  const revisedDateTimeStr = engagement.approvals.partner_revised_at
                    ? formatDateTimeDisplay(engagement.approvals.partner_revised_at)
                    : '';
                  const latestRevisionReason =
                    engagement.approvals.partner_revision_reason?.trim() || '';
                  const savedRationale = engagement.approvals.fee_variance_reason?.trim() || '';

                  const lockedCardColsClass =
                    approvedBreakdown.items.length === 1
                      ? 'grid-cols-1 sm:max-w-sm'
                      : approvedBreakdown.items.length === 2
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

                  const lockedTotalParts: string[] = [];
                  if (approvedBreakdown.totalConfirmed > 0) {
                    lockedTotalParts.push(formatRM(approvedBreakdown.totalConfirmed));
                    if (approvedBreakdown.hasRangeFees) lockedTotalParts.push('Range');
                    if (approvedBreakdown.hasDeferredFees) lockedTotalParts.push('TBD');
                  } else if (approvedBreakdown.hasRangeFees) {
                    lockedTotalParts.push(
                      `${formatRM(approvedBreakdown.totalRangeMin)} ~ ${formatRM(
                        approvedBreakdown.totalRangeMax
                      )}`
                    );
                    if (approvedBreakdown.hasDeferredFees) lockedTotalParts.push('TBD');
                  } else if (approvedBreakdown.hasDeferredFees) {
                    lockedTotalParts.push('To be decided later');
                  } else {
                    lockedTotalParts.push(formatRM(0));
                  }
                  const lockedTotalText = lockedTotalParts.join(' + ');

                  return (
                    <div className="p-5 space-y-4">
                      <div className={`grid gap-3.5 ${lockedCardColsClass}`}>
                        {approvedBreakdown.items.map((item) => (
                          <div
                            key={item.category}
                            className="rounded-lg border border-[#E2DDD5] bg-white px-3.5 py-3 shadow-2xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-[11px] font-semibold text-[#64748B]">
                                {item.label}
                              </p>
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                  item.decisionMode === 'TO_BE_DECIDED'
                                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                                    : item.decisionMode === 'N_A'
                                    ? 'border-[#E2DDD5] bg-[#F1F5F9] text-[#64748B]'
                                    : item.sourceTag === 'PY_SUGGESTED' ||
                                      item.sourceTag === 'QUOTE_SUGGESTED' ||
                                      item.sourceTag === 'TU_SUGGESTED'
                                    ? 'border-[#76ABAE]/50 bg-[#76ABAE]/15 text-[#303841]'
                                    : 'border-[#E2DDD5] bg-[#F8F6F2] text-[#303841]'
                                }`}
                              >
                                {item.sourceLabel}
                              </span>
                            </div>
                            <p
                              className={`mt-1.5 text-base font-bold tabular-nums ${
                                item.decisionMode === 'TO_BE_DECIDED'
                                  ? 'text-sm text-[#B45309]'
                                  : item.decisionMode === 'N_A'
                                  ? 'text-sm text-[#64748B]'
                                  : 'font-mono text-[#1E293B]'
                              }`}
                            >
                              {item.displayText}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-md border border-[#E2DDD5] bg-white px-3.5 py-2.5">
                        <p className="text-[11px] font-semibold text-[#303841]">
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

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs">
                        <div className="space-y-0.5">
                          <div className="inline-flex items-center gap-2 text-[#15803D]">
                            <CheckCircle2 className="h-4 w-4 text-[#15803D] shrink-0" />
                            {hasRevision ? (
                              <span>
                                Revised by <strong className="font-bold">{revisingPartnerName}</strong>{' '}
                                on <strong className="font-mono font-semibold">{revisedDateTimeStr}</strong>
                                <span className="ml-1.5 text-[11px] text-[#15803D]/80">
                                  (Initially approved {approvedDateTimeStr})
                                </span>
                              </span>
                            ) : (
                              <span>
                                Approved by <strong className="font-bold">{approvingPartnerName}</strong>{' '}
                                on <strong className="font-mono font-semibold">{approvedDateTimeStr}</strong>
                              </span>
                            )}
                          </div>
                          {hasRevision && latestRevisionReason && (
                            <p className="pl-6 text-[11px] text-[#1E293B]">
                              <span className="font-semibold text-[#15803D]">Latest Revision Reason:</span>{' '}
                              {latestRevisionReason}
                            </p>
                          )}
                        </div>
                        <div className="inline-flex items-center gap-1.5 rounded border border-[#FF5722]/35 bg-[#FFF5F2] px-3 py-1">
                          <span className="font-semibold text-[#303841]">
                            Total Confirmed Fee:
                          </span>
                          <span className="font-mono text-sm font-bold text-[#FF5722] tabular-nums whitespace-nowrap">
                            {lockedTotalText}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="p-5 space-y-4">
                  {isRevisingApprovedFee && (
                    <div className="flex items-start gap-2 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#B45309]">
                      <Unlock className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                      <span>
                        <strong>In-Place Partner Fee Revision:</strong> Parts A–D remain locked. Update the confirmed fee(s) below and enter a mandatory revision reason to re-lock and log the audit trail.
                      </span>
                    </div>
                  )}

                  <div className={`grid gap-4 ${gridColsClass}`}>
                    {visibleFeeEntries.map((entry) =>
                      renderStandardFeeCard({
                        feeKey: entry.key,
                        label: entry.label,
                        isPrimary: entry.isPrimary,
                        parsed: entry.parsed,
                      })
                    )}
                  </div>

                  {feeValidationError && (
                    <div className="flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
                      <AlertTriangle className="h-4 w-4 text-[#B91C1C] shrink-0 mt-0.5" />
                      <span className="font-medium">{feeValidationError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">
                      Partner Fee Justification / Variance Rationale
                    </label>
                    <textarea
                      rows={2}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Document justification vs RPG 7 benchmark or PY fee..."
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#76ABAE] focus:outline-none"
                    />
                  </div>

                  {isRevisingApprovedFee ? (
                    <div className="space-y-3 border-t border-[#E2DDD5] pt-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#303841]">
                          Fee Revision Reason <span className="text-[#FF5722]">*</span>
                        </label>
                        <input
                          type="text"
                          value={revisionReason}
                          onChange={(e) => {
                            setRevisionReason(e.target.value);
                            if (feeValidationError) setFeeValidationError('');
                          }}
                          placeholder="e.g., Client negotiation / Finalized deferred fee"
                          className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#FF5722] focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={handleCancelRevisionMode}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#303841] hover:bg-[#F8F6F2] whitespace-nowrap"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!allVisibleValid || !revisionReason.trim()}
                          onClick={handleSaveRevisionClick}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-5 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-45 whitespace-nowrap"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          Save &amp; Re-Lock Fee
                          {approveButtonSuffix}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-end justify-between gap-4 border-t border-[#E2DDD5] pt-4">
                      <div className="flex-1 min-w-[240px] flex items-center gap-2">
                        <input
                          type="text"
                          value={returnNote}
                          onChange={(e) => setReturnNote(e.target.value)}
                          placeholder="Optional reason if returning to Executor..."
                          className="flex-1 rounded-md border border-[#E2DDD5] bg-white px-3 py-2 text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#76ABAE] focus:outline-none"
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
                        disabled={!allVisibleValid}
                        onClick={handleFinalizeClick}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-45 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve Level 2 &amp; Finalize Fee
                        {approveButtonSuffix}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </section>
  );
};
