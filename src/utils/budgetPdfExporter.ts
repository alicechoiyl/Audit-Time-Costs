import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  ActingCapacity,
  AuditEngagement,
  Rpg7Summary,
  TimeCostEntry,
} from '../types/audit';
import { getStoredDepartmentRoster } from '../data/roster';
import { getMaterialAmendments } from './approverAmendments';
import {
  ACTING_CAPACITY_RATES,
  calculateFinancialVariance,
  calculateHourBudgetBreakdown,
  calculateRpg7Summary,
  calculateWorkingDaysBetween,
  computeActiveFeePoolBreakdown,
  formatDateDisplay,
  formatDateTimeDisplay,
  formatRM,
  getCapacityShortLabel,
  getChargeRateForCapacity,
  getConfirmedFeeBreakdown,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getEngagementJobReference,
  getExecutorRateForTier,
  getOtherFeeDisplayLabel,
  getPriorFeesRowBreakdown,
  getQuotationRowBreakdown,
  getRpg7BasisRank,
  getSafeReferenceFilenamePart,
  getSelectedTargetFeeCategories,
  getStatusLabel,
  getTargetFeeCategoriesLabel,
  getTargetFeeCategoryLabel,
  getTuConfirmedFeesRowBreakdown,
  isAccountsDoneByTu,
  type ConfirmedFeeBreakdown,
  type FinancialVariance,
  type QuotationFeeKey,
} from './rpg7';

export type PdfDocumentMode = 'FEE_COMPUTATION' | 'TIME_COSTS_SHEET';

export interface StageGatedSignatureBox {
  key: 'SUBMITTER' | 'LEVEL_1' | 'LEVEL_2';
  header: string;
  signed: boolean;
  signerName: string;
  signatureStamp: string;
  blankStatusLabel: string;
  roleTierLine: string;
  timestampLine: string;
  showApprovedStamp: boolean;
}

export interface SideBySideFeeMatrixRow {
  key: QuotationFeeKey;
  label: string;
  lastYearDisplay: string;
  lastYearIsExternalTax: boolean;
  lastYearIsEmpty: boolean;
  quotationDisplay: string;
  quotationIsEmpty: boolean;
  tuConfirmedDisplay: string;
  tuConfirmedIsEmpty: boolean;
}

export interface PartnerFeeDeterminationSummary {
  breakdown: ConfirmedFeeBreakdown;
  totalFeeDisplay: string;
  rpg7ComparisonLabel: string;
  rpg7ComparisonTone: 'ABOVE' | 'BELOW' | 'EQUAL' | 'NEUTRAL';
  rows: Array<{
    key: string;
    feeTypeLabel: string;
    selectionBasis: string;
    confirmedDisplay: string;
    isDeferred: boolean;
    isMuted: boolean;
  }>;
}

/**
 * Formats YoY percentage variance cleanly for the Part A table Variance (%) column.
 */
export function formatVariancePercentOnly(variance: FinancialVariance): string {
  if (variance.pct === null) {
    return '—';
  }
  if (variance.direction === 'NO_CHANGE') {
    return '0.0%';
  }
  const sign = variance.pct > 0 ? '+' : '';
  return `${sign}${variance.pct.toFixed(1)}%`;
}

/**
 * Builds the unified 6-row Side-by-Side Fee Comparison Matrix across Parts B, C & D.
 * Empty/zero cells are always rendered as '—' (never 'N/A').
 */
export function getSideBySideFeeMatrixRows(
  engagement: AuditEngagement
): SideBySideFeeMatrixRow[] {
  const isNewCo = Boolean(engagement.prior_fees.newly_incorporated);
  const taxAgentExternal = Boolean(engagement.prior_fees.tax_agent_external);
  const quotationIssued = Boolean(engagement.quotation.quotation_issued);
  const tuDoneByDept = isAccountsDoneByTu(engagement.tu_confirmed_fees);

  const hasOtherFee = getSelectedTargetFeeCategories(engagement).includes('OTHER_FEE');
  const otherFeeLabel = getOtherFeeDisplayLabel(engagement.client_info.other_fee_description);
  const otherFeeOpts = {
    includeOther: hasOtherFee,
    otherFeeDescription: engagement.client_info.other_fee_description,
  };

  const priorRows = getPriorFeesRowBreakdown(engagement.prior_fees, otherFeeOpts);
  const quoteRows = getQuotationRowBreakdown(engagement.quotation, otherFeeOpts);
  const tuRows = getTuConfirmedFeesRowBreakdown(engagement.tu_confirmed_fees, otherFeeOpts);

  const definitions: Array<{ key: QuotationFeeKey; label: string }> = [
    { key: 'audit', label: 'Audit Fee' },
    { key: 'accountancy', label: 'Accountancy Fee' },
    { key: 'compilation', label: 'Compilation Fee (Unaudit)' },
    { key: 'mbrs', label: 'MBRS Conversion Fee' },
    { key: 'tax', label: 'Tax Fee' },
    { key: 'mitrs', label: 'MITRS Submission Fee' },
    ...(hasOtherFee ? [{ key: 'other' as const, label: otherFeeLabel }] : []),
  ];

  return definitions.map(({ key, label }) => {
    const pRow = priorRows.find((r) => r.key === key);
    const qRow = quoteRows.find((r) => r.key === key);
    const tRow = tuRows.find((r) => r.key === key);

    let lastYearDisplay = '—';
    let lastYearIsExternalTax = false;
    if (!isNewCo) {
      if ((key === 'tax' || key === 'mitrs') && taxAgentExternal) {
        lastYearDisplay = 'Tax Agent Not Us';
        lastYearIsExternalTax = true;
      } else if (pRow && !pRow.isNa && pRow.amount > 0) {
        lastYearDisplay = formatRM(pRow.amount);
      }
    }

    let quotationDisplay = '—';
    if (quotationIssued && qRow) {
      if (qRow.isRange && (qRow.rangeMin > 0 || qRow.rangeMax > 0)) {
        const minVal = qRow.rangeMin;
        const maxVal = Math.max(minVal, qRow.rangeMax);
        quotationDisplay = `${formatRM(minVal)} ~ ${formatRM(maxVal)}`;
      } else if (!qRow.isRange && qRow.fixedAmount > 0) {
        quotationDisplay = formatRM(qRow.fixedAmount);
      }
    }

    let tuConfirmedDisplay = '—';
    if (tuDoneByDept && tRow && !tRow.isNa && tRow.amount > 0) {
      tuConfirmedDisplay = formatRM(tRow.amount);
    }

    return {
      key,
      label,
      lastYearDisplay,
      lastYearIsExternalTax,
      lastYearIsEmpty: lastYearDisplay === '—',
      quotationDisplay,
      quotationIsEmpty: quotationDisplay === '—',
      tuConfirmedDisplay,
      tuConfirmedIsEmpty: tuConfirmedDisplay === '—',
    };
  });
}

/**
 * Builds the structured Partner Final Fee Determination summary (table rows, total display,
 * and quick comparison indicator against MIA RPG 7 Recommended Min Fee).
 */
export function getPartnerFeeDeterminationSummary(
  engagement: AuditEngagement,
  rpg7: Rpg7Summary
): PartnerFeeDeterminationSummary {
  const breakdown = getConfirmedFeeBreakdown(engagement);
  const { isApproved, items, totalConfirmed, hasRangeFees, hasDeferredFees, totalRangeMin, totalRangeMax } =
    breakdown;

  // Build crisp total display including + Range / + TBD when mixed
  let totalFeeDisplay = 'Pending Approval';
  if (isApproved) {
    const parts: string[] = [];
    if (totalConfirmed > 0) {
      parts.push(formatRM(totalConfirmed));
      if (hasRangeFees) parts.push('+ Range');
      if (hasDeferredFees) parts.push('+ TBD');
    } else if (hasRangeFees) {
      parts.push(`${formatRM(totalRangeMin)} ~ ${formatRM(totalRangeMax)}`);
      if (hasDeferredFees) parts.push('+ TBD');
    } else if (hasDeferredFees) {
      parts.push('To be decided later');
    } else {
      parts.push(formatRM(0));
    }
    totalFeeDisplay = parts.join(' ');
  }

  // Quick comparison indicator vs MIA RPG 7 Recommended Min Fee
  let rpg7ComparisonLabel = 'Awaiting Partner approval';
  let rpg7ComparisonTone: 'ABOVE' | 'BELOW' | 'EQUAL' | 'NEUTRAL' = 'NEUTRAL';

  if (isApproved) {
    const auditItem = items.find((i) => i.category === 'AUDIT_FEE');
    const compareBase =
      auditItem && auditItem.decisionMode === 'FIXED' && auditItem.numericAmount > 0
        ? auditItem.numericAmount
        : totalConfirmed > 0
        ? totalConfirmed
        : 0;
    const isComparingAuditOnly =
      Boolean(auditItem && auditItem.decisionMode === 'FIXED' && auditItem.numericAmount > 0) &&
      items.length > 1 &&
      totalConfirmed !== auditItem!.numericAmount;

    if (compareBase > 0 && rpg7.recommendedMinFee > 0) {
      const diffPct = ((compareBase - rpg7.recommendedMinFee) / rpg7.recommendedMinFee) * 100;
      const rounded = Math.round(diffPct * 10) / 10;
      const prefix = isComparingAuditOnly ? 'Audit Fee: ' : '';
      if (rounded > 0) {
        rpg7ComparisonLabel = `${prefix}+${rounded.toFixed(1)}% above RPG 7 Min`;
        rpg7ComparisonTone = 'ABOVE';
      } else if (rounded < 0) {
        rpg7ComparisonLabel = `${prefix}${rounded.toFixed(1)}% below RPG 7 Min`;
        rpg7ComparisonTone = 'BELOW';
      } else {
        rpg7ComparisonLabel = `${prefix}At RPG 7 Min (0.0%)`;
        rpg7ComparisonTone = 'EQUAL';
      }
    } else if (hasRangeFees) {
      rpg7ComparisonLabel = `Range vs RPG 7 Min (${formatRM(rpg7.recommendedMinFee)})`;
      rpg7ComparisonTone = 'NEUTRAL';
    } else if (hasDeferredFees) {
      rpg7ComparisonLabel = `Deferred vs RPG 7 Min (${formatRM(rpg7.recommendedMinFee)})`;
      rpg7ComparisonTone = 'NEUTRAL';
    } else {
      rpg7ComparisonLabel = `RPG 7 Min: ${formatRM(rpg7.recommendedMinFee)}`;
      rpg7ComparisonTone = 'NEUTRAL';
    }
  }

  const rows = items.map((item) => {
    const cleanFeeType = getTargetFeeCategoryLabel(
      item.category,
      engagement.client_info.other_fee_description
    );
    const cleanDisplay =
      item.decisionMode === 'N_A'
        ? '—'
        : !isApproved
        ? 'Pending'
        : item.displayText;
    const selectionBasis = !isApproved
      ? 'Pending'
      : item.decisionMode === 'N_A'
      ? '—'
      : item.sourceLabel;

    return {
      key: item.category,
      feeTypeLabel: cleanFeeType !== 'Not Selected' ? cleanFeeType : item.label,
      selectionBasis,
      confirmedDisplay: cleanDisplay,
      isDeferred: isApproved && item.decisionMode === 'TO_BE_DECIDED',
      isMuted: !isApproved || item.decisionMode === 'N_A',
    };
  });

  return {
    breakdown,
    totalFeeDisplay,
    rpg7ComparisonLabel,
    rpg7ComparisonTone,
    rows,
  };
}

