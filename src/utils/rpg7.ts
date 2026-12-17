import type {
  ActingCapacity,
  AuditEngagement,
  Department,
  EngagementStatus,
  ExecutorTier,
  MilestoneStep,
  OptionalFeeStatus,
  PartnerFeeSourceTag,
  Rpg7ScaleResult,
  Rpg7Summary,
  Rpg7TierBreakdown,
  TargetFeeCategory,
} from '../types/audit';

export const HOURS_PER_WORKING_DAY = 7.5;

export const ACTING_CAPACITY_RATES: Record<
  ActingCapacity,
  { rate: number; label: string; shortLabel: string }
> = {
  EXECUTOR_L1: {
    rate: 50,
    label: 'Executor Level 1 (RM 50 / hr)',
    shortLabel: 'Executor L1',
  },
  EXECUTOR_L2: {
    rate: 65,
    label: 'Executor Level 2 (RM 65 / hr)',
    shortLabel: 'Executor L2',
  },
  EXECUTOR_L3: {
    rate: 80,
    label: 'Executor Level 3 (RM 80 / hr)',
    shortLabel: 'Executor L3',
  },
  REVIEWER: {
    rate: 90,
    label: 'Reviewer (RM 90 / hr)',
    shortLabel: 'Reviewer',
  },
  PARTNER: {
    rate: 100,
    label: 'Partner (RM 100 / hr)',
    shortLabel: 'Partner',
  },
};

export const EXECUTOR_TIER_RATES: Record<ExecutorTier, { rate: number; label: string }> = {
  L1: { rate: 50, label: 'Executor Level 1 (RM 50/hr)' },
  L2: { rate: 65, label: 'Executor Level 2 (RM 65/hr)' },
  L3: { rate: 80, label: 'Executor Level 3 (RM 80/hr)' },
};

export function getExecutorRateForTier(tier: ExecutorTier | undefined | null): number {
  if (tier === 'L2') return 65;
  if (tier === 'L3') return 80;
  return 50;
}

export function getExecutorCapacityForTier(tier: ExecutorTier | undefined | null): ActingCapacity {
  if (tier === 'L2') return 'EXECUTOR_L2';
  if (tier === 'L3') return 'EXECUTOR_L3';
  return 'EXECUTOR_L1';
}

export function getChargeRateForCapacity(capacity: ActingCapacity | string | null | undefined): number {
  switch (capacity) {
    case 'EXECUTOR_L1':
      return 50;
    case 'EXECUTOR_L2':
      return 65;
    case 'EXECUTOR_L3':
      return 80;
    case 'REVIEWER':
      return 90;
    case 'PARTNER':
      return 100;
    default:
      return 50;
  }
}

export function getCapacityShortLabel(capacity: ActingCapacity | string | null | undefined): string {
  switch (capacity) {
    case 'EXECUTOR_L1':
      return 'Executor L1';
    case 'EXECUTOR_L2':
      return 'Executor L2';
    case 'EXECUTOR_L3':
      return 'Executor L3';
    case 'REVIEWER':
      return 'Reviewer';
    case 'PARTNER':
      return 'Partner';
    default:
      return 'Executor L1';
  }
}

export interface ActiveFeePoolBreakdown {
  activeFeePool: number;
  effectiveAuditFee: number;
  effectiveCompilationFee: number;
  effectiveServiceFee: number;
  serviceType: 'Audit' | 'Compilation';
  serviceSourceLabel: string;
  effectiveTaxFee: number;
  taxSourceLabel: string;
  rpg7MinFee: number;
  breakdownText: string;
  detailTooltip: string;
}

/**
 * Determine Active Fee Pool and component breakdown:
 * Active Fee Pool = Effective Service Fee (Audit OR Compilation) + Effective Tax Fee
 */
export function computeActiveFeePoolBreakdown(eng: {
  department?: Department;
  client_info?: Partial<AuditEngagement['client_info']>;
  financials?: Partial<AuditEngagement['financials']>;
  prior_fees: AuditEngagement['prior_fees'];
  quotation: AuditEngagement['quotation'];
  approvals?: Partial<AuditEngagement['approvals']>;
}): ActiveFeePoolBreakdown {
  const dept: Department = eng.department || 'AUDIT';
  const cyRevenue = Math.max(0, Number(eng.financials?.cy_revenue) || 0);
  const cyAssets = Math.max(0, Number(eng.financials?.cy_assets) || 0);
  const cyExpenses = Math.max(0, Number(eng.financials?.cy_expenses) || 0);
  const pyAuditRaw = eng.prior_fees.newly_incorporated
    ? 0
    : Math.max(0, Number(eng.prior_fees.py_audit_fee) || 0);

  const rpg7 = calculateRpg7Summary(cyRevenue, cyAssets, cyExpenses, pyAuditRaw);
  const rpg7MinFee = rpg7.recommendedMinFee;

  const isQuoteIssued = Boolean(eng.quotation.quotation_issued);
  const auditIsFixedQuote = isQuoteIssued && !isQuotationRowRange(eng.quotation, 'audit');
  const compilationIsFixedQuote =
    isQuoteIssued && !isQuotationRowRange(eng.quotation, 'compilation');
  const taxIsFixedQuote = isQuoteIssued && !isQuotationRowRange(eng.quotation, 'tax');

  // A. Effective Audit Fee
  const quotedAudit = Math.max(0, Number(eng.quotation.fixed_audit_fee) || 0);
  const isAuditSelected =
    (Array.isArray(eng.client_info?.target_fee_categories) &&
      eng.client_info.target_fee_categories.includes('AUDIT_FEE')) ||
    eng.client_info?.target_fee_category === 'AUDIT_FEE';
  const isAuditApplicable =
    dept === 'AUDIT' || isAuditSelected || pyAuditRaw > 0 || quotedAudit > 0;

  let effectiveAuditFee = 0;
  let auditSourceLabel = 'N/A';
  if (auditIsFixedQuote && quotedAudit > 0) {
    effectiveAuditFee = quotedAudit;
    auditSourceLabel = `Quoted Audit Fee (${formatRM(quotedAudit)})`;
  } else if (pyAuditRaw > 0) {
    effectiveAuditFee = Math.min(pyAuditRaw, rpg7MinFee);
    auditSourceLabel = `min(Last Year ${formatRM(pyAuditRaw)}, RPG 7 Min ${formatRM(rpg7MinFee)})`;
  } else if (isAuditApplicable) {
    effectiveAuditFee = rpg7MinFee;
    auditSourceLabel = `MIA RPG 7 Min (${formatRM(rpg7MinFee)})`;
  }

  // B. Effective Compilation Fee
  const quotedCompilation = Math.max(
    0,
    Number(eng.quotation.fixed_compilation_fee) || 0
  );
  const pyCompilation =
    eng.prior_fees.newly_incorporated
      ? 0
      : Math.max(0, Number(eng.prior_fees.py_compilation_fee) || 0);

  let effectiveCompilationFee = 0;
  let compilationSourceLabel = 'N/A';
  if (compilationIsFixedQuote && quotedCompilation > 0) {
    effectiveCompilationFee = quotedCompilation;
    compilationSourceLabel = `Quoted Compilation Fee (Unaudit) (${formatRM(quotedCompilation)})`;
  } else {
    effectiveCompilationFee = pyCompilation;
    compilationSourceLabel = eng.prior_fees.newly_incorporated
      ? 'Newly Incorporated (RM 0)'
      : `Last Year Compilation (Unaudit) (${formatRM(pyCompilation)})`;
  }

  // C. Effective Service Fee (Audit OR Compilation — Never Both)
  let serviceType: 'Audit' | 'Compilation' = dept === 'AUDIT' ? 'Audit' : 'Compilation';
  let effectiveServiceFee = 0;
  let serviceSourceLabel = '';

  if (dept === 'AUDIT') {
    if (effectiveAuditFee > 0 || effectiveCompilationFee === 0) {
      serviceType = 'Audit';
      effectiveServiceFee = effectiveAuditFee;
      serviceSourceLabel = auditSourceLabel;
    } else {
      serviceType = 'Compilation';
      effectiveServiceFee = effectiveCompilationFee;
      serviceSourceLabel = compilationSourceLabel;
    }
  } else {
    if (effectiveCompilationFee > 0 || effectiveAuditFee === 0) {
      serviceType = 'Compilation';
      effectiveServiceFee = effectiveCompilationFee;
      serviceSourceLabel = compilationSourceLabel;
    } else {
      serviceType = 'Audit';
      effectiveServiceFee = effectiveAuditFee;
      serviceSourceLabel = auditSourceLabel;
    }
  }

  // D. Effective Tax Fee
  const quotedTax = Math.max(0, Number(eng.quotation.fixed_tax_fee) || 0);
  const pyTax =
    eng.prior_fees.newly_incorporated || eng.prior_fees.tax_agent_external
      ? 0
      : Math.max(0, Number(eng.prior_fees.py_tax_fee) || 0);

  let effectiveTaxFee = 0;
  let taxSourceLabel = '';
  if (taxIsFixedQuote && quotedTax > 0) {
    effectiveTaxFee = quotedTax;
    taxSourceLabel = `Quoted Tax Fee (${formatRM(quotedTax)})`;
  } else {
    effectiveTaxFee = pyTax;
    taxSourceLabel = eng.prior_fees.newly_incorporated
      ? 'Newly Incorporated (RM 0)'
      : eng.prior_fees.tax_agent_external
      ? 'External Tax Agent (RM 0)'
      : `Last Year Tax (${formatRM(pyTax)})`;
  }

  const activeFeePool = effectiveServiceFee + effectiveTaxFee;
  const breakdownText = `${serviceType} ${formatRM(effectiveServiceFee)} + Tax ${formatRM(
    effectiveTaxFee
  )} = ${formatRM(activeFeePool)}`;
  const detailTooltip = `${serviceType}: ${serviceSourceLabel} | Tax: ${taxSourceLabel}`;

  return {
    activeFeePool,
    effectiveAuditFee,
    effectiveCompilationFee,
    effectiveServiceFee,
    serviceType,
    serviceSourceLabel,
    effectiveTaxFee,
    taxSourceLabel,
    rpg7MinFee,
    breakdownText,
    detailTooltip,
  };
}

