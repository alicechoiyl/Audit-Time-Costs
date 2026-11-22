import type {
  ActingCapacity,
  AuditEngagement,
  Department,
  EngagementStatus,
  ExecutorTier,
  MilestoneStep,
  Rpg7ScaleResult,
  Rpg7Summary,
  Rpg7TierBreakdown,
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

/**
 * Determine Active Engagement Fee pool for allowable fieldwork hour calculation:
 * Uses Decided CY Fee (if set), or Fixed Quoted Fee (if fixed quote issued),
 * otherwise Prior Year Audit Fee (+ Prior Year Tax Fee if handled by firm).
 */
export function computeActiveEngagementFee(eng: {
  prior_fees: AuditEngagement['prior_fees'];
  quotation: AuditEngagement['quotation'];
  approvals?: Partial<AuditEngagement['approvals']>;
}): number {
  if (eng.approvals?.decided_cy_audit_fee && eng.approvals.decided_cy_audit_fee > 0) {
    const taxPool =
      eng.prior_fees.tax_handled_by_firm && !eng.prior_fees.tax_agent_external
        ? Math.max(0, eng.prior_fees.py_tax_fee || 0)
        : 0;
    return eng.approvals.decided_cy_audit_fee + taxPool;
  }

  if (
    eng.quotation.quotation_issued &&
    eng.quotation.quotation_type === 'FIXED' &&
    eng.quotation.fixed_audit_fee > 0
  ) {
    const taxQuote = eng.quotation.tax_included ? Math.max(0, eng.quotation.fixed_tax_fee || 0) : 0;
    return eng.quotation.fixed_audit_fee + taxQuote;
  }

  const pyAudit = eng.prior_fees.newly_incorporated
    ? 0
    : Math.max(0, eng.prior_fees.py_audit_fee || 0);
  const pyTax =
    eng.prior_fees.tax_handled_by_firm && !eng.prior_fees.tax_agent_external
      ? Math.max(0, eng.prior_fees.py_tax_fee || 0)
      : 0;

  return pyAudit + pyTax;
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

  return {
    basis,
    inputAmount: safeAmount,
    recommendedFee: Math.round(totalFee),
    isNegotiableFloor: false,
    floorThreshold,
    breakdown,
  };
}

/**
 * MIA RPG 7 (Revised) — Total Operating Expenses Progressive Scale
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

  return {
    basis: 'Total Operating Expenses',
    inputAmount: safeAmount,
    recommendedFee: Math.round(totalFee),
    isNegotiableFloor: false,
    floorThreshold: 2_000_000,
    breakdown,
  };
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

  const scales = [revenue, assets, expenses];
  const highestBenchmark = scales.reduce((best, curr) =>
    curr.recommendedFee > best.recommendedFee ? curr : best
  );

  const shortfallVsPy = Math.max(0, highestBenchmark.recommendedFee - pyAuditFee);
  const recoveryPercent =
    highestBenchmark.recommendedFee > 0
      ? (pyAuditFee / highestBenchmark.recommendedFee) * 100
      : 0;

  return {
    revenue,
    expenses,
    assets,
    highestBenchmark,
    shortfallVsPy,
    recoveryPercent,
  };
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