/**
 * Computes the exact Stage-Gated Digital Signature columns for both the on-screen
 * printable modals and downloadable PDFs.
 * - Audit: 3 columns (Prepared & Submitted By, Level 1 Manager Review, Level 2 Partner Approval)
 * - Accounts & Finance: 2 columns (Prepared & Submitted By, Level 2 Partner Approval — Level 1 bypassed)
 * - DRAFT / RETURNED_BY_LEVEL_1 / RETURNED_BY_LEVEL_2: ALL boxes strictly blank
 * - PENDING_LEVEL_1: Submitter signed; Level 1 & Level 2 blank
 * - PENDING_LEVEL_2: Submitter signed + Level 1 signed (Audit only); Partner blank
 * - APPROVED_COMPLETED: All applicable columns signed + Partner APPROVED stamp
 */
export function getStageGatedSignatureBoxes(
  engagement: AuditEngagement
): StageGatedSignatureBox[] {
  const isAudit = engagement.department === 'AUDIT';
  const status = engagement.status;
  const { picLabel, managerLabel, partnerLabel } = getEngagementTeamLabels(engagement);

  const isDraft = status === 'DRAFT';
  const isReturned =
    status === 'RETURNED_BY_LEVEL_1' || status === 'RETURNED_BY_LEVEL_2';
  const isSubmittedActive =
    status === 'PENDING_LEVEL_1' ||
    status === 'PENDING_LEVEL_2' ||
    status === 'APPROVED_COMPLETED';

  const isSubmitterSigned = isSubmittedActive;
  const isLevel1Signed =
    isAudit &&
    (status === 'PENDING_LEVEL_2' || status === 'APPROVED_COMPLETED') &&
    Boolean(engagement.approvals.manager_approved || engagement.approvals.manager_approver_name);
  const isLevel2Signed =
    status === 'APPROVED_COMPLETED' &&
    Boolean(engagement.approvals.partner_approved || engagement.approvals.partner_approver_name);

  const submitterName = engagement.approvals.submitted_by_name || picLabel;
  const submitterTierLabel =
    engagement.approvals.submitted_by_tier_label ||
    `Executor ${engagement.time_budget.executor_tier} (RM ${engagement.time_budget.charge_out_rate}/hr)`;

  const managerName = engagement.approvals.manager_approver_name || managerLabel;
  const partnerName = engagement.approvals.partner_approver_name || partnerLabel;

  const boxes: StageGatedSignatureBox[] = [
    {
      key: 'SUBMITTER',
      header: 'Prepared & Submitted By',
      signed: isSubmitterSigned,
      signerName: isSubmitterSigned
        ? submitterName
        : isReturned
        ? 'Returned for Revision'
        : 'Pending Submission',
      signatureStamp: isSubmitterSigned ? `/s/ ${submitterName}` : '',
      blankStatusLabel: isDraft
        ? 'Draft — Not Submitted'
        : isReturned
        ? 'Returned for Revision'
        : 'Pending Submission',
      roleTierLine: isSubmitterSigned
        ? submitterTierLabel
        : isReturned
        ? status === 'RETURNED_BY_LEVEL_1'
          ? 'Returned by Level 1 Manager'
          : 'Returned by Level 2 Partner'
        : 'Executor / Job PIC',
      timestampLine: isSubmitterSigned
        ? engagement.approvals.submitted_at
          ? formatDateTimeDisplay(engagement.approvals.submitted_at)
          : 'Submitted'
        : isReturned
        ? 'Re-signs upon resubmission'
        : 'Awaiting submission',
      showApprovedStamp: false,
    },
  ];

  if (isAudit) {
    boxes.push({
      key: 'LEVEL_1',
      header: 'Level 1 Manager Review',
      signed: isLevel1Signed,
      signerName: isLevel1Signed
        ? managerName
        : isReturned
        ? 'Returned for Revision'
        : isDraft
        ? 'Pending Submission'
        : 'Pending Manager Review',
      signatureStamp: isLevel1Signed ? `/s/ ${managerName}` : '',
      blankStatusLabel: isDraft
        ? 'Pending Submission'
        : isReturned
        ? 'Returned for Revision'
        : 'Pending Manager Review',
      roleTierLine: isLevel1Signed
        ? 'Audit Manager · Level 1'
        : 'Audit Manager · Level 1',
      timestampLine: isLevel1Signed
        ? engagement.approvals.manager_approved_at
          ? formatDateTimeDisplay(engagement.approvals.manager_approved_at)
          : 'Approved'
        : isReturned
        ? 'Must re-approve after revision'
        : 'Not yet approved',
      showApprovedStamp: false,
    });
  }

  boxes.push({
    key: 'LEVEL_2',
    header: 'Level 2 Partner Approval',
    signed: isLevel2Signed,
    signerName: isLevel2Signed
      ? partnerName
      : isReturned
      ? 'Returned for Revision'
      : isDraft
      ? 'Pending Submission'
      : 'Pending Partner Approval',
    signatureStamp: isLevel2Signed ? `/s/ ${partnerName}` : '',
    blankStatusLabel: isDraft
      ? 'Pending Submission'
      : isReturned
      ? 'Returned for Revision'
      : status === 'PENDING_LEVEL_1'
      ? 'Pending Level 1 & Level 2'
      : 'Pending Partner Approval',
    roleTierLine: isLevel2Signed
      ? 'Partner · Level 2 Final'
      : 'Partner · Level 2 Final',
    timestampLine: isLevel2Signed
      ? engagement.approvals.partner_revised_at
        ? `Revised: ${formatDateTimeDisplay(engagement.approvals.partner_revised_at)}`
        : engagement.approvals.partner_approved_at
        ? formatDateTimeDisplay(engagement.approvals.partner_approved_at)
        : 'Approved'
      : isReturned
      ? 'Awaiting resubmission'
      : 'Not yet approved',
    showApprovedStamp: isLevel2Signed,
  });

  return boxes;
}

export function getEngagementTeamLabels(engagement: AuditEngagement) {
  const roster = getStoredDepartmentRoster();
  const ta = engagement.team_assignment;

  const resolveList = (ids: string[]) =>
    ids
      .map((id) => roster.find((s) => s.id === id)?.name)
      .filter(Boolean)
      .join(', ');

  const picLabel = resolveList(ta.pic_ids || []) || ta.lead_pic_name || '—';
  const firstRevLabel = resolveList(ta.first_reviewer_ids || []) || '—';
  const secondRevLabel = resolveList(ta.second_reviewer_ids || []) || '—';

  const managerLabel =
    engagement.approvals.manager_approver_name ||
    ta.manager_name ||
    secondRevLabel ||
    roster.find(
      (s) =>
        s.is_active &&
        (s.system_roles.includes('LEVEL_1_APPROVER') ||
          s.engagement_roles.includes('SECOND_REVIEWER'))
    )?.name ||
    'Audit Manager';

  const partnerLabel =
    engagement.approvals.partner_approver_name ||
    ta.partner_name ||
    resolveList(ta.final_reviewer_ids || []) ||
    roster.find(
      (s) =>
        s.is_active &&
        (s.engagement_roles.includes('FINAL_REVIEWER') ||
          s.system_roles.includes('LEVEL_2_APPROVER'))
    )?.name ||
    'Managing Partner';

  return { picLabel, firstRevLabel, secondRevLabel, managerLabel, partnerLabel };
}

export function formatPriorYearFeesSummary(engagement: AuditEngagement): string {
  if (engagement.prior_fees.newly_incorporated) {
    return 'Newly Incorporated: Yes';
  }
  const includeOther = getSelectedTargetFeeCategories(engagement).includes('OTHER_FEE');
  return getPriorFeesRowBreakdown(engagement.prior_fees, {
    includeOther,
    otherFeeDescription: engagement.client_info.other_fee_description,
  })
    .map((row) => `${row.label}: ${row.displayText}`)
    .join('\n');
}