/**
 * Determine Active Engagement Fee pool for allowable fieldwork hour calculation:
 * Active Fee Pool = Effective Service Fee (Audit OR Compilation) + Effective Tax Fee.
 */
export function computeActiveEngagementFee(eng: {
  department?: Department;
  financials?: Partial<AuditEngagement['financials']>;
  prior_fees: AuditEngagement['prior_fees'];
  quotation: AuditEngagement['quotation'];
  approvals?: Partial<AuditEngagement['approvals']>;
}): number {
  return computeActiveFeePoolBreakdown(eng).activeFeePool;
}

/**
 * Fieldwork Hour Engine:
 * Total Allowable Fieldwork Hours (C) = (Active Engagement Fee * 70%) / Executor Rate
 * Clear Review Reserve = 10% * C
 * Plannable Section Cap = 90% * C
 */
export function calculateHourBudgetBreakdown(
  activeFee: number,
  executorRate: number
): {
  totalAllowableHours: number;
  clearReviewReserveHours: number;
  plannableSectionCapHours: number;
} {
  const safeFee = Math.max(0, Number.isFinite(activeFee) ? activeFee : 0);
  const safeRate = Math.max(1, Number.isFinite(executorRate) ? executorRate : 50);

  const totalAllowableHours = Math.round(((safeFee * 0.7) / safeRate) * 10) / 10;
  const clearReviewReserveHours = Math.round(totalAllowableHours * 0.1 * 10) / 10;
  const plannableSectionCapHours =
    Math.round((totalAllowableHours - clearReviewReserveHours) * 10) / 10;

  return {
    totalAllowableHours,
    clearReviewReserveHours,
    plannableSectionCapHours,
  };
}

/**
 * Next working day helper (excludes Saturday & Sunday)
 */
export function getNextWorkingDay(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (Number.isNaN(d.getTime())) return '';

  d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Sequential Next-Working-Day Auto-Milestone Planner:
 * 1. 1st Review Date = Next working day after Target Completion Date
 * 2. Clear 1st Review Date = Next working day after 1st Review Date
 * 3. 2nd Review Date = Next working day after Clear 1st Review Date
 * 4. Clear 2nd Review Date = Next working day after 2nd Review Date
 * 5. Send Out Draft Date = Next working day after Clear 2nd Review Date
 */
export function computeAutoMilestones(
  targetCompletionDate: string,
  existingItems?: MilestoneStep[]
): {
  milestones: AuditEngagement['schedule']['milestones'];
  milestone_items: MilestoneStep[];
} {
  const firstReview = getNextWorkingDay(targetCompletionDate);
  const clearFirst = getNextWorkingDay(firstReview);
  const secondReview = getNextWorkingDay(clearFirst);
  const clearSecond = getNextWorkingDay(secondReview);
  const sendOutDraft = getNextWorkingDay(clearSecond);

  const lookup = (key: MilestoneStep['key']) =>
    existingItems?.find((m) => m.key === key);

  const definitions: { key: MilestoneStep['key']; label: string; expected: string }[] = [
    { key: 'FIRST_REVIEW', label: '1st Review Date', expected: firstReview },
    { key: 'CLEAR_FIRST_REVIEW', label: 'Clear 1st Review Date', expected: clearFirst },
    { key: 'SECOND_REVIEW', label: '2nd Review Date', expected: secondReview },
    { key: 'CLEAR_SECOND_REVIEW', label: 'Clear 2nd Review Date', expected: clearSecond },
    { key: 'SEND_OUT_DRAFT', label: 'Send Out Draft Date', expected: sendOutDraft },
  ];

  const milestone_items: MilestoneStep[] = definitions.map((def) => {
    const prev = lookup(def.key);
    return {
      key: def.key,
      label: def.label,
      expected_date: def.expected,
      first_extension_date: prev?.first_extension_date || '',
      first_extension_reason: prev?.first_extension_reason || '',
      first_extension_approved_by: prev?.first_extension_approved_by || '',
      second_extension_date: prev?.second_extension_date || '',
      second_extension_reason: prev?.second_extension_reason || '',
      second_extension_approved_by: prev?.second_extension_approved_by || '',
      actual_date: prev?.actual_date || '',
    };
  });

  return {
    milestones: {
      first_review_date: firstReview,
      clear_first_review_date: clearFirst,
      second_review_date: secondReview,
      clear_second_review_date: clearSecond,
      send_out_draft_date: sendOutDraft,
    },
    milestone_items,
  };
}

export const RPG7_MIN_FLOOR_RM = 800;

/**
 * MIA RPG 7 (Revised) — Gross Revenue & Total Assets (Excl. Intangibles) Progressive Scale
 */
export function calculateRevenueOrAssetsRpg7(
  amount: number,
  basis: 'Gross Revenue' | 'Total Assets (Excl. Intangibles)'
): Rpg7ScaleResult {
  const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const floorThreshold = 10_000_000;

  if (safeAmount > floorThreshold) {
    return {
      basis,
      inputAmount: safeAmount,
      recommendedFee: 20_000,
      isNegotiableFloor: true,
      isMinFloorApplied: false,
      floorThreshold,
      breakdown: [
        {
          band: 'Above RM 10,000,000 (Negotiable Floor)',
          amountInBand: safeAmount,
          rateLabel: 'Min Floor',
          fee: 20_000,
        },
      ],
    };
  }

  const tiers: { label: string; cap: number; rate: number }[] = [
    { label: 'First RM 100,000', cap: 100_000, rate: 0.01 },
    { label: 'RM 100,001 – RM 250,000', cap: 150_000, rate: 0.00438 },
    { label: 'RM 250,001 – RM 500,000', cap: 250_000, rate: 0.00313 },
    { label: 'RM 500,001 – RM 1,000,000', cap: 500_000, rate: 0.00188 },
    { label: 'RM 1,000,001 – RM 2,500,000', cap: 1_500_000, rate: 0.00125 },
    { label: 'RM 2,500,001 – RM 5,000,000', cap: 2_500_000, rate: 0.001 },
    { label: 'RM 5,000,001 – RM 10,000,000', cap: 5_000_000, rate: 0.00094 },
  ];

  let remaining = safeAmount;
  let totalFee = 0;
  const breakdown: Rpg7TierBreakdown[] = [];

  for (const tier of tiers) {
    if (remaining <= 0) break;
    const used = Math.min(remaining, tier.cap);
    const fee = used * tier.rate;
    totalFee += fee;
    breakdown.push({
      band: tier.label,
      amountInBand: used,
      rateLabel: `${(tier.rate * 100).toFixed(3)}%`,
      fee: Math.round(fee * 100) / 100,
    });
    remaining = Math.max(0, remaining - tier.cap);
  }

  const computedFee = Math.round(totalFee);
  if (computedFee === 0) {
    return {
      basis,
      inputAmount: safeAmount,
      recommendedFee: RPG7_MIN_FLOOR_RM,
      isNegotiableFloor: false,
      isMinFloorApplied: true,
      floorThreshold,
      breakdown: [
        {
          band: 'Minimum Floor (Zero / Dormant Basis)',
          amountInBand: safeAmount,
          rateLabel: 'Min Floor',
          fee: RPG7_MIN_FLOOR_RM,
        },
      ],
    };
  }

  return {
    basis,
    inputAmount: safeAmount,
    recommendedFee: computedFee,
    isNegotiableFloor: false,
    isMinFloorApplied: false,
    floorThreshold,
    breakdown,
  };
}

/**
 * MIA RPG 7 (Revised) — Total Expenses Progressive Scale
 */
export function calculateOpExRpg7(amount: number): Rpg7ScaleResult {
  const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : 0);

  const tiers: { label: string; cap: number; rate: number }[] = [
    { label: 'First RM 50,000', cap: 50_000, rate: 0.025 },
    { label: 'RM 50,001 – RM 200,000', cap: 150_000, rate: 0.0125 },
    { label: 'RM 200,001 – RM 1,000,000', cap: 800_000, rate: 0.00625 },
    { label: 'RM 1,000,001 – RM 2,000,000', cap: 1_000_000, rate: 0.0025 },
    { label: 'Above RM 2,000,000', cap: Infinity, rate: 0.00125 },
  ];

  let remaining = safeAmount;
  let totalFee = 0;
  const breakdown: Rpg7TierBreakdown[] = [];

  for (const tier of tiers) {
    if (remaining <= 0) break;
    const used = Math.min(remaining, tier.cap);
    const fee = used * tier.rate;
    totalFee += fee;
    breakdown.push({
      band: tier.label,
      amountInBand: used,
      rateLabel: `${(tier.rate * 100).toFixed(3)}%`,
      fee: Math.round(fee * 100) / 100,
    });
    remaining = Math.max(0, remaining - tier.cap);
  }

  const computedFee = Math.round(totalFee);
  if (computedFee === 0) {
    return {
      basis: 'Total Expenses',
      inputAmount: safeAmount,
      recommendedFee: RPG7_MIN_FLOOR_RM,
      isNegotiableFloor: false,
      isMinFloorApplied: true,
      floorThreshold: 2_000_000,
      breakdown: [
        {
          band: 'Minimum Floor (Zero / Dormant Basis)',
          amountInBand: safeAmount,
          rateLabel: 'Min Floor',
          fee: RPG7_MIN_FLOOR_RM,
        },
      ],
    };
  }

  return {
    basis: 'Total Expenses',
    inputAmount: safeAmount,
    recommendedFee: computedFee,
    isNegotiableFloor: false,
    isMinFloorApplied: false,
    floorThreshold: 2_000_000,
    breakdown,
  };
}

