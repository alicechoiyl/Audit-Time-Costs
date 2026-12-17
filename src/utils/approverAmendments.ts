import type {
  ApproverAmendmentEntry,
  AuditEngagement,
  StaffMember,
} from '../types/audit';
import {
  ACTING_CAPACITY_RATES,
  formatDateDisplay,
  formatRM,
  getPriorFeesRowBreakdown,
  getQuotationRowBreakdown,
  getSelectedTargetFeeCategories,
  getTargetFeeCategoriesLabel,
  getTuConfirmedFeesRowBreakdown,
  isAccountsDoneByTu,
} from './rpg7';
import { hasRole } from './permissions';

export const LETTER_METADATA_FIELD_LABELS = new Set<string>([
  'Company Registration Number',
  'Year Started Handling Audit',
  'Address Line 1',
  'Address Line 2',
  'Address Line 3',
  'Address Line 4',
]);

/**
 * Returns only material engagement/fee amendments, excluding letter-preparation
 * client particulars (Registration No., Year Started Handling Audit, Address Lines 1-4).
 */
export function getMaterialAmendments(
  entries: ApproverAmendmentEntry[] | undefined | null
): ApproverAmendmentEntry[] {
  return (entries || []).filter((e) => !LETTER_METADATA_FIELD_LABELS.has(e.field_label));
}

function formatTimestampLabel(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-MY', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getApproverRoleLabel(
  actor: StaffMember,
  stage: 'PENDING_LEVEL_1' | 'PENDING_LEVEL_2'
): ApproverAmendmentEntry['actor_role_label'] {
  if (stage === 'PENDING_LEVEL_1') {
    return hasRole(actor, 'MANAGER') ? 'Level 1 Manager' : 'System Admin';
  }
  return hasRole(actor, 'PARTNER') ? 'Level 2 Partner' : 'System Admin';
}

function formatTextValue(val: string | undefined | null): string {
  const trimmed = (val || '').trim();
  return trimmed || '(blank)';
}

function formatDateValue(val: string | undefined | null): string {
  if (!val) return '(blank)';
  return formatDateDisplay(val);
}

function formatBoolValue(val: boolean | undefined): string {
  return val ? 'Yes' : 'No';
}

function resolveStaffNames(ids: string[] | undefined, roster: StaffMember[]): string {
  const list = ids || [];
  if (list.length === 0) return '(none)';
  return list
    .map((id) => roster.find((s) => s.id === id)?.name || id)
    .sort()
    .join(', ');
}