export function formatQuotationSummary(engagement: AuditEngagement): string {
  const q = engagement.quotation;
  if (!q.quotation_issued) {
    return 'Not Issued';
  }
  const includeOther = getSelectedTargetFeeCategories(engagement).includes('OTHER_FEE');
  const rows = getQuotationRowBreakdown(q, {
    includeOther,
    otherFeeDescription: engagement.client_info.other_fee_description,
  });
  return rows.map((row) => `${row.label}: ${row.displayText}`).join('\n');
}

// Brand & Semantic Palette constants shared across PDF documents
const PALETTE = {
  charcoal: [48, 56, 65] as [number, number, number], // #303841
  inkDark: [30, 41, 59] as [number, number, number], // #1E293B
  teal: [118, 171, 174] as [number, number, number], // #76ABAE
  tealDark: [61, 114, 117] as [number, number, number],
  cream: [239, 232, 221] as [number, number, number], // #EFE8DD
  creamLight: [248, 246, 242] as [number, number, number], // #F8F6F2
  headerTint: [248, 250, 252] as [number, number, number], // #F8FAFC
  slate600: [100, 116, 139] as [number, number, number], // #64748B
  slateBg: [241, 245, 249] as [number, number, number], // #F1F5F9
  slate400: [148, 163, 184] as [number, number, number], // #94A3B8
  borderGray: [226, 221, 213] as [number, number, number], // #E2DDD5
  // Semantic: Positive / Approved (Emerald)
  increaseGreen: [21, 128, 61] as [number, number, number], // #15803D
  emeraldBg: [240, 253, 244] as [number, number, number], // #F0FDF4
  emeraldBorder: [187, 247, 208] as [number, number, number], // #BBF7D0
  // Semantic: Pending / Warning / Floor / Deferred (Amber)
  amberText: [180, 83, 9] as [number, number, number], // #B45309
  amberBg: [255, 251, 235] as [number, number, number], // #FFFBEB
  amberBorder: [253, 230, 138] as [number, number, number], // #FDE68A
  // Semantic: Negative / Alert / Returned (Crimson)
  decreaseRed: [185, 28, 28] as [number, number, number], // #B91C1C
  crimsonBg: [254, 242, 242] as [number, number, number], // #FEF2F2
  crimsonBorder: [254, 202, 202] as [number, number, number], // #FECACA
  // Brand Action & Partner Highlight (Burnt Orange)
  coralOrange: [255, 87, 34] as [number, number, number], // #FF5722
  coralTint: [255, 245, 242] as [number, number, number], // #FFF5F2
  coralPillTint: [255, 245, 242] as [number, number, number], // #FFF5F2
  tealTint: [237, 246, 246] as [number, number, number],
};

function getStatusBadgeColors(status: AuditEngagement['status']): {
  bg: [number, number, number];
  border: [number, number, number];
  text: [number, number, number];
} {
  if (status === 'APPROVED_COMPLETED') {
    return { bg: PALETTE.emeraldBg, border: PALETTE.emeraldBorder, text: PALETTE.increaseGreen };
  }
  if (status === 'PENDING_LEVEL_1' || status === 'PENDING_LEVEL_2') {
    return { bg: PALETTE.amberBg, border: PALETTE.amberBorder, text: PALETTE.amberText };
  }
  if (status === 'RETURNED_BY_LEVEL_1' || status === 'RETURNED_BY_LEVEL_2') {
    return { bg: PALETTE.crimsonBg, border: PALETTE.crimsonBorder, text: PALETTE.decreaseRed };
  }
  return { bg: PALETTE.slateBg, border: PALETTE.borderGray, text: PALETTE.slate600 };
}

/**
 * Clean 2-column executive letterhead for the Audit Fee Computation Working Paper.
 */
function drawFeeComputationLetterhead(
  doc: jsPDF,
  engagement: AuditEngagement,
  margin: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  const isAudit = engagement.department === 'AUDIT';
  const jobRef = getEngagementJobReference(engagement);
  const fyeStr = formatDateDisplay(engagement.client_info.fye_date);
  const deptLabel = getDepartmentLabel(engagement.department);
  const statusLabel = getStatusLabel(engagement.status);

  // Crisp top charcoal accent bar
  let y = 11;
  doc.setFillColor(...PALETTE.charcoal);
  doc.rect(margin, y, contentWidth, 2.0, 'F');
  y += 6.2;

  // Left side: Firm Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text(isAudit ? 'ING WANG & CO.' : 'TJW GROUP', margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(...PALETTE.slate600);
  doc.text(
    isAudit
      ? '(FIRM NO. AF-1499) · CHARTERED ACCOUNTANTS (M)'
      : 'ACCOUNTS & FINANCE DEPARTMENT',
    margin,
    y + 4.2
  );

  // Right side: Document Title, Job Ref / FYE / Department, and Status Badge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text('FEE COMPUTATION & APPROVAL WORKING PAPER', pageWidth - margin, y - 0.3, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...PALETTE.slate600);
  doc.text(
    `Job Ref: ${jobRef}   ·   FYE: ${fyeStr}   ·   ${deptLabel}`,
    pageWidth - margin,
    y + 3.9,
    { align: 'right' }
  );

  // Approval Status Pill Badge right-aligned
  const badgeColors = getStatusBadgeColors(engagement.status);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  const badgeText = statusLabel.toUpperCase();
  const badgeW = doc.getTextWidth(badgeText) + 5.6;
  const badgeH = 4.6;
  const badgeX = pageWidth - margin - badgeW;
  const badgeY = y + 5.7;
  doc.setFillColor(...badgeColors.bg);
  doc.setDrawColor(...badgeColors.border);
  doc.setLineWidth(0.3);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 0.9, 0.9, 'FD');
  doc.setTextColor(...badgeColors.text);
  doc.text(badgeText, badgeX + badgeW / 2, badgeY + 3.25, { align: 'center' });

  y += 12.2;
  doc.setDrawColor(...PALETTE.borderGray);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);

  return y + 4.0;
}

/**
 * Legacy letterhead preserved for Time Costs Sheet PDF.
 */
function drawTimeCostsLetterhead(
  doc: jsPDF,
  engagement: AuditEngagement,
  documentTitle: string,
  subtitleLine: string,
  margin: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  const isAudit = engagement.department === 'AUDIT';
  const jobRef = getEngagementJobReference(engagement);

  let y = 12;
  doc.setFillColor(...PALETTE.charcoal);
  doc.rect(margin, y, contentWidth, 2.2, 'F');
  y += 6.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text(isAudit ? 'ING WANG & CO.' : 'TJW GROUP', margin, y);

  y += 4.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...PALETTE.slate600);
  doc.text(
    isAudit
      ? 'FIRM NO. AF-1499 · CHARTERED ACCOUNTANTS (M)'
      : 'ACCOUNTS & FINANCE DEPARTMENT',
    margin,
    y
  );

  y += 3.0;
  doc.setDrawColor(...PALETTE.borderGray);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text(documentTitle, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...PALETTE.slate600);
  doc.text(subtitleLine, margin, y + 4.6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...PALETTE.teal);
  doc.text(
    `${getDepartmentLabel(engagement.department).toUpperCase()} DEPARTMENT`,
    pageWidth - margin,
    y - 0.3,
    { align: 'right' }
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text(`Ref: ${jobRef}`, pageWidth - margin, y + 3.9, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...PALETTE.slate600);
  doc.text(`Status: ${getStatusLabel(engagement.status)}`, pageWidth - margin, y + 7.9, {
    align: 'right',
  });

  y += 11.0;
  doc.setDrawColor(...PALETTE.borderGray);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  return y + 5;
}

