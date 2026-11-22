import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ActingCapacity, AuditEngagement, TimeCostEntry } from '../types/audit';
import { getStoredDepartmentRoster } from '../data/roster';
import {
  ACTING_CAPACITY_RATES,
  calculateRpg7Summary,
  calculateWorkingDaysBetween,
  calculateYoYPercent,
  formatDateDisplay,
  formatPercent,
  formatRM,
  getCapacityShortLabel,
  getChargeRateForCapacity,
  getDepartmentLabel,
  getStatusLabel,
} from './rpg7';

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
    roster.find((s) => s.roles.includes('MANAGER') && s.is_active)?.name ||
    'Audit Manager';

  const partnerLabel =
    engagement.approvals.partner_approver_name ||
    ta.partner_name ||
    roster.find((s) => s.roles.includes('PARTNER') && s.is_active)?.name ||
    'Managing Partner';

  return { picLabel, firstRevLabel, secondRevLabel, managerLabel, partnerLabel };
}

export function exportEngagementBudgetPdf(
  engagement: AuditEngagement,
  timeEntries: TimeCostEntry[] = []
): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const isAudit = engagement.department === 'AUDIT';

  // Exact Brand Palette
  const charcoal: [number, number, number] = [48, 56, 65]; // #303841
  const teal: [number, number, number] = [118, 171, 174]; // #76ABAE
  const cream: [number, number, number] = [239, 232, 221]; // #EFE8DD
  const slate600: [number, number, number] = [71, 85, 105];
  const borderGray: [number, number, number] = [203, 213, 225];

  const { picLabel, firstRevLabel, secondRevLabel, managerLabel, partnerLabel } =
    getEngagementTeamLabels(engagement);

  const engEntries = timeEntries.filter((e) => e.engagement_id === engagement.engagement_id);

  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const revYoY = calculateYoYPercent(
    engagement.financials.cy_revenue,
    engagement.financials.py_revenue
  );
  const assetsYoY = calculateYoYPercent(
    engagement.financials.cy_assets,
    engagement.financials.py_assets
  );
  const opexYoY = calculateYoYPercent(
    engagement.financials.cy_expenses,
    engagement.financials.py_expenses
  );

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

  const generatedAt = new Date().toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // --- Firm Letterhead Header ---
  let y = 13;
  doc.setFillColor(...charcoal);
  doc.rect(margin, y, contentWidth, 2.5, 'F');
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...charcoal);
  doc.text('TIME COST & ENGAGEMENT BUDGET SHEET', margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...teal);
  doc.text(`${getDepartmentLabel(engagement.department).toUpperCase()} DEPARTMENT`, pageWidth - margin, y, {
    align: 'right',
  });

  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...slate600);
  doc.text('Standard SS V4 & V5 Guideline · MIA RPG 7 Benchmark Compliance', margin, y);
  doc.text(
    `Ref: ${engagement.engagement_id} · Status: ${getStatusLabel(engagement.status)}`,
    pageWidth - margin,
    y,
    { align: 'right' }
  );

  y += 3.5;
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  const drawSectionHeading = (title: string, currentY: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...charcoal);
    doc.text(title, margin, currentY);
    return currentY + 2.5;
  };

  // --- 1. Engagement Summary & Financials ---
  y = drawSectionHeading('1. CLIENT PROFILE, FEE POOL & RECOMMENDED HOURS COMPUTATION', y);
  const teamRows = isAudit
    ? [
        ['Job PIC(s)', picLabel, '1st Reviewer(s)', firstRevLabel],
        ['2nd Reviewer(s)', secondRevLabel, 'Level 1 Manager', managerLabel],
      ]
    : [['Assigned Executor(s)', picLabel, 'Approval Routing', 'Direct to Partner (Level 1 Bypassed)']];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: charcoal,
      lineColor: borderGray,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: cream, cellWidth: 36 },
      1: { cellWidth: 55 },
      2: { fontStyle: 'bold', fillColor: cream, cellWidth: 36 },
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
        'Registration No.',
        engagement.client_info.registration_no || '—',
        'Newly Incorporated?',
        engagement.prior_fees.newly_incorporated ? 'Yes (PY Fee N/A)' : 'No',
      ],
      ...teamRows,
      [
        'Active Fee Pool (A)',
        formatRM(engagement.time_budget.active_engagement_fee),
        '70% Fieldwork Allocation',
        formatRM(Math.round(engagement.time_budget.active_engagement_fee * 0.7)),
      ],
      [
        'Total Allowable Hours (C)',
        `${engagement.time_budget.total_allowable_hours.toFixed(1)} hrs (@ RM ${engagement.time_budget.charge_out_rate}/hr)`,
        '10% Clear Review / 90% Cap',
        `${engagement.time_budget.clear_review_reserve_hours.toFixed(
          1
        )}h reserve / ${engagement.time_budget.allowed_hours_cap.toFixed(1)}h max`,
      ],
      [
        'CY Revenue / RPG 7 Max',
        `${formatRM(engagement.financials.cy_revenue)} (${formatPercent(revYoY)})`,
        'MIA RPG 7 Min Benchmark',
        `${formatRM(rpg7.highestBenchmark.recommendedFee)} (${rpg7.highestBenchmark.basis})`,
      ],
      [
        'Total Assets / OpEx YoY',
        `${formatRM(engagement.financials.cy_assets)} (${formatPercent(assetsYoY)})`,
        'OpEx YoY Change',
        `${formatRM(engagement.financials.cy_expenses)} (${formatPercent(opexYoY)})`,
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // --- 2. Audit Milestone Schedule (AUDIT ONLY) ---
  if (isAudit && engagement.schedule.milestone_items.length > 0) {
    y = drawSectionHeading('2. AUDIT JOB MILESTONE SCHEDULE (SEQUENTIAL WORKING DAYS)', y);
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

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: charcoal, textColor: [255, 255, 255], fontSize: 7.5 },
      styles: { fontSize: 7.5, cellPadding: 1.8, textColor: charcoal, lineColor: borderGray },
      head: [['Milestone Stage', 'Expected Date', '1st Ext (Mgr)', '2nd Ext (Partner)', 'Actual Date']],
      body: [
        [
          `Fieldwork (${workingDays} work days)`,
          `${formatDateDisplay(engagement.schedule.commencement_date)} → ${formatDateDisplay(
            engagement.schedule.target_completion_date
          )}`,
          '—',
          '—',
          '—',
        ],
        ...mileRows,
      ],
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // --- 3. Time Cost Breakdown by Personnel Tier ---
  const tierSectionNumber = isAudit ? '3' : '2';
  y = drawSectionHeading(`${tierSectionNumber}. TIME COST BREAKDOWN BY PERSONNEL TIER`, y);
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

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: charcoal, textColor: [255, 255, 255], fontSize: 7.5 },
    footStyles: { fillColor: cream, textColor: charcoal, fontStyle: 'bold', fontSize: 7.5 },
    styles: { fontSize: 7.5, cellPadding: 1.8, textColor: charcoal, lineColor: borderGray },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
    head: [['Personnel Tier', 'Rate', 'Planned Hrs', 'Planned RM', 'Actual Hrs', 'Actual RM', 'Var. Hrs']],
    body: tierRows,
    foot: [
      [
        'TOTAL ALL PERSONNEL TIERS',
        '',
        totalPlannedHours.toFixed(1),
        formatRM(totalPlannedCost),
        totalActualHours.toFixed(1),
        formatRM(totalActualCost),
        `${(totalPlannedHours - totalActualHours).toFixed(1)}h`,
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // --- 4. Work Area / Section Planned vs Actual ---
  if (y > pageHeight - 60) {
    doc.addPage();
    y = 16;
  }
  const areaSectionNumber = isAudit ? '4' : '3';
  y = drawSectionHeading(
    `${areaSectionNumber}. TIME COST BREAKDOWN BY ${isAudit ? 'AUDIT AREA / SECTION' : 'WORK AREA'}`,
    y
  );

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

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 18 },
    theme: 'striped',
    headStyles: { fillColor: charcoal, textColor: [255, 255, 255], fontSize: 7.5 },
    footStyles: { fillColor: cream, textColor: charcoal, fontStyle: 'bold', fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.5, textColor: charcoal, lineColor: borderGray },
    columnStyles: {
      0: { cellWidth: 14, fontStyle: 'bold' },
      1: { cellWidth: 66 },
      2: { cellWidth: 26 },
      3: { cellWidth: 17, halign: 'right' },
      4: { cellWidth: 21, halign: 'right' },
      5: { cellWidth: 17, halign: 'right' },
      6: { cellWidth: 21, halign: 'right', fontStyle: 'bold' },
    },
    head: [['Code', 'Work Area / Section', 'Tier', 'Plan Hrs', 'Plan RM', 'Act Hrs', 'Act RM']],
    body: sectionBody,
    foot: [
      [
        '',
        'TOTAL WORK AREAS',
        `Cap ${engagement.time_budget.allowed_hours_cap.toFixed(1)}h`,
        totalPlannedHours.toFixed(1),
        formatRM(totalPlannedCost),
        totalActualHours.toFixed(1),
        formatRM(totalActualCost),
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 7;

  // --- 5. Stage-Gated Signature Block ---
  if (y + 44 > pageHeight - 16) {
    doc.addPage();
    y = 18;
  }
  const sigSectionNumber = isAudit ? '5' : '4';
  y = drawSectionHeading(`${sigSectionNumber}. DIGITAL AUTHORIZATION & SIGNATURE RECORD`, y);

  // Stage-gated digital signature visibility rules:
  // - Submitter signature: ONLY after submitted (blank in DRAFT or RETURNED)
  // - Level 1 Approver signature: AUDIT ONLY & ONLY after Level 1 approval; completely omitted for Accounts & Finance
  // - Level 2 Approver signature: ONLY after Level 2 approval (includes CY Fee & MBRS Fee)
  const isSubmittedState =
    engagement.status === 'PENDING_LEVEL_1' ||
    engagement.status === 'PENDING_LEVEL_2' ||
    engagement.status === 'APPROVED_COMPLETED';

  const sigBoxes: {
    header: string;
    signed: boolean;
    signerName: string;
    detail1: string;
    detail2: string;
  }[] = [
    {
      header: 'Submitted By (Executor)',
      signed: isSubmittedState && Boolean(engagement.approvals.submitted_by_name),
      signerName: isSubmittedState
        ? engagement.approvals.submitted_by_name || picLabel
        : 'Pending Submission',
      detail1: isSubmittedState
        ? engagement.approvals.submitted_by_tier_label || 'Executor'
        : `Status: ${getStatusLabel(engagement.status)}`,
      detail2: isSubmittedState && engagement.approvals.submitted_at
        ? `Signed: ${formatDateDisplay(engagement.approvals.submitted_at)}`
        : 'Signature withheld until submitted',
    },
  ];

  if (isAudit) {
    sigBoxes.push({
      header: 'Level 1 Approved By (Manager)',
      signed: engagement.approvals.manager_approved,
      signerName: engagement.approvals.manager_approved
        ? engagement.approvals.manager_approver_name || managerLabel
        : 'Pending Level 1 Approval',
      detail1: engagement.approvals.manager_approved
        ? '1st-Level Audit Manager Verification'
        : 'Awaiting Manager Review',
      detail2:
        engagement.approvals.manager_approved && engagement.approvals.manager_approved_at
          ? `Signed: ${formatDateDisplay(engagement.approvals.manager_approved_at)}`
          : 'Not yet approved',
    });
  }

  sigBoxes.push({
    header: 'Level 2 Approved By (Partner)',
    signed: engagement.approvals.partner_approved,
    signerName: engagement.approvals.partner_approved
      ? engagement.approvals.partner_approver_name || partnerLabel
      : 'Pending Level 2 Approval',
    detail1:
      engagement.approvals.partner_approved && engagement.approvals.decided_cy_audit_fee !== null
        ? `CY Fee: ${formatRM(engagement.approvals.decided_cy_audit_fee)} · MBRS: ${formatRM(
            engagement.approvals.decided_mbrs_fee ?? 0
          )}`
        : 'Awaiting Partner Fee Decision',
    detail2:
      engagement.approvals.partner_approved && engagement.approvals.partner_approved_at
        ? `Signed: ${formatDateDisplay(engagement.approvals.partner_approved_at)}`
        : 'Not yet approved',
  });

  const gap = 4;
  const boxWidth = (contentWidth - gap * (sigBoxes.length - 1)) / sigBoxes.length;

  sigBoxes.forEach((box, idx) => {
    const x = margin + idx * (boxWidth + gap);
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.3);
    doc.rect(x, y, boxWidth, 34);

    doc.setFillColor(...charcoal);
    doc.rect(x, y, boxWidth, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text(box.header, x + 2.5, y + 4.4);

    if (box.signed) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(...teal);
      doc.text(`/s/ ${box.signerName}`, x + 3, y + 16);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text('[ Awaiting Digital Signature ]', x + 3, y + 16);
    }

    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.25);
    doc.line(x + 3, y + 19.5, x + boxWidth - 3, y + 19.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...charcoal);
    const trimmed =
      box.signerName.length > 34 ? `${box.signerName.slice(0, 32)}...` : box.signerName;
    doc.text(trimmed, x + 3, y + 23.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...slate600);
    doc.text(box.detail1, x + 3, y + 27.5);
    doc.text(box.detail2, x + 3, y + 31.2);
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...slate600);
    doc.text(
      `Time Costs & Budget Sheet · ${engagement.engagement_id} · Generated ${generatedAt}`,
      margin,
      pageHeight - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const safeClient = (engagement.client_info.client_name || 'Engagement')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const filename = `${engagement.engagement_id}_${safeClient || 'TimeCost'}_Sheet.pdf`;
  doc.save(filename);
  return filename;
}