export function getRpg7ShortBasisLabel(basis: Rpg7ScaleResult['basis']): string {
  switch (basis) {
    case 'Gross Revenue':
      return 'Revenue';
    case 'Total Assets (Excl. Intangibles)':
      return 'Total Assets';
    case 'Total Expenses':
      return 'Total Expenses';
  }
}

export function calculateRpg7Summary(
  revenueAmount: number,
  assetsAmount: number,
  expensesAmount: number,
  pyAuditFee: number
): Rpg7Summary {
  const revenue = calculateRevenueOrAssetsRpg7(revenueAmount, 'Gross Revenue');
  const assets = calculateRevenueOrAssetsRpg7(assetsAmount, 'Total Assets (Excl. Intangibles)');
  const expenses = calculateOpExRpg7(expensesAmount);

  const sortedScales = [revenue, assets, expenses].sort(
    (a, b) => b.recommendedFee - a.recommendedFee
  );
  const topTwoBases: [Rpg7ScaleResult, Rpg7ScaleResult] = [sortedScales[0], sortedScales[1]];
  const topTwoShortLabels: [string, string] = [
    getRpg7ShortBasisLabel(topTwoBases[0].basis),
    getRpg7ShortBasisLabel(topTwoBases[1].basis),
  ];

  const rawAverageExact =
    (topTwoBases[0].recommendedFee + topTwoBases[1].recommendedFee) / 2;
  const isMinFloorApplied =
    rawAverageExact < RPG7_MIN_FLOOR_RM ||
    Boolean(topTwoBases[0].isMinFloorApplied && topTwoBases[1].isMinFloorApplied);
  const recommendedMinFeeExact = Math.max(rawAverageExact, RPG7_MIN_FLOOR_RM);
  const recommendedMinFee = Math.max(Math.round(rawAverageExact), RPG7_MIN_FLOOR_RM);
  const activeBasisLabel = `Avg of Top 2 (${topTwoShortLabels[0]} & ${topTwoShortLabels[1]})`;

  const highestBenchmark = {
    basis: activeBasisLabel,
    inputAmount: topTwoBases[0].inputAmount,
    recommendedFee: recommendedMinFee,
    isNegotiableFloor: topTwoBases[0].isNegotiableFloor && topTwoBases[1].isNegotiableFloor,
    floorThreshold: topTwoBases[0].floorThreshold,
    breakdown: topTwoBases[0].breakdown,
  };

  const shortfallVsPy = Math.max(0, recommendedMinFee - pyAuditFee);
  const recoveryPercent =
    recommendedMinFee > 0 ? (pyAuditFee / recommendedMinFee) * 100 : 0;

  return {
    revenue,
    expenses,
    assets,
    topTwoBases,
    topTwoShortLabels,
    recommendedMinFee,
    recommendedMinFeeExact,
    isMinFloorApplied,
    activeBasisLabel,
    highestBenchmark,
    shortfallVsPy,
    recoveryPercent,
  };
}

export function getRpg7BasisRank(
  rpg7: Rpg7Summary,
  basis: Rpg7ScaleResult['basis']
): 1 | 2 | null {
  if (rpg7.recommendedMinFee <= 0) return null;
  if (rpg7.topTwoBases[0].basis === basis) return 1;
  if (rpg7.topTwoBases[1].basis === basis) return 2;
  return null;
}

export function getCompanyAddressLines(
  clientInfo: AuditEngagement['client_info']
): [string, string, string, string] {
  const hasStructured =
    clientInfo.company_address_line1 !== undefined ||
    clientInfo.company_address_line2 !== undefined ||
    clientInfo.company_address_line3 !== undefined ||
    clientInfo.company_address_line4 !== undefined;

  if (hasStructured) {
    return [
      clientInfo.company_address_line1 ?? '',
      clientInfo.company_address_line2 ?? '',
      clientInfo.company_address_line3 ?? '',
      clientInfo.company_address_line4 ?? '',
    ];
  }

  const legacyLines = (clientInfo.company_address || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return [
    legacyLines[0] ?? '',
    legacyLines[1] ?? '',
    legacyLines[2] ?? '',
    legacyLines.slice(3).join(', '),
  ];
}

export function calculateWorkingDaysBetween(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return 0;
  }
  let count = 0;
  const current = new Date(start);
  while (current <= end) {
    const day = current.getDay();
    if (day !== 0 && day !== 6) {
      count++;
    }
    current.setDate(current.getDate() + 1);
  }
  return count;
}

export function calculateYoYPercent(cy: number, py: number): number | null {
  if (!Number.isFinite(py) || py <= 0) {
    return cy > 0 ? 100 : null;
  }
  return ((cy - py) / py) * 100;
}

export interface FinancialVariance {
  diffRm: number;
  pct: number | null;
  direction: 'INCREASE' | 'DECREASE' | 'NO_CHANGE';
  rmText: string;
  pctText: string;
  inlineText: string;
}

export function calculateFinancialVariance(cy: number, py: number): FinancialVariance {
  const safeCy = Number.isFinite(cy) ? cy : 0;
  const safePy = Number.isFinite(py) ? py : 0;
  const diffRm = safeCy - safePy;

  if (safeCy === safePy) {
    return {
      diffRm: 0,
      pct: 0,
      direction: 'NO_CHANGE',
      rmText: 'RM 0',
      pctText: '(0.0%)',
      inlineText: 'RM 0 (0.0%)',
    };
  }

  if (safePy <= 0 && safeCy > 0) {
    const rmText = `+${formatRM(safeCy)}`;
    const pctText = '(N/A — PY RM 0)';
    return {
      diffRm: safeCy,
      pct: null,
      direction: 'INCREASE',
      rmText,
      pctText,
      inlineText: `${rmText} ${pctText}`,
    };
  }

  const pct = safePy > 0 ? (diffRm / safePy) * 100 : 0;

  if (diffRm > 0) {
    const rmText = `+${formatRM(diffRm)}`;
    const pctText = `(+${pct.toFixed(1)}%)`;
    return {
      diffRm,
      pct,
      direction: 'INCREASE',
      rmText,
      pctText,
      inlineText: `${rmText} ${pctText}`,
    };
  }

  const rmText = `(${formatRM(Math.abs(diffRm))})`;
  const pctText = `(${pct.toFixed(1)}%)`;
  return {
    diffRm,
    pct,
    direction: 'DECREASE',
    rmText,
    pctText,
    inlineText: `${rmText} ${pctText}`,
  };
}

export function formatRM(amount: number | null | undefined, showDecimals = false): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'RM 0';
  }
  return `RM ${amount.toLocaleString('en-MY', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  })}`;
}

export function formatHours(hours: number): string {
  if (!Number.isFinite(hours)) return '0.0 hrs';
  return `${hours.toFixed(1)} hrs`;
}