function drawSectionHeading(
  doc: jsPDF,
  title: string,
  margin: number,
  currentY: number,
  accentColor: [number, number, number] = PALETTE.teal
): number {
  // Subtle vertical accent bar + unnumbered uppercase heading
  doc.setFillColor(...accentColor);
  doc.rect(margin, currentY - 3.0, 1.8, 3.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text(title, margin + 3.4, currentY);
  return currentY + 2.6;
}

function drawCompactAuthorizationAndAmendments(
  doc: jsPDF,
  engagement: AuditEngagement,
  margin: number,
  currentY: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const isAudit = engagement.department === 'AUDIT';

  const sigBoxes = getStageGatedSignatureBoxes(engagement);
  const amendmentCount = getMaterialAmendments(engagement.amendment_history).length;
  const boxHeight = 31.5;
  const estimatedMinHeight = boxHeight + 14;

  let y = currentY;
  if (y + estimatedMinHeight > pageHeight - 15) {
    doc.addPage();
    y = 16;
  }

  y = drawSectionHeading(
    doc,
    'STAGE-GATED AUTHORIZATION & AMENDMENT AUDIT TRAIL',
    margin,
    y
  );

  const gap = 3.2;
  const boxWidth = (contentWidth - gap * (sigBoxes.length - 1)) / sigBoxes.length;
  const maxInnerWidth = boxWidth - 5.0;

  const fitLine = (
    text: string,
    fontSize: number,
    style: 'normal' | 'bold' | 'italic'
  ): string => {
    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    if (doc.getTextWidth(text) <= maxInnerWidth) return text;
    let out = text;
    while (out.length > 4 && doc.getTextWidth(`${out}...`) > maxInnerWidth) {
      out = out.slice(0, -1);
    }
    return `${out}...`;
  };

  sigBoxes.forEach((box, idx) => {
    const x = margin + idx * (boxWidth + gap);

    // Outer card
    doc.setDrawColor(...PALETTE.borderGray);
    doc.setLineWidth(0.3);
    doc.setFillColor(255, 255, 255);
    doc.rect(x, y, boxWidth, boxHeight, 'FD');

    // Clean print-friendly tinted header bar with crisp left accent border
    doc.setFillColor(...PALETTE.headerTint);
    doc.rect(x, y, boxWidth, 5.8, 'F');
    doc.setFillColor(...(box.key === 'LEVEL_2' ? PALETTE.coralOrange : PALETTE.charcoal));
    doc.rect(x, y, 1.4, 5.8, 'F');
    doc.setDrawColor(...PALETTE.borderGray);
    doc.setLineWidth(0.25);
    doc.line(x, y + 5.8, x + boxWidth, y + 5.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isAudit ? 6.6 : 7.0);
    doc.setTextColor(...PALETTE.charcoal);
    doc.text(fitLine(box.header, isAudit ? 6.6 : 7.0, 'bold'), x + 3.0, y + 4.0);

    // APPROVED stamp on Partner box when finalized (Emerald)
    if (box.showApprovedStamp) {
      const stampW = 16.5;
      const stampH = 4.2;
      const stampX = x + boxWidth - stampW - 2.0;
      const stampY = y + 7.2;
      doc.setFillColor(...PALETTE.emeraldBg);
      doc.setDrawColor(...PALETTE.emeraldBorder);
      doc.setLineWidth(0.35);
      doc.roundedRect(stampX, stampY, stampW, stampH, 0.7, 0.7, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.6);
      doc.setTextColor(...PALETTE.increaseGreen);
      doc.text('APPROVED', stampX + stampW / 2, stampY + 2.9, { align: 'center' });
    }

    // Signature line
    if (box.signed) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(...PALETTE.increaseGreen);
      doc.text(fitLine(box.signatureStamp, 8.5, 'italic'), x + 2.4, y + 14.5);
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.5);
      doc.setTextColor(...PALETTE.slate400);
      doc.text(fitLine(box.blankStatusLabel, 6.5, 'italic'), x + 2.4, y + 14.2);
    }

    // Divider line
    doc.setDrawColor(...PALETTE.borderGray);
    doc.setLineWidth(0.2);
    doc.line(x + 2.4, y + 16.5, x + boxWidth - 2.4, y + 16.5);

    // Signer Name
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...(box.signed ? PALETTE.inkDark : PALETTE.slate600));
    doc.text(fitLine(box.signerName, 7.1, 'bold'), x + 2.4, y + 20.4);

    // Role / Tier (primarily shown for Submitter & clean role descriptor)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(...PALETTE.slate600);
    doc.text(fitLine(box.roleTierLine, 6.2, 'normal'), x + 2.4, y + 24.1);

    // Timestamp
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.1);
    doc.setTextColor(...PALETTE.slate600);
    doc.text(fitLine(box.timestampLine, 6.1, 'normal'), x + 2.4, y + 27.8);
  });

  y += boxHeight + 3.2;

  // Concise single-line Post-Submission Amendments summary in the sign-off footer
  const summaryLabel = 'Post-Submission Amendments: ';
  const summaryBody =
    amendmentCount > 0
      ? `${amendmentCount} field(s) adjusted during review (Full log recorded in system Approval & Amendment History).`
      : 'None.';

  doc.setFillColor(...PALETTE.creamLight);
  doc.setDrawColor(...PALETTE.borderGray);
  doc.setLineWidth(0.22);
  doc.rect(margin, y, contentWidth, 6.4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.9);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text(summaryLabel, margin + 2.8, y + 4.2);

  const labelWidth = doc.getTextWidth(summaryLabel);
  doc.setFont('helvetica', amendmentCount > 0 ? 'normal' : 'italic');
  doc.setFontSize(6.9);
  doc.setTextColor(...(amendmentCount > 0 ? PALETTE.charcoal : PALETTE.slate600));
  doc.text(summaryBody, margin + 2.8 + labelWidth, y + 4.2);

  return y + 6.4;
}

function drawStageGatedSignatureBlock(
  doc: jsPDF,
  engagement: AuditEngagement,
  margin: number,
  currentY: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const isAudit = engagement.department === 'AUDIT';

  const boxHeight = 38;
  const requiredSigBlockHeight = boxHeight + 10;
  let y = currentY;
  if (y + requiredSigBlockHeight > pageHeight - 16) {
    doc.addPage();
    y = 18;
  }

  y = drawSectionHeading(
    doc,
    'STAGE-GATED DIGITAL AUTHORIZATION & SIGNATURE RECORD',
    margin,
    y
  );

  const sigBoxes = getStageGatedSignatureBoxes(engagement);
  const gap = 3.5;
  const boxWidth = (contentWidth - gap * (sigBoxes.length - 1)) / sigBoxes.length;
  const maxInnerWidth = boxWidth - 5.5;

  const fitLine = (text: string, fontSize: number, style: 'normal' | 'bold' | 'italic'): string => {
    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    if (doc.getTextWidth(text) <= maxInnerWidth) return text;
    let out = text;
    while (out.length > 4 && doc.getTextWidth(`${out}...`) > maxInnerWidth) {
      out = out.slice(0, -1);
    }
    return `${out}...`;
  };

  sigBoxes.forEach((box, idx) => {
    const x = margin + idx * (boxWidth + gap);

    doc.setDrawColor(...PALETTE.charcoal);
    doc.setLineWidth(0.3);
    doc.rect(x, y, boxWidth, boxHeight);

    doc.setFillColor(...PALETTE.charcoal);
    doc.rect(x, y, boxWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isAudit ? 6.8 : 7.4);
    doc.setTextColor(255, 255, 255);
    doc.text(fitLine(box.header, isAudit ? 6.8 : 7.4, 'bold'), x + 2.5, y + 4.4);

    if (box.showApprovedStamp) {
      const stampW = 18;
      const stampH = 4.8;
      const stampX = x + boxWidth - stampW - 2.5;
      const stampY = y + 8.0;
      doc.setFillColor(...PALETTE.tealTint);
      doc.setDrawColor(...PALETTE.teal);
      doc.setLineWidth(0.4);
      doc.roundedRect(stampX, stampY, stampW, stampH, 0.8, 0.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(...PALETTE.tealDark);
      doc.text('APPROVED', stampX + stampW / 2, stampY + 3.3, { align: 'center' });
    }

    if (box.signed) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.0);
      doc.setTextColor(...PALETTE.tealDark);
      doc.text(fitLine(box.signatureStamp, 9.0, 'italic'), x + 2.8, y + 17.5);
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.8);
      doc.setTextColor(...PALETTE.slate400);
      doc.text(fitLine(box.blankStatusLabel, 6.8, 'italic'), x + 2.8, y + 17.0);
    }

    doc.setDrawColor(...PALETTE.borderGray);
    doc.setLineWidth(0.25);
    doc.line(x + 2.8, y + 20.0, x + boxWidth - 2.8, y + 20.0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...(box.signed ? PALETTE.charcoal : PALETTE.slate600));
    doc.text(fitLine(box.signerName, 7.4, 'bold'), x + 2.8, y + 24.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...PALETTE.slate600);
    doc.text(fitLine(box.roleTierLine, 6.5, 'normal'), x + 2.8, y + 28.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...PALETTE.slate600);
    doc.text(fitLine(box.timestampLine, 6.4, 'normal'), x + 2.8, y + 32.6);
  });

  return y + boxHeight;
}

function drawPdfPageFooters(
  doc: jsPDF,
  engagement: AuditEngagement,
  documentLabel: string,
  margin: number
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const firmEntity = getDepartmentFirmEntity(engagement.department);
  const jobRef = getEngagementJobReference(engagement);

  const generatedAt = new Date().toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...PALETTE.borderGray);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(...PALETTE.slate600);
    doc.text(
      `${firmEntity.displayWithReg} · ${documentLabel} · ${jobRef} · Generated ${generatedAt}`,
      margin,
      pageHeight - 7.0
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7.0, {
      align: 'right',
    });
  }
}

function getSafeClientPart(engagement: AuditEngagement): string {
  return (
    (engagement.client_info.client_name || 'Engagement')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'Engagement'
  );
}

/**
 * Document 1: Audit Fee Computation PDF (Audit, Accounts & Finance)
 * Executive unnumbered working paper mirroring the standardized UI:
 * 1. Clean Letterhead & 2-Row Client Profile Strip
 * 2. PART A — Comparative Financial Figures & MIA RPG 7 Benchmark + Callout Bar
 * 3. Unified Side-by-Side 5-Fee Comparison Matrix (Parts B, C & D)
 * 4. Partner Final Fee Determination & Variance Rationale (#FF5722 Accent Box)
 * 5. Compact Stage-Gated Authorization & Amendment Audit Trail
 */
