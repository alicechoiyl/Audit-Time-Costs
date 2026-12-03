import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { DeletedSubmissionBackup } from '../types/audit';
import {
  calculateRpg7Summary,
  formatDateDisplay,
  formatRM,
  getCapacityShortLabel,
  getChargeRateForCapacity,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getSafeReferenceFilenamePart,
  getStatusLabel,
} from './rpg7';

function buildBackupFilenameBase(backup: DeletedSubmissionBackup): string {
  const safeRef = getSafeReferenceFilenamePart(backup.engagement_snapshot);
  const safeClient = (backup.client_name || 'Engagement')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const datePart = (backup.deleted_at || new Date().toISOString()).slice(0, 10);
  return `BACKUP_${safeRef}_${safeClient || 'Submission'}_${datePart}`;
}

export function exportDeletedSubmissionBackupJson(backup: DeletedSubmissionBackup): string {
  const filename = `${buildBackupFilenameBase(backup)}.json`;
  const payload = {
    archive_schema_version: '1.0',
    exported_at: new Date().toISOString(),
    firm_entity: getDepartmentFirmEntity(backup.department).displayWithReg,
    backup_record: backup,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function exportDeletedSubmissionBackupPdf(backup: DeletedSubmissionBackup): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const eng = backup.engagement_snapshot;
  const entries = backup.time_entries_snapshot || [];
  const firmEntity = getDepartmentFirmEntity(backup.department);
  const isAudit = backup.department === 'AUDIT';

  const charcoal: [number, number, number] = [48, 56, 65];
  const teal: [number, number, number] = [118, 171, 174];
  const coral: [number, number, number] = [255, 87, 34];
  const cream: [number, number, number] = [239, 232, 221];
  const slate600: [number, number, number] = [71, 85, 105];
  const borderGray: [number, number, number] = [203, 213, 225];

  const rpg7 = calculateRpg7Summary(
    eng.financials.cy_revenue,
    eng.financials.cy_assets,
    eng.financials.cy_expenses,
    eng.prior_fees.py_audit_fee
  );

  let y = 13;
  doc.setFillColor(...coral);
  doc.rect(margin, y, contentWidth, 2.5, 'F');
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...charcoal);
  doc.text(`${firmEntity.headerTitle} · DELETED SUBMISSION BACKUP ARCHIVE`, margin, y);

  y += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...slate600);
  doc.text(
    isAudit
      ? 'Chartered Accountants (M) · System Admin Soft-Delete Compliance Archive'
      : `TJW Group · ${getDepartmentLabel(backup.department)} Department · System Admin Backup Archive`,
    margin,
    y
  );
  doc.text(`Backup ID: ${backup.backup_id}`, pageWidth - margin, y, { align: 'right' });

  y += 3.5;
  doc.setDrawColor(...borderGray);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  const drawHeading = (title: string, currentY: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...charcoal);
    doc.text(title, margin, currentY);
    return currentY + 2.5;
  };

  // 1. Deletion Audit Metadata
  y = drawHeading('1. PARTNER DELETION METADATA & ARCHIVE RECORD', y);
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
      0: { fontStyle: 'bold', fillColor: cream, cellWidth: 38 },
      1: { cellWidth: 53 },
      2: { fontStyle: 'bold', fillColor: cream, cellWidth: 38 },
      3: { cellWidth: 53 },
    },
    body: [
      ['Client Company', backup.client_name, 'Job Reference', backup.job_ref],
      [
        'Entity / Department',
        `${firmEntity.displayWithReg} (${getDepartmentLabel(backup.department)})`,
        'Status Before Deletion',
        getStatusLabel(backup.previous_status),
      ],
      [
        'Deleted By (Partner)',
        `${backup.deleted_by_name} (${backup.deleted_by_role})`,
        'Deletion Timestamp',
        new Date(backup.deleted_at).toLocaleString('en-MY'),
      ],
      [
        { content: 'Mandatory Deletion Reason', styles: { fontStyle: 'bold', fillColor: cream } },
        { content: backup.deletion_reason, colSpan: 3 },
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 2. Financial & Fee Snapshot
  y = drawHeading('2. FINANCIAL PROFILE, FEES & APPROVAL HISTORY SNAPSHOT', y);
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
      0: { fontStyle: 'bold', fillColor: cream, cellWidth: 38 },
      1: { cellWidth: 53 },
      2: { fontStyle: 'bold', fillColor: cream, cellWidth: 38 },
      3: { cellWidth: 53 },
    },
    body: [
      [
        'Financial Year End',
        formatDateDisplay(eng.client_info.fye_date),
        'Registration No.',
        eng.client_info.registration_no || '—',
      ],
      [
        'CY / PY Revenue',
        `${formatRM(eng.financials.cy_revenue)} / ${formatRM(eng.financials.py_revenue)}`,
        'CY / PY Total Assets',
        `${formatRM(eng.financials.cy_assets)} / ${formatRM(eng.financials.py_assets)}`,
      ],
      [
        'CY / PY OpEx',
        `${formatRM(eng.financials.cy_expenses)} / ${formatRM(eng.financials.py_expenses)}`,
        'MIA RPG 7 Minimum',
        `${formatRM(rpg7.highestBenchmark.recommendedFee)} (${rpg7.highestBenchmark.basis})`,
      ],
      [
        'PY Audit / Active Pool',
        `${formatRM(eng.prior_fees.py_audit_fee)} / ${formatRM(eng.time_budget.active_engagement_fee)}`,
        'Decided CY / MBRS Fee',
        `${formatRM(eng.approvals.decided_cy_audit_fee)} / ${formatRM(eng.approvals.decided_mbrs_fee)}`,
      ],
      [
        'Submitted By',
        eng.approvals.submitted_by_name
          ? `${eng.approvals.submitted_by_name} (${formatDateDisplay(eng.approvals.submitted_at)})`
          : '—',
        'Level 1 Approved By',
        eng.approvals.manager_approved
          ? `${eng.approvals.manager_approver_name} (${formatDateDisplay(eng.approvals.manager_approved_at)})`
          : isAudit
          ? 'Not Approved'
          : 'Bypassed (Non-Audit)',
      ],
      [
        'Level 2 Approved By',
        eng.approvals.partner_approved
          ? `${eng.approvals.partner_approver_name} (${formatDateDisplay(eng.approvals.partner_approved_at)})`
          : 'Not Approved',
        'Planned vs Actual Hrs',
        `${eng.time_budget.total_planned_hours.toFixed(1)}h planned / ${backup.total_actual_hours.toFixed(
          1
        )}h actual (${formatRM(backup.total_actual_cost_rm)})`,
      ],
    ],
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // 3. Recorded Time Entries Snapshot
  if (y > pageHeight - 55) {
    doc.addPage();
    y = 16;
  }
  y = drawHeading(`3. RECORDED TIME COST ENTRIES SNAPSHOT (${entries.length} ENTRIES)`, y);
  if (entries.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...slate600);
    doc.text('No actual time cost entries were logged on this engagement prior to deletion.', margin, y + 3);
    y += 9;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: charcoal, textColor: [255, 255, 255], fontSize: 7.2 },
      styles: { fontSize: 7, cellPadding: 1.6, textColor: charcoal, lineColor: borderGray },
      head: [['Date', 'Staff', 'Capacity', 'Section', 'Hours', 'Rate', 'Cost (RM)', 'Notes']],
      body: entries.map((e) => [
        formatDateDisplay(e.work_date),
        e.user_name,
        getCapacityShortLabel(e.acting_capacity),
        `${e.section_code} ${e.section_name}`.slice(0, 26),
        e.hours.toFixed(1),
        `RM ${e.hourly_rate}`,
        formatRM(e.cost_rm),
        (e.notes || '—').slice(0, 32),
      ]),
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // 4. Planned Section Hours Snapshot (non-zero sections)
  const plannedSections = eng.time_budget.sections.filter((s) => s.planned_hours > 0);
  if (plannedSections.length > 0) {
    if (y > pageHeight - 50) {
      doc.addPage();
      y = 16;
    }
    y = drawHeading(`4. PLANNED SECTION HOURS SNAPSHOT (${plannedSections.length} ALLOCATED SECTIONS)`, y);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'striped',
      headStyles: { fillColor: charcoal, textColor: [255, 255, 255], fontSize: 7.2 },
      styles: { fontSize: 7, cellPadding: 1.6, textColor: charcoal, lineColor: borderGray },
      head: [['Code', 'Section Name', 'Assigned Tier', 'Planned Hrs', 'Planned Cost (RM)']],
      body: plannedSections.map((s) => [
        s.section_code,
        s.section_name,
        getCapacityShortLabel(s.assigned_role),
        s.planned_hours.toFixed(1),
        formatRM(Math.round(s.planned_hours * getChargeRateForCapacity(s.assigned_role))),
      ]),
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // 5. Uploaded Documents Manifest
  if (y > pageHeight - 40) {
    doc.addPage();
    y = 16;
  }
  const docHeadingNum = plannedSections.length > 0 ? '5' : '4';
  y = drawHeading(
    `${docHeadingNum}. UPLOADED SUPPORTING DOCUMENTS MANIFEST (${eng.documents.length} FILES)`,
    y
  );
  if (eng.documents.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...slate600);
    doc.text('No supporting documents were attached prior to deletion.', margin, y + 3);
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 18 },
      theme: 'grid',
      headStyles: { fillColor: teal, textColor: charcoal, fontSize: 7.2 },
      styles: { fontSize: 7, cellPadding: 1.6, textColor: charcoal, lineColor: borderGray },
      head: [['File Name', 'Category', 'Size (KB)', 'Uploaded By', 'Uploaded At']],
      body: eng.documents.map((d) => [
        d.file_name,
        d.category,
        (d.file_size_bytes / 1024).toFixed(1),
        d.uploaded_by_name,
        formatDateDisplay(d.uploaded_at),
      ]),
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...borderGray);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...slate600);
    doc.text(
      `${firmEntity.displayWithReg} · Deleted Submission Backup (${backup.backup_id}) · ${backup.job_ref}`,
      margin,
      pageHeight - 7.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7.5, {
      align: 'right',
    });
  }

  const filename = `${buildBackupFilenameBase(backup)}.pdf`;
  doc.save(filename);
  return filename;
}
