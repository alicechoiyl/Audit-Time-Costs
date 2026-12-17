import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Calculator,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Download,
  Edit3,
  Eye,
  FileSignature,
  FileText,
  History,
  Lock,
  Printer,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AiVerificationResult,
  ApproverAmendmentEntry,
  AuditEngagement,
  AuditLogEntry,
  AuditSection,
  Department,
  DocumentCategory,
  EngagementDocument,
  MilestoneStep,
  PartnerFeeDecisionPayload,
  StaffMember,
  TimeCostEntry,
} from '../types/audit';
import {
  calculateFinancialVariance,
  calculateHourBudgetBreakdown,
  calculateRpg7Summary,
  calculateWorkingDaysBetween,
  computeActiveEngagementFee,
  computeActiveFeePoolBreakdown,
  computeAutoMilestones,
  formatDateDisplay,
  formatDateTimeDisplay,
  formatRM,
  getCompanyAddressLines,
  getConfirmedFeeBreakdown,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getEngagementJobReference,
  getExecutorRateForTier,
  getOtherFeeDisplayLabel,
  getRpg7BasisRank,
  getSelectedTargetFeeCategories,
  getStatusLabel,
  isAccountsDoneByTu,
  isQuotationRowRange,
  type QuotationFeeKey,
  sanitizeAuditFileNumber,
  sortTargetFeeCategories,
  TARGET_FEE_CATEGORY_OPTIONS,
} from '../utils/rpg7';
import {
  createAccountsFinanceSections,
  createEmpty26Sections,
  INDUSTRY_OPTIONS,
} from '../data/roster';
import {
  evaluateEngagementAccess,
  getAllowedDepartmentsForCreation,
  hasEngagementRole,
  isDepartmentAllowedForUser,
} from '../utils/permissions';
import {
  extractFinancialsFromEngagementDocs,
  verifyEngagementDocsWithAi,
} from '../utils/aiFinancialExtractor';
import { buildEffectiveIndependenceDeclarations } from '../utils/independenceExporter';
import { computeApproverAmendments } from '../utils/approverAmendments';
import { SectionHoursPlanner } from './SectionHoursPlanner';
import { PartnerPricingDesk } from './PartnerPricingDesk';
import { BudgetSummaryPdfModal } from './BudgetSummaryPdfModal';
import type { PdfDocumentMode } from '../utils/budgetPdfExporter';
import { FeeIncreaseLetterModal } from './FeeIncreaseLetterModal';
import { DangerZonePanel } from './DangerZonePanel';
import { AuditTrailPanel } from './AuditTrailPanel';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import {
  deleteEngagementFileFromIndexedDB,
  formatFileSizeLabel,
  hydrateDocumentsWithDataUrls,
  saveEngagementFileToIndexedDB,
  triggerDocumentDownload,
} from '../utils/documentStorage';
import { downloadAllEngagementDocsAsZip } from '../utils/zipExporter';