export function exportAuditFeeComputationPdf(engagement: AuditEngagement): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 13;
  const contentWidth = pageWidth - margin * 2;
  const isAudit = engagement.department === 'AUDIT';

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const liveExecutorRate =
    engagement.time_budget.charge_out_rate ||
    getExecutorRateForTier(engagement.time_budget.executor_tier);
  const rpg7FieldworkBudget = Math.round(rpg7.recommendedMinFee * 0.7);
  const rpg7Hours = calculateHourBudgetBreakdown(rpg7.recommendedMinFee, liveExecutorRate);

  const revVariance = calculateFinancialVariance(
    engagement.financials.cy_revenue,
    engagement.financials.py_revenue
  );
  const assetsVariance = calculateFinancialVariance(
    engagement.financials.cy_assets,
    engagement.financials.py_assets
  );
  const opexVariance = calculateFinancialVariance(
    engagement.financials.cy_expenses,
    engagement.financials.py_expenses
  );

  const selectedFeeCategories = getSelectedTargetFeeCategories(engagement);
  const feeTypesDisplay = getTargetFeeCategoriesLabel(
    selectedFeeCategories,
    engagement.client_info.other_fee_description
  );

  // =========================================================================
  // 1. CLEAN LETTERHEAD & CLIENT PROFILE STRIP
  // =========================================================================
  let y = drawFeeComputationLetterhead(doc, engagement, margin);

  // 2-Row Compact Client Metadata Box
  const metadataLabels = isAudit
    ? [
        "Company's Name",
        'Company Registration No.',
        'Industry Classification',
        'Year Started Handling Audit',
      ]
    : ["Company's Name", 'Industry Classification'];
  const metadataValues = isAudit
    ? [
        engagement.client_info.client_name || 'Untitled Engagement',
        engagement.client_info.registration_no || '—',
        engagement.client_info.industry || '—',
        engagement.client_info.audit_start_year || '—',
      ]
    : [
        engagement.client_info.client_name || 'Untitled Engagement',
        engagement.client_info.industry || '—',
      ];
  const metadataRow0 = metadataLabels.map((label, idx) => ({
    content: `${label}\n${metadataValues[idx]}`,
    ...(idx === 0 ? { styles: { fontStyle: 'bold' as const } } : {}),
  }));

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 2.0, right: 2.6, bottom: 2.0, left: 2.6 },
      textColor: PALETTE.charcoal,
      lineColor: PALETTE.borderGray,
      lineWidth: 0.25,
      overflow: 'linebreak',
      valign: 'top',
    },
    columnStyles: isAudit
      ? {
          0: { cellWidth: contentWidth * 0.34 },
          1: { cellWidth: contentWidth * 0.22 },
          2: { cellWidth: contentWidth * 0.25 },
          3: { cellWidth: contentWidth * 0.19 },
        }
      : {
          0: { cellWidth: contentWidth * 0.58 },
          1: { cellWidth: contentWidth * 0.42 },
        },
    body: [
      metadataRow0,
      [
        {
          content: `Fee Types to be Confirmed:   ${feeTypesDisplay}`,
          colSpan: metadataLabels.length,
          styles: {
            fillColor: PALETTE.creamLight,
            fontStyle: 'bold',
            fontSize: 7.3,
            cellPadding: { top: 1.9, right: 2.6, bottom: 1.9, left: 2.6 },
          },
        },
      ],
    ],
    didDrawCell: (data) => {
      // Repaint the Row-0 cells cleanly with a muted micro-label + bold value
      if (data.section === 'body' && data.row.index === 0) {
        const idx = data.column.index;
        if (idx >= metadataLabels.length) return;
        const { x, y: cy, width, height } = data.cell;
        doc.setFillColor(255, 255, 255);
        doc.rect(x + 0.2, cy + 0.2, width - 0.4, height - 0.4, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.0);
        doc.setTextColor(...PALETTE.slate600);
        doc.text(metadataLabels[idx].toUpperCase(), x + 2.4, cy + 3.4);

        doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...PALETTE.charcoal);
        const valLines = doc.splitTextToSize(metadataValues[idx], width - 4.8) as string[];
        doc.text(valLines.slice(0, 2), x + 2.4, cy + 7.1);
      }
    },
  });
  y = (doc as any).lastAutoTable.finalY + 5.2;

  // =========================================================================
  // 2. PART A — COMPARATIVE FINANCIAL FIGURES & MIA RPG 7 BENCHMARK
  // =========================================================================
  y = drawSectionHeading(
    doc,
    'PART A — COMPARATIVE FINANCIAL FIGURES & MIA RPG 7 BENCHMARK',
    margin,
    y
  );

  const getVarianceTextColor = (
    direction: 'INCREASE' | 'DECREASE' | 'NO_CHANGE'
  ): [number, number, number] => {
    if (direction === 'INCREASE') return PALETTE.increaseGreen;
    if (direction === 'DECREASE') return PALETTE.decreaseRed;
    return PALETTE.slate600;
  };

  const revRank = getRpg7BasisRank(rpg7, 'Gross Revenue');
  const assetsRank = getRpg7BasisRank(rpg7, 'Total Assets (Excl. Intangibles)');
  const opexRank = getRpg7BasisRank(rpg7, 'Total Expenses');

  const partARows = [
    {
      label: 'Total Revenue',
      cy: engagement.financials.cy_revenue,
      py: engagement.financials.py_revenue,
      variance: revVariance,
      fee: rpg7.revenue.recommendedFee,
      rank: revRank,
      isMinFloor: Boolean(rpg7.revenue.isMinFloorApplied),
    },
    {
      label: 'Total Assets (Excl. Intangibles)',
      cy: engagement.financials.cy_assets,
      py: engagement.financials.py_assets,
      variance: assetsVariance,
      fee: rpg7.assets.recommendedFee,
      rank: assetsRank,
      isMinFloor: Boolean(rpg7.assets.isMinFloorApplied),
    },
    {
      label: 'Total Expenses',
      cy: engagement.financials.cy_expenses,
      py: engagement.financials.py_expenses,
      variance: opexVariance,
      fee: rpg7.expenses.recommendedFee,
      rank: opexRank,
      isMinFloor: Boolean(rpg7.expenses.isMinFloorApplied),
    },
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: PALETTE.headerTint,
      textColor: PALETTE.charcoal,
      fontSize: 7.2,
      fontStyle: 'bold',
      lineColor: PALETTE.borderGray,
      lineWidth: 0.22,
      cellPadding: { top: 2.1, right: 2.4, bottom: 2.1, left: 2.8 },
    },
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 2.1, right: 2.4, bottom: 2.1, left: 2.8 },
      textColor: PALETTE.inkDark,
      lineColor: PALETTE.borderGray,
      lineWidth: 0.22,
      valign: 'top',
    },
    alternateRowStyles: {
      fillColor: PALETTE.creamLight,
    },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.31, fontStyle: 'bold', halign: 'left' },
      1: { cellWidth: contentWidth * 0.165, halign: 'right', fontStyle: 'bold' },
      2: { cellWidth: contentWidth * 0.165, halign: 'right' },
      3: { cellWidth: contentWidth * 0.13, halign: 'right', fontStyle: 'bold' },
      4: { cellWidth: contentWidth * 0.23, halign: 'right', fontStyle: 'bold' },
    },
    head: [
      [
        { content: 'Description', styles: { halign: 'left' } },
        { content: 'Current Year (RM)', styles: { halign: 'right' } },
        { content: 'Prior Year (RM)', styles: { halign: 'right' } },
        { content: 'Variance (%)', styles: { halign: 'right' } },
        { content: 'RPG 7 Basis Fee (RM)', styles: { halign: 'right' } },
      ],
    ],
    body: partARows.map((row) => [
      row.label,
      formatRM(row.cy),
      formatRM(row.py),
      {
        content: formatVariancePercentOnly(row.variance),
        styles: { textColor: getVarianceTextColor(row.variance.direction) },
      },
      `${formatRM(row.fee)}${row.rank || row.isMinFloor ? '\n ' : ''}`,
    ]),
    didDrawCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === 0) {
          doc.setFillColor(...PALETTE.charcoal);
          doc.rect(data.cell.x, data.cell.y, 1.4, data.cell.height, 'F');
        }
        doc.setDrawColor(...PALETTE.charcoal);
        doc.setLineWidth(0.35);
        doc.line(
          data.cell.x,
          data.cell.y + data.cell.height,
          data.cell.x + data.cell.width,
          data.cell.y + data.cell.height
        );
      }

      if (data.section === 'body' && data.column.index === 4) {
        const meta = partARows[data.row.index];
        if (!meta || (!meta.rank && !meta.isMinFloor)) return;

        let cursorRightX = data.cell.x + data.cell.width - 2.2;
        const pillH = 3.5;
        const pillY = data.cell.y + data.cell.height - 1.6 - pillH;

        // Draw TOP 1 / TOP 2 pill on far right
        if (meta.rank) {
          const rankText = `TOP ${meta.rank}`;
          const pillW = 11.2;
          const pillX = cursorRightX - pillW;
          if (meta.rank === 1) {
            doc.setFillColor(...PALETTE.coralTint);
            doc.setDrawColor(...PALETTE.coralOrange);
            doc.setTextColor(...PALETTE.coralOrange);
          } else {
            doc.setFillColor(...PALETTE.tealTint);
            doc.setDrawColor(...PALETTE.teal);
            doc.setTextColor(...PALETTE.charcoal);
          }
          doc.setLineWidth(0.24);
          doc.roundedRect(pillX, pillY, pillW, pillH, 0.7, 0.7, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(5.4);
          doc.text(rankText, pillX + pillW / 2, pillY + 2.45, { align: 'center' });
          cursorRightX = pillX - 1.2;
        }

        // Draw Amber Min RM 800 Floor pill to the left of TOP pill (or far right if unranked)
        if (meta.isMinFloor) {
          const floorText = 'Min RM 800 Floor';
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(5.2);
          const floorW = doc.getTextWidth(floorText) + 3.0;
          const floorX = cursorRightX - floorW;
          doc.setFillColor(...PALETTE.amberBg);
          doc.setDrawColor(...PALETTE.amberBorder);
          doc.setLineWidth(0.24);
          doc.roundedRect(floorX, pillY, floorW, pillH, 0.7, 0.7, 'FD');
          doc.setTextColor(...PALETTE.amberText);
          doc.text(floorText, floorX + floorW / 2, pillY + 2.45, { align: 'center' });
        }
      }
    },
  });

  y = (doc as any).lastAutoTable.finalY + 1.8;

  // Highlighted Benchmark Summary Callout Box (2-Column Grid with Vertical Divider)
  const calloutPadX = 4.6;
  const calloutPadY = 3.6;
  const leftColW = isAudit ? contentWidth * 0.55 : contentWidth;
  const dividerX = margin + leftColW;
  const leftMaxTextW = leftColW - calloutPadX * 2;

  const leftSubtitleRaw = `Avg of highest 2 bases: ${rpg7.topTwoShortLabels[0]} & ${rpg7.topTwoShortLabels[1]}`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const leftSubtitleLines = doc.splitTextToSize(leftSubtitleRaw, leftMaxTextW) as string[];
  const subtitleHeight = leftSubtitleLines.length * 3.3;
  const calloutH = calloutPadY + 3.6 + 1.2 + subtitleHeight + 2.2 + 5.0 + calloutPadY - 1.2;

  // Print-crisp tinted box: warm coral left half (#FFF5F2) + clean slate right half (#F8FAFC)
  doc.setFillColor(...PALETTE.coralTint);
  doc.rect(margin, y, leftColW, calloutH, 'F');
  if (isAudit) {
    doc.setFillColor(...PALETTE.headerTint);
    doc.rect(dividerX, y, contentWidth - leftColW, calloutH, 'F');
  }
  // Crisp #FF5722 left accent stripe
  doc.setFillColor(...PALETTE.coralOrange);
  doc.rect(margin, y, 1.8, calloutH, 'F');

  // Outer frame + vertical divider
  doc.setDrawColor(...PALETTE.borderGray);
  doc.setLineWidth(0.35);
  doc.rect(margin, y, contentWidth, calloutH);

  if (isAudit) {
    doc.setDrawColor(...PALETTE.teal);
    doc.setLineWidth(0.35);
    doc.line(dividerX, y, dividerX, y + calloutH);
  }

  const titleY = y + calloutPadY + 2.6;
  const subtitleStartY = titleY + 3.6;
  const figureY = subtitleStartY + subtitleHeight + 3.4;

  // Left Column (Left-Aligned): MIA RPG 7 Recommended Min Fee
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text('MIA RPG 7 RECOMMENDED MIN FEE', margin + calloutPadX, titleY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...PALETTE.slate600);
  leftSubtitleLines.forEach((line, idx) => {
    doc.text(line, margin + calloutPadX, subtitleStartY + idx * 3.3);
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.0);
  doc.setTextColor(...PALETTE.coralOrange);
  const minFeeStr = formatRM(rpg7.recommendedMinFee);
  doc.text(minFeeStr, margin + calloutPadX, figureY);

  if (rpg7.isMinFloorApplied) {
    const feeW = doc.getTextWidth(minFeeStr);
    const pillX = margin + calloutPadX + feeW + 2.6;
    const pillY = figureY - 3.6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    const pillText = 'Min RM 800 Floor';
    const pillW = doc.getTextWidth(pillText) + 3.4;
    if (pillX + pillW <= dividerX - 2.0) {
      doc.setFillColor(...PALETTE.amberBg);
      doc.setDrawColor(...PALETTE.amberBorder);
      doc.setLineWidth(0.24);
      doc.roundedRect(pillX, pillY, pillW, 4.0, 0.7, 0.7, 'FD');
      doc.setTextColor(...PALETTE.amberText);
      doc.text(pillText, pillX + pillW / 2, pillY + 2.8, { align: 'center' });
    }
  }

  // Right Column (Right-Aligned, Audit engagements only): 70% Allowable Fieldwork Budget
  if (isAudit) {
    const rightEdgeX = pageWidth - margin - calloutPadX;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...PALETTE.charcoal);
    doc.text('70% ALLOWABLE FIELDWORK BUDGET', rightEdgeX, titleY, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PALETTE.slate600);
    doc.text(`Calculated @ RM ${liveExecutorRate}/hr`, rightEdgeX, subtitleStartY, {
      align: 'right',
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.0);
    doc.setTextColor(...PALETTE.inkDark);
    doc.text(
      `${formatRM(rpg7FieldworkBudget)} (${rpg7Hours.totalAllowableHours.toFixed(1)} hrs)`,
      rightEdgeX,
      figureY,
      { align: 'right' }
    );
  }

  y += calloutH + 5.5;

  // =========================================================================
  // 3. UNIFIED 5-FEE COMPARISON MATRIX (PARTS B, C & D SIDE-BY-SIDE)
  // =========================================================================
  const matrixMinHeight = 52;
  if (y + matrixMinHeight > pageHeight - 16) {
    doc.addPage();
    y = 16;
  }

  y = drawSectionHeading(
    doc,
    'PARTS B, C & D — UNIFIED FEE COMPARISON MATRIX',
    margin,
    y
  );

  const isNewCo = Boolean(engagement.prior_fees.newly_incorporated);
  const quotationIssued = Boolean(engagement.quotation.quotation_issued);
  const tuDoneByDept = isAccountsDoneByTu(engagement.tu_confirmed_fees);
  const matrixRows = getSideBySideFeeMatrixRows(engagement);

  const statusStripText = `Newly Incorporated: ${isNewCo ? 'Yes' : 'No'}   ·   Quotation Issued: ${
    quotationIssued ? 'Yes' : 'No'
  }   ·   Accounts done by TU dept?: ${tuDoneByDept ? 'Yes' : 'No'}`;

  const matrixHeaders = [
    { content: 'Fee Type', styles: { halign: 'left' as const } },
    { content: 'Last Year (Part B)', styles: { halign: 'right' as const } },
    { content: 'Quotation (Part C)', styles: { halign: 'right' as const } },
    { content: 'TU Confirmed (Part D)', styles: { halign: 'right' as const } },
  ];

  const matrixBody = matrixRows.map((row) => {
    const partBCell = {
      content: row.lastYearDisplay,
      styles: row.lastYearIsExternalTax
        ? { fontStyle: 'italic' as const, textColor: PALETTE.slate600 }
        : row.lastYearIsEmpty
        ? { textColor: PALETTE.slate600 }
        : { fontStyle: 'bold' as const, textColor: PALETTE.inkDark },
    };
    const partCCell = {
      content: row.quotationDisplay,
      styles: row.quotationIsEmpty
        ? { textColor: PALETTE.slate600 }
        : { fontStyle: 'bold' as const, textColor: PALETTE.inkDark },
    };
    const partDCell = {
      content: row.tuConfirmedDisplay,
      styles: row.tuConfirmedIsEmpty
        ? { textColor: PALETTE.slate600 }
        : { fontStyle: 'bold' as const, textColor: PALETTE.inkDark },
    };

    return [row.label, partBCell, partCCell, partDCell];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: PALETTE.headerTint,
      textColor: PALETTE.charcoal,
      fontSize: 7.2,
      fontStyle: 'bold',
      lineColor: PALETTE.borderGray,
      lineWidth: 0.22,
      cellPadding: { top: 2.0, right: 2.4, bottom: 2.0, left: 2.8 },
    },
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 1.9, right: 2.4, bottom: 1.9, left: 2.8 },
      textColor: PALETTE.inkDark,
      lineColor: PALETTE.borderGray,
      lineWidth: 0.22,
    },
    alternateRowStyles: {
      fillColor: PALETTE.creamLight,
    },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.31, fontStyle: 'bold', halign: 'left' },
      1: { cellWidth: contentWidth * 0.23, halign: 'right' },
      2: { cellWidth: contentWidth * 0.23, halign: 'right' },
      3: { cellWidth: contentWidth * 0.23, halign: 'right' },
    },
    head: [
      [
        {
          content: statusStripText,
          colSpan: 4,
          styles: {
            fillColor: PALETTE.creamLight,
            textColor: PALETTE.charcoal,
            fontStyle: 'bold',
            fontSize: 7.0,
            halign: 'left',
            cellPadding: { top: 1.8, right: 2.4, bottom: 1.8, left: 2.8 },
          },
        },
      ],
      matrixHeaders,
    ],
    body: matrixBody,
    didDrawCell: (data) => {
      if (data.section === 'head' && data.row.index === 1) {
        if (data.column.index === 0) {
          doc.setFillColor(...PALETTE.charcoal);
          doc.rect(data.cell.x, data.cell.y, 1.4, data.cell.height, 'F');
        }
        doc.setDrawColor(...PALETTE.charcoal);
        doc.setLineWidth(0.35);
        doc.line(
          data.cell.x,
          data.cell.y + data.cell.height,
          data.cell.x + data.cell.width,
          data.cell.y + data.cell.height
        );
      }
    },
  });

  y = (doc as any).lastAutoTable.finalY + 5.5;

  // =========================================================================
  // 4. PARTNER FINAL FEE DETERMINATION & VARIANCE RATIONALE (#FF5722 ACCENT BOX)
  // =========================================================================
  const partnerSummary = getPartnerFeeDeterminationSummary(engagement, rpg7);
  const savedRationale = engagement.approvals.fee_variance_reason?.trim() || '';
  const rationaleDisplay = savedRationale || 'No variance rationale recorded.';

  doc.setFont('helvetica', savedRationale ? 'normal' : 'italic');
  doc.setFontSize(7.3);
  const rationaleLines = doc.splitTextToSize(rationaleDisplay, contentWidth - 7) as string[];
  const rationaleBoxHeight = Math.max(10.5, rationaleLines.length * 3.6 + 6.8);
  const estimatedPartnerBoxHeight =
    12 + (partnerSummary.rows.length + 2) * 6.8 + rationaleBoxHeight;

  if (y + estimatedPartnerBoxHeight > pageHeight - 16) {
    doc.addPage();
    y = 16;
  }

  const partnerBoxStartY = y;

  // Soft coral accent header strip inside the #FF5722 box (#FFF5F2)
  const headerStripH = 7.6;
  doc.setFillColor(...PALETTE.coralTint);
  doc.rect(margin, partnerBoxStartY, contentWidth, headerStripH, 'F');
  // Left coral accent bar
  doc.setFillColor(...PALETTE.coralOrange);
  doc.rect(margin, partnerBoxStartY, 2.4, headerStripH, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(...PALETTE.charcoal);
  doc.text(
    'PARTNER FINAL FEE DETERMINATION & VARIANCE RATIONALE',
    margin + 4.4,
    partnerBoxStartY + 5.0
  );

  // Right-aligned semantic lock/status pill inside header strip
  const lockPillText = partnerSummary.breakdown.isApproved
    ? 'FINALIZED & LOCKED'
    : 'AWAITING APPROVAL';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.0);
  const lockPillW = doc.getTextWidth(lockPillText) + 4.4;
  const lockPillX = pageWidth - margin - lockPillW - 2.4;
  const lockPillY = partnerBoxStartY + 1.8;
  if (partnerSummary.breakdown.isApproved) {
    doc.setFillColor(...PALETTE.emeraldBg);
    doc.setDrawColor(...PALETTE.emeraldBorder);
    doc.setTextColor(...PALETTE.increaseGreen);
  } else {
    doc.setFillColor(...PALETTE.amberBg);
    doc.setDrawColor(...PALETTE.amberBorder);
    doc.setTextColor(...PALETTE.amberText);
  }
  doc.setLineWidth(0.28);
  doc.roundedRect(lockPillX, lockPillY, lockPillW, 4.0, 0.7, 0.7, 'FD');
  doc.text(lockPillText, lockPillX + lockPillW / 2, lockPillY + 2.8, { align: 'center' });

  const comparisonTextColor =
    partnerSummary.rpg7ComparisonTone === 'ABOVE'
      ? PALETTE.increaseGreen
      : partnerSummary.rpg7ComparisonTone === 'BELOW'
      ? PALETTE.decreaseRed
      : partnerSummary.rpg7ComparisonTone === 'EQUAL'
      ? PALETTE.increaseGreen
      : PALETTE.slate600;

  autoTable(doc, {
    startY: partnerBoxStartY + headerStripH,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: PALETTE.headerTint,
      textColor: PALETTE.charcoal,
      fontSize: 7.2,
      fontStyle: 'bold',
      lineColor: PALETTE.borderGray,
      lineWidth: 0.22,
      cellPadding: { top: 2.0, right: 2.6, bottom: 2.0, left: 2.8 },
    },
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 2.0, right: 2.6, bottom: 2.0, left: 2.8 },
      textColor: PALETTE.inkDark,
      lineColor: PALETTE.borderGray,
      lineWidth: 0.22,
    },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.37, fontStyle: 'bold', halign: 'left' },
      1: { cellWidth: contentWidth * 0.29, halign: 'center' },
      2: { cellWidth: contentWidth * 0.34, halign: 'right', fontStyle: 'bold' },
    },
    head: [
      [
        { content: 'Fee Type', styles: { halign: 'left' } },
        { content: 'Selection Basis', styles: { halign: 'center' } },
        { content: 'Confirmed Fee / Range', styles: { halign: 'right' } },
      ],
    ],
    body: [
      ...partnerSummary.rows.map((r) => [
        r.feeTypeLabel,
        {
          content: r.selectionBasis,
          styles: {
            textColor: r.isDeferred
              ? PALETTE.amberText
              : r.isMuted
              ? PALETTE.slate600
              : PALETTE.charcoal,
          },
        },
        {
          content: r.confirmedDisplay,
          styles: r.isDeferred
            ? { textColor: PALETTE.amberText, fontStyle: 'bold' as const }
            : r.isMuted
            ? { textColor: PALETTE.slate600, fontStyle: 'normal' as const }
            : { textColor: PALETTE.inkDark, fontStyle: 'bold' as const },
        },
      ]),
      [
        {
          content: 'Total Confirmed Fee',
          styles: {
            fillColor: PALETTE.coralTint,
            fontStyle: 'bold',
            fontSize: 7.8,
            textColor: PALETTE.charcoal,
          },
        },
        {
          content: partnerSummary.rpg7ComparisonLabel,
          styles: {
            fillColor: PALETTE.coralTint,
            fontStyle: 'bold',
            fontSize: 7.0,
            textColor: comparisonTextColor,
            halign: 'center',
          },
        },
        {
          content: partnerSummary.totalFeeDisplay,
          styles: {
            fillColor: PALETTE.coralTint,
            fontStyle: 'bold',
            fontSize: 8.6,
            textColor: PALETTE.coralOrange,
            halign: 'right',
          },
        },
      ],
    ],
    didDrawCell: (data) => {
      if (data.section === 'head') {
        if (data.column.index === 0) {
          doc.setFillColor(...PALETTE.coralOrange);
          doc.rect(data.cell.x, data.cell.y, 1.4, data.cell.height, 'F');
        }
        doc.setDrawColor(...PALETTE.coralOrange);
        doc.setLineWidth(0.32);
        doc.line(
          data.cell.x,
          data.cell.y + data.cell.height,
          data.cell.x + data.cell.width,
          data.cell.y + data.cell.height
        );
      }
    },
  });

  const partnerTableEndY = (doc as any).lastAutoTable.finalY;

  // Justification Box directly beneath the table inside the #FF5722 accent box
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...PALETTE.borderGray);
  doc.setLineWidth(0.22);
  doc.rect(margin, partnerTableEndY, contentWidth, rationaleBoxHeight, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...PALETTE.slate600);
  doc.text(
    'PARTNER FEE JUSTIFICATION / VARIANCE RATIONALE',
    margin + 2.8,
    partnerTableEndY + 3.9
  );

  doc.setFont('helvetica', savedRationale ? 'normal' : 'italic');
  doc.setFontSize(7.3);
  doc.setTextColor(...(savedRationale ? PALETTE.charcoal : PALETTE.slate400));
  rationaleLines.forEach((line, idx) => {
    doc.text(line, margin + 2.8, partnerTableEndY + 7.7 + idx * 3.6);
  });

  const partnerBoxEndY = partnerTableEndY + rationaleBoxHeight;

  // Outer #FF5722 emphasis border around the entire Partner Determination Box
  doc.setDrawColor(...PALETTE.coralOrange);
  doc.setLineWidth(0.55);
  doc.rect(margin, partnerBoxStartY, contentWidth, partnerBoxEndY - partnerBoxStartY);

  y = partnerBoxEndY + 5.5;

  // =========================================================================
  // 5. COMPACT STAGE-GATED AUTHORIZATION & AMENDMENT AUDIT TRAIL
  // =========================================================================
  drawCompactAuthorizationAndAmendments(doc, engagement, margin, y);

  drawPdfPageFooters(
    doc,
    engagement,
    isAudit ? 'Audit Fee Computation' : 'Fee Computation',
    margin
  );

  const safeClient = getSafeClientPart(engagement);
  const safeRef = getSafeReferenceFilenamePart(engagement);
  const filename = isAudit
    ? `${safeRef}_${safeClient}_Audit_Fee_Computation.pdf`
    : `${safeRef}_${safeClient}_Fee_Computation.pdf`;
  doc.save(filename);
  return filename;
}