export function computeApproverAmendments(
  before: AuditEngagement,
  after: AuditEngagement,
  actor: StaffMember,
  roster: StaffMember[],
  stage: 'PENDING_LEVEL_1' | 'PENDING_LEVEL_2',
  timestamp: string = new Date().toISOString()
): ApproverAmendmentEntry[] {
  const roleLabel = getApproverRoleLabel(actor, stage);
  const formattedTs = formatTimestampLabel(timestamp);
  const entries: ApproverAmendmentEntry[] = [];

  const pushDiff = (fieldLabel: string, oldDisplay: string, newDisplay: string) => {
    if (oldDisplay === newDisplay) return;
    entries.push({
      id: `amd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp,
      actor_id: actor.id,
      actor_name: actor.name,
      actor_role_label: roleLabel,
      stage,
      field_label: fieldLabel,
      old_value: oldDisplay,
      new_value: newDisplay,
      summary: `Amended by ${actor.name} (${roleLabel}) on ${formattedTs}: ${fieldLabel} changed from ${oldDisplay} to ${newDisplay}`,
    });
  };

  // 01. Job Commencement Profile
  if (before.department === 'AUDIT' || after.department === 'AUDIT') {
    pushDiff(
      'File Number',
      formatTextValue(before.client_info.file_number),
      formatTextValue(after.client_info.file_number)
    );
  }
  pushDiff(
    "Company's Name",
    formatTextValue(before.client_info.client_name),
    formatTextValue(after.client_info.client_name)
  );
  pushDiff(
    'Financial Year End (FYE)',
    formatDateValue(before.client_info.fye_date),
    formatDateValue(after.client_info.fye_date)
  );
  pushDiff(
    'Industry Classification',
    formatTextValue(before.client_info.industry),
    formatTextValue(after.client_info.industry)
  );
  const beforeHasOther = getSelectedTargetFeeCategories(before).includes('OTHER_FEE');
  const afterHasOther = getSelectedTargetFeeCategories(after).includes('OTHER_FEE');
  const includeOtherDiff = beforeHasOther || afterHasOther;
  const otherDescForDiff =
    after.client_info.other_fee_description?.trim() ||
    before.client_info.other_fee_description?.trim() ||
    '';

  pushDiff(
    'Fee Type to be Confirmed',
    getTargetFeeCategoriesLabel(
      getSelectedTargetFeeCategories(before),
      before.client_info.other_fee_description
    ),
    getTargetFeeCategoriesLabel(
      getSelectedTargetFeeCategories(after),
      after.client_info.other_fee_description
    )
  );
  if (includeOtherDiff) {
    pushDiff(
      'Specify Other Fee Name',
      formatTextValue(before.client_info.other_fee_description),
      formatTextValue(after.client_info.other_fee_description)
    );
  }

  // Note: Letter-preparation client particulars (Company Registration Number,
  // Year Started Handling Audit, and Address Lines 1–4) are intentionally excluded
  // from material fee/budget amendments so they can be updated freely at any stage.

  // 02. Part A — Comparative Financial Figures
  pushDiff(
    'Total Revenue (CY)',
    formatRM(before.financials.cy_revenue),
    formatRM(after.financials.cy_revenue)
  );
  pushDiff(
    'Total Revenue (PY)',
    formatRM(before.financials.py_revenue),
    formatRM(after.financials.py_revenue)
  );
  pushDiff(
    'Total Assets (CY)',
    formatRM(before.financials.cy_assets),
    formatRM(after.financials.cy_assets)
  );
  pushDiff(
    'Total Assets (PY)',
    formatRM(before.financials.py_assets),
    formatRM(after.financials.py_assets)
  );
  pushDiff(
    'Total Expenses (CY)',
    formatRM(before.financials.cy_expenses),
    formatRM(after.financials.cy_expenses)
  );
  pushDiff(
    'Total Expenses (PY)',
    formatRM(before.financials.py_expenses),
    formatRM(after.financials.py_expenses)
  );

  // 02. Part B — Last Year Fees
  pushDiff(
    'Newly Incorporated Company?',
    formatBoolValue(before.prior_fees.newly_incorporated),
    formatBoolValue(after.prior_fees.newly_incorporated)
  );
  if (!before.prior_fees.newly_incorporated || !after.prior_fees.newly_incorporated) {
    pushDiff(
      'Tax Agent Not Us',
      formatBoolValue(before.prior_fees.tax_agent_external),
      formatBoolValue(after.prior_fees.tax_agent_external)
    );
    const beforePriorRows = getPriorFeesRowBreakdown(before.prior_fees, {
      includeOther: includeOtherDiff,
      otherFeeDescription: otherDescForDiff,
    });
    const afterPriorRows = getPriorFeesRowBreakdown(after.prior_fees, {
      includeOther: includeOtherDiff,
      otherFeeDescription: otherDescForDiff,
    });
    beforePriorRows.forEach((bRow, idx) => {
      const aRow = afterPriorRows[idx];
      if (!aRow) return;
      pushDiff(bRow.label, bRow.displayText, aRow.displayText);
    });
  }

  // 02. Part C — Current Year Quotation
  pushDiff(
    'Current Year Quotation Issued',
    formatBoolValue(before.quotation.quotation_issued),
    formatBoolValue(after.quotation.quotation_issued)
  );
  if (before.quotation.quotation_issued || after.quotation.quotation_issued) {
    const beforeRows = getQuotationRowBreakdown(before.quotation, {
      includeOther: includeOtherDiff,
      otherFeeDescription: otherDescForDiff,
    });
    const afterRows = getQuotationRowBreakdown(after.quotation, {
      includeOther: includeOtherDiff,
      otherFeeDescription: otherDescForDiff,
    });
    beforeRows.forEach((bRow, idx) => {
      const aRow = afterRows[idx];
      if (!aRow) return;
      const beforeSummary = `${bRow.isRange ? 'Range' : 'Fixed'}: ${bRow.displayText}`;
      const afterSummary = `${aRow.isRange ? 'Range' : 'Fixed'}: ${aRow.displayText}`;
      pushDiff(bRow.label, beforeSummary, afterSummary);
    });
  }

  // Part D — TU Confirmed Current Year Fee (All Departments)
  const beforeTuDone = isAccountsDoneByTu(before.tu_confirmed_fees);
  const afterTuDone = isAccountsDoneByTu(after.tu_confirmed_fees);
  pushDiff(
    'Accounts done by TU dept?',
    formatBoolValue(beforeTuDone),
    formatBoolValue(afterTuDone)
  );
  if (beforeTuDone || afterTuDone) {
    const beforeTuRows = getTuConfirmedFeesRowBreakdown(before.tu_confirmed_fees, {
      includeOther: includeOtherDiff,
      otherFeeDescription: otherDescForDiff,
    });
    const afterTuRows = getTuConfirmedFeesRowBreakdown(after.tu_confirmed_fees, {
      includeOther: includeOtherDiff,
      otherFeeDescription: otherDescForDiff,
    });
    beforeTuRows.forEach((bRow, idx) => {
      const aRow = afterTuRows[idx];
      if (!aRow) return;
      pushDiff(bRow.label, bRow.displayText, aRow.displayText);
    });
  }

  // Supporting Documents (added / removed)
  const beforeDocIds = new Set(before.documents.map((d) => d.id));
  const afterDocIds = new Set(after.documents.map((d) => d.id));
  const addedDocs = after.documents.filter((d) => !beforeDocIds.has(d.id));
  const removedDocs = before.documents.filter((d) => !afterDocIds.has(d.id));
  if (addedDocs.length > 0 || removedDocs.length > 0) {
    const oldFiles = removedDocs.length > 0 ? removedDocs.map((d) => d.file_name).join(', ') : '(none removed)';
    const newFiles = addedDocs.length > 0 ? addedDocs.map((d) => d.file_name).join(', ') : '(none added)';
    pushDiff(
      'Supporting Documents',
      removedDocs.length > 0 ? `Removed: ${oldFiles}` : `${before.documents.length} file(s)`,
      addedDocs.length > 0 ? `Added: ${newFiles}` : `${after.documents.length} file(s)`
    );
  }

  // 03. Engagement Team (All Departments: Audit, Accounts, Finance)
  pushDiff(
    'Executor(s)',
    resolveStaffNames(before.team_assignment.pic_ids, roster),
    resolveStaffNames(after.team_assignment.pic_ids, roster)
  );
  pushDiff(
    '1st Reviewer (Supervisor)',
    resolveStaffNames(before.team_assignment.first_reviewer_ids, roster),
    resolveStaffNames(after.team_assignment.first_reviewer_ids, roster)
  );
  pushDiff(
    '2nd Reviewer (Manager)',
    resolveStaffNames(before.team_assignment.second_reviewer_ids, roster),
    resolveStaffNames(after.team_assignment.second_reviewer_ids, roster)
  );
  pushDiff(
    'Final Reviewer (Partner)',
    resolveStaffNames(
      before.team_assignment.final_reviewer_ids?.length
        ? before.team_assignment.final_reviewer_ids
        : before.team_assignment.partner_id
        ? [before.team_assignment.partner_id]
        : [],
      roster
    ),
    resolveStaffNames(
      after.team_assignment.final_reviewer_ids?.length
        ? after.team_assignment.final_reviewer_ids
        : after.team_assignment.partner_id
        ? [after.team_assignment.partner_id]
        : [],
      roster
    )
  );

  // 04. 26-Section Time Budget & Milestones (Audit Only)
  if (before.department === 'AUDIT' || after.department === 'AUDIT') {

    const beforeSectionsMap = new Map(
      before.time_budget.sections.map((s) => [s.section_code, s])
    );
    after.time_budget.sections.forEach((sec) => {
      const prev = beforeSectionsMap.get(sec.section_code);
      if (!prev) return;
      if (prev.planned_hours !== sec.planned_hours) {
        pushDiff(
          `Section ${sec.section_code} (${sec.section_name}) Planned Hours`,
          `${prev.planned_hours.toFixed(1)} hrs`,
          `${sec.planned_hours.toFixed(1)} hrs`
        );
      }
      if (prev.assigned_role !== sec.assigned_role) {
        pushDiff(
          `Section ${sec.section_code} (${sec.section_name}) Assigned Capacity`,
          ACTING_CAPACITY_RATES[prev.assigned_role]?.shortLabel || prev.assigned_role,
          ACTING_CAPACITY_RATES[sec.assigned_role]?.shortLabel || sec.assigned_role
        );
      }
    });

    pushDiff(
      'Job Commence Date',
      formatDateValue(before.schedule.commencement_date),
      formatDateValue(after.schedule.commencement_date)
    );
    pushDiff(
      'Target Completion Date',
      formatDateValue(before.schedule.target_completion_date),
      formatDateValue(after.schedule.target_completion_date)
    );
    pushDiff(
      'Independence Declaration Date',
      formatDateValue(before.independence.declaration_date),
      formatDateValue(after.independence.declaration_date)
    );
  }

  return entries;
}