interface EngagementWorkspaceProps {
  engagement: AuditEngagement;
  approverBaseline?: AuditEngagement;
  currentUser: StaffMember;
  roster: StaffMember[];
  timeEntries: TimeCostEntry[];
  auditLogs: readonly AuditLogEntry[];
  onBack: () => void;
  onUpdateEngagement: (updated: AuditEngagement) => void;
  onSaveDraft: (eng: AuditEngagement) => void;
  onSaveApproverAmendments: (
    eng: AuditEngagement,
    entries: ApproverAmendmentEntry[]
  ) => void;
  onSubmitEngagement: (eng: AuditEngagement) => void;
  onLevel1Approve: (
    eng: AuditEngagement,
    notes: string,
    pendingAmendments?: ApproverAmendmentEntry[]
  ) => void;
  onLevel1Return: (
    eng: AuditEngagement,
    note: string,
    pendingAmendments?: ApproverAmendmentEntry[]
  ) => void;
  onLevel2Approve: (
    eng: AuditEngagement,
    payload: PartnerFeeDecisionPayload,
    pendingAmendments?: ApproverAmendmentEntry[]
  ) => void;
  onReviseConfirmedFee: (
    eng: AuditEngagement,
    payload: PartnerFeeDecisionPayload,
    revisionReason: string
  ) => void;
  onLevel2Return: (
    eng: AuditEngagement,
    note: string,
    pendingAmendments?: ApproverAmendmentEntry[]
  ) => void;
  onUpdateExtension: (
    eng: AuditEngagement,
    milestoneKey: MilestoneStep['key'],
    tier: 'FIRST' | 'SECOND' | 'ACTUAL',
    date: string,
    reason: string
  ) => void;
  onOpenIndependenceModal: (engagementId: string, targetUserId?: string) => void;
  onOpenTimeLedger: () => void;
  onFeeLetterDownload: (eng: AuditEngagement, filename: string) => void;
  onToggleWorkCompleted: (eng: AuditEngagement, completed: boolean) => void;
  partnerPasswordConfigured: boolean;
  onClaimPartnerPassword: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteEngagement: (
    engagementId: string,
    reason?: string,
    partnerPassword?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onResetBudgetHours: (
    engagementId: string,
    reason: string,
    partnerPassword?: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const DOC_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  CY_DRAFT_FS: 'CY Draft FS / Trial Balance / SOFP / SOCI',
  PY_AUDITED_FS: 'PY Audited Financial Statements',
  PY_AUDIT_INVOICE: 'Audit Fee Invoice',
  PY_COMPILATION_INVOICE: 'Compilation Fee (Unaudit) Invoice',
  PY_MBRS_INVOICE: 'MBRS Conversion Fee Invoice',
  PY_TAX_INVOICE: 'Tax Fee Invoice',
  PY_MITRS_INVOICE: 'MITRS Submission Fee Invoice',
  PY_INVOICE_FEE_NOTE: 'Combined Invoice',
  CY_QUOTATION: 'CY Quotation',
  TU_AUDIT_CONFIRMATION: 'Audit Fee Confirmation',
  TU_COMPILATION_CONFIRMATION: 'Compilation Fee (Unaudit) Confirmation',
  TU_MBRS_CONFIRMATION: 'MBRS Conversion Fee Confirmation',
  TU_TAX_CONFIRMATION: 'Tax Fee Confirmation',
  TU_MITRS_CONFIRMATION: 'MITRS Submission Fee Confirmation',
  TU_COMBINED_CONFIRMATION: 'Combined Confirmation',
  OTHER: 'Other Financial Statement',
};

const FS_DOC_CATEGORIES: DocumentCategory[] = ['CY_DRAFT_FS', 'PY_AUDITED_FS', 'OTHER'];
const INVOICE_DOC_CATEGORIES: DocumentCategory[] = [
  'PY_AUDIT_INVOICE',
  'PY_COMPILATION_INVOICE',
  'PY_MBRS_INVOICE',
  'PY_TAX_INVOICE',
  'PY_MITRS_INVOICE',
  'PY_INVOICE_FEE_NOTE',
];
const TU_CONFIRMATION_DOC_CATEGORIES: DocumentCategory[] = [
  'TU_AUDIT_CONFIRMATION',
  'TU_COMPILATION_CONFIRMATION',
  'TU_MBRS_CONFIRMATION',
  'TU_TAX_CONFIRMATION',
  'TU_MITRS_CONFIRMATION',
  'TU_COMBINED_CONFIRMATION',
];

export const EngagementWorkspace: React.FC<EngagementWorkspaceProps> = ({
  engagement,
  approverBaseline,
  currentUser,
  roster,
  timeEntries,
  auditLogs,
  onBack,
  onUpdateEngagement,
  onSaveDraft,
  onSaveApproverAmendments,
  onSubmitEngagement,
  onLevel1Approve,
  onLevel1Return,
  onLevel2Approve,
  onReviseConfirmedFee,
  onLevel2Return,
  onUpdateExtension,
  onOpenIndependenceModal,
  onOpenTimeLedger,
  onFeeLetterDownload,
  onToggleWorkCompleted,
  partnerPasswordConfigured,
  onClaimPartnerPassword,
  onDeleteEngagement,
  onResetBudgetHours,
}) => {
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [extractNotes, setExtractNotes] = useState('');
  const [pdfModalMode, setPdfModalMode] = useState<PdfDocumentMode | null>(null);
  const [showLetterModal, setShowLetterModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<EngagementDocument | null>(null);
  const [isZippingDocs, setIsZippingDocs] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [clientDetailsSavedAt, setClientDetailsSavedAt] = useState('');
  const [amendmentsSavedAt, setAmendmentsSavedAt] = useState('');
  const [l1Notes, setL1Notes] = useState(engagement.approvals.manager_notes || '');
  const [l1ReturnNote, setL1ReturnNote] = useState('');
  const [l1Verifying, setL1Verifying] = useState(false);
  const [extEditing, setExtEditing] = useState<{
    key: MilestoneStep['key'];
    tier: 'FIRST' | 'SECOND' | 'ACTUAL';
    date: string;
    reason: string;
  } | null>(null);

  const allowedDepartments = useMemo(
    () => getAllowedDepartmentsForCreation(currentUser),
    [currentUser]
  );

  const selectedFeeCategories = getSelectedTargetFeeCategories(engagement);
  const isOtherFeeSelected = selectedFeeCategories.includes('OTHER_FEE');
  const otherFeeDisplayLabel = getOtherFeeDisplayLabel(engagement.client_info.other_fee_description);
  const missingOtherFeeName =
    isOtherFeeSelected && !engagement.client_info.other_fee_description?.trim();

  const handleExplicitSaveDraft = () => {
    if (
      engagement.status === 'DRAFT' &&
      !isDepartmentAllowedForUser(currentUser, engagement.department)
    ) {
      onSaveDraft(engagement);
      return;
    }
    if (missingOtherFeeName) {
      onSaveDraft(engagement);
      return;
    }
    onSaveDraft(engagement);
    setLastSavedAt(
      new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })
    );
  };

  const isAudit = engagement.department === 'AUDIT';
  const firmEntity = getDepartmentFirmEntity(engagement.department);
  const access = evaluateEngagementAccess(currentUser, engagement);
  const readOnly = !(access.canEditDraft || access.canEditAsApprover);

  const computePendingAmendmentsNow = (): ApproverAmendmentEntry[] => {
    if (!access.canEditAsApprover || !approverBaseline) return [];
    if (
      engagement.status !== 'PENDING_LEVEL_1' &&
      engagement.status !== 'PENDING_LEVEL_2'
    ) {
      return [];
    }
    return computeApproverAmendments(
      approverBaseline,
      engagement,
      currentUser,
      roster,
      engagement.status
    );
  };

  const pendingAmendments = useMemo(() => {
    if (!access.canEditAsApprover || !approverBaseline) return [];
    if (
      engagement.status !== 'PENDING_LEVEL_1' &&
      engagement.status !== 'PENDING_LEVEL_2'
    ) {
      return [];
    }
    return computeApproverAmendments(
      approverBaseline,
      engagement,
      currentUser,
      roster,
      engagement.status
    );
  }, [access.canEditAsApprover, approverBaseline, engagement, currentUser, roster]);

  const handleSaveApproverAmendmentsClick = () => {
    const entries = computePendingAmendmentsNow();
    if (entries.length === 0) return;
    onSaveApproverAmendments(engagement, entries);
    setAmendmentsSavedAt(
      new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })
    );
  };

  const liveRateForPool =
    engagement.time_budget.charge_out_rate ||
    getExecutorRateForTier(engagement.time_budget.executor_tier);
  const liveActivePoolBreakdown = computeActiveFeePoolBreakdown(engagement);
  const livePoolHours = calculateHourBudgetBreakdown(
    liveActivePoolBreakdown.activeFeePool,
    liveRateForPool
  );

  const isOverCap =
    isAudit &&
    livePoolHours.plannableSectionCapHours > 0 &&
    engagement.time_budget.total_planned_hours > livePoolHours.plannableSectionCapHours;

  const recalcWithBudget = (draft: AuditEngagement): AuditEngagement => {
    const rate = getExecutorRateForTier(draft.time_budget.executor_tier);
    const activeFee = computeActiveEngagementFee(draft);
    const breakdown = calculateHourBudgetBreakdown(activeFee, rate);
    return {
      ...draft,
      updated_at: new Date().toISOString(),
      time_budget: {
        ...draft.time_budget,
        charge_out_rate: rate,
        active_engagement_fee: activeFee,
        total_allowable_hours: breakdown.totalAllowableHours,
        clear_review_reserve_hours: breakdown.clearReviewReserveHours,
        allowed_hours_cap: breakdown.plannableSectionCapHours,
      },
    };
  };

  const handleDepartmentChange = (dept: Department) => {
    if (readOnly || engagement.status !== 'DRAFT') return;
    if (!isDepartmentAllowedForUser(currentUser, dept)) return;
    const sections =
      dept === 'AUDIT' ? createEmpty26Sections() : createAccountsFinanceSections(dept);
    const next = recalcWithBudget({
      ...engagement,
      department: dept,
      client_info: {
        ...engagement.client_info,
        file_number: dept === 'AUDIT' ? engagement.client_info.file_number || '' : undefined,
        audit_start_year: engagement.client_info.audit_start_year || '',
        target_fee_category:
          dept === 'AUDIT'
            ? engagement.client_info.target_fee_category || 'AUDIT_FEE'
            : engagement.client_info.target_fee_category,
        target_fee_categories:
          dept === 'AUDIT'
            ? engagement.client_info.target_fee_categories &&
              engagement.client_info.target_fee_categories.length > 0
              ? engagement.client_info.target_fee_categories
              : ['AUDIT_FEE']
            : engagement.client_info.target_fee_categories,
      },
      time_budget: {
        ...engagement.time_budget,
        total_planned_hours: 0,
        sections,
      },
      independence:
        dept === 'AUDIT'
          ? {
              ...engagement.independence,
              declaration_date:
                engagement.independence.declaration_date || new Date().toISOString().slice(0, 10),
            }
          : {
              generated_at: '',
              declaration_date: undefined,
              declarations: [],
            },
    });
    onUpdateEngagement(next);
  };

  const uploadFilesWithCategory = (
    files: FileList | File[],
    category: DocumentCategory,
    replaceDocId?: string
  ) => {
    const validFiles = Array.from(files).filter((file) => file.size <= 25 * 1024 * 1024);
    if (validFiles.length === 0) return;

    Promise.all(
      validFiles.map(async (file) => {
        const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const mimeType = file.type || 'application/octet-stream';
        const { storageKey, slotCategory } = await saveEngagementFileToIndexedDB(
          engagement.engagement_id,
          {
            id: docId,
            category,
            file_name: file.name,
            mime_type: mimeType,
            file_size_bytes: file.size,
          },
          file
        );

        return {
          id: docId,
          file_name: file.name,
          category,
          slot_category: slotCategory,
          storage_key: storageKey,
          mime_type: mimeType,
          file_size_bytes: file.size,
          data_url: '',
          uploaded_by_id: currentUser.id,
          uploaded_by_name: currentUser.name,
          uploaded_at: new Date().toISOString(),
        } satisfies EngagementDocument;
      })
    ).then(async (newDocs) => {
      if (replaceDocId) {
        const oldDoc = engagement.documents.find((d) => d.id === replaceDocId);
        if (oldDoc) {
          await deleteEngagementFileFromIndexedDB(oldDoc, engagement.engagement_id);
        }
      }
      const baseDocs = replaceDocId
        ? engagement.documents.filter((d) => d.id !== replaceDocId)
        : engagement.documents;
      onUpdateEngagement({
        ...engagement,
        updated_at: new Date().toISOString(),
        documents: [...baseDocs, ...newDocs],
      });
    });
  };

  const handleDeleteDocument = async (doc: EngagementDocument) => {
    if (readOnly) return;
    await deleteEngagementFileFromIndexedDB(doc, engagement.engagement_id);
    onUpdateEngagement({
      ...engagement,
      updated_at: new Date().toISOString(),
      documents: engagement.documents.filter((d) => d.id !== doc.id),
    });
  };

  const handleBulkZipDownload = async () => {
    if (engagement.documents.length === 0 || isZippingDocs) return;
    setIsZippingDocs(true);
    try {
      await downloadAllEngagementDocsAsZip(engagement);
    } finally {
      setIsZippingDocs(false);
    }
  };

  const renderDocumentChip = (
    doc: EngagementDocument,
    options?: { allowReplace?: boolean; badgeOverride?: string }
  ) => {
    const categoryLabel = options?.badgeOverride || DOC_CATEGORY_LABELS[doc.category];
    return (
      <div
        key={doc.id}
        className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded bg-[#76ABAE]/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#303841] shrink-0">
              {categoryLabel}
            </span>
            <p className="truncate font-semibold text-[#303841]" title={doc.file_name}>
              {doc.file_name}
            </p>
          </div>
          <p className="text-[10px] text-[#303841]/60">
            {formatFileSizeLabel(doc.file_size_bytes)} · {doc.uploaded_by_name} ·{' '}
            {formatDateDisplay(doc.uploaded_at.slice(0, 10))}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewDoc(doc)}
            className="inline-flex items-center gap-1 rounded border border-[#76ABAE]/60 bg-[#76ABAE]/10 px-2 py-0.5 text-[10px] font-semibold text-[#303841] hover:bg-[#76ABAE]/25"
            title="Preview document"
          >
            <Eye className="h-3 w-3 text-[#303841]" />
            Preview
          </button>
          <button
            type="button"
            onClick={() => void triggerDocumentDownload(doc, engagement.engagement_id)}
            className="inline-flex items-center gap-1 rounded border border-[#303841]/20 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#303841] hover:bg-[#EFE8DD]"
            title="Download file"
          >
            <Download className="h-3 w-3 text-[#76ABAE]" />
            Download
          </button>
          {!readOnly && options?.allowReplace && (
            <label className="cursor-pointer rounded border border-[#303841]/20 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#303841] hover:bg-[#EFE8DD]">
              Replace
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleUploadQuotationFiles(e.target.files, doc.id);
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => void handleDeleteDocument(doc)}
              className="rounded p-1 text-[#FF5722] hover:bg-[#FF5722]/10"
              aria-label={`Remove ${doc.file_name}`}
              title="Remove file"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const handleUploadQuotationFiles = (files: FileList | File[], replaceDocId?: string) => {
    if (readOnly) return;
    uploadFilesWithCategory(files, 'CY_QUOTATION', replaceDocId);
  };

  const addressLines = getCompanyAddressLines(engagement.client_info);

  const markClientDetailsSaved = () => {
    setClientDetailsSavedAt(
      new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })
    );
  };

  const handleUpdateClientParticulars = (
    patch: Partial<
      Pick<
        AuditEngagement['client_info'],
        | 'registration_no'
        | 'audit_start_year'
        | 'company_address_line1'
        | 'company_address_line2'
        | 'company_address_line3'
        | 'company_address_line4'
        | 'company_address'
      >
    >
  ) => {
    const now = new Date().toISOString();
    onUpdateEngagement({
      ...engagement,
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Details Updated',
      client_info: {
        ...engagement.client_info,
        ...patch,
      },
    });
    markClientDetailsSaved();
  };

  const handleAddressLineChange = (lineIndex: 0 | 1 | 2 | 3, value: string) => {
    const nextLines: [string, string, string, string] = [...addressLines] as [
      string,
      string,
      string,
      string
    ];
    nextLines[lineIndex] = value;
    handleUpdateClientParticulars({
      company_address_line1: nextLines[0],
      company_address_line2: nextLines[1],
      company_address_line3: nextLines[2],
      company_address_line4: nextLines[3],
      company_address: nextLines
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n'),
    });
  };

  const handleSaveClientDetailsClick = () => {
    const trimmedLines: [string, string, string, string] = [
      addressLines[0].trim(),
      addressLines[1].trim(),
      addressLines[2].trim(),
      addressLines[3].trim(),
    ];
    handleUpdateClientParticulars({
      registration_no: (engagement.client_info.registration_no || '').trim(),
      audit_start_year: (engagement.client_info.audit_start_year || '').trim(),
      company_address_line1: trimmedLines[0],
      company_address_line2: trimmedLines[1],
      company_address_line3: trimmedLines[2],
      company_address_line4: trimmedLines[3],
      company_address: trimmedLines.filter(Boolean).join('\n'),
    });
  };

  const handleAiAutoFill = async (docsToExtract: EngagementDocument[] = engagement.documents) => {
    if (docsToExtract.length === 0) return;
    setIsExtracting(true);
    setExtractError('');
    setExtractNotes('');
    try {
      const hydratedDocs = await hydrateDocumentsWithDataUrls(
        engagement.engagement_id,
        docsToExtract
      );
      const ext = await extractFinancialsFromEngagementDocs(hydratedDocs);
      const next = recalcWithBudget({
        ...engagement,
        client_info: {
          ...engagement.client_info,
          client_name: ext.client_name || engagement.client_info.client_name,
          registration_no: ext.registration_no || engagement.client_info.registration_no,
          fye_date: ext.fye_date || engagement.client_info.fye_date,
        },
        financials: {
          cy_revenue: ext.cy_revenue || engagement.financials.cy_revenue,
          py_revenue: ext.py_revenue || engagement.financials.py_revenue,
          cy_assets: ext.cy_assets || engagement.financials.cy_assets,
          py_assets: ext.py_assets || engagement.financials.py_assets,
          cy_expenses: ext.cy_expenses || engagement.financials.cy_expenses,
          py_expenses: ext.py_expenses || engagement.financials.py_expenses,
        },
        prior_fees: {
          ...engagement.prior_fees,
          py_audit_fee:
            !engagement.prior_fees.newly_incorporated && ext.py_audit_fee
              ? ext.py_audit_fee
              : engagement.prior_fees.py_audit_fee,
          py_tax_fee:
            !engagement.prior_fees.tax_agent_external && ext.py_tax_fee
              ? ext.py_tax_fee
              : engagement.prior_fees.py_tax_fee,
          py_compilation_fee:
            !engagement.prior_fees.compilation_na && ext.py_compilation_fee
              ? ext.py_compilation_fee
              : engagement.prior_fees.py_compilation_fee,
        },
        quotation:
          (ext.quoted_audit_fee && ext.quoted_audit_fee > 0) ||
          (ext.quoted_tax_fee && ext.quoted_tax_fee > 0) ||
          (ext.quoted_compilation_fee && ext.quoted_compilation_fee > 0)
            ? {
                ...engagement.quotation,
                quotation_issued: true,
                quotation_type:
                  engagement.quotation.quotation_type === 'NONE'
                    ? 'FIXED'
                    : engagement.quotation.quotation_type,
                fixed_audit_fee: ext.quoted_audit_fee || engagement.quotation.fixed_audit_fee,
                fixed_tax_fee: ext.quoted_tax_fee || engagement.quotation.fixed_tax_fee,
                fixed_compilation_fee:
                  ext.quoted_compilation_fee || engagement.quotation.fixed_compilation_fee || 0,
              }
            : engagement.quotation,
        tu_confirmed_fees: {
          accounts_done_by_tu: Boolean(engagement.tu_confirmed_fees?.accounts_done_by_tu),
          audit_fee_na: Boolean(engagement.tu_confirmed_fees?.audit_fee_na),
          audit_fee:
            !engagement.tu_confirmed_fees?.audit_fee_na && ext.tu_confirmed_audit_fee
              ? ext.tu_confirmed_audit_fee
              : engagement.tu_confirmed_fees?.audit_fee ?? 0,
          accountancy_fee_na: Boolean(engagement.tu_confirmed_fees?.accountancy_fee_na),
          accountancy_fee: engagement.tu_confirmed_fees?.accountancy_fee ?? 0,
          compilation_fee_na: Boolean(engagement.tu_confirmed_fees?.compilation_fee_na),
          compilation_fee:
            !engagement.tu_confirmed_fees?.compilation_fee_na &&
            ext.tu_confirmed_compilation_fee
              ? ext.tu_confirmed_compilation_fee
              : engagement.tu_confirmed_fees?.compilation_fee ?? 0,
          mbrs_fee: engagement.tu_confirmed_fees?.mbrs_fee ?? 0,
          tax_fee_na: Boolean(engagement.tu_confirmed_fees?.tax_fee_na),
          tax_fee:
            !engagement.tu_confirmed_fees?.tax_fee_na && ext.tu_confirmed_tax_fee
              ? ext.tu_confirmed_tax_fee
              : engagement.tu_confirmed_fees?.tax_fee ?? 0,
          mitrs_fee: engagement.tu_confirmed_fees?.mitrs_fee ?? 0,
          other_fee: engagement.tu_confirmed_fees?.other_fee ?? 0,
        },
      });
      onUpdateEngagement(next);
      setExtractNotes(ext.extraction_notes || 'Financial figures extracted successfully via Gemini 2.5 Flash.');
    } catch (err: any) {
      setExtractError(err?.message || 'Unable to extract figures from uploaded files.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleL1VerifyDocs = async () => {
    setL1Verifying(true);
    try {
      const hydratedDocs = await hydrateDocumentsWithDataUrls(
        engagement.engagement_id,
        engagement.documents
      );
      const result: AiVerificationResult = await verifyEngagementDocsWithAi({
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
      onUpdateEngagement({ ...engagement, ai_verification: result });
    } catch (err: any) {
      setExtractError(err?.message || 'AI verification check failed.');
    } finally {
      setL1Verifying(false);
    }
  };

  const syncTimeBudgetForLeadExecutor = (
    base: AuditEngagement,
    leadStaff: StaffMember | undefined
  ): AuditEngagement['time_budget'] => {
    if (!leadStaff) return base.time_budget;
    const tier = leadStaff.executor_tier || 'L1';
    const rate = getExecutorRateForTier(tier);
    const activeFee = computeActiveEngagementFee(base);
    const hourBreakdown = calculateHourBudgetBreakdown(activeFee, rate);
    return {
      ...base.time_budget,
      executor_tier: tier,
      charge_out_rate: rate,
      active_engagement_fee: activeFee,
      total_allowable_hours: hourBreakdown.totalAllowableHours,
      clear_review_reserve_hours: hourBreakdown.clearReviewReserveHours,
      allowed_hours_cap: hourBreakdown.plannableSectionCapHours,
    };
  };

  const toggleExecutorMember = (memberId: string) => {
    if (readOnly) return;
    const current = engagement.team_assignment.pic_ids || [];
    const nextList = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];

    const nextLeadId = nextList.includes(engagement.team_assignment.lead_pic_id)
      ? engagement.team_assignment.lead_pic_id
      : nextList[0] || '';
    const nextLead = roster.find((s) => s.id === nextLeadId);

    const nextEngagement: AuditEngagement = {
      ...engagement,
      updated_at: new Date().toISOString(),
      team_assignment: {
        ...engagement.team_assignment,
        pic_ids: nextList,
        lead_pic_id: nextLead?.id || '',
        lead_pic_name: nextLead?.name || '',
        lead_pic_email: nextLead?.email || '',
      },
    };
    nextEngagement.time_budget = syncTimeBudgetForLeadExecutor(nextEngagement, nextLead);
    onUpdateEngagement(nextEngagement);
  };

  const toggleFirstReviewerMember = (memberId: string) => {
    if (readOnly) return;
    const current = engagement.team_assignment.first_reviewer_ids || [];
    const nextList = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];
    onUpdateEngagement({
      ...engagement,
      updated_at: new Date().toISOString(),
      team_assignment: {
        ...engagement.team_assignment,
        first_reviewer_ids: nextList,
      },
    });
  };

  const toggleSecondReviewerMember = (memberId: string) => {
    if (readOnly) return;
    const current = engagement.team_assignment.second_reviewer_ids || [];
    const nextList = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];
    const primaryMgrId = nextList.includes(engagement.team_assignment.manager_id || '')
      ? engagement.team_assignment.manager_id || ''
      : nextList[0] || '';
    const primaryMgr = roster.find((s) => s.id === primaryMgrId);
    onUpdateEngagement({
      ...engagement,
      updated_at: new Date().toISOString(),
      team_assignment: {
        ...engagement.team_assignment,
        second_reviewer_ids: nextList,
        manager_id: primaryMgr?.id || '',
        manager_name: primaryMgr?.name || '',
      },
    });
  };

  const toggleFinalReviewerMember = (memberId: string) => {
    if (readOnly) return;
    const current =
      engagement.team_assignment.final_reviewer_ids &&
      engagement.team_assignment.final_reviewer_ids.length > 0
        ? engagement.team_assignment.final_reviewer_ids
        : engagement.team_assignment.partner_id
        ? [engagement.team_assignment.partner_id]
        : [];
    const nextList = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];
    const primaryPartnerId = nextList.includes(engagement.team_assignment.partner_id || '')
      ? engagement.team_assignment.partner_id || ''
      : nextList[0] || '';
    const primaryPartner = roster.find((s) => s.id === primaryPartnerId);
    onUpdateEngagement({
      ...engagement,
      updated_at: new Date().toISOString(),
      team_assignment: {
        ...engagement.team_assignment,
        final_reviewer_ids: nextList,
        partner_id: primaryPartner?.id || '',
        partner_name: primaryPartner?.name || '',
      },
    });
  };

  const handleTargetDateChange = (newTarget: string) => {
    if (readOnly) return;
    const computed = computeAutoMilestones(newTarget, engagement.schedule.milestone_items);
    onUpdateEngagement({
      ...engagement,
      updated_at: new Date().toISOString(),
      schedule: {
        ...engagement.schedule,
        target_completion_date: newTarget,
        ...computed,
      },
    });
  };

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const liveExecutorRate =
    engagement.time_budget.charge_out_rate ||
    getExecutorRateForTier(engagement.time_budget.executor_tier);
  const rpg7BenchmarkFee = rpg7.recommendedMinFee;
  const rpg7FieldworkFeeBudget = Math.round(rpg7BenchmarkFee * 0.7);
  const rpg7HourBreakdown = calculateHourBudgetBreakdown(
    rpg7BenchmarkFee,
    liveExecutorRate
  );
  const getBasisRank = (
    basis: 'Gross Revenue' | 'Total Assets (Excl. Intangibles)' | 'Total Expenses'
  ): 1 | 2 | null => getRpg7BasisRank(rpg7, basis);

  const engTimeEntries = timeEntries.filter(
    (t) => t.engagement_id === engagement.engagement_id
  );
  const actualHours =
    Math.round(engTimeEntries.reduce((s, e) => s + e.hours, 0) * 10) / 10;
  const actualCost = Math.round(engTimeEntries.reduce((s, e) => s + e.cost_rm, 0));

  const indDeclarations = buildEffectiveIndependenceDeclarations(engagement, roster);
  const confirmedInd = indDeclarations.filter((d) => d.status === 'CONFIRMED').length;

  const workingDays = calculateWorkingDaysBetween(
    engagement.schedule.commencement_date,
    engagement.schedule.target_completion_date
  );

  const matchesDeptAndRole = (
    staff: StaffMember,
    role: 'EXECUTOR' | 'FIRST_REVIEWER' | 'SECOND_REVIEWER' | 'FINAL_REVIEWER',
    alreadySelectedIds: string[]
  ) =>
    alreadySelectedIds.includes(staff.id) ||
    (staff.is_active &&
      !staff.is_locked &&
      staff.departments.includes(engagement.department) &&
      hasEngagementRole(staff, role));

  const assignedExecutorIds = engagement.team_assignment.pic_ids || [];
  const assignedFirstReviewerIds = engagement.team_assignment.first_reviewer_ids || [];
  const assignedSecondReviewerIds = engagement.team_assignment.second_reviewer_ids || [];
  const assignedFinalReviewerIds: string[] =
    engagement.team_assignment.final_reviewer_ids &&
    engagement.team_assignment.final_reviewer_ids.length > 0
      ? engagement.team_assignment.final_reviewer_ids
      : engagement.team_assignment.partner_id
      ? [engagement.team_assignment.partner_id]
      : [];

  const availableExecutorStaff = roster.filter((s) =>
    matchesDeptAndRole(s, 'EXECUTOR', assignedExecutorIds)
  );
  const availableFirstReviewerStaff = roster.filter((s) =>
    matchesDeptAndRole(s, 'FIRST_REVIEWER', assignedFirstReviewerIds)
  );
  const availableSecondReviewerStaff = roster.filter((s) =>
    matchesDeptAndRole(s, 'SECOND_REVIEWER', assignedSecondReviewerIds)
  );
  const availableFinalReviewerStaff = roster.filter((s) =>
    matchesDeptAndRole(s, 'FINAL_REVIEWER', assignedFinalReviewerIds)
  );

  const hasExecutorAssigned = assignedExecutorIds.length > 0;
  const hasFirstReviewerAssigned = assignedFirstReviewerIds.length > 0;
  const hasSecondReviewerAssigned = assignedSecondReviewerIds.length > 0;
  const hasAnyReviewerAssigned = hasFirstReviewerAssigned || hasSecondReviewerAssigned;
  const hasFinalReviewerAssigned = assignedFinalReviewerIds.length > 0;

  const missingTeamSlots: string[] = [];
  if (!hasExecutorAssigned) missingTeamSlots.push('Executor');
  if (!hasAnyReviewerAssigned) {
    missingTeamSlots.push('1st Reviewer (Supervisor) or 2nd Reviewer (Manager)');
  }
  if (!hasFinalReviewerAssigned) {
    missingTeamSlots.push('Final Reviewer (Partner)');
  }
  const assignedTeamSlotsCount =
    (hasExecutorAssigned ? 1 : 0) +
    (hasFirstReviewerAssigned ? 1 : 0) +
    (hasSecondReviewerAssigned ? 1 : 0) +
    (hasFinalReviewerAssigned ? 1 : 0);
  const missingEngagementTeam = isAudit && missingTeamSlots.length > 0;

  const jobRef = getEngagementJobReference(engagement);
  const sanitizedAuditFileNumber = sanitizeAuditFileNumber(engagement.client_info.file_number);
  const missingAuditFileNumber = isAudit && !sanitizedAuditFileNumber;
  const missingFeeCategory = selectedFeeCategories.length === 0;

  const canSubmitValidation =
    Boolean(engagement.client_info.client_name.trim()) &&
    Boolean(engagement.client_info.fye_date) &&
    !missingAuditFileNumber &&
    !missingFeeCategory &&
    !missingOtherFeeName &&
    !missingEngagementTeam &&
    !isOverCap;

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#303841]/20 bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-md border border-[#303841]/20 p-2 text-[#303841] hover:bg-[#EFE8DD]"
            aria-label="Back to list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#76ABAE]">
              {firmEntity.displayWithReg}
              {firmEntity.credentialLine ? ` · ${firmEntity.credentialLine}` : ''}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-[#303841]">
                {engagement.client_info.client_name || 'New Engagement Sheet'}
              </h1>
              <span className="font-mono text-xs text-[#76ABAE] font-bold">
                {jobRef}
              </span>
            </div>
            <p className="text-xs text-[#303841]/70">
              {getDepartmentLabel(engagement.department)} Dept ·{' '}
              <strong>{getStatusLabel(engagement.status)}</strong> · Mode: {access.accessModeLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {engagement.status === 'DRAFT' && !readOnly && (
            allowedDepartments.length > 1 &&
            allowedDepartments.includes(engagement.department) ? (
              <select
                value={engagement.department}
                onChange={(e) => handleDepartmentChange(e.target.value as Department)}
                className="rounded-md border border-[#303841]/25 bg-[#EFE8DD]/40 px-2.5 py-1.5 text-xs font-semibold text-[#303841]"
              >
                {allowedDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    Department: {getDepartmentLabel(dept)}
                  </option>
                ))}
              </select>
            ) : (
              <span
                title="Locked to your assigned department"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/20 bg-[#EFE8DD]/55 px-2.5 py-1.5 text-xs font-semibold text-[#303841]"
              >
                <Lock className="h-3 w-3 text-[#303841]/60" />
                Department: {getDepartmentLabel(engagement.department)}
              </span>
            )
          )}

          {access.canEditDraft && (
            <button
              type="button"
              onClick={handleExplicitSaveDraft}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#76ABAE] bg-[#76ABAE]/15 px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#76ABAE]/30 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5 text-[#303841]" />
              {lastSavedAt ? `Save Draft (Saved ${lastSavedAt})` : 'Save Draft'}
            </button>
          )}

          {isAudit && (
            <button
              type="button"
              onClick={() => onOpenIndependenceModal(engagement.engagement_id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
            >
              <FileSignature className="h-3.5 w-3.5 text-[#76ABAE]" />
              Independence ({confirmedInd}/{indDeclarations.length} Signed)
            </button>
          )}

          <button
            type="button"
            onClick={() => setPdfModalMode('FEE_COMPUTATION')}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31] whitespace-nowrap"
          >
            <Calculator className="h-3.5 w-3.5 text-[#76ABAE]" />
            {isAudit ? 'Audit Fee Computation PDF' : 'Fee Computation PDF'}
          </button>

          {isAudit && (
            <button
              type="button"
              onClick={() => setPdfModalMode('TIME_COSTS_SHEET')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-[#76ABAE]" />
              Time Costs Sheet PDF
            </button>
          )}

          {isAudit && engagement.status === 'APPROVED_COMPLETED' && (
            <button
              type="button"
              onClick={() => setShowLetterModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#76ABAE] px-3.5 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#66989b] whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              Fee Proposal Letter
            </button>
          )}
        </div>
      </div>

      {/* Partner Confirmed & Approved Fees Compact Summary Strip (All Departments) */}
      {engagement.status === 'APPROVED_COMPLETED' && (() => {
        const breakdown = getConfirmedFeeBreakdown(engagement);
        const approvingPartner =
          engagement.approvals.partner_approver_name ||
          engagement.team_assignment.partner_name ||
          'Managing Partner';
        const approvedTimestamp = engagement.approvals.partner_approved_at
          ? formatDateDisplay(engagement.approvals.partner_approved_at)
          : '';
        const revisedPartner =
          engagement.approvals.partner_revised_by_name || approvingPartner;
        const revisedTimestamp = engagement.approvals.partner_revised_at
          ? formatDateDisplay(engagement.approvals.partner_revised_at)
          : '';
        const partnerRemarks = engagement.approvals.fee_variance_reason?.trim() || '';

        const renderLineItemValue = (item: (typeof breakdown.items)[number]) => {
          if (item.decisionMode === 'TO_BE_DECIDED') {
            return (
              <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309]">
                To be decided later
              </span>
            );
          }
          if (item.decisionMode === 'RANGE') {
            return (
              <strong className="font-mono font-semibold text-[#1E293B] tabular-nums whitespace-nowrap">
                {item.displayText}
              </strong>
            );
          }
          if (item.decisionMode === 'N_A') {
            return (
              <span className="inline-flex items-center rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B]">
                —
              </span>
            );
          }
          return (
            <strong className="font-mono font-semibold text-[#1E293B] tabular-nums whitespace-nowrap">
              {item.displayText}
            </strong>
          );
        };

        return (
          <div className="rounded-lg border border-[#BBF7D0] border-l-4 border-l-[#15803D] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#1E293B] shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="inline-flex items-center gap-1 rounded bg-white border border-[#BBF7D0] px-2 py-0.5 text-[11px] font-bold text-[#15803D]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />
                  Partner Approved:
                </span>
                {breakdown.items.map((item) => (
                  <React.Fragment key={item.category}>
                    <span className="text-[#15803D]/30">|</span>
                    <span className="inline-flex items-center gap-1">
                      <span className="text-[#64748B]">{item.shortLabel}:</span>
                      {renderLineItemValue(item)}
                    </span>
                  </React.Fragment>
                ))}
                <span className="text-[#15803D]/30">|</span>
                <span className="inline-flex items-center gap-1 rounded border border-[#FF5722]/35 bg-[#FFF5F2] px-2 py-0.5">
                  <span className="font-semibold text-[#303841]">Total Confirmed:</span>
                  <strong className="font-mono font-bold text-[#FF5722] tabular-nums whitespace-nowrap">
                    {breakdown.totalConfirmedDisplay}
                  </strong>
                </span>
              </div>
              <span className="text-[11px] text-[#303841]/75 whitespace-nowrap">
                {revisedTimestamp ? (
                  <>
                    Revised by <strong className="text-[#303841]">{revisedPartner}</strong> (
                    {revisedTimestamp})
                  </>
                ) : (
                  <>
                    Approved by <strong className="text-[#303841]">{approvingPartner}</strong>
                    {approvedTimestamp ? ` (${approvedTimestamp})` : ''}
                  </>
                )}
              </span>
            </div>
            {partnerRemarks && (
              <p className="mt-1.5 border-t border-[#76ABAE]/20 pt-1 text-[11px] text-[#303841]/75">
                <span className="font-semibold text-[#303841]">Remarks:</span> {partnerRemarks}
              </p>
            )}
          </div>
        );
      })()}

      {/* Approver Edit Mode Banner (Level 1 Manager & Level 2 Partner during pending review) */}
      {access.canEditAsApprover && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#76ABAE] bg-[#76ABAE]/15 px-5 py-3.5 text-xs text-[#303841]">
          <div className="flex items-start gap-2.5">
            <Edit3 className="h-4 w-4 text-[#303841] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#303841]">
                Approver Edit Mode Active — You may correct any inaccurate figures before approving
              </p>
              <p className="mt-0.5 text-[11px] text-[#303841]/75">
                {pendingAmendments.length > 0
                  ? `${pendingAmendments.length} unsaved field amendment${
                      pendingAmendments.length === 1 ? '' : 's'
                    } ready — MIA RPG 7 benchmarks, YoY variances, and allowable hours update live.`
                  : amendmentsSavedAt
                  ? `Amendments saved at ${amendmentsSavedAt} to the Approval & Amendment History Log.`
                  : 'All profile, comparative financial, prior fee, quotation, and budget fields are unlocked for direct correction during review.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pendingAmendments.length > 0 && approverBaseline && (
              <button
                type="button"
                onClick={() => onUpdateEngagement(structuredClone(approverBaseline))}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#FF5722]" />
                Discard Unsaved
              </button>
            )}
            <button
              type="button"
              disabled={pendingAmendments.length === 0}
              onClick={handleSaveApproverAmendmentsClick}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31] disabled:opacity-45 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5 text-[#76ABAE]" />
              {pendingAmendments.length > 0
                ? `Save Amendments (${pendingAmendments.length})`
                : 'Save Amendments'}
            </button>
          </div>
        </div>
      )}

      {/* Returned Banner */}
      {(engagement.status === 'RETURNED_BY_LEVEL_1' ||
        engagement.status === 'RETURNED_BY_LEVEL_2') &&
        engagement.approvals.last_return_note && (
          <div className="flex items-start gap-3 rounded-lg border border-[#FF5722]/45 bg-[#FF5722]/10 p-4 text-xs text-[#303841]">
            <RotateCcw className="h-4 w-4 text-[#FF5722] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#FF5722]">
                Returned by {engagement.approvals.last_returned_by}
              </p>
              <p className="mt-0.5">{engagement.approvals.last_return_note}</p>
              {engagement.approvals.return_origin === 'LEVEL_2' && (
                <p className="mt-1 font-semibold text-[#303841]">
                  Direct Resubmission Rule: Resubmitting routes directly back to Level 2 Partner (bypassing Level 1).
                </p>
              )}
            </div>
          </div>
        )}

      {/* Job Commencement Profile (Client & Engagement Metadata Only) */}
      <section
        id="section-job-profile"
        className="scroll-mt-6 rounded-lg border border-[#303841]/15 bg-white overflow-hidden"
      >
        <div className="bg-[#303841] px-6 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">
              {isAudit ? 'Job Commencement Profile' : 'Client Profile'}
            </h2>
            <p className="text-[11px] text-[#EFE8DD]/75">
              {firmEntity.displayWithReg} · {getDepartmentLabel(engagement.department)} Department
            </p>
          </div>
          {isAudit && (
            <span className="font-mono text-xs text-[#76ABAE] tabular-nums">
              Job Ref: {jobRef}
            </span>
          )}
        </div>

        <div className="p-6 space-y-5">
          {/* Client Name & FYE (+ Audit-Only File Number) */}
          <div className={`grid grid-cols-1 gap-4 ${isAudit ? 'sm:grid-cols-6' : 'sm:grid-cols-4'}`}>
            {isAudit && (
              <div>
                <label className="block text-xs font-semibold text-[#303841]">
                  File Number *
                </label>
                <div
                  className={`mt-1 flex items-stretch overflow-hidden rounded-md border border-[#303841]/25 focus-within:border-[#76ABAE] focus-within:ring-1 focus-within:ring-[#76ABAE] ${
                    readOnly ? 'bg-[#EFE8DD]/40' : 'bg-white'
                  }`}
                >
                  <span className="inline-flex items-center border-r border-[#303841]/15 bg-[#F8F6F2] px-2.5 font-mono text-xs font-bold text-[#303841] select-none">
                    AUD-
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    disabled={readOnly}
                    value={sanitizedAuditFileNumber}
                    onChange={(e) =>
                      onUpdateEngagement({
                        ...engagement,
                        client_info: {
                          ...engagement.client_info,
                          file_number: sanitizeAuditFileNumber(e.target.value),
                        },
                      })
                    }
                    placeholder="1088"
                    className="w-full min-w-0 bg-transparent px-2.5 py-2 font-mono text-xs text-[#303841] tabular-nums focus:outline-none disabled:cursor-not-allowed"
                  />
                </div>
                <p className="mt-1 font-mono text-[10px] text-[#76ABAE] tabular-nums">
                  Job Ref: <strong>{jobRef}</strong>
                </p>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#303841]">
                Company&apos;s Name *
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={engagement.client_info.client_name}
                onChange={(e) =>
                  onUpdateEngagement({
                    ...engagement,
                    client_info: { ...engagement.client_info, client_name: e.target.value },
                  })
                }
                placeholder="e.g. ABC MANUFACTURING SDN. BHD."
                className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] disabled:bg-[#EFE8DD]/40"
              />
            </div>

            <div className={isAudit ? 'sm:col-span-1' : ''}>
              <label className="block text-xs font-semibold text-[#303841]">
                Financial Year End (FYE) *
              </label>
              <input
                type="date"
                disabled={readOnly}
                value={engagement.client_info.fye_date}
                onChange={(e) =>
                  onUpdateEngagement({
                    ...engagement,
                    client_info: { ...engagement.client_info, fye_date: e.target.value },
                  })
                }
                className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs text-[#303841] disabled:bg-[#EFE8DD]/40"
              />
            </div>

            <div className={isAudit ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-[#303841]">
                Industry Classification
              </label>
              <select
                disabled={readOnly}
                value={engagement.client_info.industry}
                onChange={(e) =>
                  onUpdateEngagement({
                    ...engagement,
                    client_info: { ...engagement.client_info, industry: e.target.value },
                  })
                }
                className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs text-[#303841] disabled:bg-[#EFE8DD]/40"
              >
                {INDUSTRY_OPTIONS.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* All Departments (Audit, Accounts & Finance): Multi-Select Fee Type to be Confirmed * (5 Options) */}
          {(() => {
            const selectedCategories = getSelectedTargetFeeCategories(engagement);
            return (
              <div className="space-y-2.5 rounded-md border border-[#303841]/15 bg-[#EFE8DD]/25 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#303841]">
                      Fee Type to be Confirmed *
                    </p>
                    <p className="text-[11px] text-[#303841]/65">
                      Specify which fee(s) the Level 2 Partner needs to confirm (select one or more).
                    </p>
                  </div>
                  <span
                    className={`font-mono text-[10px] font-semibold ${
                      selectedCategories.length > 0 ? 'text-[#76ABAE]' : 'text-[#FF5722]'
                    }`}
                  >
                    {selectedCategories.length} selected
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {TARGET_FEE_CATEGORY_OPTIONS.map((opt) => {
                    const isChecked = selectedCategories.includes(opt.value);
                    return (
                      <label
                        key={opt.value}
                        className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          readOnly ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                        } ${
                          isChecked
                            ? 'border-[#76ABAE] bg-[#76ABAE]/15 text-[#303841]'
                            : 'border-[#303841]/20 bg-white text-[#303841]/80 hover:bg-[#EFE8DD]/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={readOnly}
                          checked={isChecked}
                          onChange={() => {
                            if (readOnly) return;
                            const nextCategories = sortTargetFeeCategories(
                              isChecked
                                ? selectedCategories.filter((c) => c !== opt.value)
                                : [...selectedCategories, opt.value]
                            );
                            const primaryFallback =
                              nextCategories.find(
                                (c) =>
                                  c === 'AUDIT_FEE' ||
                                  c === 'ACCOUNTANCY_FEE' ||
                                  c === 'COMPILATION_FEE'
                              ) ?? nextCategories[0];
                            onUpdateEngagement({
                              ...engagement,
                              client_info: {
                                ...engagement.client_info,
                                target_fee_categories: nextCategories,
                                target_fee_category: primaryFallback,
                              },
                            });
                          }}
                          className="h-3.5 w-3.5 rounded border-[#303841]/35 accent-[#303841]"
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
                {isOtherFeeSelected && (
                  <div className="pt-2.5 border-t border-[#303841]/12 space-y-1">
                    <label className="block text-xs font-semibold text-[#303841]">
                      Specify Other Fee Name *
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={engagement.client_info.other_fee_description || ''}
                      onChange={(e) =>
                        onUpdateEngagement({
                          ...engagement,
                          client_info: {
                            ...engagement.client_info,
                            other_fee_description: e.target.value,
                          },
                        })
                      }
                      placeholder="e.g. Secretarial Fee, SSM Filing Fee, Special Review Fee"
                      className={`w-full rounded-md border bg-white px-3 py-2 text-xs text-[#303841] placeholder:text-[#94A3B8] focus:outline-none disabled:bg-[#EFE8DD]/40 ${
                        missingOtherFeeName
                          ? 'border-[#DC2626] ring-1 ring-[#DC2626]/25 focus:border-[#DC2626]'
                          : 'border-[#303841]/25 focus:border-[#76ABAE]'
                      }`}
                    />
                    {missingOtherFeeName && (
                      <p className="text-[11px] font-semibold text-[#DC2626]">
                        Please specify the fee name for &ldquo;Others&rdquo;.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Engagement Team Assignment (Audit Only — Hidden for Accounts & Finance) */}
          {isAudit && (
          <div className="rounded-md border border-[#303841]/15 bg-[#EFE8DD]/25 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD5] pb-2.5">
              <div>
                <p className="text-xs font-bold text-[#303841]">
                  Engagement Team *
                </p>
                <p className="text-[11px] text-[#303841]/65">
                  Assign Executor, Final Reviewer (Partner), and at least one Reviewer (Supervisor and/or Manager). Controls row-level visibility, Independence e-sign, and Time Cost Ledger rates.
                </p>
              </div>
              <span
                title={
                  missingEngagementTeam
                    ? `Missing: ${missingTeamSlots.join(', ')}`
                    : `Team complete (${assignedTeamSlotsCount} of 4 slots assigned)`
                }
                className={`rounded border px-2.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${
                  missingEngagementTeam
                    ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                    : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                }`}
              >
                {missingEngagementTeam
                  ? `Incomplete Team (${assignedTeamSlotsCount} / 4)`
                  : `Team Complete (${assignedTeamSlotsCount} / 4 Slots)`}
              </span>
            </div>

            {!hasAnyReviewerAssigned && (
              <div className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] font-medium text-[#B45309]">
                Assign at least one reviewer: 1st Reviewer (Supervisor) or 2nd Reviewer (Manager).
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4 text-xs">
              {(
                [
                  {
                    key: 'EXECUTOR',
                    title: 'Executor *',
                    helperLabel: '',
                    isSlotMissing: !hasExecutorAssigned,
                    staffList: availableExecutorStaff,
                    selectedIds: assignedExecutorIds,
                    onToggle: toggleExecutorMember,
                    getRateLabel: (staff: StaffMember) =>
                      `${staff.executor_tier} · RM ${getExecutorRateForTier(staff.executor_tier)}/h`,
                    emptyText: `No active ${getDepartmentLabel(engagement.department)} Executors.`,
                  },
                  {
                    key: 'FIRST_REVIEWER',
                    title: '1st Reviewer (Supervisor)',
                    helperLabel: '(Optional if 2nd Reviewer ticked)',
                    isSlotMissing: !hasAnyReviewerAssigned,
                    staffList: availableFirstReviewerStaff,
                    selectedIds: assignedFirstReviewerIds,
                    onToggle: toggleFirstReviewerMember,
                    getRateLabel: () => 'RM 90/h',
                    emptyText: `No active ${getDepartmentLabel(engagement.department)} 1st Reviewers.`,
                  },
                  {
                    key: 'SECOND_REVIEWER',
                    title: '2nd Reviewer (Manager)',
                    helperLabel: '(Optional if 1st Reviewer ticked)',
                    isSlotMissing: !hasAnyReviewerAssigned,
                    staffList: availableSecondReviewerStaff,
                    selectedIds: assignedSecondReviewerIds,
                    onToggle: toggleSecondReviewerMember,
                    getRateLabel: () => 'RM 90/h',
                    emptyText: `No active ${getDepartmentLabel(engagement.department)} 2nd Reviewers.`,
                  },
                  {
                    key: 'FINAL_REVIEWER',
                    title: 'Final Reviewer (Partner) *',
                    helperLabel: '',
                    isSlotMissing: !hasFinalReviewerAssigned,
                    staffList: availableFinalReviewerStaff,
                    selectedIds: assignedFinalReviewerIds,
                    onToggle: toggleFinalReviewerMember,
                    getRateLabel: () => 'RM 100/h',
                    emptyText: `No active ${getDepartmentLabel(engagement.department)} Final Reviewers.`,
                  },
                ] as const
              ).map((slot) => {
                const count = slot.selectedIds.length;
                return (
                  <div
                    key={slot.key}
                    className={`flex flex-col rounded-md border bg-white p-3 space-y-2.5 ${
                      slot.isSlotMissing ? 'border-[#FDE68A]' : 'border-[#E2DDD5]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-[#EFE8DD] pb-2">
                      <div className="min-w-0">
                        <span className="block text-[11px] font-bold text-[#303841] leading-tight">
                          {slot.title}
                        </span>
                        {slot.helperLabel && (
                          <span className="mt-0.5 block text-[10px] font-normal text-[#303841]/55 leading-tight">
                            {slot.helperLabel}
                          </span>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold whitespace-nowrap ${
                          count > 0
                            ? 'border-[#76ABAE]/40 bg-[#76ABAE]/12 text-[#303841]'
                            : slot.isSlotMissing
                            ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                            : 'border-[#E2DDD5] bg-[#F8F6F2] text-[#303841]/60'
                        }`}
                      >
                        {count} selected
                      </span>
                    </div>

                    {slot.staffList.length === 0 ? (
                      <p className="text-[11px] italic text-[#64748B] py-1">
                        {slot.emptyText}
                      </p>
                    ) : (
                      <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                        {slot.staffList.map((staff) => {
                          const checked = slot.selectedIds.includes(staff.id);
                          return (
                            <label
                              key={staff.id}
                              className={`flex items-start gap-2 rounded px-1.5 py-1 text-[11px] transition-colors ${
                                checked ? 'bg-[#EFE8DD]/45' : 'hover:bg-[#F8F6F2]'
                              } ${readOnly ? 'opacity-75 cursor-default' : 'cursor-pointer'}`}
                            >
                              <input
                                type="checkbox"
                                disabled={readOnly}
                                checked={checked}
                                onChange={() => slot.onToggle(staff.id)}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[#303841]"
                              />
                              <span className="min-w-0 leading-snug text-[#303841]">
                                <span className="font-medium">{staff.name}</span>{' '}
                                <span className="font-mono text-[10px] text-[#64748B] whitespace-nowrap">
                                  ({slot.getRateLabel(staff)})
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Client Particulars for Letters & PDFs (Audit Only — Always Editable Across All Statuses) */}
          {isAudit && (
            <div className="rounded-md border border-[#E2DDD5] bg-[#F8F6F2] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD5] pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold text-[#303841]">
                    Client Particulars (Letters &amp; Working Paper Header)
                  </p>
                  <span className="inline-flex items-center rounded border border-[#76ABAE]/45 bg-[#76ABAE]/12 px-2 py-0.5 text-[10px] font-semibold text-[#303841]">
                    Always editable · Auto-synced
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {clientDetailsSavedAt && (
                    <span className="inline-flex items-center gap-1 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-semibold text-[#15803D]">
                      <CheckCircle2 className="h-3 w-3" />
                      Saved {clientDetailsSavedAt}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveClientDetailsClick}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:border-[#76ABAE] hover:bg-[#F8FAFC] transition-colors"
                  >
                    <Save className="h-3 w-3 text-[#76ABAE]" />
                    Save Client Details
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="sm:col-span-5 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">
                      Company Registration Number
                    </label>
                    <input
                      type="text"
                      value={engagement.client_info.registration_no || ''}
                      onChange={(e) =>
                        handleUpdateClientParticulars({
                          registration_no: e.target.value,
                        })
                      }
                      placeholder="e.g. 201501009311 (1134643-W)"
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#76ABAE] focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-[#64748B]">
                      Inserted as &ldquo;Company No.:&rdquo; in Proposed Fee Letter &amp; PDF header.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#303841]">
                      Year Started Handling Audit
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={engagement.client_info.audit_start_year || ''}
                      onChange={(e) =>
                        handleUpdateClientParticulars({
                          audit_start_year: e.target.value.replace(/[^0-9]/g, '').slice(0, 4),
                        })
                      }
                      placeholder="e.g. 2019"
                      className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-xs tabular-nums text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#76ABAE] focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-[#64748B]">
                      Populates &ldquo;since year [Year]&rdquo; in letter paragraph 3 &amp; PDF header.
                    </p>
                  </div>
                </div>

                <div className="sm:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-[#303841]">
                      Company&apos;s Address
                    </label>
                    <span className="text-[10px] text-[#64748B]">
                      Non-empty lines appear sequentially in the fee letter
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-2">
                    {[
                      {
                        idx: 0 as const,
                        label: 'Address Line 1',
                        placeholder: 'Unit / Lot / Street address',
                      },
                      {
                        idx: 1 as const,
                        label: 'Address Line 2',
                        placeholder: 'Taman / Industrial Park / Building',
                      },
                      {
                        idx: 2 as const,
                        label: 'Address Line 3',
                        placeholder: 'Postcode & City, State',
                      },
                      {
                        idx: 3 as const,
                        label: 'Address Line 4',
                        placeholder: '',
                      },
                    ].map((field) => (
                      <div key={field.label} className="flex items-center gap-2.5">
                        <label className="w-24 shrink-0 text-[11px] font-semibold text-[#303841]/80">
                          {field.label}
                        </label>
                        <input
                          type="text"
                          aria-label={field.label}
                          value={addressLines[field.idx]}
                          onChange={(e) => handleAddressLineChange(field.idx, e.target.value)}
                          placeholder={field.placeholder}
                          className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#1E293B] placeholder:text-[#94A3B8] focus:border-[#76ABAE] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Comparative Financials & Supporting Documents (Merged Side-by-Side Tables + Uploads + Benchmark) */}
      <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#303841] px-6 py-3.5 text-white">
          <div>
            <h2 className="text-sm font-bold">
              Comparative Financials &amp; Supporting Documents
            </h2>
            <p className="text-xs text-[#EFE8DD]/75">
              Enter comparative financials &amp; prior fees alongside supporting uploads, or extract directly with AI Auto-Fill ·{' '}
              <span className="inline-flex items-center gap-1.5 font-mono text-[#76ABAE] font-semibold">
                <span>RPG 7 Min: {formatRM(rpg7BenchmarkFee)}</span>
                {rpg7.isMinFloorApplied && (
                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-sans text-[9px] font-semibold uppercase tracking-wide text-[#B45309]">
                    Min RM 800 Floor
                  </span>
                )}
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={readOnly || isExtracting || engagement.documents.length === 0}
            onClick={() => handleAiAutoFill()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-45 whitespace-nowrap shadow-sm"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#EFE8DD]" />
            {isExtracting ? 'Extracting with Gemini 2.5 Flash...' : 'AI Auto-Fill from Uploaded Documents'}
          </button>
        </div>

        <div className="p-6 space-y-6">
          {extractNotes && (
            <div className="rounded-md border border-[#76ABAE]/45 bg-[#76ABAE]/10 p-3 text-xs text-[#303841]">
              <strong>AI Extraction Note:</strong> {extractNotes}
            </div>
          )}

          {extractError && (
            <div className="rounded-md border border-[#FF5722]/45 bg-[#FF5722]/10 p-3 text-xs text-[#303841]">
              {extractError}
            </div>
          )}

          {/* Part A — Financial Figures Side-by-Side Table + Client's Financial Statements Upload */}
          <div id="section-part-a" className="scroll-mt-6 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                Part A — Comparative Financial Figures
              </h3>
              <span className="text-[11px] text-[#303841]/60">
                Figures exclude goodwill/intangibles (Assets) and cost of sales (OpEx)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
              {/* Left Side: 5-Column Financial Table */}
              <div className="lg:col-span-8 overflow-x-auto rounded-md border border-[#E2DDD5]">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F8F6F2] text-[#303841] border-b border-[#E2DDD5]">
                      <th className="px-3.5 py-2.5 text-left font-bold min-w-[165px]">
                        Description
                      </th>
                      <th className="px-2 py-2.5 text-right font-bold w-28">
                        Current Year (CY RM)
                      </th>
                      <th className="px-2 py-2.5 text-right font-bold w-28">
                        Prior Year (PY RM)
                      </th>
                      <th className="px-2.5 py-2.5 text-right font-bold w-32">
                        Increase / (Decrease)
                      </th>
                      <th className="px-3 py-2.5 text-right font-bold w-32">
                        RPG 7 Benchmark (RM)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DDD5]">
                    {/* Row 3: Total Revenue */}
                    {(() => {
                      const revVar = calculateFinancialVariance(
                        engagement.financials.cy_revenue,
                        engagement.financials.py_revenue
                      );
                      const revRank = getBasisRank('Gross Revenue');
                      return (
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-3 align-top">
                            <p className="font-bold text-[#303841]">Total Revenue</p>
                          </td>
                          <td className="px-2 py-3 align-top">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Total Revenue Current Year (CY RM)"
                              value={engagement.financials.cy_revenue}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    financials: {
                                      ...engagement.financials,
                                      cy_revenue: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                          <td className="px-2 py-3 align-top">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Total Revenue Prior Year (PY RM)"
                              value={engagement.financials.py_revenue}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    financials: {
                                      ...engagement.financials,
                                      py_revenue: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                            {engagement.prior_fees.newly_incorporated && (
                              <p className="mt-1 text-right text-[10px] text-[#303841]/55">
                                Optional — New Co.
                              </p>
                            )}
                          </td>
                          <td className="px-2.5 py-3 align-top text-right font-mono tabular-nums">
                            <p
                              className={`text-xs font-bold whitespace-nowrap ${
                                revVar.direction === 'INCREASE'
                                  ? 'text-[#15803D]'
                                  : revVar.direction === 'DECREASE'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {revVar.rmText}
                            </p>
                            <p
                              className={`text-[10px] font-semibold whitespace-nowrap ${
                                revVar.direction === 'INCREASE'
                                  ? 'text-[#15803D]'
                                  : revVar.direction === 'DECREASE'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {revVar.pctText}
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top text-right font-mono tabular-nums">
                            <div className="flex flex-col items-end gap-1">
                              <span className="text-xs font-bold text-[#1E293B] whitespace-nowrap">
                                {formatRM(rpg7.revenue.recommendedFee)}
                              </span>
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                {rpg7.revenue.isMinFloorApplied && (
                                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-sans text-[9px] font-semibold text-[#B45309] whitespace-nowrap">
                                    Min RM 800 Floor
                                  </span>
                                )}
                                {revRank && (
                                  <span
                                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                                      revRank === 1
                                        ? 'border border-[#FF5722]/40 bg-[#FFF5F2] text-[#FF5722]'
                                        : 'border border-[#76ABAE]/45 bg-[#76ABAE]/15 text-[#303841]'
                                    }`}
                                  >
                                    TOP {revRank}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })()}

                    {/* Row 4: Total Assets (Excl. Intangibles) */}
                    {(() => {
                      const assetsVar = calculateFinancialVariance(
                        engagement.financials.cy_assets,
                        engagement.financials.py_assets
                      );
                      const assetsRank = getBasisRank('Total Assets (Excl. Intangibles)');
                      return (
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-3 align-top">
                            <p className="font-bold text-[#303841]">
                              Total Assets (Excl. Intangibles)
                            </p>
                          </td>
                          <td className="px-2 py-3 align-top">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Total Assets Current Year (CY RM)"
                              value={engagement.financials.cy_assets}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    financials: {
                                      ...engagement.financials,
                                      cy_assets: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                          <td className="px-2 py-3 align-top">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Total Assets Prior Year (PY RM)"
                              value={engagement.financials.py_assets}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    financials: {
                                      ...engagement.financials,
                                      py_assets: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                            {engagement.prior_fees.newly_incorporated && (
                              <p className="mt-1 text-right text-[10px] text-[#303841]/55">
                                Optional — New Co.
                              </p>
                            )}
                          </td>
                          <td className="px-2.5 py-3 align-top text-right font-mono tabular-nums">
                            <p
                              className={`text-xs font-bold whitespace-nowrap ${
                                assetsVar.direction === 'INCREASE'
                                  ? 'text-[#15803D]'
                                  : assetsVar.direction === 'DECREASE'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {assetsVar.rmText}
                            </p>
                            <p
                              className={`text-[10px] font-semibold whitespace-nowrap ${
                                assetsVar.direction === 'INCREASE'
                                  ? 'text-[#15803D]'
                                  : assetsVar.direction === 'DECREASE'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {assetsVar.pctText}
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top text-right font-mono tabular-nums">
                            <div className="flex flex-col items-end gap-1">
                              <span className="text-xs font-bold text-[#1E293B] whitespace-nowrap">
                                {formatRM(rpg7.assets.recommendedFee)}
                              </span>
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                {rpg7.assets.isMinFloorApplied && (
                                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-sans text-[9px] font-semibold text-[#B45309] whitespace-nowrap">
                                    Min RM 800 Floor
                                  </span>
                                )}
                                {assetsRank && (
                                  <span
                                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                                      assetsRank === 1
                                        ? 'border border-[#FF5722]/40 bg-[#FFF5F2] text-[#FF5722]'
                                        : 'border border-[#76ABAE]/45 bg-[#76ABAE]/15 text-[#303841]'
                                    }`}
                                  >
                                    TOP {assetsRank}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })()}

                    {/* Row 5: Total Expenses */}
                    {(() => {
                      const opexVar = calculateFinancialVariance(
                        engagement.financials.cy_expenses,
                        engagement.financials.py_expenses
                      );
                      const opexRank = getBasisRank('Total Expenses');
                      return (
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-3 align-top">
                            <p className="font-bold text-[#303841]">
                              Total Expenses
                            </p>
                          </td>
                          <td className="px-2 py-3 align-top">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Total Expenses Current Year (CY RM)"
                              value={engagement.financials.cy_expenses}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    financials: {
                                      ...engagement.financials,
                                      cy_expenses: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                          <td className="px-2 py-3 align-top">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Total Expenses Prior Year (PY RM)"
                              value={engagement.financials.py_expenses}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    financials: {
                                      ...engagement.financials,
                                      py_expenses: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                            {engagement.prior_fees.newly_incorporated && (
                              <p className="mt-1 text-right text-[10px] text-[#303841]/55">
                                Optional — New Co.
                              </p>
                            )}
                          </td>
                          <td className="px-2.5 py-3 align-top text-right font-mono tabular-nums">
                            <p
                              className={`text-xs font-bold whitespace-nowrap ${
                                opexVar.direction === 'INCREASE'
                                  ? 'text-[#15803D]'
                                  : opexVar.direction === 'DECREASE'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {opexVar.rmText}
                            </p>
                            <p
                              className={`text-[10px] font-semibold whitespace-nowrap ${
                                opexVar.direction === 'INCREASE'
                                  ? 'text-[#15803D]'
                                  : opexVar.direction === 'DECREASE'
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#64748B]'
                              }`}
                            >
                              {opexVar.pctText}
                            </p>
                          </td>
                          <td className="px-3 py-3 align-top text-right font-mono tabular-nums">
                            <div className="flex flex-col items-end gap-1">
                              <span className="text-xs font-bold text-[#1E293B] whitespace-nowrap">
                                {formatRM(rpg7.expenses.recommendedFee)}
                              </span>
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                {rpg7.expenses.isMinFloorApplied && (
                                  <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 font-sans text-[9px] font-semibold text-[#B45309] whitespace-nowrap">
                                    Min RM 800 Floor
                                  </span>
                                )}
                                {opexRank && (
                                  <span
                                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                                      opexRank === 1
                                        ? 'border border-[#FF5722]/40 bg-[#FFF5F2] text-[#FF5722]'
                                        : 'border border-[#76ABAE]/45 bg-[#76ABAE]/15 text-[#303841]'
                                    }`}
                                  >
                                    TOP {opexRank}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })()}
                  </tbody>
                </table>
              </div>

              {/* Right Side: Client's Financial Statements Upload Box */}
              <div
                onDragOver={(e) => {
                  if (!readOnly) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (readOnly) return;
                  e.preventDefault();
                  if (e.dataTransfer.files?.length) {
                    uploadFilesWithCategory(e.dataTransfer.files, 'CY_DRAFT_FS');
                  }
                }}
                className="lg:col-span-4 flex flex-col justify-between rounded-md border border-dashed border-[#76ABAE]/70 bg-white/80 p-4 space-y-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#303841]">
                        Client&apos;s Financial Statements
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#303841]/65">
                        Trial Balance, SOFP, SOCI, Draft FS, Audited FS (PDF, Word, Excel, CSV, or Image)
                      </p>
                    </div>
                    {engagement.documents.some((d) => FS_DOC_CATEGORIES.includes(d.category)) && (
                      <button
                        type="button"
                        disabled={readOnly || isExtracting}
                        onClick={() =>
                          handleAiAutoFill(
                            engagement.documents.filter((d) =>
                              FS_DOC_CATEGORIES.includes(d.category)
                            )
                          )
                        }
                        className="inline-flex items-center gap-1 rounded bg-[#76ABAE] px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45 whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="h-3 w-3" />
                        {isExtracting ? 'Extracting...' : 'AI Auto-Fill CY/PY'}
                      </button>
                    )}
                  </div>

                  <label
                    className={`inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#303841]/30 bg-[#EFE8DD]/45 px-3 py-2 text-[11px] font-semibold text-[#303841] ${
                      readOnly ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-[#EFE8DD]'
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5 text-[#76ABAE]" />
                    Upload Financial Statements
                    <input
                      type="file"
                      multiple
                      disabled={readOnly}
                      accept=".pdf,.doc,.docx,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp,.txt"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          uploadFilesWithCategory(e.target.files, 'CY_DRAFT_FS');
                        }
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                {engagement.documents.filter((d) => FS_DOC_CATEGORIES.includes(d.category))
                  .length > 0 ? (
                  <div className="divide-y divide-[#EFE8DD] rounded border border-[#EFE8DD] bg-white max-h-44 overflow-y-auto">
                    {engagement.documents
                      .filter((d) => FS_DOC_CATEGORIES.includes(d.category))
                      .map((doc) =>
                        renderDocumentChip(doc, {
                          badgeOverride: 'Financial Statements',
                        })
                      )}
                  </div>
                ) : (
                  <div className="rounded border border-dashed border-[#303841]/20 bg-[#EFE8DD]/15 px-3 py-3 text-center text-[11px] text-[#303841]/55">
                    Drop financial statements here or click Upload Financial Statements.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Part B — Last Year Fees Side-by-Side Table + Last Year Invoices Upload */}
          <div
            id="section-parts-bcd"
            className="scroll-mt-6 space-y-2.5 border-t border-[#EFE8DD] pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                Part B — Last Year Fees
              </h3>
              <span className="text-[11px] text-[#303841]/60">
                Record prior year billed fees and attach supporting invoices or fee notes
              </span>
            </div>

            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#303841]">
                  Newly Incorporated Company?
                </span>
                <div className="flex items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newly_incorporated_company"
                      disabled={readOnly}
                      checked={!engagement.prior_fees.newly_incorporated}
                      onChange={() =>
                        onUpdateEngagement(
                          recalcWithBudget({
                            ...engagement,
                            prior_fees: {
                              ...engagement.prior_fees,
                              newly_incorporated: false,
                              compilation_na: false,
                              mbrs_na: false,
                              mitrs_na: false,
                              other_na: false,
                            },
                          })
                        )
                      }
                      className="accent-[#303841]"
                    />
                    <span>No</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newly_incorporated_company"
                      disabled={readOnly}
                      checked={engagement.prior_fees.newly_incorporated}
                      onChange={() =>
                        onUpdateEngagement(
                          recalcWithBudget({
                            ...engagement,
                            prior_fees: {
                              ...engagement.prior_fees,
                              newly_incorporated: true,
                              py_audit_fee: 0,
                              py_accountancy_fee: 0,
                              py_compilation_fee: 0,
                              py_mbrs_fee: 0,
                              py_tax_fee: 0,
                              py_mitrs_fee: 0,
                              py_other_fee: 0,
                              accountancy_na: false,
                              compilation_na: false,
                              mbrs_na: false,
                              mitrs_na: false,
                              other_na: false,
                            },
                          })
                        )
                      }
                      className="accent-[#303841]"
                    />
                    <span>Yes</span>
                  </label>
                </div>
              </div>

              {!engagement.prior_fees.newly_incorporated && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch border-t border-[#EFE8DD] pt-4">
                  {/* Left Side: 3-Column Prior Year Fee Table (Matching Part C) */}
                  <div className="lg:col-span-7 overflow-x-auto rounded-md border border-[#303841]/20 bg-white">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-[#EFE8DD]/75 text-[#303841] border-b border-[#303841]/15">
                          <th className="px-3.5 py-2.5 text-left font-bold">Description</th>
                          <th className="px-3 py-2.5 text-center font-bold whitespace-nowrap w-36">
                            Tax Agent
                          </th>
                          <th className="px-3 py-2.5 text-right font-bold w-44">
                            Last Year Fee (RM)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8DD]">
                        {/* 1. Last Year Audit Fee */}
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                            Last Year Audit Fee (RM)
                          </td>
                          <td className="px-3 py-2.5 align-middle text-center" />
                          <td className="px-3 py-2.5 align-middle">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Last Year Audit Fee (RM)"
                              value={engagement.prior_fees.py_audit_fee}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    prior_fees: {
                                      ...engagement.prior_fees,
                                      py_audit_fee: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                        </tr>

                        {/* 2. Last Year Accountancy Fee */}
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                            Last Year Accountancy Fee (RM)
                          </td>
                          <td className="px-3 py-2.5 align-middle text-center" />
                          <td className="px-3 py-2.5 align-middle">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Last Year Accountancy Fee (RM)"
                              value={engagement.prior_fees.py_accountancy_fee ?? 0}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    prior_fees: {
                                      ...engagement.prior_fees,
                                      accountancy_na: false,
                                      py_accountancy_fee: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                        </tr>

                        {/* 3. Last Year Compilation Fee (Unaudit) */}
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                            Last Year Compilation Fee (Unaudit) (RM)
                          </td>
                          <td className="px-3 py-2.5 align-middle text-center" />
                          <td className="px-3 py-2.5 align-middle">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Last Year Compilation Fee (Unaudit) (RM)"
                              value={engagement.prior_fees.py_compilation_fee ?? 0}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    prior_fees: {
                                      ...engagement.prior_fees,
                                      compilation_na: false,
                                      py_compilation_fee: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                        </tr>

                        {/* 3. Last Year MBRS Conversion Fee */}
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                            Last Year MBRS Conversion Fee (RM)
                          </td>
                          <td className="px-3 py-2.5 align-middle text-center" />
                          <td className="px-3 py-2.5 align-middle">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly}
                              aria-label="Last Year MBRS Conversion Fee (RM)"
                              value={engagement.prior_fees.py_mbrs_fee ?? 0}
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    prior_fees: {
                                      ...engagement.prior_fees,
                                      mbrs_na: false,
                                      py_mbrs_fee: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                        </tr>

                        {/* 4. Last Year Tax Fee */}
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                            Last Year Tax Fee (RM)
                          </td>
                          <td className="px-3 py-2.5 align-middle text-center whitespace-nowrap">
                            <label className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#76ABAE] cursor-pointer select-none">
                              <input
                                type="checkbox"
                                disabled={readOnly}
                                checked={engagement.prior_fees.tax_agent_external}
                                onChange={(e) => {
                                  const ext = e.target.checked;
                                  onUpdateEngagement(
                                    recalcWithBudget({
                                      ...engagement,
                                      prior_fees: {
                                        ...engagement.prior_fees,
                                        tax_agent_external: ext,
                                        tax_handled_by_firm: !ext,
                                        py_tax_fee: ext ? 0 : engagement.prior_fees.py_tax_fee,
                                        mitrs_na: ext,
                                        py_mitrs_fee: ext
                                          ? 0
                                          : engagement.prior_fees.py_mitrs_fee ?? 0,
                                      },
                                    })
                                  );
                                }}
                                className="accent-[#76ABAE]"
                              />
                              Tax Agent Not Us
                            </label>
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly || engagement.prior_fees.tax_agent_external}
                              aria-label="Last Year Tax Fee (RM)"
                              value={
                                engagement.prior_fees.tax_agent_external
                                  ? 0
                                  : engagement.prior_fees.py_tax_fee
                              }
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    prior_fees: {
                                      ...engagement.prior_fees,
                                      tax_handled_by_firm: true,
                                      py_tax_fee: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                        </tr>

                        {/* 5. Last Year MITRS Submission Fee */}
                        <tr className="hover:bg-[#EFE8DD]/15">
                          <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                            Last Year MITRS Submission Fee (RM)
                          </td>
                          <td className="px-3 py-2.5 align-middle text-center whitespace-nowrap">
                            <label className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#76ABAE] cursor-pointer select-none">
                              <input
                                type="checkbox"
                                disabled={readOnly}
                                checked={engagement.prior_fees.tax_agent_external}
                                onChange={(e) => {
                                  const ext = e.target.checked;
                                  onUpdateEngagement(
                                    recalcWithBudget({
                                      ...engagement,
                                      prior_fees: {
                                        ...engagement.prior_fees,
                                        tax_agent_external: ext,
                                        tax_handled_by_firm: !ext,
                                        py_tax_fee: ext ? 0 : engagement.prior_fees.py_tax_fee,
                                        mitrs_na: ext,
                                        py_mitrs_fee: ext
                                          ? 0
                                          : engagement.prior_fees.py_mitrs_fee ?? 0,
                                      },
                                    })
                                  );
                                }}
                                className="accent-[#76ABAE]"
                              />
                              Tax Agent Not Us
                            </label>
                          </td>
                          <td className="px-3 py-2.5 align-middle">
                            <input
                              type="number"
                              min={0}
                              disabled={readOnly || engagement.prior_fees.tax_agent_external}
                              aria-label="Last Year MITRS Submission Fee (RM)"
                              value={
                                engagement.prior_fees.tax_agent_external
                                  ? 0
                                  : engagement.prior_fees.py_mitrs_fee ?? 0
                              }
                              onChange={(e) =>
                                onUpdateEngagement(
                                  recalcWithBudget({
                                    ...engagement,
                                    prior_fees: {
                                      ...engagement.prior_fees,
                                      mitrs_na: false,
                                      py_mitrs_fee: Math.max(0, Number(e.target.value) || 0),
                                    },
                                  })
                                )
                              }
                              className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                            />
                          </td>
                        </tr>

                        {/* 7. Last Year Others Fee (Shown only when Others is ticked) */}
                        {isOtherFeeSelected && (
                          <tr className="hover:bg-[#EFE8DD]/15">
                            <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                              Last Year {otherFeeDisplayLabel} (RM)
                            </td>
                            <td className="px-3 py-2.5 align-middle text-center" />
                            <td className="px-3 py-2.5 align-middle">
                              <input
                                type="number"
                                min={0}
                                disabled={readOnly}
                                aria-label={`Last Year ${otherFeeDisplayLabel} (RM)`}
                                value={engagement.prior_fees.py_other_fee ?? 0}
                                onChange={(e) =>
                                  onUpdateEngagement(
                                    recalcWithBudget({
                                      ...engagement,
                                      prior_fees: {
                                        ...engagement.prior_fees,
                                        other_na: false,
                                        py_other_fee: Math.max(0, Number(e.target.value) || 0),
                                      },
                                    })
                                  )
                                }
                                className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                              />
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Right Side: Last Year Invoices Upload Box */}
                  <div
                    onDragOver={(e) => {
                      if (!readOnly) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      if (readOnly) return;
                      e.preventDefault();
                      if (e.dataTransfer.files?.length) {
                        uploadFilesWithCategory(e.dataTransfer.files, 'PY_INVOICE_FEE_NOTE');
                      }
                    }}
                    className="lg:col-span-5 flex flex-col justify-between rounded-md border border-dashed border-[#76ABAE]/70 bg-white/80 p-4 space-y-3"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-[#303841]">
                            Last Year Fee Invoices / Fee Notes
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#303841]/65">
                            Attach prior year invoices or fee notes (PDF, Word, Excel, or Image)
                          </p>
                        </div>
                        {engagement.documents.some((d) =>
                          INVOICE_DOC_CATEGORIES.includes(d.category)
                        ) && (
                          <button
                            type="button"
                            disabled={readOnly || isExtracting}
                            onClick={() =>
                              handleAiAutoFill(
                                engagement.documents.filter((d) =>
                                  INVOICE_DOC_CATEGORIES.includes(d.category)
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 rounded bg-[#76ABAE] px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45 whitespace-nowrap shrink-0"
                          >
                            <Sparkles className="h-3 w-3" />
                            {isExtracting ? 'Extracting...' : 'AI Auto-Fill Fees'}
                          </button>
                        )}
                      </div>

                      <label
                        className={`inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#303841]/30 bg-[#EFE8DD]/45 px-3 py-2 text-[11px] font-semibold text-[#303841] ${
                          readOnly
                            ? 'opacity-50 cursor-not-allowed'
                            : 'cursor-pointer hover:bg-[#EFE8DD]'
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5 text-[#76ABAE]" />
                        Upload Invoice File
                        <input
                          type="file"
                          multiple
                          disabled={readOnly}
                          accept=".pdf,.doc,.docx,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp,.txt"
                          onChange={(e) => {
                            if (e.target.files?.length) {
                              uploadFilesWithCategory(e.target.files, 'PY_INVOICE_FEE_NOTE');
                            }
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {engagement.documents.filter((d) => INVOICE_DOC_CATEGORIES.includes(d.category))
                      .length > 0 ? (
                      <div className="divide-y divide-[#EFE8DD] rounded border border-[#EFE8DD] bg-white max-h-44 overflow-y-auto">
                        {engagement.documents
                          .filter((d) => INVOICE_DOC_CATEGORIES.includes(d.category))
                          .map((doc) =>
                            renderDocumentChip(doc, {
                              badgeOverride: 'PY Invoice',
                            })
                          )}
                      </div>
                    ) : (
                      <div className="rounded border border-dashed border-[#303841]/20 bg-[#EFE8DD]/15 px-3 py-3 text-center text-[11px] text-[#303841]/55">
                        Drop prior year invoice files here or click Upload Invoice File.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Part C — Current Year Quotation (All Departments: Audit, Accounts & Finance) */}
          <div className="space-y-2.5 border-t border-[#EFE8DD] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                Part C — Current Year Quotation
              </h3>
              <span className="text-[11px] text-[#303841]/60">
                Record issued current year quotation details and attach quotation document
              </span>
            </div>

            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#303841]">
                  Current Year Quotation Issued?
                </span>
                <div className="flex items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="quote_issued"
                      disabled={readOnly}
                      checked={!engagement.quotation.quotation_issued}
                      onChange={() =>
                        onUpdateEngagement(
                          recalcWithBudget({
                            ...engagement,
                            quotation: {
                              ...engagement.quotation,
                              quotation_issued: false,
                              quotation_type: 'NONE',
                            },
                          })
                        )
                      }
                      className="accent-[#303841]"
                    />
                    <span>No</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="quote_issued"
                      disabled={readOnly}
                      checked={engagement.quotation.quotation_issued}
                      onChange={() =>
                        onUpdateEngagement(
                          recalcWithBudget({
                            ...engagement,
                            quotation: {
                              ...engagement.quotation,
                              quotation_issued: true,
                              quotation_type:
                                engagement.quotation.quotation_type === 'NONE'
                                  ? 'FIXED'
                                  : engagement.quotation.quotation_type,
                            },
                          })
                        )
                      }
                      className="accent-[#76ABAE]"
                    />
                    <span>Yes</span>
                  </label>
                </div>
              </div>

              {engagement.quotation.quotation_issued && (() => {
                const q = engagement.quotation;
                const quoteRows: Array<{
                  key: QuotationFeeKey;
                  label: string;
                  fixedField:
                    | 'fixed_audit_fee'
                    | 'fixed_accountancy_fee'
                    | 'fixed_compilation_fee'
                    | 'fixed_mbrs_fee'
                    | 'fixed_tax_fee'
                    | 'fixed_mitrs_fee'
                    | 'fixed_other_fee';
                  rangeFlagField:
                    | 'audit_is_range'
                    | 'accountancy_is_range'
                    | 'compilation_is_range'
                    | 'mbrs_is_range'
                    | 'tax_is_range'
                    | 'mitrs_is_range'
                    | 'other_is_range';
                  minField:
                    | 'range_audit_min'
                    | 'range_accountancy_min'
                    | 'range_compilation_min'
                    | 'range_mbrs_min'
                    | 'range_tax_min'
                    | 'range_mitrs_min'
                    | 'range_other_min';
                  maxField:
                    | 'range_audit_max'
                    | 'range_accountancy_max'
                    | 'range_compilation_max'
                    | 'range_mbrs_max'
                    | 'range_tax_max'
                    | 'range_mitrs_max'
                    | 'range_other_max';
                  fixedValue: number;
                  minValue: number;
                  maxValue: number;
                }> = [
                  {
                    key: 'audit',
                    label: 'Quoted Audit Fee (RM)',
                    fixedField: 'fixed_audit_fee',
                    rangeFlagField: 'audit_is_range',
                    minField: 'range_audit_min',
                    maxField: 'range_audit_max',
                    fixedValue: q.fixed_audit_fee,
                    minValue: q.range_audit_min,
                    maxValue: q.range_audit_max,
                  },
                  {
                    key: 'accountancy',
                    label: 'Quoted Accountancy Fee (RM)',
                    fixedField: 'fixed_accountancy_fee',
                    rangeFlagField: 'accountancy_is_range',
                    minField: 'range_accountancy_min',
                    maxField: 'range_accountancy_max',
                    fixedValue: q.fixed_accountancy_fee ?? 0,
                    minValue: q.range_accountancy_min ?? 0,
                    maxValue: q.range_accountancy_max ?? 0,
                  },
                  {
                    key: 'compilation',
                    label: 'Quoted Compilation Fee (Unaudit) (RM)',
                    fixedField: 'fixed_compilation_fee',
                    rangeFlagField: 'compilation_is_range',
                    minField: 'range_compilation_min',
                    maxField: 'range_compilation_max',
                    fixedValue: q.fixed_compilation_fee ?? 0,
                    minValue: q.range_compilation_min ?? 0,
                    maxValue: q.range_compilation_max ?? 0,
                  },
                  {
                    key: 'mbrs',
                    label: 'Quoted MBRS Conversion Fee (RM)',
                    fixedField: 'fixed_mbrs_fee',
                    rangeFlagField: 'mbrs_is_range',
                    minField: 'range_mbrs_min',
                    maxField: 'range_mbrs_max',
                    fixedValue: q.fixed_mbrs_fee ?? 0,
                    minValue: q.range_mbrs_min ?? 0,
                    maxValue: q.range_mbrs_max ?? 0,
                  },
                  {
                    key: 'tax',
                    label: 'Quoted Tax Fee (RM)',
                    fixedField: 'fixed_tax_fee',
                    rangeFlagField: 'tax_is_range',
                    minField: 'range_tax_min',
                    maxField: 'range_tax_max',
                    fixedValue: q.fixed_tax_fee,
                    minValue: q.range_tax_min,
                    maxValue: q.range_tax_max,
                  },
                  {
                    key: 'mitrs',
                    label: 'Quoted MITRS Submission Fee (RM)',
                    fixedField: 'fixed_mitrs_fee',
                    rangeFlagField: 'mitrs_is_range',
                    minField: 'range_mitrs_min',
                    maxField: 'range_mitrs_max',
                    fixedValue: q.fixed_mitrs_fee ?? 0,
                    minValue: q.range_mitrs_min ?? 0,
                    maxValue: q.range_mitrs_max ?? 0,
                  },
                  ...(isOtherFeeSelected
                    ? [
                        {
                          key: 'other' as const,
                          label: `Quoted ${otherFeeDisplayLabel} (RM)`,
                          fixedField: 'fixed_other_fee' as const,
                          rangeFlagField: 'other_is_range' as const,
                          minField: 'range_other_min' as const,
                          maxField: 'range_other_max' as const,
                          fixedValue: q.fixed_other_fee ?? 0,
                          minValue: q.range_other_min ?? 0,
                          maxValue: q.range_other_max ?? 0,
                        },
                      ]
                    : []),
                ];

                const updateQuotation = (patch: Partial<AuditEngagement['quotation']>) => {
                  const nextQuotation = { ...q, ...patch };
                  const keysToCheck: QuotationFeeKey[] = isOtherFeeSelected
                    ? ['audit', 'accountancy', 'compilation', 'mbrs', 'tax', 'mitrs', 'other']
                    : ['audit', 'accountancy', 'compilation', 'mbrs', 'tax', 'mitrs'];
                  const anyRange = keysToCheck.some((k) => isQuotationRowRange(nextQuotation, k));
                  onUpdateEngagement(
                    recalcWithBudget({
                      ...engagement,
                      quotation: {
                        ...nextQuotation,
                        quotation_type: anyRange ? 'GENERAL_RANGE' : 'FIXED',
                      },
                    })
                  );
                };

                return (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch border-t border-[#EFE8DD] pt-4">
                    {/* Left Side: 3-Column 6-Row Standardized Quoted Fee Table */}
                    <div className="lg:col-span-7 overflow-x-auto rounded-md border border-[#303841]/20 bg-white">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-[#EFE8DD]/75 text-[#303841] border-b border-[#303841]/15">
                            <th className="px-3.5 py-2.5 text-left font-bold">Description</th>
                            <th className="px-3 py-2.5 text-center font-bold whitespace-nowrap w-28">
                              Fee Basis
                            </th>
                            <th className="px-3 py-2.5 text-right font-bold w-60">
                              Quoted Fee (RM)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFE8DD]">
                          {quoteRows.map((row) => {
                            const rowIsRange = isQuotationRowRange(q, row.key);
                            return (
                              <tr key={row.key} className="hover:bg-[#EFE8DD]/15">
                                <td className="px-3.5 py-2.5 align-middle font-bold text-[#303841]">
                                  {row.label}
                                </td>
                                <td className="px-3 py-2.5 align-middle text-center whitespace-nowrap">
                                  <label className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#76ABAE] cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      disabled={readOnly}
                                      checked={rowIsRange}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        updateQuotation({
                                          [row.rangeFlagField]: checked,
                                        });
                                      }}
                                      className="accent-[#76ABAE]"
                                    />
                                    Range Fee
                                  </label>
                                </td>
                                <td className="px-3 py-2.5 align-middle">
                                  {rowIsRange ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="number"
                                        min={0}
                                        disabled={readOnly}
                                        aria-label={`${row.label} Range Min`}
                                        placeholder="Min (RM)"
                                        value={row.minValue}
                                        onChange={(e) =>
                                          updateQuotation({
                                            [row.rangeFlagField]: true,
                                            [row.minField]: Math.max(0, Number(e.target.value) || 0),
                                          })
                                        }
                                        className="w-full min-w-0 rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                                      />
                                      <span className="text-xs font-bold text-[#303841]/55 shrink-0">
                                        ~
                                      </span>
                                      <input
                                        type="number"
                                        min={0}
                                        disabled={readOnly}
                                        aria-label={`${row.label} Range Max`}
                                        placeholder="Max (RM)"
                                        value={row.maxValue}
                                        onChange={(e) =>
                                          updateQuotation({
                                            [row.rangeFlagField]: true,
                                            [row.maxField]: Math.max(0, Number(e.target.value) || 0),
                                          })
                                        }
                                        className="w-full min-w-0 rounded border border-[#303841]/25 bg-white px-2 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                                      />
                                    </div>
                                  ) : (
                                    <input
                                      type="number"
                                      min={0}
                                      disabled={readOnly}
                                      aria-label={row.label}
                                      value={row.fixedValue}
                                      onChange={(e) =>
                                        updateQuotation({
                                          [row.rangeFlagField]: false,
                                          [row.fixedField]: Math.max(
                                            0,
                                            Number(e.target.value) || 0
                                          ),
                                        })
                                      }
                                      className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                                    />
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Right Side: Dedicated Upload Quotation Document Box */}
                    <div
                      onDragOver={(e) => {
                        if (!readOnly) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        if (readOnly) return;
                        e.preventDefault();
                        if (e.dataTransfer.files?.length) {
                          handleUploadQuotationFiles(e.dataTransfer.files);
                        }
                      }}
                      className="lg:col-span-5 flex flex-col justify-between rounded-md border border-dashed border-[#76ABAE]/70 bg-white/80 p-4 space-y-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-[#303841]">
                              Upload Quotation Document
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#303841]/65">
                              Attach issued quotation (PDF, Word, Excel, or Image)
                            </p>
                          </div>
                          {engagement.documents.some((d) => d.category === 'CY_QUOTATION') && (
                            <button
                              type="button"
                              disabled={readOnly || isExtracting}
                              onClick={() =>
                                handleAiAutoFill(
                                  engagement.documents.filter((d) => d.category === 'CY_QUOTATION')
                                )
                              }
                              className="inline-flex items-center gap-1 rounded bg-[#76ABAE] px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45 whitespace-nowrap shrink-0"
                            >
                              <Sparkles className="h-3 w-3" />
                              {isExtracting ? 'Extracting...' : 'AI Auto-Fill Quote'}
                            </button>
                          )}
                        </div>

                        <label
                          className={`inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#303841]/30 bg-[#EFE8DD]/45 px-3 py-2 text-[11px] font-semibold text-[#303841] ${
                            readOnly
                              ? 'opacity-50 cursor-not-allowed'
                              : 'cursor-pointer hover:bg-[#EFE8DD]'
                          }`}
                        >
                          <Upload className="h-3.5 w-3.5 text-[#76ABAE]" />
                          Upload Quotation File
                          <input
                            type="file"
                            multiple
                            disabled={readOnly}
                            accept=".pdf,.doc,.docx,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp"
                            onChange={(e) => {
                              if (e.target.files?.length) {
                                handleUploadQuotationFiles(e.target.files);
                              }
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {engagement.documents.filter((d) => d.category === 'CY_QUOTATION').length >
                      0 ? (
                        <div className="divide-y divide-[#EFE8DD] rounded border border-[#EFE8DD] bg-white max-h-44 overflow-y-auto">
                          {engagement.documents
                            .filter((d) => d.category === 'CY_QUOTATION')
                            .map((doc) =>
                              renderDocumentChip(doc, {
                                allowReplace: true,
                                badgeOverride: 'CY Quotation',
                              })
                            )}
                        </div>
                      ) : (
                        <div className="rounded border border-dashed border-[#303841]/20 bg-[#EFE8DD]/15 px-3 py-3 text-center text-[11px] text-[#303841]/55">
                          Drop issued quotation file here or click Upload Quotation File.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Part D — TU Confirmed Current Year Fee (All Departments) */}
          {(() => {
            const tuAccountsDoneByDept = isAccountsDoneByTu(engagement.tu_confirmed_fees);
            const tuFees = {
              accounts_done_by_tu: tuAccountsDoneByDept,
              audit_fee_na: false,
              audit_fee: engagement.tu_confirmed_fees?.audit_fee_na
                ? 0
                : engagement.tu_confirmed_fees?.audit_fee ?? 0,
              accountancy_fee_na: false,
              accountancy_fee: engagement.tu_confirmed_fees?.accountancy_fee_na
                ? 0
                : engagement.tu_confirmed_fees?.accountancy_fee ?? 0,
              compilation_fee_na: false,
              compilation_fee: engagement.tu_confirmed_fees?.compilation_fee_na
                ? 0
                : engagement.tu_confirmed_fees?.compilation_fee ?? 0,
              mbrs_fee: engagement.tu_confirmed_fees?.mbrs_fee ?? 0,
              tax_fee_na: false,
              tax_fee: engagement.tu_confirmed_fees?.tax_fee_na
                ? 0
                : engagement.tu_confirmed_fees?.tax_fee ?? 0,
              mitrs_fee: engagement.tu_confirmed_fees?.mitrs_fee ?? 0,
              other_fee: engagement.tu_confirmed_fees?.other_fee ?? 0,
            };
            const updateTuFees = (patch: Partial<typeof tuFees>) => {
              onUpdateEngagement({
                ...engagement,
                tu_confirmed_fees: {
                  ...tuFees,
                  ...patch,
                  audit_fee_na: false,
                  accountancy_fee_na: false,
                  compilation_fee_na: false,
                  tax_fee_na: false,
                },
              });
            };
            const tuDocs = engagement.documents.filter((d) =>
              TU_CONFIRMATION_DOC_CATEGORIES.includes(d.category)
            );
            const tuRows: Array<{
              key:
                | 'audit_fee'
                | 'accountancy_fee'
                | 'compilation_fee'
                | 'mbrs_fee'
                | 'tax_fee'
                | 'mitrs_fee'
                | 'other_fee';
              label: string;
              value: number;
            }> = [
              {
                key: 'audit_fee',
                label: 'TU Confirmed Current Year Audit Fee (RM)',
                value: tuFees.audit_fee,
              },
              {
                key: 'accountancy_fee',
                label: 'TU Confirmed Current Year Accountancy Fee (RM)',
                value: tuFees.accountancy_fee,
              },
              {
                key: 'compilation_fee',
                label: 'TU Confirmed Current Year Compilation Fee (Unaudit) (RM)',
                value: tuFees.compilation_fee,
              },
              {
                key: 'mbrs_fee',
                label: 'TU Confirmed Current Year MBRS Conversion Fee (RM)',
                value: tuFees.mbrs_fee,
              },
              {
                key: 'tax_fee',
                label: 'TU Confirmed Current Year Tax Fee (RM)',
                value: tuFees.tax_fee,
              },
              {
                key: 'mitrs_fee',
                label: 'TU Confirmed Current Year MITRS Submission Fee (RM)',
                value: tuFees.mitrs_fee,
              },
              ...(isOtherFeeSelected
                ? [
                    {
                      key: 'other_fee' as const,
                      label: `TU Confirmed Current Year ${otherFeeDisplayLabel} (RM)`,
                      value: tuFees.other_fee,
                    },
                  ]
                : []),
            ];
            return (
              <div className="space-y-2.5 border-t border-[#EFE8DD] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                    Part D — TU Confirmed Current Year Fee
                  </h3>
                  <span className="text-[11px] text-[#303841]/60">
                    Record TU confirmed current year fees and attach supporting confirmation documents
                  </span>
                </div>

                <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#303841]">
                      Accounts done by TU dept?
                    </span>
                    <div className="flex items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="accounts_done_by_tu"
                          disabled={readOnly}
                          checked={!tuAccountsDoneByDept}
                          onChange={() => updateTuFees({ accounts_done_by_tu: false })}
                          className="accent-[#303841]"
                        />
                        <span>No</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="accounts_done_by_tu"
                          disabled={readOnly}
                          checked={tuAccountsDoneByDept}
                          onChange={() => updateTuFees({ accounts_done_by_tu: true })}
                          className="accent-[#303841]"
                        />
                        <span>Yes</span>
                      </label>
                    </div>
                  </div>

                  {tuAccountsDoneByDept && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
                      {/* Left Side: 2-Column TU Confirmed Fee Table (5 Standardized Rows, No N/A Checkboxes) */}
                      <div className="lg:col-span-7 overflow-x-auto rounded-md border border-[#303841]/20 bg-white">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-[#EFE8DD]/75 text-[#303841] border-b border-[#303841]/15">
                              <th className="px-3.5 py-2.5 text-left font-bold">Description</th>
                              <th className="px-3 py-2.5 text-right font-bold w-44">
                                Confirmed Fee (RM)
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFE8DD]">
                            {tuRows.map((row) => (
                              <tr key={row.key} className="hover:bg-[#EFE8DD]/15">
                                <td className="px-3.5 py-2.5 align-middle">
                                  <p className="font-bold text-[#303841]">{row.label}</p>
                                </td>
                                <td className="px-3 py-2.5 align-middle">
                                  <input
                                    type="number"
                                    min={0}
                                    disabled={readOnly}
                                    aria-label={row.label}
                                    value={row.value}
                                    onChange={(e) =>
                                      updateTuFees({
                                        [row.key]: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-right font-mono text-xs tabular-nums disabled:bg-[#EFE8DD]/40"
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Right Side: TU Confirmed Fee Supporting Documents Upload Box */}
                      <div
                        onDragOver={(e) => {
                          if (!readOnly) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (readOnly) return;
                          e.preventDefault();
                          if (e.dataTransfer.files?.length) {
                            uploadFilesWithCategory(
                              e.dataTransfer.files,
                              'TU_COMBINED_CONFIRMATION'
                            );
                          }
                        }}
                        className="lg:col-span-5 flex flex-col justify-between rounded-md border border-dashed border-[#76ABAE]/70 bg-white/80 p-4 space-y-3"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-[#303841]">
                                TU Confirmed Fee Supporting Documents
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#303841]/65">
                                Attach TU confirmation email, fee schedule, or supporting documents (PDF, Word, Excel, or Image)
                              </p>
                            </div>
                            {tuDocs.length > 0 && (
                              <button
                                type="button"
                                disabled={readOnly || isExtracting}
                                onClick={() => handleAiAutoFill(tuDocs)}
                                className="inline-flex items-center gap-1 rounded bg-[#76ABAE] px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45 whitespace-nowrap shrink-0"
                              >
                                <Sparkles className="h-3 w-3" />
                                {isExtracting ? 'Extracting...' : 'AI Auto-Fill Fees'}
                              </button>
                            )}
                          </div>

                          <label
                            className={`inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#303841]/30 bg-[#EFE8DD]/45 px-3 py-2 text-[11px] font-semibold text-[#303841] ${
                              readOnly
                                ? 'opacity-50 cursor-not-allowed'
                                : 'cursor-pointer hover:bg-[#EFE8DD]'
                            }`}
                          >
                            <Upload className="h-3.5 w-3.5 text-[#76ABAE]" />
                            Upload Confirmation File
                            <input
                              type="file"
                              multiple
                              disabled={readOnly}
                              accept=".pdf,.doc,.docx,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.webp,.txt,.eml,.msg"
                              onChange={(e) => {
                                if (e.target.files?.length) {
                                  uploadFilesWithCategory(
                                    e.target.files,
                                    'TU_COMBINED_CONFIRMATION'
                                  );
                                }
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>

                        {tuDocs.length > 0 ? (
                          <div className="divide-y divide-[#EFE8DD] rounded border border-[#EFE8DD] bg-white max-h-44 overflow-y-auto">
                            {tuDocs.map((doc) =>
                              renderDocumentChip(doc, {
                                badgeOverride: 'TU Confirmation',
                              })
                            )}
                          </div>
                        ) : (
                          <div className="rounded border border-dashed border-[#303841]/20 bg-[#EFE8DD]/15 px-3 py-3 text-center text-[11px] text-[#303841]/55">
                            Drop TU confirmation files here or click Upload Confirmation File.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Live Computed MIA RPG 7 Benchmark Summary Panel */}
          <div className="border-t border-[#EFE8DD] pt-5">
            <div className="rounded-lg border border-[#76ABAE]/60 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#303841] px-4 py-2.5 text-white">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-[#76ABAE]" />
                  <h3 className="text-xs font-bold tracking-wide uppercase">
                    Live MIA RPG 7 Computed Benchmark &amp; Allowable Hours Summary
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-[#76ABAE] font-semibold">
                  Active Basis: {rpg7.activeBasisLabel}
                </span>
              </div>

              <div className="p-4 space-y-3 bg-[#76ABAE]/5">
                {/* Row 1: Three Scale Fees + Average of Highest 2 Bases MIA RPG 7 Minimum Audit Fee */}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div
                    className={`rounded-md border p-3 bg-white ${
                      getBasisRank('Gross Revenue') === 1
                        ? 'border-[#FF5722]/50 ring-1 ring-[#FF5722]/20'
                        : getBasisRank('Gross Revenue') === 2
                        ? 'border-[#76ABAE] ring-1 ring-[#76ABAE]/35'
                        : 'border-[#E2DDD5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                        Revenue Basis Fee
                      </p>
                      {getBasisRank('Gross Revenue') && (
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase ${
                            getBasisRank('Gross Revenue') === 1
                              ? 'border-[#FF5722]/40 bg-[#FFF5F2] text-[#FF5722]'
                              : 'border-[#76ABAE]/45 bg-[#76ABAE]/15 text-[#303841]'
                          }`}
                        >
                          Top {getBasisRank('Gross Revenue')}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <p className="font-mono text-base font-bold text-[#1E293B] tabular-nums">
                        {formatRM(rpg7.revenue.recommendedFee)}
                      </p>
                      {rpg7.revenue.isMinFloorApplied && (
                        <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[9px] font-semibold text-[#B45309]">
                          Min RM 800 Floor
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#64748B]">
                      {rpg7.revenue.isMinFloorApplied
                        ? 'Min RM 800 Floor Applied'
                        : rpg7.revenue.isNegotiableFloor
                        ? 'Floor (Above RM 10M)'
                        : 'RPG 7 Sliding Scale'}
                    </p>
                  </div>

                  <div
                    className={`rounded-md border p-3 bg-white ${
                      getBasisRank('Total Assets (Excl. Intangibles)') === 1
                        ? 'border-[#FF5722]/50 ring-1 ring-[#FF5722]/20'
                        : getBasisRank('Total Assets (Excl. Intangibles)') === 2
                        ? 'border-[#76ABAE] ring-1 ring-[#76ABAE]/35'
                        : 'border-[#E2DDD5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                        Total Assets Basis Fee
                      </p>
                      {getBasisRank('Total Assets (Excl. Intangibles)') && (
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase ${
                            getBasisRank('Total Assets (Excl. Intangibles)') === 1
                              ? 'border-[#FF5722]/40 bg-[#FFF5F2] text-[#FF5722]'
                              : 'border-[#76ABAE]/45 bg-[#76ABAE]/15 text-[#303841]'
                          }`}
                        >
                          Top {getBasisRank('Total Assets (Excl. Intangibles)')}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <p className="font-mono text-base font-bold text-[#1E293B] tabular-nums">
                        {formatRM(rpg7.assets.recommendedFee)}
                      </p>
                      {rpg7.assets.isMinFloorApplied && (
                        <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[9px] font-semibold text-[#B45309]">
                          Min RM 800 Floor
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#64748B]">
                      {rpg7.assets.isMinFloorApplied
                        ? 'Min RM 800 Floor Applied'
                        : rpg7.assets.isNegotiableFloor
                        ? 'Floor (Above RM 10M)'
                        : 'RPG 7 Sliding Scale'}
                    </p>
                  </div>

                  <div
                    className={`rounded-md border p-3 bg-white ${
                      getBasisRank('Total Expenses') === 1
                        ? 'border-[#FF5722]/50 ring-1 ring-[#FF5722]/20'
                        : getBasisRank('Total Expenses') === 2
                        ? 'border-[#76ABAE] ring-1 ring-[#76ABAE]/35'
                        : 'border-[#E2DDD5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                        Total Expenses Basis Fee
                      </p>
                      {getBasisRank('Total Expenses') && (
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase ${
                            getBasisRank('Total Expenses') === 1
                              ? 'border-[#FF5722]/40 bg-[#FFF5F2] text-[#FF5722]'
                              : 'border-[#76ABAE]/45 bg-[#76ABAE]/15 text-[#303841]'
                          }`}
                        >
                          Top {getBasisRank('Total Expenses')}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <p className="font-mono text-base font-bold text-[#1E293B] tabular-nums">
                        {formatRM(rpg7.expenses.recommendedFee)}
                      </p>
                      {rpg7.expenses.isMinFloorApplied && (
                        <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[9px] font-semibold text-[#B45309]">
                          Min RM 800 Floor
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#64748B]">
                      {rpg7.expenses.isMinFloorApplied
                        ? 'Min RM 800 Floor Applied'
                        : rpg7.expenses.isNegotiableFloor
                        ? 'Floor (Above RM 3M)'
                        : 'RPG 7 Expenses Scale'}
                    </p>
                  </div>

                  <div className="rounded-md border border-[#FF5722]/45 border-l-4 border-l-[#FF5722] bg-[#FFF5F2] p-3 text-[#1E293B]">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-[#303841]">
                      MIA RPG 7 Recommended Min Fee
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="font-mono text-lg font-extrabold text-[#FF5722] tabular-nums">
                        {formatRM(rpg7BenchmarkFee)}
                      </p>
                      {rpg7.isMinFloorApplied && (
                        <span className="inline-flex items-center rounded border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#B45309]">
                          Min RM 800 Floor
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-[#64748B]">
                      Average of highest 2 bases ({rpg7.topTwoShortLabels[0]} &amp; {rpg7.topTwoShortLabels[1]})
                    </p>
                  </div>
                </div>

                {/* Row 2: 70% Fieldwork Fee Budget, Total Allowable Hours, and Audit 90%/10% Split */}
                <div
                  className={`grid grid-cols-1 gap-3 border-t border-[#76ABAE]/30 pt-3 ${
                    isAudit ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2'
                  }`}
                >
                  <div className="rounded-md border border-[#303841]/15 bg-white px-3.5 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#303841]/65">
                      70% Allowable Fieldwork Budget
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-[#303841] tabular-nums">
                      {formatRM(rpg7FieldworkFeeBudget)}
                    </p>
                    <p className="text-[10px] text-[#303841]/55">
                      70% × {formatRM(rpg7BenchmarkFee)}
                    </p>
                  </div>

                  <div className="rounded-md border border-[#76ABAE]/50 bg-white px-3.5 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#303841]/65">
                      Total Allowable Fieldwork Hours
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-[#76ABAE] tabular-nums">
                      {rpg7HourBreakdown.totalAllowableHours.toFixed(1)} hrs
                    </p>
                    <p className="text-[10px] text-[#303841]/55 font-mono">
                      @ Executor {engagement.time_budget.executor_tier} (RM {liveExecutorRate}/hr)
                    </p>
                  </div>

                  {isAudit && (
                    <>
                      <div className="rounded-md border border-[#303841]/15 bg-white px-3.5 py-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#303841]/65">
                          90% Section Planning Cap
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-[#303841] tabular-nums">
                          {rpg7HourBreakdown.plannableSectionCapHours.toFixed(1)} hrs
                        </p>
                        <p className="text-[10px] text-[#303841]/55">
                          Max allocatable across 26 audit sections
                        </p>
                      </div>

                      <div className="rounded-md border border-[#FF5722]/35 bg-white px-3.5 py-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#FF5722]">
                          10% Clear Review Reserve
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-[#FF5722] tabular-nums">
                          {rpg7HourBreakdown.clearReviewReserveHours.toFixed(1)} hrs
                        </p>
                        <p className="text-[10px] text-[#303841]/55">
                          Protected buffer for review clearances
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* AUDIT-ONLY SETUP MODULES (Strictly Hidden for Accounts & Finance!) */}
      {isAudit && (
        <>
          {/* Section Time Budget Planner (70% Fieldwork / 10% Reserve / 90% Cap) */}
          <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
            <div className="bg-[#303841] px-6 py-3.5 text-white flex items-center justify-between">
              <h2 className="text-sm font-bold">
                Audit Section Time Budget Planner (10% Clear Review Reserve &amp; 90% Cap)
              </h2>
              <span className="font-mono text-xs text-[#EFE8DD]/80 tabular-nums">
                Executor Rate: {engagement.time_budget.executor_tier} (RM{' '}
                {engagement.time_budget.charge_out_rate}/hr)
              </span>
            </div>
            <div className="p-6">
              <SectionHoursPlanner
                engagement={engagement}
                readOnly={readOnly}
                onChangeSections={(sections: AuditSection[], totalPlanned: number) =>
                  onUpdateEngagement({
                    ...engagement,
                    updated_at: new Date().toISOString(),
                    time_budget: {
                      ...engagement.time_budget,
                      sections,
                      total_planned_hours: totalPlanned,
                    },
                  })
                }
              />
            </div>
          </section>

          {/* Auto-Milestone Planner & Extensions */}
          <section className="rounded-lg border border-[#303841]/15 bg-white overflow-hidden">
            <div className="bg-[#303841] px-6 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#76ABAE]" />
                <h2 className="text-sm font-bold">
                  Sequential Working-Day Auto-Milestone Planner
                </h2>
              </div>
              <span className="font-mono text-xs text-[#EFE8DD]/80 tabular-nums">
                Fieldwork Duration: {workingDays} working days
              </span>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Job Commence Date
                  </label>
                  <input
                    type="date"
                    disabled={readOnly}
                    value={engagement.schedule.commencement_date}
                    onChange={(e) =>
                      onUpdateEngagement({
                        ...engagement,
                        schedule: {
                          ...engagement.schedule,
                          commencement_date: e.target.value,
                        },
                      })
                    }
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs disabled:bg-[#EFE8DD]/40"
                  />
                  <p className="mt-1 text-[10px] text-[#303841]/60">
                    Fieldwork start date for working-day count.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Target Completion Date (Auto Working-Day Chain)
                  </label>
                  <input
                    type="date"
                    disabled={readOnly}
                    value={engagement.schedule.target_completion_date}
                    onChange={(e) => handleTargetDateChange(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs disabled:bg-[#EFE8DD]/40"
                  />
                  <p className="mt-1 text-[10px] text-[#303841]/60">
                    Triggers sequential review &amp; draft milestones.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Independence Declaration Date
                  </label>
                  <input
                    type="date"
                    disabled={readOnly}
                    value={engagement.independence.declaration_date || ''}
                    onChange={(e) =>
                      onUpdateEngagement({
                        ...engagement,
                        updated_at: new Date().toISOString(),
                        independence: {
                          ...engagement.independence,
                          declaration_date: e.target.value,
                        },
                      })
                    }
                    className="mt-1 w-full rounded-md border border-[#76ABAE] bg-[#76ABAE]/5 px-3 py-2 font-mono text-xs text-[#303841] disabled:bg-[#EFE8DD]/40"
                  />
                  <p className="mt-1 text-[10px] text-[#76ABAE] font-medium">
                    Bound to Ing Wang &amp; Co. letter Date &amp; team e-signatures.
                  </p>
                </div>
              </div>

              {engagement.schedule.milestone_items.length > 0 && (
                <div className="overflow-x-auto rounded-md border border-[#EFE8DD]">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#EFE8DD]/65 text-[#303841]">
                        <th className="px-3 py-2 text-left font-bold">Milestone Stage</th>
                        <th className="px-3 py-2 text-left font-bold">Expected (Next Work Day)</th>
                        <th className="px-3 py-2 text-left font-bold">1st Ext (Manager)</th>
                        <th className="px-3 py-2 text-left font-bold">2nd Ext (Partner)</th>
                        <th className="px-3 py-2 text-left font-bold">Actual Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE8DD] font-mono text-[11px] tabular-nums">
                      {engagement.schedule.milestone_items.map((m) => (
                        <tr key={m.key}>
                          <td className="px-3 py-2.5 font-sans font-semibold text-[#303841]">
                            {m.label}
                          </td>
                          <td className="px-3 py-2.5 text-[#303841]">
                            {formatDateDisplay(m.expected_date)}
                          </td>
                          <td className="px-3 py-2.5">
                            {m.first_extension_date ? (
                              <span>
                                {formatDateDisplay(m.first_extension_date)}{' '}
                                <span className="font-sans text-[#303841]/60">
                                  ({m.first_extension_reason})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[#303841]/40">—</span>
                            )}
                            {access.canManageFirstExtension && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExtEditing({
                                    key: m.key,
                                    tier: 'FIRST',
                                    date: m.first_extension_date || m.expected_date,
                                    reason: m.first_extension_reason || '',
                                  })
                                }
                                className="ml-2 font-sans text-[10px] font-semibold text-[#76ABAE] hover:underline"
                              >
                                Set 1st Ext
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {m.second_extension_date ? (
                              <span>
                                {formatDateDisplay(m.second_extension_date)}{' '}
                                <span className="font-sans text-[#303841]/60">
                                  ({m.second_extension_reason})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[#303841]/40">—</span>
                            )}
                            {access.canManageSecondExtension && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExtEditing({
                                    key: m.key,
                                    tier: 'SECOND',
                                    date: m.second_extension_date || m.expected_date,
                                    reason: m.second_extension_reason || '',
                                  })
                                }
                                className="ml-2 font-sans text-[10px] font-semibold text-[#FF5722] hover:underline"
                              >
                                Set 2nd Ext
                              </button>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {m.actual_date ? (
                              formatDateDisplay(m.actual_date)
                            ) : (
                              <span className="text-[#303841]/40">—</span>
                            )}
                            {access.canLogTimeCost && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExtEditing({
                                    key: m.key,
                                    tier: 'ACTUAL',
                                    date: m.actual_date || m.expected_date,
                                    reason: '',
                                  })
                                }
                                className="ml-2 font-sans text-[10px] font-semibold text-[#303841] hover:underline"
                              >
                                Log Actual
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {extEditing && (
                <div className="rounded-md border border-[#76ABAE]/45 bg-[#EFE8DD]/40 p-4 flex flex-wrap items-end gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#303841]">
                      {extEditing.tier === 'FIRST'
                        ? '1st Extension Date'
                        : extEditing.tier === 'SECOND'
                        ? '2nd Extension Date'
                        : 'Actual Completion Date'}
                    </label>
                    <input
                      type="date"
                      value={extEditing.date}
                      onChange={(e) => setExtEditing({ ...extEditing, date: e.target.value })}
                      className="mt-1 rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  {extEditing.tier !== 'ACTUAL' && (
                    <div className="flex-1 min-w-[200px]">
                      <label className="block font-semibold text-[#303841]">Extension Reason</label>
                      <input
                        type="text"
                        value={extEditing.reason}
                        onChange={(e) => setExtEditing({ ...extEditing, reason: e.target.value })}
                        placeholder="State reason for extension..."
                        className="mt-1 w-full rounded border border-[#303841]/25 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateExtension(
                        engagement,
                        extEditing.key,
                        extEditing.tier,
                        extEditing.date,
                        extEditing.reason
                      );
                      setExtEditing(null);
                    }}
                    className="rounded bg-[#FF5722] px-3.5 py-1.5 font-semibold text-white hover:bg-[#e64a19]"
                  >
                    Save Date
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtEditing(null)}
                    className="rounded border border-[#303841]/25 bg-white px-3 py-1.5 font-semibold text-[#303841]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* Actual Time Cost Entries Summary (Audit Only) */}
      {isAudit && (
        <section className="rounded-lg border border-[#303841]/15 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#303841]">
              Actual Recorded Time Costs ({engTimeEntries.length} entries)
            </h3>
            <p className="mt-0.5 text-xs text-[#303841]/70 font-mono tabular-nums">
              Actual Hours: <strong>{actualHours.toFixed(1)} hrs</strong> · Actual Time Cost:{' '}
              <strong>{formatRM(actualCost)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenTimeLedger}
            className="rounded-md border border-[#303841]/25 bg-[#EFE8DD]/55 px-4 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
          >
            Log Time Entry / Open Ledger
          </button>
        </section>
      )}

      {/* Submission & Two-Level Workflow Controls */}
      {access.canSubmit && (
        <section className="rounded-lg border border-[#FF5722]/35 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h3 className="text-sm font-bold text-[#303841]">
              {engagement.approvals.return_origin === 'LEVEL_2'
                ? 'Resubmit Directly to Level 2 Partner'
                : isAudit
                ? 'Save Draft or Submit to Level 1 Audit Manager'
                : `Save Draft or Submit Directly to Level 2 Partner (${getDepartmentLabel(engagement.department)})`}
            </h3>
            <p className="text-xs text-[#303841]/70">
              {missingAuditFileNumber
                ? 'Cannot submit yet: Numeric File Number is required for Audit submissions (e.g. 1088 or 673). You may still click Save Draft to keep partial progress.'
                : missingFeeCategory
                ? 'Cannot submit yet: Please tick at least one option under "Fee Type to be Confirmed *" in Job Commencement Profile. You may still click Save Draft to keep partial progress.'
                : missingOtherFeeName
                ? 'Cannot save or submit yet: Please specify the fee name for "Others" under "Fee Type to be Confirmed *" in Job Commencement Profile.'
                : missingEngagementTeam
                ? !hasAnyReviewerAssigned && hasExecutorAssigned && hasFinalReviewerAssigned
                  ? 'Cannot submit yet: Assign at least one reviewer: 1st Reviewer (Supervisor) or 2nd Reviewer (Manager). You may still Save Draft.'
                  : `Cannot submit yet: Please assign required Engagement Team slots (${missingTeamSlots.join(', ')}) in Job Commencement Profile. You may still Save Draft.`
                : isOverCap
                ? `Cannot submit yet: Planned hours (${engagement.time_budget.total_planned_hours.toFixed(
                    1
                  )}) exceed 90% cap (${engagement.time_budget.allowed_hours_cap.toFixed(1)}). You may still Save Draft while adjusting.`
                : engagement.approvals.return_origin === 'LEVEL_2'
                ? 'Previously returned by Partner (Level 2) — resubmission skips Level 1 directly back to Partner.'
                : isAudit
                ? 'Save Draft keeps partial profiles, uploads, team picks, hour plans, and time entries without sending emails. Submit triggers Independence e-sign emails and Level 1 review.'
                : 'Save Draft stores partial work without notifying approvers. Submit routes directly to Partner for CY Fee & MBRS Fee decision.'}
            </p>
            {lastSavedAt && (
              <p className="text-[11px] font-semibold text-[#76ABAE]">
                Draft saved at {lastSavedAt} · No approval or e-signature notifications sent.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExplicitSaveDraft}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/30 bg-white px-4 py-2.5 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5 text-[#76ABAE]" />
              Save Draft
            </button>
            <button
              type="button"
              disabled={!canSubmitValidation}
              onClick={() => onSubmitEngagement(engagement)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#e64a19] disabled:opacity-45 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              {engagement.status === 'DRAFT' ? 'Submit' : 'Resubmit Now'}
            </button>
          </div>
        </section>
      )}

      {/* Level 1 Manager Review Desk */}
      {engagement.status === 'PENDING_LEVEL_1' && (
        <section className="rounded-xl border-2 border-[#76ABAE] border-l-[6px] bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#76ABAE]/30 bg-[#76ABAE]/15 px-4 py-1.5 text-[#303841]">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#303841]">
                Level 1 {isAudit ? 'Audit ' : ''}Manager Review Desk — {firmEntity.displayWithReg}
              </h3>
              <p className="text-[11px] text-[#303841]/75">
                {isAudit
                  ? 'Verify section hour cap compliance, independence status, and attached financial statements before routing to Partner.'
                  : 'Verify fee computation inputs, engagement scope, and supporting documents before routing to Partner.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {engagement.documents.length > 0 && (
                <button
                  type="button"
                  disabled={isZippingDocs}
                  onClick={() => void handleBulkZipDownload()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#303841]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#EFE8DD] disabled:opacity-45 whitespace-nowrap"
                >
                  <Archive className="h-3.5 w-3.5 text-[#76ABAE]" />
                  {isZippingDocs
                    ? 'Preparing ZIP...'
                    : `Download All (${engagement.documents.length}) .zip`}
                </button>
              )}
              <button
                type="button"
                disabled={l1Verifying || engagement.documents.length === 0}
                onClick={handleL1VerifyDocs}
                className="inline-flex items-center gap-1.5 rounded bg-[#76ABAE] px-2.5 py-1 text-[11px] font-semibold text-[#303841] hover:bg-[#66989b] disabled:opacity-45 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {l1Verifying ? 'Checking Docs...' : 'AI Verify Documents'}
              </button>
            </div>
          </div>

          <div className="p-6 space-y-4">
            {access.isSelfApprovalBlocked && (
              <div className="flex items-start gap-2.5 rounded-md border border-[#FF5722]/45 bg-[#FF5722]/10 p-3.5 text-xs text-[#303841]">
                <ShieldAlert className="h-4 w-4 text-[#FF5722] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#FF5722]">Self-Approval Prevention Enforced</p>
                  <p className="mt-0.5">
                    You submitted this engagement as Executor. Holding a dual Manager role does not permit approving your own submission at Level 1.
                  </p>
                </div>
              </div>
            )}

            {engagement.ai_verification.status !== 'NOT_CHECKED' && (
              <div
                className={`rounded-md border p-3 text-xs ${
                  engagement.ai_verification.status === 'VALUE_MISMATCH_WARNING'
                    ? 'border-[#FF5722]/45 bg-[#FF5722]/10'
                    : 'border-[#76ABAE]/45 bg-[#76ABAE]/10'
                }`}
              >
                <p className="font-bold flex items-center gap-1.5">
                  {engagement.ai_verification.status === 'VALUE_MISMATCH_WARNING' ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-[#FF5722]" />
                      AI Flag: Value Mismatch Warning
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#76ABAE]" />
                      AI Flag: Document Verified
                    </>
                  )}
                </p>
                <p className="mt-1 text-[#303841]/80">{engagement.ai_verification.summary_note}</p>
              </div>
            )}

            {access.canLevel1Review && (
              <div className="space-y-3">
                {pendingAmendments.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#76ABAE] bg-[#76ABAE]/10 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-[#303841]">
                      {pendingAmendments.length} unsaved approver amendment
                      {pendingAmendments.length === 1 ? '' : 's'} — will be recorded upon Save Amendments or Level 1 Approval.
                    </span>
                    <button
                      type="button"
                      onClick={handleSaveApproverAmendmentsClick}
                      className="inline-flex items-center gap-1 rounded bg-[#303841] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#232a31]"
                    >
                      <Save className="h-3 w-3 text-[#76ABAE]" />
                      Save Amendments
                    </button>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#303841]">
                    Level 1 Manager Review Notes (Forwarded to Partner)
                  </label>
                  <textarea
                    rows={2}
                    value={l1Notes}
                    onChange={(e) => setL1Notes(e.target.value)}
                    placeholder="Comment on staffing mix, 90% budget hours, and fieldwork scope..."
                    className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                    <input
                      type="text"
                      value={l1ReturnNote}
                      onChange={(e) => setL1ReturnNote(e.target.value)}
                      placeholder="Return reason (if sending back to Executor)..."
                      className="flex-1 rounded-md border border-[#303841]/25 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!l1ReturnNote.trim()}
                      onClick={() =>
                        onLevel1Return(
                          engagement,
                          l1ReturnNote.trim(),
                          computePendingAmendmentsNow()
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[#303841]/30 bg-white px-3 py-2 text-xs font-semibold text-[#303841] hover:bg-[#EFE8DD] disabled:opacity-45 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#FF5722]" />
                      Return Level 1
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onLevel1Approve(
                        engagement,
                        l1Notes.trim(),
                        computePendingAmendmentsNow()
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Level 1 → Route to Partner
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Level 2 Partner Pricing Desk */}
      {(engagement.status === 'PENDING_LEVEL_2' ||
        engagement.status === 'APPROVED_COMPLETED') && (
        <div className="space-y-3">
          {access.canLevel2Review && pendingAmendments.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#76ABAE] bg-[#76ABAE]/15 px-4 py-2.5 text-xs">
              <span className="font-semibold text-[#303841]">
                {pendingAmendments.length} unsaved approver amendment
                {pendingAmendments.length === 1 ? '' : 's'} ready to save before or alongside Level 2 Approval.
              </span>
              <button
                type="button"
                onClick={handleSaveApproverAmendmentsClick}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#232a31]"
              >
                <Save className="h-3.5 w-3.5 text-[#76ABAE]" />
                Save Amendments ({pendingAmendments.length})
              </button>
            </div>
          )}
          <PartnerPricingDesk
            engagement={engagement}
            timeEntries={timeEntries}
            canReview={access.canLevel2Review}
            canAmendConfirmedFee={access.canAmendConfirmedFee}
            isSelfApprovalBlocked={access.isSelfApprovalBlocked}
            onUpdateAiVerification={(res) =>
              onUpdateEngagement({ ...engagement, ai_verification: res })
            }
            onApproveLevel2={(payload) =>
              onLevel2Approve(engagement, payload, computePendingAmendmentsNow())
            }
            onReviseConfirmedFee={(payload, revReason) =>
              onReviseConfirmedFee(engagement, payload, revReason)
            }
            onReturnLevel2={(note) =>
              onLevel2Return(engagement, note, computePendingAmendmentsNow())
            }
            onOpenIndependenceModal={() => onOpenIndependenceModal(engagement.engagement_id)}
          />
        </div>
      )}

      {/* Approval & Amendment History Log (Visible to Engagement Team, Approvers & Admin) */}
      {(engagement.status !== 'DRAFT' ||
        (engagement.amendment_history && engagement.amendment_history.length > 0)) && (
        <section className="rounded-lg border border-[#303841]/15 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DD] pb-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#76ABAE]" />
              <div>
                <h3 className="text-sm font-bold text-[#303841]">
                  Approval &amp; Amendment History Log
                </h3>
                <p className="text-[11px] text-[#303841]/65">
                  Transparent record of workflow submissions, Level 1 / Level 2 decisions, and direct approver field corrections
                </p>
              </div>
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#303841]/70">
              {(engagement.amendment_history || []).length} field amendment
              {(engagement.amendment_history || []).length === 1 ? '' : 's'} recorded
            </span>
          </div>

          {/* Workflow Milestone Summary */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#303841]/60">
                Submitted
              </p>
              <p className="mt-1 font-semibold text-[#303841]">
                {engagement.approvals.submitted_by_name || '—'}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-[#303841]/60">
                {engagement.approvals.submitted_at
                  ? new Date(engagement.approvals.submitted_at).toLocaleString('en-MY')
                  : 'Not yet submitted'}
              </p>
            </div>

            {isAudit && (
              <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[#303841]/60">
                  Level 1 Manager Review
                </p>
                <p className="mt-1 font-semibold text-[#303841]">
                  {engagement.approvals.manager_approved
                    ? engagement.approvals.manager_approver_name
                    : 'Pending / Not Approved'}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-[#303841]/60">
                  {engagement.approvals.manager_approved_at
                    ? new Date(engagement.approvals.manager_approved_at).toLocaleString('en-MY')
                    : '—'}
                </p>
              </div>
            )}

            <div className="rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#303841]/60">
                Level 2 Partner Approval
              </p>
              <p className="mt-1 font-semibold text-[#303841]">
                {engagement.approvals.partner_approved
                  ? engagement.approvals.partner_approver_name
                  : 'Pending / Not Finalized'}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-[#303841]/60">
                {engagement.approvals.partner_approved_at
                  ? new Date(engagement.approvals.partner_approved_at).toLocaleString('en-MY')
                  : '—'}
              </p>
              {engagement.approvals.partner_revised_at && (
                <p className="mt-1 font-mono text-[10px] font-semibold text-[#B45309]">
                  Revised:{' '}
                  {new Date(engagement.approvals.partner_revised_at).toLocaleString('en-MY')}
                  {engagement.approvals.partner_revised_by_name
                    ? ` (${engagement.approvals.partner_revised_by_name})`
                    : ''}
                </p>
              )}
            </div>
          </div>

          {/* Field-Level Approver Amendments */}
          {(engagement.amendment_history || []).length > 0 ? (
            <div className="divide-y divide-[#EFE8DD] rounded-md border border-[#EFE8DD] max-h-80 overflow-y-auto">
              {[...(engagement.amendment_history || [])]
                .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                .map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 py-3 flex flex-wrap items-start justify-between gap-3 text-xs bg-white hover:bg-[#EFE8DD]/15"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            entry.stage === 'POST_APPROVAL_REVISION'
                              ? 'border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                              : entry.stage === 'PENDING_LEVEL_1'
                              ? 'bg-[#76ABAE]/20 text-[#303841]'
                              : 'bg-[#FF5722]/15 text-[#FF5722]'
                          }`}
                        >
                          {entry.stage === 'POST_APPROVAL_REVISION'
                            ? 'Partner Fee Revision'
                            : entry.actor_role_label}
                        </span>
                        <span className="font-bold text-[#303841]">{entry.field_label}</span>
                      </div>
                      <p className="text-[#303841]/85">{entry.summary}</p>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                        <span className="rounded bg-[#EFE8DD]/70 px-1.5 py-0.5 text-[#303841]/75 line-through">
                          {entry.old_value}
                        </span>
                        <span className="text-[#303841]/50">→</span>
                        <span className="rounded bg-[#76ABAE]/20 px-1.5 py-0.5 font-semibold text-[#303841]">
                          {entry.new_value}
                        </span>
                      </div>
                      {entry.revision_reason && (
                        <p className="text-[11px] text-[#B45309]">
                          <span className="font-semibold">Revision Reason:</span>{' '}
                          {entry.revision_reason}
                        </p>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-[#303841]/55 whitespace-nowrap tabular-nums">
                      {new Date(entry.timestamp).toLocaleString('en-MY')}
                    </span>
                  </div>
                ))}
            </div>
          ) : (
            <p className="text-xs text-[#303841]/55">
              No post-submission field amendments recorded by Level 1 or Level 2 approvers.
            </p>
          )}
        </section>
      )}

      {/* Immutable Activity Audit Trail (System Admin Only) */}
      <AuditTrailPanel
        logs={auditLogs}
        userRole={currentUser.roles.join(',')}
        engagementId={engagement.engagement_id}
      />

      {/* Danger Zone / Record Deletion — Strictly at the very bottom of the job page */}
      <DangerZonePanel
        engagement={engagement}
        currentUser={currentUser}
        linkedTimeEntriesCount={engTimeEntries.length}
        partnerPasswordConfigured={partnerPasswordConfigured}
        onClaimPartnerPassword={onClaimPartnerPassword}
        onDeleteEngagement={onDeleteEngagement}
        onResetBudgetHours={onResetBudgetHours}
      />

      {pdfModalMode && (
        <BudgetSummaryPdfModal
          engagement={engagement}
          timeEntries={timeEntries}
          mode={pdfModalMode}
          onClose={() => setPdfModalMode(null)}
        />
      )}

      {isAudit && showLetterModal && (
        <FeeIncreaseLetterModal
          engagement={engagement}
          onClose={() => setShowLetterModal(false)}
        />
      )}

      {previewDoc && (
        <DocumentPreviewModal
          doc={previewDoc}
          engagementId={engagement.engagement_id}
          categoryLabel={DOC_CATEGORY_LABELS[previewDoc.category]}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
};