export function formatPercent(val: number | null, signed = true): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const sign = signed && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}%`;
}

export function formatDateDisplay(isoDate: string): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeDisplay(isoDateTime: string): string {
  if (!isoDateTime) return '—';
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return isoDateTime;
  const hasTime = /T\d{2}:\d{2}/.test(isoDateTime);
  if (!hasTime) {
    return formatDateDisplay(isoDateTime);
  }
  return d.toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function inferFallbackActivityLabel(eng: AuditEngagement): string {
  switch (eng.status) {
    case 'APPROVED_COMPLETED':
      return eng.approvals?.partner_revised_at ? 'Fee Amended' : 'L2 Approved';
    case 'PENDING_LEVEL_2':
      return eng.approvals?.manager_approved ? 'L1 Approved' : 'Submitted';
    case 'PENDING_LEVEL_1':
      return 'Submitted';
    case 'RETURNED_BY_LEVEL_1':
    case 'RETURNED_BY_LEVEL_2':
      return 'Returned';
    case 'DRAFT':
    default:
      return eng.updated_at && eng.updated_at !== eng.created_at ? 'Draft Saved' : 'Created';
  }
}

export function resolveEngagementLastActivity(eng: AuditEngagement): {
  timestamp: string;
  label: string;
} {
  if (eng.lastActivityAt && !Number.isNaN(Date.parse(eng.lastActivityAt))) {
    return {
      timestamp: eng.lastActivityAt,
      label: eng.lastActivityLabel || inferFallbackActivityLabel(eng),
    };
  }

  const candidates: { timestamp: string; epoch: number; label: string; priority: number }[] = [];
  const pushCandidate = (ts: string | undefined, label: string, priority: number) => {
    if (!ts) return;
    const epoch = Date.parse(ts);
    if (!Number.isNaN(epoch)) {
      candidates.push({ timestamp: ts, epoch, label, priority });
    }
  };

  if (Array.isArray(eng.amendment_history)) {
    for (const entry of eng.amendment_history) {
      pushCandidate(
        entry.timestamp,
        entry.stage === 'POST_APPROVAL_REVISION' ? 'Fee Amended' : 'Field Amended',
        6
      );
    }
  }
  pushCandidate(eng.approvals?.partner_revised_at, 'Fee Amended', 6);
  pushCandidate(eng.approvals?.partner_approved_at, 'L2 Approved', 5);
  pushCandidate(eng.approvals?.manager_approved_at, 'L1 Approved', 4);
  pushCandidate(eng.approvals?.submitted_at, 'Submitted', 3);
  pushCandidate(eng.approvals?.audit_admin_completed_at, 'Work Completed', 3);
  if (eng.updated_at && eng.updated_at !== eng.created_at) {
    const updatedLabel =
      eng.status === 'RETURNED_BY_LEVEL_1' || eng.status === 'RETURNED_BY_LEVEL_2'
        ? 'Returned'
        : eng.status === 'DRAFT'
        ? 'Draft Saved'
        : 'Details Updated';
    pushCandidate(eng.updated_at, updatedLabel, 2);
  }
  pushCandidate(eng.created_at, 'Created', 1);

  if (candidates.length === 0) {
    return { timestamp: '', label: 'Created' };
  }

  candidates.sort((a, b) => b.epoch - a.epoch || b.priority - a.priority);
  return {
    timestamp: candidates[0].timestamp,
    label: candidates[0].label,
  };
}

export function getEngagementActivityEpoch(eng: AuditEngagement): number {
  const { timestamp } = resolveEngagementLastActivity(eng);
  const parsed = timestamp ? Date.parse(timestamp) : NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function getRangePositionLabel(
  rpg7Fee: number,
  minFee: number,
  maxFee: number
): 'Below Range' | 'Within Range' | 'Above Range' {
  if (rpg7Fee < minFee) return 'Below Range';
  if (rpg7Fee > maxFee) return 'Above Range';
  return 'Within Range';
}

export function getStatusLabel(status: EngagementStatus): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft';
    case 'PENDING_LEVEL_1':
      return 'Pending Level 1 Approval';
    case 'RETURNED_BY_LEVEL_1':
      return 'Returned by Level 1';
    case 'PENDING_LEVEL_2':
      return 'Pending Level 2 Approval';
    case 'RETURNED_BY_LEVEL_2':
      return 'Returned by Level 2';
    case 'APPROVED_COMPLETED':
      return 'Approved (Completed)';
  }
}

export function getDepartmentLabel(dept: Department): string {
  switch (dept) {
    case 'AUDIT':
      return 'Audit';
    case 'ACCOUNTS':
      return 'Accounts';
    case 'FINANCE':
      return 'Finance';
  }
}

export interface DepartmentFirmEntity {
  firmName: string;
  firmNo: string | null;
  credentialLine: string | null;
  displayWithReg: string;
  headerTitle: string;
  subtitle: string;
}

/**
 * Department-Based Firm Entity Mapping:
 * - Audit ONLY: Ing Wang & Co. (Firm No. AF-1499), Chartered Accountants (M)
 * - Accounts & Finance ONLY: TJW Group (never Ing Wang & Co. or Firm No. AF-1499)
 */
export function getDepartmentFirmEntity(dept: Department): DepartmentFirmEntity {
  if (dept === 'AUDIT') {
    return {
      firmName: 'Ing Wang & Co.',
      firmNo: 'Firm No. AF-1499',
      credentialLine: 'Chartered Accountants (M)',
      displayWithReg: 'Ing Wang & Co. (Firm No. AF-1499)',
      headerTitle: 'ING WANG & CO. (FIRM NO. AF-1499)',
      subtitle: 'Chartered Accountants (M)',
    };
  }
  return {
    firmName: 'TJW Group',
    firmNo: null,
    credentialLine: null,
    displayWithReg: 'TJW Group',
    headerTitle: 'TJW GROUP',
    subtitle: `${getDepartmentLabel(dept)} Department`,
  };
}

/**
 * Extracts the 4-digit Financial Year from an ISO FYE date string (e.g. '2026-06-30' -> '2026').
 */
export function extractFyeYear(fyeDate?: string): string {
  if (!fyeDate) return '';
  const isoMatch = fyeDate.trim().match(/^(\d{4})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(fyeDate);
  if (!Number.isNaN(parsed.getTime())) {
    return String(parsed.getFullYear());
  }
  return '';
}

/**
 * Strips any 'AUD-' prefix, trailing '-YYYY' year suffix (if a full reference is pasted),
 * and all non-numeric characters so Audit File Numbers store digits only (e.g. '1088', '673').
 */
export function sanitizeAuditFileNumber(raw: string | undefined | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  // Handle pasting a full reference like 'AUD-1088-2026' or 'AUD-1088/2026'
  const fullRefMatch = trimmed.match(/^AUD[-/\s]+(\d+)[-/\s]+\d{4}$/i);
  if (fullRefMatch) return fullRefMatch[1];
  return trimmed.replace(/^AUD[-/\s]*/i, '').replace(/\D+/g, '');
}

/**
 * Returns the display/document Job Reference Number:
 * - For Audit department: dynamically formats as AUD-[FileNumber]-[Year]
 *   (e.g. 'AUD-1088-2026', or 'AUD-____-2026' while File Number is blank).
 *   Year is derived from FYE Date, defaulting to the current year until FYE is selected.
 * - For Accounts & Finance departments: retains the standard auto-generated engagement ID (e.g. 'ACC-2026-201', 'FIN-2026-301').
 */
export function getEngagementJobReference(
  engagement: Pick<AuditEngagement, 'engagement_id' | 'department' | 'client_info'>
): string {
  if (engagement.department !== 'AUDIT') {
    return engagement.engagement_id;
  }

  const fileDigits = sanitizeAuditFileNumber(engagement.client_info.file_number);
  const fyeYear =
    extractFyeYear(engagement.client_info.fye_date) || String(new Date().getFullYear());

  if (fileDigits) {
    return `AUD-${fileDigits}-${fyeYear}`;
  }
  return `AUD-____-${fyeYear}`;
}

/**
 * Returns a filesystem-safe reference prefix for PDF / .docx export filenames
 * (e.g. 'AUD-1088-2026').
 */
export function getSafeReferenceFilenamePart(
  engagement: Pick<AuditEngagement, 'engagement_id' | 'department' | 'client_info'>
): string {
  if (engagement.department !== 'AUDIT') {
    return engagement.engagement_id.replace(/[^a-zA-Z0-9-]+/g, '_');
  }
  const fileDigits = sanitizeAuditFileNumber(engagement.client_info.file_number);
  const fyeYear =
    extractFyeYear(engagement.client_info.fye_date) || String(new Date().getFullYear());
  const raw = fileDigits ? `AUD-${fileDigits}-${fyeYear}` : engagement.engagement_id;
  return raw.replace(/[^a-zA-Z0-9-]+/g, '_').replace(/^_+|_+$/g, '') || engagement.engagement_id;
}

export interface ResolvedOptionalFee {
  status: OptionalFeeStatus;
  numericAmount: number;
  rangeMin?: number;
  rangeMax?: number;
  isRange?: boolean;
  isNumericConfirmed: boolean;
  displayText: string;
}

export function resolveOptionalFeeDisplay(
  fee: number | null | undefined,
  explicitStatus?: OptionalFeeStatus,
  rangeMin?: number | null,
  rangeMax?: number | null
): ResolvedOptionalFee {
  if (explicitStatus === 'TO_BE_DECIDED') {
    return {
      status: 'TO_BE_DECIDED',
      numericAmount: 0,
      isNumericConfirmed: false,
      displayText: 'To be decided later',
    };
  }
  if (explicitStatus === 'RANGE') {
    const minVal = Math.max(0, Number(rangeMin) || 0);
    const maxVal = Math.max(minVal, Number(rangeMax) || 0);
    return {
      status: 'RANGE',
      numericAmount: 0,
      rangeMin: minVal,
      rangeMax: maxVal,
      isRange: true,
      isNumericConfirmed: false,
      displayText: `${formatRM(minVal)} ~ ${formatRM(maxVal)}`,
    };
  }
  if (explicitStatus === 'N_A') {
    return {
      status: 'N_A',
      numericAmount: 0,
      isNumericConfirmed: false,
      displayText: 'N/A',
    };
  }
  if (fee !== null && fee !== undefined && fee > 0) {
    return {
      status: 'CONFIRMED',
      numericAmount: fee,
      isNumericConfirmed: true,
      displayText: formatRM(fee),
    };
  }
  return {
    status: 'N_A',
    numericAmount: 0,
    isNumericConfirmed: false,
    displayText: 'N/A',
  };
}

export const TARGET_FEE_CATEGORY_OPTIONS: {
  value: TargetFeeCategory;
  label: string;
  shortLabel: string;
  pdfRowLabel: string;
  inputLabel: string;
  isOptionalStatusFee: boolean;
}[] = [
  {
    value: 'AUDIT_FEE',
    label: 'Audit Fee',
    shortLabel: 'Confirmed CY Audit Fee',
    pdfRowLabel: 'Confirmed Current Year Audit Fee (RM)',
    inputLabel: 'Current Year Audit Fee (RM) *',
    isOptionalStatusFee: false,
  },
  {
    value: 'ACCOUNTANCY_FEE',
    label: 'Accountancy Fee',
    shortLabel: 'Confirmed CY Accountancy Fee',
    pdfRowLabel: 'Confirmed Current Year Accountancy Fee (RM)',
    inputLabel: 'Current Year Accountancy Fee (RM)',
    isOptionalStatusFee: true,
  },
  {
    value: 'COMPILATION_FEE',
    label: 'Compilation Fee (Unaudit)',
    shortLabel: 'Confirmed CY Compilation Fee (Unaudit)',
    pdfRowLabel: 'Confirmed Current Year Compilation Fee (Unaudit) (RM)',
    inputLabel: 'Current Year Compilation Fee (Unaudit) (RM) *',
    isOptionalStatusFee: false,
  },
  {
    value: 'MBRS_CONVERSION_FEE',
    label: 'MBRS Conversion Fee',
    shortLabel: 'MBRS Fee',
    pdfRowLabel: 'Confirmed MBRS Conversion Fee (RM)',
    inputLabel: 'MBRS Conversion Fee (RM)',
    isOptionalStatusFee: true,
  },
  {
    value: 'TAX_FEE',
    label: 'Tax Fee',
    shortLabel: 'Tax Fee',
    pdfRowLabel: 'Confirmed Tax Fee (RM)',
    inputLabel: 'Tax Fee (RM)',
    isOptionalStatusFee: true,
  },
  {
    value: 'MITRS_SUBMISSION_FEE',
    label: 'MITRS Submission Fee',
    shortLabel: 'MITRS Fee',
    pdfRowLabel: 'Confirmed MITRS Submission Fee (RM)',
    inputLabel: 'MITRS Submission Fee (RM)',
    isOptionalStatusFee: true,
  },
  {
    value: 'OTHER_FEE',
    label: 'Others',
    shortLabel: 'Others',
    pdfRowLabel: 'Confirmed Others Fee (RM)',
    inputLabel: 'Others Fee (RM)',
    isOptionalStatusFee: true,
  },
];

const TARGET_FEE_ORDER: TargetFeeCategory[] = TARGET_FEE_CATEGORY_OPTIONS.map((o) => o.value);

export function getOtherFeeDisplayLabel(otherFeeDescription?: string | null): string {
  const trimmed = (otherFeeDescription || '').trim();
  return trimmed ? `Others: ${trimmed}` : 'Others';
}

export function sortTargetFeeCategories(categories: TargetFeeCategory[]): TargetFeeCategory[] {
  const set = new Set(categories);
  return TARGET_FEE_ORDER.filter((cat) => set.has(cat));
}

export function getSelectedTargetFeeCategories(
  engagement: Pick<AuditEngagement, 'department' | 'client_info'> & {
    approvals?: Partial<AuditEngagement['approvals']>;
  }
): TargetFeeCategory[] {
  if (Array.isArray(engagement.client_info.target_fee_categories)) {
    return sortTargetFeeCategories(engagement.client_info.target_fee_categories);
  }
  if (engagement.client_info.target_fee_category) {
    return [engagement.client_info.target_fee_category];
  }
  if (engagement.department === 'AUDIT') {
    return ['AUDIT_FEE'];
  }
  return [];
}

export function getEffectiveTargetFeeCategory(
  engagement: Pick<AuditEngagement, 'department' | 'client_info'>
): TargetFeeCategory | null {
  const selected = getSelectedTargetFeeCategories(engagement);
  if (selected.includes('AUDIT_FEE')) return 'AUDIT_FEE';
  if (selected.includes('ACCOUNTANCY_FEE')) return 'ACCOUNTANCY_FEE';
  if (selected.includes('COMPILATION_FEE')) return 'COMPILATION_FEE';
  return selected[0] ?? engagement.client_info.target_fee_category ?? null;
}

export function getTargetFeeCategoryLabel(
  category: TargetFeeCategory | null | undefined,
  otherFeeDescription?: string | null
): string {
  if (category === 'OTHER_FEE') {
    return getOtherFeeDisplayLabel(otherFeeDescription);
  }
  const found = TARGET_FEE_CATEGORY_OPTIONS.find((o) => o.value === category);
  return found ? found.label : 'Not Selected';
}

export function getTargetFeeCategoriesLabel(
  categories: TargetFeeCategory[] | null | undefined,
  otherFeeDescription?: string | null
): string {
  if (!categories || categories.length === 0) return 'Not Selected';
  return sortTargetFeeCategories(categories)
    .map((c) => getTargetFeeCategoryLabel(c, otherFeeDescription))
    .join(' · ');
}

export type ConfirmedFeeDecisionMode =
  | 'FIXED'
  | 'RANGE'
  | 'TO_BE_DECIDED'
  | 'N_A'
  | 'PENDING';

export function formatPartnerFeeSourceLabel(
  sourceTag: PartnerFeeSourceTag | undefined,
  decisionMode: ConfirmedFeeDecisionMode
): string {
  switch (sourceTag) {
    case 'PY_SUGGESTED':
      return 'PY Suggested';
    case 'QUOTE_SUGGESTED':
      return 'Quote Suggested';
    case 'TU_SUGGESTED':
      return 'TU Suggested';
    case 'MANUAL_FIXED':
      return 'Manual Fixed';
    case 'MANUAL_RANGE':
      return 'Manual Range';
    case 'DEFERRED':
      return 'Deferred';
    default:
      if (decisionMode === 'TO_BE_DECIDED') return 'Deferred';
      if (decisionMode === 'RANGE') return 'Manual Range';
      if (decisionMode === 'FIXED') return 'Manual Fixed';
      if (decisionMode === 'N_A') return 'Not Applicable';
      return 'Pending';
  }
}

export interface ConfirmedFeeLineItem {
  category: TargetFeeCategory;
  label: string;
  shortLabel: string;
  pdfRowLabel: string;
  isOptionalStatusFee: boolean;
  decisionMode: ConfirmedFeeDecisionMode;
  sourceTag?: PartnerFeeSourceTag;
  sourceLabel: string;
  statusLabel: string;
  displayText: string;
  numericAmount: number;
  rangeMin?: number;
  rangeMax?: number;
  optionalResolved?: ResolvedOptionalFee;
}

export interface ConfirmedFeeBreakdown {
  isApproved: boolean;
  selectedCategories: TargetFeeCategory[];
  items: ConfirmedFeeLineItem[];
  totalConfirmed: number;
  hasRangeFees: boolean;
  hasDeferredFees: boolean;
  totalRangeMin: number;
  totalRangeMax: number;
  totalConfirmedDisplay: string;
}

export function getConfirmedFeeBreakdown(
  engagement: Pick<AuditEngagement, 'department' | 'status' | 'client_info' | 'approvals'>
): ConfirmedFeeBreakdown {
  const isApproved =
    engagement.status === 'APPROVED_COMPLETED' || Boolean(engagement.approvals.partner_approved);

  const selected = getSelectedTargetFeeCategories(engagement);
  const activeSet = new Set<TargetFeeCategory>(selected);

  // Preserve approved fee values across all 6 standardized categories
  if (isApproved) {
    if (
      (engagement.approvals.decided_cy_audit_fee &&
        engagement.approvals.decided_cy_audit_fee > 0) ||
      engagement.approvals.decided_cy_audit_status === 'TO_BE_DECIDED' ||
      engagement.approvals.decided_cy_audit_status === 'RANGE'
    ) {
      activeSet.add('AUDIT_FEE');
    }
    if (
      (engagement.approvals.decided_cy_accountancy_fee &&
        engagement.approvals.decided_cy_accountancy_fee > 0) ||
      engagement.approvals.decided_cy_accountancy_status === 'TO_BE_DECIDED' ||
      engagement.approvals.decided_cy_accountancy_status === 'RANGE'
    ) {
      activeSet.add('ACCOUNTANCY_FEE');
    }
    if (
      (engagement.approvals.decided_mbrs_fee && engagement.approvals.decided_mbrs_fee > 0) ||
      engagement.approvals.decided_mbrs_status === 'TO_BE_DECIDED' ||
      engagement.approvals.decided_mbrs_status === 'RANGE'
    ) {
      activeSet.add('MBRS_CONVERSION_FEE');
    }
    if (
      (engagement.approvals.decided_tax_fee && engagement.approvals.decided_tax_fee > 0) ||
      engagement.approvals.decided_tax_status === 'TO_BE_DECIDED' ||
      engagement.approvals.decided_tax_status === 'RANGE'
    ) {
      activeSet.add('TAX_FEE');
    }
    if (
      (engagement.approvals.decided_mitrs_fee && engagement.approvals.decided_mitrs_fee > 0) ||
      engagement.approvals.decided_mitrs_status === 'TO_BE_DECIDED' ||
      engagement.approvals.decided_mitrs_status === 'RANGE'
    ) {
      activeSet.add('MITRS_SUBMISSION_FEE');
    }
    if (
      (engagement.approvals.decided_other_fee && engagement.approvals.decided_other_fee > 0) ||
      engagement.approvals.decided_other_status === 'TO_BE_DECIDED' ||
      engagement.approvals.decided_other_status === 'RANGE'
    ) {
      activeSet.add('OTHER_FEE');
    }
  }

  const orderedCategories = sortTargetFeeCategories(Array.from(activeSet));
  const hasAudit = activeSet.has('AUDIT_FEE');
  const hasAccountancy = activeSet.has('ACCOUNTANCY_FEE');
  const hasCompilation = activeSet.has('COMPILATION_FEE');
  const otherLabel = getOtherFeeDisplayLabel(engagement.client_info.other_fee_description);

  const resolveUnifiedCategory = (
    cat: TargetFeeCategory,
    rawFee: number | null | undefined,
    rawStatus: OptionalFeeStatus | undefined,
    rawRangeMin: number | null | undefined,
    rawRangeMax: number | null | undefined,
    rawSource: PartnerFeeSourceTag | undefined,
    isPrimaryCategory: boolean
  ): ConfirmedFeeLineItem => {
    const baseMeta = TARGET_FEE_CATEGORY_OPTIONS.find((o) => o.value === cat)!;
    const meta =
      cat === 'OTHER_FEE'
        ? {
            ...baseMeta,
            label: otherLabel,
            shortLabel: otherLabel,
            pdfRowLabel: `Confirmed ${otherLabel} (RM)`,
          }
        : baseMeta;

    if (!isApproved) {
      return {
        category: cat,
        label: meta.label,
        shortLabel: meta.shortLabel,
        pdfRowLabel: meta.pdfRowLabel,
        isOptionalStatusFee: !isPrimaryCategory,
        decisionMode: 'PENDING',
        sourceTag: undefined,
        sourceLabel: 'Pending',
        statusLabel: isPrimaryCategory ? 'Pending Level 2 Decision' : 'Pending',
        displayText: isPrimaryCategory ? 'Pending' : '—',
        numericAmount: 0,
      };
    }

    if (rawStatus === 'TO_BE_DECIDED') {
      const resolved = resolveOptionalFeeDisplay(0, 'TO_BE_DECIDED');
      return {
        category: cat,
        label: meta.label,
        shortLabel: meta.shortLabel,
        pdfRowLabel: meta.pdfRowLabel,
        isOptionalStatusFee: !isPrimaryCategory,
        decisionMode: 'TO_BE_DECIDED',
        sourceTag: rawSource ?? 'DEFERRED',
        sourceLabel: formatPartnerFeeSourceLabel(rawSource ?? 'DEFERRED', 'TO_BE_DECIDED'),
        statusLabel: 'Deferred',
        displayText: 'To be decided later',
        numericAmount: 0,
        optionalResolved: resolved,
      };
    }

    if (rawStatus === 'RANGE') {
      const resolved = resolveOptionalFeeDisplay(0, 'RANGE', rawRangeMin, rawRangeMax);
      return {
        category: cat,
        label: meta.label,
        shortLabel: meta.shortLabel,
        pdfRowLabel: meta.pdfRowLabel,
        isOptionalStatusFee: !isPrimaryCategory,
        decisionMode: 'RANGE',
        sourceTag: rawSource,
        sourceLabel: formatPartnerFeeSourceLabel(rawSource, 'RANGE'),
        statusLabel: 'Range Approved',
        displayText: resolved.displayText,
        numericAmount: 0,
        rangeMin: resolved.rangeMin,
        rangeMax: resolved.rangeMax,
        optionalResolved: resolved,
      };
    }

    if (rawStatus === 'N_A') {
      const resolved = resolveOptionalFeeDisplay(0, 'N_A');
      return {
        category: cat,
        label: meta.label,
        shortLabel: meta.shortLabel,
        pdfRowLabel: meta.pdfRowLabel,
        isOptionalStatusFee: !isPrimaryCategory,
        decisionMode: 'N_A',
        sourceTag: undefined,
        sourceLabel: 'Not Applicable',
        statusLabel: 'Not Applicable',
        displayText: 'N/A',
        numericAmount: 0,
        optionalResolved: resolved,
      };
    }

    if (rawFee !== null && rawFee !== undefined && rawFee > 0) {
      const numeric = Math.max(0, rawFee);
      const resolved = resolveOptionalFeeDisplay(numeric, 'CONFIRMED');
      return {
        category: cat,
        label: meta.label,
        shortLabel: meta.shortLabel,
        pdfRowLabel: meta.pdfRowLabel,
        isOptionalStatusFee: !isPrimaryCategory,
        decisionMode: 'FIXED',
        sourceTag: rawSource,
        sourceLabel: formatPartnerFeeSourceLabel(rawSource, 'FIXED'),
        statusLabel: isPrimaryCategory ? 'Partner Approved' : 'Confirmed',
        displayText: formatRM(numeric),
        numericAmount: numeric,
        optionalResolved: resolved,
      };
    }

    // Fallback when approved with 0/null on legacy records
    if (isPrimaryCategory && rawFee !== null && rawFee !== undefined) {
      return {
        category: cat,
        label: meta.label,
        shortLabel: meta.shortLabel,
        pdfRowLabel: meta.pdfRowLabel,
        isOptionalStatusFee: false,
        decisionMode: 'FIXED',
        sourceTag: rawSource,
        sourceLabel: formatPartnerFeeSourceLabel(rawSource, 'FIXED'),
        statusLabel: 'Partner Approved',
        displayText: formatRM(rawFee),
        numericAmount: Math.max(0, rawFee),
      };
    }

    const fallbackNa = resolveOptionalFeeDisplay(0, 'N_A');
    return {
      category: cat,
      label: meta.label,
      shortLabel: meta.shortLabel,
      pdfRowLabel: meta.pdfRowLabel,
      isOptionalStatusFee: !isPrimaryCategory,
      decisionMode: 'N_A',
      sourceTag: undefined,
      sourceLabel: 'Not Applicable',
      statusLabel: 'Not Applicable',
      displayText: 'N/A',
      numericAmount: 0,
      optionalResolved: fallbackNa,
    };
  };

  const items: ConfirmedFeeLineItem[] = orderedCategories.map((cat) => {
    if (cat === 'AUDIT_FEE') {
      return resolveUnifiedCategory(
        cat,
        engagement.approvals.decided_cy_audit_fee,
        engagement.approvals.decided_cy_audit_status,
        engagement.approvals.decided_cy_audit_range_min,
        engagement.approvals.decided_cy_audit_range_max,
        engagement.approvals.decided_cy_audit_source,
        true
      );
    }

    if (cat === 'ACCOUNTANCY_FEE') {
      return resolveUnifiedCategory(
        cat,
        engagement.approvals.decided_cy_accountancy_fee,
        engagement.approvals.decided_cy_accountancy_status,
        engagement.approvals.decided_cy_accountancy_range_min,
        engagement.approvals.decided_cy_accountancy_range_max,
        engagement.approvals.decided_cy_accountancy_source,
        false
      );
    }

    if (cat === 'COMPILATION_FEE') {
      const compStatus =
        engagement.approvals.decided_cy_compilation_status ??
        (!hasAudit ? engagement.approvals.decided_cy_audit_status : undefined);
      const compRangeMin =
        engagement.approvals.decided_cy_compilation_range_min ??
        (!hasAudit ? engagement.approvals.decided_cy_audit_range_min : undefined);
      const compRangeMax =
        engagement.approvals.decided_cy_compilation_range_max ??
        (!hasAudit ? engagement.approvals.decided_cy_audit_range_max : undefined);
      const compSource =
        engagement.approvals.decided_cy_compilation_source ??
        (!hasAudit ? engagement.approvals.decided_cy_audit_source : undefined);
      const rawComp =
        engagement.approvals.decided_cy_compilation_fee !== undefined &&
        engagement.approvals.decided_cy_compilation_fee !== null
          ? engagement.approvals.decided_cy_compilation_fee
          : !hasAudit
          ? engagement.approvals.decided_cy_audit_fee
          : null;
      return resolveUnifiedCategory(
        cat,
        rawComp,
        compStatus,
        compRangeMin,
        compRangeMax,
        compSource,
        true
      );
    }

    if (cat === 'MBRS_CONVERSION_FEE') {
      return resolveUnifiedCategory(
        cat,
        engagement.approvals.decided_mbrs_fee,
        engagement.approvals.decided_mbrs_status,
        engagement.approvals.decided_mbrs_range_min,
        engagement.approvals.decided_mbrs_range_max,
        engagement.approvals.decided_mbrs_source,
        false
      );
    }

    if (cat === 'TAX_FEE') {
      return resolveUnifiedCategory(
        cat,
        engagement.approvals.decided_tax_fee,
        engagement.approvals.decided_tax_status,
        engagement.approvals.decided_tax_range_min,
        engagement.approvals.decided_tax_range_max,
        engagement.approvals.decided_tax_source,
        false
      );
    }

    if (cat === 'MITRS_SUBMISSION_FEE') {
      return resolveUnifiedCategory(
        cat,
        engagement.approvals.decided_mitrs_fee,
        engagement.approvals.decided_mitrs_status,
        engagement.approvals.decided_mitrs_range_min,
        engagement.approvals.decided_mitrs_range_max,
        engagement.approvals.decided_mitrs_source,
        false
      );
    }

    return resolveUnifiedCategory(
      cat,
      engagement.approvals.decided_other_fee,
      engagement.approvals.decided_other_status,
      engagement.approvals.decided_other_range_min,
      engagement.approvals.decided_other_range_max,
      engagement.approvals.decided_other_source,
      false
    );
  });

  // Fallback if Accounts/Finance engagement has no categories selected yet
  if (items.length === 0 && !hasAudit && !hasAccountancy && !hasCompilation) {
    const resolvedFallback = resolveUnifiedCategory(
      'AUDIT_FEE',
      engagement.approvals.decided_cy_audit_fee,
      engagement.approvals.decided_cy_audit_status,
      engagement.approvals.decided_cy_audit_range_min,
      engagement.approvals.decided_cy_audit_range_max,
      engagement.approvals.decided_cy_audit_source,
      true
    );
    items.push({
      ...resolvedFallback,
      label: 'Current Year Engagement Fee',
      shortLabel: 'Confirmed CY Fee',
      pdfRowLabel: 'Confirmed Current Year Fee (RM)',
    });
  }

  const totalConfirmed = items.reduce((sum, item) => sum + item.numericAmount, 0);
  const rangeItems = items.filter((item) => item.decisionMode === 'RANGE');
  const hasRangeFees = rangeItems.length > 0;
  const hasDeferredFees = items.some((item) => item.decisionMode === 'TO_BE_DECIDED');
  const totalRangeMin = rangeItems.reduce((sum, item) => sum + (item.rangeMin ?? 0), 0);
  const totalRangeMax = rangeItems.reduce((sum, item) => sum + (item.rangeMax ?? 0), 0);

  let totalConfirmedDisplay = 'Pending';
  if (isApproved) {
    if (totalConfirmed > 0 && hasRangeFees) {
      totalConfirmedDisplay = `${formatRM(totalConfirmed)} + Range`;
    } else if (totalConfirmed > 0) {
      totalConfirmedDisplay = formatRM(totalConfirmed);
    } else if (hasRangeFees) {
      totalConfirmedDisplay = `${formatRM(totalRangeMin)} ~ ${formatRM(totalRangeMax)}`;
    } else if (hasDeferredFees) {
      totalConfirmedDisplay = 'To be decided later';
    } else {
      totalConfirmedDisplay = formatRM(0);
    }
  }

  return {
    isApproved,
    selectedCategories: orderedCategories,
    items,
    totalConfirmed,
    hasRangeFees,
    hasDeferredFees,
    totalRangeMin,
    totalRangeMax,
    totalConfirmedDisplay,
  };
}

export type QuotationFeeKey =
  | 'audit'
  | 'accountancy'
  | 'compilation'
  | 'mbrs'
  | 'tax'
  | 'mitrs'
  | 'other';

export interface OtherFeeBreakdownOptions {
  includeOther?: boolean;
  otherFeeDescription?: string | null;
}

export interface QuotationRowItem {
  key: QuotationFeeKey;
  label: string;
  tableLabel: string;
  shortLabel: string;
  isRange: boolean;
  fixedAmount: number;
  rangeMin: number;
  rangeMax: number;
  displayText: string;
}

export function isQuotationRowRange(
  quotation: AuditEngagement['quotation'],
  key: QuotationFeeKey
): boolean {
  const legacyRange = quotation.quotation_type === 'GENERAL_RANGE';
  switch (key) {
    case 'audit':
      if (typeof quotation.audit_is_range === 'boolean') return quotation.audit_is_range;
      return legacyRange && (quotation.range_audit_min > 0 || quotation.range_audit_max > 0);
    case 'accountancy':
      if (typeof quotation.accountancy_is_range === 'boolean') return quotation.accountancy_is_range;
      return (
        legacyRange &&
        ((quotation.range_accountancy_min || 0) > 0 || (quotation.range_accountancy_max || 0) > 0)
      );
    case 'compilation':
      if (typeof quotation.compilation_is_range === 'boolean') return quotation.compilation_is_range;
      return (
        legacyRange &&
        ((quotation.range_compilation_min || 0) > 0 || (quotation.range_compilation_max || 0) > 0)
      );
    case 'mbrs':
      if (typeof quotation.mbrs_is_range === 'boolean') return quotation.mbrs_is_range;
      return (
        legacyRange &&
        ((quotation.range_mbrs_min || 0) > 0 || (quotation.range_mbrs_max || 0) > 0)
      );
    case 'tax':
      if (typeof quotation.tax_is_range === 'boolean') return quotation.tax_is_range;
      return legacyRange && (quotation.range_tax_min > 0 || quotation.range_tax_max > 0);
    case 'mitrs':
      if (typeof quotation.mitrs_is_range === 'boolean') return quotation.mitrs_is_range;
      return (
        legacyRange &&
        ((quotation.range_mitrs_min || 0) > 0 || (quotation.range_mitrs_max || 0) > 0)
      );
    case 'other':
      if (typeof quotation.other_is_range === 'boolean') return quotation.other_is_range;
      return (
        legacyRange &&
        ((quotation.range_other_min || 0) > 0 || (quotation.range_other_max || 0) > 0)
      );
  }
}

export function getQuotationRowBreakdown(
  quotation: AuditEngagement['quotation'],
  options?: OtherFeeBreakdownOptions
): QuotationRowItem[] {
  const rows: Array<{
    key: QuotationFeeKey;
    label: string;
    tableLabel: string;
    shortLabel: string;
    fixedAmount: number;
    rangeMin: number;
    rangeMax: number;
  }> = [
    {
      key: 'audit',
      label: 'Quoted Audit Fee',
      tableLabel: 'Quoted Audit Fee (RM)',
      shortLabel: 'Audit',
      fixedAmount: Math.max(0, Number(quotation.fixed_audit_fee) || 0),
      rangeMin: Math.max(0, Number(quotation.range_audit_min) || 0),
      rangeMax: Math.max(0, Number(quotation.range_audit_max) || 0),
    },
    {
      key: 'accountancy',
      label: 'Quoted Accountancy Fee',
      tableLabel: 'Quoted Accountancy Fee (RM)',
      shortLabel: 'Accountancy',
      fixedAmount: Math.max(0, Number(quotation.fixed_accountancy_fee) || 0),
      rangeMin: Math.max(0, Number(quotation.range_accountancy_min) || 0),
      rangeMax: Math.max(0, Number(quotation.range_accountancy_max) || 0),
    },
    {
      key: 'compilation',
      label: 'Quoted Compilation Fee (Unaudit)',
      tableLabel: 'Quoted Compilation Fee (Unaudit) (RM)',
      shortLabel: 'Compilation (Unaudit)',
      fixedAmount: Math.max(0, Number(quotation.fixed_compilation_fee) || 0),
      rangeMin: Math.max(0, Number(quotation.range_compilation_min) || 0),
      rangeMax: Math.max(0, Number(quotation.range_compilation_max) || 0),
    },
    {
      key: 'mbrs',
      label: 'Quoted MBRS Conversion Fee',
      tableLabel: 'Quoted MBRS Conversion Fee (RM)',
      shortLabel: 'MBRS Conversion',
      fixedAmount: Math.max(0, Number(quotation.fixed_mbrs_fee) || 0),
      rangeMin: Math.max(0, Number(quotation.range_mbrs_min) || 0),
      rangeMax: Math.max(0, Number(quotation.range_mbrs_max) || 0),
    },
    {
      key: 'tax',
      label: 'Quoted Tax Fee',
      tableLabel: 'Quoted Tax Fee (RM)',
      shortLabel: 'Tax',
      fixedAmount: Math.max(0, Number(quotation.fixed_tax_fee) || 0),
      rangeMin: Math.max(0, Number(quotation.range_tax_min) || 0),
      rangeMax: Math.max(0, Number(quotation.range_tax_max) || 0),
    },
    {
      key: 'mitrs',
      label: 'Quoted MITRS Submission Fee',
      tableLabel: 'Quoted MITRS Submission Fee (RM)',
      shortLabel: 'MITRS Submission',
      fixedAmount: Math.max(0, Number(quotation.fixed_mitrs_fee) || 0),
      rangeMin: Math.max(0, Number(quotation.range_mitrs_min) || 0),
      rangeMax: Math.max(0, Number(quotation.range_mitrs_max) || 0),
    },
  ];

  if (options?.includeOther) {
    const otherLabel = getOtherFeeDisplayLabel(options.otherFeeDescription);
    rows.push({
      key: 'other',
      label: `Quoted ${otherLabel}`,
      tableLabel: `Quoted ${otherLabel} (RM)`,
      shortLabel: otherLabel,
      fixedAmount: Math.max(0, Number(quotation.fixed_other_fee) || 0),
      rangeMin: Math.max(0, Number(quotation.range_other_min) || 0),
      rangeMax: Math.max(0, Number(quotation.range_other_max) || 0),
    });
  }

  return rows.map((row) => {
    const isRange = isQuotationRowRange(quotation, row.key);
    const displayText = isRange
      ? row.rangeMin > 0 || row.rangeMax > 0
        ? `${formatRM(row.rangeMin)} ~ ${formatRM(row.rangeMax)}`
        : 'N/A'
      : row.fixedAmount > 0
      ? formatRM(row.fixedAmount)
      : 'N/A';
    return {
      ...row,
      isRange,
      displayText,
    };
  });
}

export interface StandardizedFeeRowItem {
  key: QuotationFeeKey;
  label: string;
  tableLabel: string;
  shortLabel: string;
  amount: number;
  isNa: boolean;
  displayText: string;
}

export function getPriorFeesRowBreakdown(
  priorFees: AuditEngagement['prior_fees'],
  options?: OtherFeeBreakdownOptions
): StandardizedFeeRowItem[] {
  const isNewCo = Boolean(priorFees.newly_incorporated);
  const rows: Array<{
    key: QuotationFeeKey;
    label: string;
    tableLabel: string;
    shortLabel: string;
    amount: number;
    isNa: boolean;
    naLabel?: string;
  }> = [
    {
      key: 'audit',
      label: 'Last Year Audit Fee',
      tableLabel: 'Last Year Audit Fee (RM)',
      shortLabel: 'Audit',
      amount: isNewCo ? 0 : Math.max(0, Number(priorFees.py_audit_fee) || 0),
      isNa: isNewCo,
    },
    {
      key: 'accountancy',
      label: 'Last Year Accountancy Fee',
      tableLabel: 'Last Year Accountancy Fee (RM)',
      shortLabel: 'Accountancy',
      amount: isNewCo ? 0 : Math.max(0, Number(priorFees.py_accountancy_fee) || 0),
      isNa: isNewCo,
    },
    {
      key: 'compilation',
      label: 'Last Year Compilation Fee (Unaudit)',
      tableLabel: 'Last Year Compilation Fee (Unaudit) (RM)',
      shortLabel: 'Compilation (Unaudit)',
      amount: isNewCo ? 0 : Math.max(0, Number(priorFees.py_compilation_fee) || 0),
      isNa: isNewCo,
    },
    {
      key: 'mbrs',
      label: 'Last Year MBRS Conversion Fee',
      tableLabel: 'Last Year MBRS Conversion Fee (RM)',
      shortLabel: 'MBRS Conversion',
      amount: isNewCo ? 0 : Math.max(0, Number(priorFees.py_mbrs_fee) || 0),
      isNa: isNewCo,
    },
    {
      key: 'tax',
      label: 'Last Year Tax Fee',
      tableLabel: 'Last Year Tax Fee (RM)',
      shortLabel: 'Tax',
      amount:
        isNewCo || priorFees.tax_agent_external
          ? 0
          : Math.max(0, Number(priorFees.py_tax_fee) || 0),
      isNa: isNewCo || Boolean(priorFees.tax_agent_external),
      naLabel: !isNewCo && priorFees.tax_agent_external ? 'Tax Agent Not Us (N/A)' : undefined,
    },
    {
      key: 'mitrs',
      label: 'Last Year MITRS Submission Fee',
      tableLabel: 'Last Year MITRS Submission Fee (RM)',
      shortLabel: 'MITRS Submission',
      amount:
        isNewCo || priorFees.tax_agent_external
          ? 0
          : Math.max(0, Number(priorFees.py_mitrs_fee) || 0),
      isNa: isNewCo || Boolean(priorFees.tax_agent_external),
      naLabel: !isNewCo && priorFees.tax_agent_external ? 'Tax Agent Not Us (N/A)' : undefined,
    },
  ];

  if (options?.includeOther) {
    const otherLabel = getOtherFeeDisplayLabel(options.otherFeeDescription);
    rows.push({
      key: 'other',
      label: `Last Year ${otherLabel}`,
      tableLabel: `Last Year ${otherLabel} (RM)`,
      shortLabel: otherLabel,
      amount: isNewCo ? 0 : Math.max(0, Number(priorFees.py_other_fee) || 0),
      isNa: isNewCo || Boolean(priorFees.other_na),
    });
  }

  return rows.map(({ naLabel, ...row }) => ({
    ...row,
    displayText: row.isNa
      ? naLabel || 'N/A'
      : row.amount > 0
      ? formatRM(row.amount)
      : 'N/A',
  }));
}

export function isAccountsDoneByTu(
  tuFees?: AuditEngagement['tu_confirmed_fees']
): boolean {
  if (typeof tuFees?.accounts_done_by_tu === 'boolean') {
    return tuFees.accounts_done_by_tu;
  }
  if (!tuFees) return false;
  return (
    (!tuFees.audit_fee_na && (Number(tuFees.audit_fee) || 0) > 0) ||
    (!tuFees.accountancy_fee_na && (Number(tuFees.accountancy_fee) || 0) > 0) ||
    (!tuFees.compilation_fee_na && (Number(tuFees.compilation_fee) || 0) > 0) ||
    (Number(tuFees.mbrs_fee) || 0) > 0 ||
    (!tuFees.tax_fee_na && (Number(tuFees.tax_fee) || 0) > 0) ||
    (Number(tuFees.mitrs_fee) || 0) > 0 ||
    (Number(tuFees.other_fee) || 0) > 0
  );
}

export function getTuConfirmedFeesRowBreakdown(
  tuFees?: AuditEngagement['tu_confirmed_fees'],
  options?: OtherFeeBreakdownOptions
): StandardizedFeeRowItem[] {
  const rows: Array<{
    key: QuotationFeeKey;
    label: string;
    tableLabel: string;
    shortLabel: string;
    amount: number;
    isNa: boolean;
  }> = [
    {
      key: 'audit',
      label: 'TU Confirmed Audit Fee',
      tableLabel: 'TU Confirmed Current Year Audit Fee (RM)',
      shortLabel: 'Audit',
      amount: Math.max(0, Number(tuFees?.audit_fee) || 0),
      isNa: Boolean(tuFees?.audit_fee_na),
    },
    {
      key: 'accountancy',
      label: 'TU Confirmed Accountancy Fee',
      tableLabel: 'TU Confirmed Current Year Accountancy Fee (RM)',
      shortLabel: 'Accountancy',
      amount: Math.max(0, Number(tuFees?.accountancy_fee) || 0),
      isNa: Boolean(tuFees?.accountancy_fee_na),
    },
    {
      key: 'compilation',
      label: 'TU Confirmed Compilation Fee (Unaudit)',
      tableLabel: 'TU Confirmed Current Year Compilation Fee (Unaudit) (RM)',
      shortLabel: 'Compilation (Unaudit)',
      amount: Math.max(0, Number(tuFees?.compilation_fee) || 0),
      isNa: Boolean(tuFees?.compilation_fee_na),
    },
    {
      key: 'mbrs',
      label: 'TU Confirmed MBRS Conversion Fee',
      tableLabel: 'TU Confirmed Current Year MBRS Conversion Fee (RM)',
      shortLabel: 'MBRS Conversion',
      amount: Math.max(0, Number(tuFees?.mbrs_fee) || 0),
      isNa: false,
    },
    {
      key: 'tax',
      label: 'TU Confirmed Tax Fee',
      tableLabel: 'TU Confirmed Current Year Tax Fee (RM)',
      shortLabel: 'Tax',
      amount: Math.max(0, Number(tuFees?.tax_fee) || 0),
      isNa: Boolean(tuFees?.tax_fee_na),
    },
    {
      key: 'mitrs',
      label: 'TU Confirmed MITRS Submission Fee',
      tableLabel: 'TU Confirmed Current Year MITRS Submission Fee (RM)',
      shortLabel: 'MITRS Submission',
      amount: Math.max(0, Number(tuFees?.mitrs_fee) || 0),
      isNa: false,
    },
  ];

  if (options?.includeOther) {
    const otherLabel = getOtherFeeDisplayLabel(options.otherFeeDescription);
    rows.push({
      key: 'other',
      label: `TU Confirmed ${otherLabel}`,
      tableLabel: `TU Confirmed Current Year ${otherLabel} (RM)`,
      shortLabel: otherLabel,
      amount: Math.max(0, Number(tuFees?.other_fee) || 0),
      isNa: false,
    });
  }

  return rows.map((row) => ({
    ...row,
    displayText: !row.isNa && row.amount > 0 ? formatRM(row.amount) : '—',
  }));
}