/**
 * Document 2: Time Costs Sheet PDF (AUDIT DEPARTMENT ONLY)
 * Includes Audit Job Milestone Schedule, Time Cost Breakdown by Personnel Tier,
 * Time Cost Breakdown by Audit Area / Section + 10% Reserve, and Stage-Gated Signature Block.
 */
export function exportTimeCostsSheetPdf(
  engagement: AuditEngagement,
  timeEntries: TimeCostEntry[] = []
): string {
  if (engagement.department !== 'AUDIT') {
    return exportAuditFeeComputationPdf(engagement);
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const { picLabel, firstRevLabel, secondRevLabel } = getEngagementTeamLabels(engagement);
  const engEntries = timeEntries.filter((e) => e.engagement_id === engagement.engagement_id);

  const totalPlannedHours =
    Math.round(
      engagement.time_budget.sections.reduce((sum, s) => sum + s.planned_hours, 0) * 10
    ) / 10;
  const totalPlannedCost = Math.round(
    engagement.time_budget.sections.reduce(
      (sum, s) => sum + s.planned_hours * getChargeRateForCapacity(s.assigned_role),
      0
    )
  );
  const totalActualHours =
    Math.round(engEntries.reduce((sum, e) => sum + e.hours, 0) * 10) / 10;
  const totalActualCost = Math.round(engEntries.reduce((sum, e) => sum + e.cost_rm, 0));

  let y = drawTimeCostsLetterhead(
    doc,
    engagement,
    'TIME COSTS SHEET',
    'Audit Execution & Time Cost Record',
    margin
  );

  const activePoolHours = calculateHourBudgetBreakdown(
    computeActiveFeePoolBreakdown(engagement).activeFeePool,
    engagement.time_budget.charge_out_rate
  );

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 1.8,
      textColor: PALETTE.charcoal,
      lineColor: PALETTE.borderGray,
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: PALETTE.cream, cellWidth: 34 },
      1: { cellWidth: 57 },
      2: { fontStyle: 'bold', fillColor: PALETTE.cream, cellWidth: 36 },
      3: { cellWidth: 55 },
    },
    body: [
      [
        'Client Company',
        engagement.client_info.client_name || 'Untitled Engagement',
        'Financial Year End',
        formatDateDisplay(engagement.client_info.fye_date),
      ],
      [
        'Job PIC(s)',
        picLabel,
        '1st / 2nd Reviewers',
        `${firstRevLabel} / ${secondRevLabel}`,
      ],
      [
        'Allowable Hours (C)',
        `${activePoolHours.totalAllowableHours.toFixed(1)} hrs (100%)`,
        '90% Cap / 10% Reserve',
        `${activePoolHours.plannableSectionCapHours.toFixed(
          1
        )}h cap / ${activePoolHours.clearReviewReserveHours.toFixed(1)}h reserve`,
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  if (engagement.schedule.milestone_items.length > 0) {
    y = drawSectionHeading(
      doc,
      'AUDIT JOB MILESTONE SCHEDULE (SEQUENTIAL WORKING DAYS)',
      margin,
      y
    );
    const workingDays = calculateWorkingDaysBetween(
      engagement.schedule.commencement_date,
      engagement.schedule.target_completion_date
    );
    const mileRows = engagement.schedule.milestone_items.map((m) => [
      m.label,
      formatDateDisplay(m.expected_date),
      m.first_extension_date
        ? `${formatDateDisplay(m.first_extension_date)} (${m.first_extension_reason || 'Ext 1'})`
        : '—',
      m.second_extension_date
        ? `${formatDateDisplay(m.second_extension_date)} (${m.second_extension_reason || 'Ext 2'})`
        : '—',
      formatDateDisplay(m.actual_date),
    ]);

    const fieldworkRange =
      engagement.schedule.commencement_date || engagement.schedule.target_completion_date
        ? `${formatDateDisplay(engagement.schedule.commencement_date)} to ${formatDateDisplay(
            engagement.schedule.target_completion_date
          )}`
        : '—';

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: PALETTE.charcoal, textColor: [255, 255, 255], fontSize: 7.5 },
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        textColor: PALETTE.charcoal,
        lineColor: PALETTE.borderGray,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: 42, fontStyle: 'bold' },
        1: { cellWidth: 44 },
        2: { cellWidth: 36 },
        3: { cellWidth: 36 },
        4: { cellWidth: 24 },
      },
      head: [['Milestone Stage', 'Expected Date', '1st Ext (Mgr)', '2nd Ext (Partner)', 'Actual Date']],
      body: [
        [`Fieldwork (${workingDays} work days)`, fieldworkRange, '—', '—', '—'],
        ...mileRows,
      ],
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  y = drawSectionHeading(doc, 'TIME COST BREAKDOWN BY PERSONNEL TIER', margin, y);
  const capacities: ActingCapacity[] = [
    'EXECUTOR_L1',
    'EXECUTOR_L2',
    'EXECUTOR_L3',
    'REVIEWER',
    'PARTNER',
  ];

  const tierRows = capacities.map((cap) => {
    const meta = ACTING_CAPACITY_RATES[cap];
    const pHours = engagement.time_budget.sections
      .filter((s) => s.assigned_role === cap)
      .reduce((acc, s) => acc + s.planned_hours, 0);
    const pCost = Math.round(pHours * meta.rate);

    const aHours = engEntries
      .filter((e) => e.acting_capacity === cap)
      .reduce((acc, e) => acc + e.hours, 0);
    const aCost = Math.round(
      engEntries
        .filter((e) => e.acting_capacity === cap)
        .reduce((acc, e) => acc + e.cost_rm, 0)
    );
    const variance = Math.round((pHours - aHours) * 10) / 10;

    return [
      meta.shortLabel,
      `RM ${meta.rate}/hr`,
      pHours.toFixed(1),
      formatRM(pCost),
      aHours.toFixed(1),
      formatRM(aCost),
      `${variance >= 0 ? '+' : ''}${variance.toFixed(1)}h`,
    ];
  });

  const totalVarianceHours = Math.round((totalPlannedHours - totalActualHours) * 10) / 10;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: PALETTE.charcoal,
      textColor: [255, 255, 255],
      fontSize: 7.5,
      cellPadding: { top: 1.8, right: 2.2, bottom: 1.8, left: 2.2 },
    },
    footStyles: {
      fillColor: PALETTE.cream,
      textColor: PALETTE.charcoal,
      fontStyle: 'bold',
      fontSize: 7.5,
      cellPadding: { top: 1.8, right: 2.2, bottom: 1.8, left: 2.2 },
    },
    styles: {
      fontSize: 7.5,
      cellPadding: { top: 1.8, right: 2.2, bottom: 1.8, left: 2.2 },
      textColor: PALETTE.charcoal,
      lineColor: PALETTE.borderGray,
    },
    columnStyles: {
      0: { halign: 'left' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' || data.section === 'foot') {
        data.cell.styles.halign = data.column.index === 0 ? 'left' : 'right';
      }
    },
    head: [['Personnel Tier', 'Rate', 'Planned Hrs', 'Planned RM', 'Actual Hrs', 'Actual RM', 'Var. Hrs']],
    body: tierRows,
    foot: [
      [
        { content: 'TOTAL ALL PERSONNEL TIERS', styles: { halign: 'left' } },
        { content: '', styles: { halign: 'right' } },
        { content: totalPlannedHours.toFixed(1), styles: { halign: 'right' } },
        { content: formatRM(totalPlannedCost), styles: { halign: 'right' } },
        { content: totalActualHours.toFixed(1), styles: { halign: 'right' } },
        { content: formatRM(totalActualCost), styles: { halign: 'right' } },
        { content: `${totalVarianceHours.toFixed(1)}h`, styles: { halign: 'right' } },
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  if (y > pageHeight - 60) {
    doc.addPage();
    y = 16;
  }
  y = drawSectionHeading(doc, 'TIME COST BREAKDOWN BY AUDIT AREA / SECTION', margin, y);

  const sectionBody = engagement.time_budget.sections.map((sec) => {
    const rate = getChargeRateForCapacity(sec.assigned_role);
    const pCost = Math.round(sec.planned_hours * rate);
    const secEntries = engEntries.filter((e) => e.section_code === sec.section_code);
    const aHours = secEntries.reduce((acc, e) => acc + e.hours, 0);
    const aCost = Math.round(secEntries.reduce((acc, e) => acc + e.cost_rm, 0));
    return [
      sec.section_code,
      sec.section_name,
      getCapacityShortLabel(sec.assigned_role),
      sec.planned_hours.toFixed(1),
      formatRM(pCost),
      aHours.toFixed(1),
      formatRM(aCost),
    ];
  });

  const reserveHours = engagement.time_budget.clear_review_reserve_hours;
  const reserveCost = Math.round(reserveHours * engagement.time_budget.charge_out_rate);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 18 },
    theme: 'striped',
    headStyles: {
      fillColor: PALETTE.charcoal,
      textColor: [255, 255, 255],
      fontSize: 7.5,
      cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
    },
    footStyles: {
      fillColor: PALETTE.cream,
      textColor: PALETTE.charcoal,
      fontStyle: 'bold',
      fontSize: 7.2,
      cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
    },
    styles: {
      fontSize: 7,
      cellPadding: { top: 1.5, right: 2, bottom: 1.5, left: 2 },
      textColor: PALETTE.charcoal,
      lineColor: PALETTE.borderGray,
    },
    columnStyles: {
      0: { cellWidth: 14, fontStyle: 'bold', halign: 'left' },
      1: { cellWidth: 66, halign: 'left' },
      2: { cellWidth: 26, halign: 'left' },
      3: { cellWidth: 17, halign: 'right' },
      4: { cellWidth: 21, halign: 'right' },
      5: { cellWidth: 17, halign: 'right' },
      6: { cellWidth: 21, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'head' || data.section === 'foot') {
        data.cell.styles.halign = data.column.index >= 3 ? 'right' : 'left';
      }
    },
    head: [['Code', 'Audit Area / Section', 'Tier', 'Plan Hrs', 'Plan RM', 'Act Hrs', 'Act RM']],
    body: sectionBody,
    foot: [
      [
        { content: '', styles: { halign: 'left' } },
        { content: 'TOTAL AUDIT AREAS (90% PLANNABLE CAP)', styles: { halign: 'left' } },
        {
          content: `Cap ${engagement.time_budget.allowed_hours_cap.toFixed(1)}h`,
          styles: { halign: 'left' },
        },
        { content: totalPlannedHours.toFixed(1), styles: { halign: 'right' } },
        { content: formatRM(totalPlannedCost), styles: { halign: 'right' } },
        { content: totalActualHours.toFixed(1), styles: { halign: 'right' } },
        { content: formatRM(totalActualCost), styles: { halign: 'right' } },
      ],
      [
        { content: 'RES', styles: { halign: 'left' } },
        { content: '10% CLEAR REVIEW RESERVE (BUFFER)', styles: { halign: 'left' } },
        {
          content: `@ RM ${engagement.time_budget.charge_out_rate}/hr`,
          styles: { halign: 'left' },
        },
        { content: reserveHours.toFixed(1), styles: { halign: 'right' } },
        { content: formatRM(reserveCost), styles: { halign: 'right' } },
        { content: '—', styles: { halign: 'right' } },
        { content: '—', styles: { halign: 'right' } },
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 7;

  drawStageGatedSignatureBlock(doc, engagement, margin, y);
  drawPdfPageFooters(doc, engagement, 'Time Costs Sheet', margin);

  const safeClient = getSafeClientPart(engagement);
  const safeRef = getSafeReferenceFilenamePart(engagement);
  const filename = `${safeRef}_${safeClient}_Time_Costs_Sheet.pdf`;
  doc.save(filename);
  return filename;
}

export function exportEngagementBudgetPdf(
  engagement: AuditEngagement,
  timeEntries: TimeCostEntry[] = [],
  mode: PdfDocumentMode = 'FEE_COMPUTATION'
): string {
  if (mode === 'TIME_COSTS_SHEET' && engagement.department === 'AUDIT') {
    return exportTimeCostsSheetPdf(engagement, timeEntries);
  }
  return exportAuditFeeComputationPdf(engagement);
}
