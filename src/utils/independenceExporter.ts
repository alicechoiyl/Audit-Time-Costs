import { jsPDF } from 'jspdf';
import {
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { AuditEngagement, IndependenceSignOff, StaffMember } from '../types/audit';
import { getDefaultPartner } from '../data/roster';
import { hasEngagementRole, hasSystemRole } from './permissions';
import { getEngagementJobReference, getSafeReferenceFilenamePart } from './rpg7';

export const INDEPENDENCE_FIRM_ADDRESS = [
  'Ing Wang & Co. (Firm No. AF-1499)',
  'Chartered Accountants (M)',
  '23A Jalan Sulam,',
  'Taman Sentosa,',
  '80150 Johor Bahru,',
  'Johor.',
] as const;

export const INDEPENDENCE_THREAT_BULLETS = [
  'Self-interest threats, which may occur as a result of the financial or other interests of us or of our immediate or close family member;',
  'Self-review threats, which may occur when a previous judgment needs to be re-evaluated by us who is responsible for that judgment;',
  'Advocacy threats, which may occur when we promote a position or opinion to the point that subsequent objectivity may be compromised;',
  'Familiarity threats, which may occur when, because of a close relationship, we become too sympathetic to the interests of others; and',
  'Intimidation threats, which may occur when we may be deterred from acting objectively by threats, actual or perceived.',
] as const;

export function formatLongMalaysiaDate(isoDate?: string): string {
  if (!isoDate) return '[Date Pending]';
  const dateOnlyMatch = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const monthIndex = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const utcDate = new Date(Date.UTC(year, monthIndex, day));
    if (!Number.isNaN(utcDate.getTime())) {
      const month = utcDate.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
      return `${day} ${month} ${year}`;
    }
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  const day = parsed.getDate();
  const month = parsed.toLocaleString('en-GB', { month: 'long' });
  const year = parsed.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatSignatureTimestamp(isoDate?: string): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getEngagementPositionTitle(
  teamRole: IndependenceSignOff['team_role'],
  staff?: StaffMember
): string {
  if (teamRole === 'PARTNER') return 'Audit Partner';
  if (teamRole === 'SECOND_REVIEWER') {
    if (
      hasEngagementRole(staff, 'SECOND_REVIEWER') ||
      hasSystemRole(staff, 'LEVEL_1_APPROVER')
    ) {
      return 'Audit Manager';
    }
    return 'Audit Supervisor (2nd Reviewer)';
  }
  if (teamRole === 'FIRST_REVIEWER') return 'Audit Supervisor';
  // JOB_PIC
  if (staff?.executor_tier === 'L3') return 'Audit Assistant Manager';
  if (staff?.executor_tier === 'L2') return 'Audit Senior';
  return 'Audit Executive';
}

/**
 * Dynamically builds the complete list of Audit engagement team declarations
 * (Job PIC(s), 1st Reviewer(s), 2nd Reviewer(s), and Partner) merging any
 * already confirmed e-signatures so the declaration can be previewed, printed,
 * or downloaded at any stage.
 */
export function buildEffectiveIndependenceDeclarations(
  engagement: AuditEngagement,
  roster: StaffMember[]
): IndependenceSignOff[] {
  if (engagement.department !== 'AUDIT') return [];

  const existingByUser = new Map<string, IndependenceSignOff>();
  for (const decl of engagement.independence.declarations || []) {
    existingByUser.set(decl.user_id, decl);
  }

  const ordered: IndependenceSignOff[] = [];
  const seen = new Set<string>();

  const pushUser = (
    userId: string | undefined,
    teamRole: IndependenceSignOff['team_role']
  ) => {
    if (!userId || seen.has(userId)) return;
    const staff = roster.find((s) => s.id === userId);
    const existing = existingByUser.get(userId);
    if (!staff && !existing) return;

    seen.add(userId);
    ordered.push({
      user_id: userId,
      user_name: existing?.user_name || staff?.name || 'Team Member',
      user_email: existing?.user_email || staff?.email || '',
      team_role: existing?.team_role || teamRole,
      position_title:
        existing?.position_title || getEngagementPositionTitle(teamRole, staff),
      status: existing?.status || 'PENDING',
      confirmed_at: existing?.confirmed_at,
      declaration_date: existing?.declaration_date,
      signature_hash: existing?.signature_hash,
    });
  };

  for (const id of engagement.team_assignment.pic_ids || []) {
    pushUser(id, 'JOB_PIC');
  }
  for (const id of engagement.team_assignment.first_reviewer_ids || []) {
    pushUser(id, 'FIRST_REVIEWER');
  }
  for (const id of engagement.team_assignment.second_reviewer_ids || []) {
    pushUser(id, 'SECOND_REVIEWER');
  }

  const finalReviewerIds =
    engagement.team_assignment.final_reviewer_ids &&
    engagement.team_assignment.final_reviewer_ids.length > 0
      ? engagement.team_assignment.final_reviewer_ids
      : engagement.team_assignment.partner_id
      ? [engagement.team_assignment.partner_id]
      : getDefaultPartner(roster, engagement.department)?.id
      ? [getDefaultPartner(roster, engagement.department)!.id]
      : [];
  for (const id of finalReviewerIds) {
    pushUser(id, 'PARTNER');
  }

  // Preserve any additional already-recorded declarations not in current team arrays
  for (const decl of engagement.independence.declarations || []) {
    if (!seen.has(decl.user_id)) {
      seen.add(decl.user_id);
      const staff = roster.find((s) => s.id === decl.user_id);
      ordered.push({
        ...decl,
        position_title:
          decl.position_title || getEngagementPositionTitle(decl.team_role, staff),
      });
    }
  }

  return ordered;
}

export function getDeclarationDateIso(engagement: AuditEngagement): string {
  if (engagement.independence.declaration_date?.trim()) {
    return engagement.independence.declaration_date.trim();
  }
  if (engagement.approvals.submitted_at) {
    return engagement.approvals.submitted_at.slice(0, 10);
  }
  if (engagement.independence.generated_at) {
    return engagement.independence.generated_at.slice(0, 10);
  }
  return '';
}

export function getDeclarationDateString(engagement: AuditEngagement): string {
  const sourceDate = getDeclarationDateIso(engagement);
  return sourceDate ? formatLongMalaysiaDate(sourceDate) : '[Independence Declaration Date Pending]';
}

export function getSignatureDisplayDate(
  engagement: AuditEngagement,
  decl: IndependenceSignOff
): string {
  const boundDate =
    engagement.independence.declaration_date?.trim() ||
    decl.declaration_date?.trim() ||
    (decl.confirmed_at ? decl.confirmed_at.slice(0, 10) : '');
  return boundDate ? formatLongMalaysiaDate(boundDate) : getDeclarationDateString(engagement);
}

/**
 * Generates and downloads an official A4 PDF of the Ing Wang & Co.
 * Letter of Independence Declaration with 3-column e-signature grid.
 */
export function downloadIndependenceDeclarationPdf(
  engagement: AuditEngagement,
  roster: StaffMember[]
): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;

  const declarations = buildEffectiveIndependenceDeclarations(engagement, roster);
  const clientName = engagement.client_info.client_name || 'CLIENT COMPANY SDN. BHD.';
  const clientUpper = clientName.toUpperCase();
  const fyeText = formatLongMalaysiaDate(engagement.client_info.fye_date);
  const dateText = getDeclarationDateString(engagement);

  let y = 20;

  // Date & Top-Left Firm Address Block
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(30, 35, 42);
  doc.text(`Date: ${dateText}`, margin, y);
  y += 8;

  INDEPENDENCE_FIRM_ADDRESS.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.text(line, margin, y);
    y += 5;
  });

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.text('Dear Sirs / Madam,', margin, y);
  y += 8;

  // Bold Subject Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(clientUpper, margin, y);
  y += 5.5;
  doc.text('INDEPENDENCE DECLARATION', margin, y);
  y += 8;

  // Opening Body Clause
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const openingText = `In connection with the audit of ${clientName} for the year ending ${fyeText}, We are not aware of any relationships between ${clientName} and us that, in our professional judgment, may create any threat from the beginning of the year to ${fyeText}, including:`;
  const openingLines = doc.splitTextToSize(openingText, contentWidth);
  doc.text(openingLines, margin, y);
  y += openingLines.length * 5 + 4;

  // 5 Verbatim Threat Bullets
  INDEPENDENCE_THREAT_BULLETS.forEach((bullet) => {
    const bulletLines = doc.splitTextToSize(bullet, contentWidth - 8);
    doc.text('•', margin + 2, y);
    doc.text(bulletLines, margin + 8, y);
    y += bulletLines.length * 4.8 + 2.5;
  });

  y += 3;
  // Closing Clause
  const closingText =
    'We hereby confirm that we will promptly notify Ing Wang & Co. of any occurrence of the threats specified above when we become aware.';
  const closingLines = doc.splitTextToSize(closingText, contentWidth);
  doc.text(closingLines, margin, y);
  y += closingLines.length * 5 + 10;

  // Declared by :
  doc.setFont('helvetica', 'normal');
  doc.text('Declared by :', margin, y);
  y += 12;

  // 3-Column Horizontal Signature Grid
  const cols = 3;
  const colGap = 6;
  const colWidth = (contentWidth - colGap * (cols - 1)) / cols;
  const rowHeight = 32;

  for (let i = 0; i < declarations.length; i += cols) {
    if (y + rowHeight > pageHeight - 16) {
      doc.addPage();
      y = 22;
    }

    const rowSlice = declarations.slice(i, i + cols);
    rowSlice.forEach((decl, colIdx) => {
      const x = margin + colIdx * (colWidth + colGap);

      // Stylized signature + Independence Declaration Date above dotted line when confirmed; blank when pending
      if (decl.status === 'CONFIRMED') {
        doc.setFont('times', 'italic');
        doc.setFontSize(11);
        doc.setTextColor(48, 56, 65);
        const sigText =
          decl.user_name.length > 24 ? `${decl.user_name.slice(0, 22)}...` : decl.user_name;
        doc.text(sigText, x, y + 4);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Date: ${getSignatureDisplayDate(engagement, decl)}`,
          x,
          y + 8.5
        );
      }

      // Dotted signature line
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(48, 56, 65);
      doc.text('……………………………. ', x, y + 12.5);

      // Name & Position lines
      doc.setFontSize(8.5);
      const nameLines = doc.splitTextToSize(`Name : ${decl.user_name}`, colWidth);
      doc.text(nameLines, x, y + 17.5);
      const posOffset = y + 17.5 + nameLines.length * 4;
      const posLines = doc.splitTextToSize(
        `Position : ${decl.position_title || getEngagementPositionTitle(decl.team_role)}`,
        colWidth
      );
      doc.text(posLines, x, posOffset);
    });

    y += rowHeight;
  }

  // Subtle footer with progress summary
  const signedCount = declarations.filter((d) => d.status === 'CONFIRMED').length;
  const jobRef = getEngagementJobReference(engagement);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(115, 125, 135);
  doc.text(
    `Ref: ${jobRef} · Independence Declaration Status: ${signedCount} / ${declarations.length} Team Members Signed`,
    margin,
    pageHeight - 10
  );

  const safeClient = clientName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
  const safeRef = getSafeReferenceFilenamePart(engagement);
  const filename = `${safeRef}_${safeClient || 'Client'}_Independence_Declaration.pdf`;
  doc.save(filename);
  return filename;
}

/**
 * Generates and downloads an official Word (.docx) document of the Ing Wang & Co.
 * Letter of Independence Declaration with a 3-column e-signature grid.
 */
export async function downloadIndependenceDeclarationDocx(
  engagement: AuditEngagement,
  roster: StaffMember[]
): Promise<string> {
  const declarations = buildEffectiveIndependenceDeclarations(engagement, roster);
  const clientName = engagement.client_info.client_name || 'CLIENT COMPANY SDN. BHD.';
  const clientUpper = clientName.toUpperCase();
  const fyeText = formatLongMalaysiaDate(engagement.client_info.fye_date);
  const dateText = getDeclarationDateString(engagement);

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const signatureRows: TableRow[] = [];
  for (let i = 0; i < declarations.length; i += 3) {
    const slice = declarations.slice(i, i + 3);
    const cells: TableCell[] = [];

    for (let c = 0; c < 3; c++) {
      const decl = slice[c];
      if (!decl) {
        cells.push(
          new TableCell({
            width: { size: 33, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: [new Paragraph({ text: '' })],
          })
        );
        continue;
      }

      const cellParagraphs: Paragraph[] = [];
      if (decl.status === 'CONFIRMED') {
        cellParagraphs.push(
          new Paragraph({
            spacing: { before: 140, after: 20 },
            children: [
              new TextRun({
                text: decl.user_name,
                italics: true,
                size: 22,
                font: 'Georgia',
                color: '303841',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 20 },
            children: [
              new TextRun({
                text: `Date: ${getSignatureDisplayDate(engagement, decl)}`,
                size: 15,
                font: 'Calibri',
                color: '64748B',
              }),
            ],
          })
        );
      } else {
        cellParagraphs.push(
          new Paragraph({
            spacing: { before: 360, after: 20 },
            children: [new TextRun({ text: ' ', size: 20, font: 'Calibri' })],
          })
        );
      }

      cellParagraphs.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: '…………………………….',
              size: 20,
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          spacing: { after: 30 },
          children: [
            new TextRun({
              text: `Name : ${decl.user_name}`,
              size: 19,
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          spacing: { after: 180 },
          children: [
            new TextRun({
              text: `Position : ${decl.position_title || getEngagementPositionTitle(decl.team_role)}`,
              size: 19,
              font: 'Calibri',
            }),
          ],
        })
      );

      cells.push(
        new TableCell({
          width: { size: 33, type: WidthType.PERCENTAGE },
          borders: noBorders,
          children: cellParagraphs,
        })
      );
    }

    signatureRows.push(new TableRow({ children: cells }));
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            spacing: { after: 180 },
            children: [new TextRun({ text: `Date: ${dateText}`, size: 21, font: 'Calibri' })],
          }),
          ...INDEPENDENCE_FIRM_ADDRESS.map(
            (line, idx) =>
              new Paragraph({
                spacing: { after: idx === INDEPENDENCE_FIRM_ADDRESS.length - 1 ? 220 : 20 },
                children: [
                  new TextRun({
                    text: line,
                    bold: idx === 0,
                    size: 21,
                    font: 'Calibri',
                  }),
                ],
              })
          ),
          new Paragraph({
            spacing: { after: 180 },
            children: [new TextRun({ text: 'Dear Sirs / Madam,', size: 21, font: 'Calibri' })],
          }),
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: clientUpper,
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: 'INDEPENDENCE DECLARATION',
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new TextRun({ text: 'In connection with the audit of ', size: 21, font: 'Calibri' }),
              new TextRun({ text: clientName, bold: true, size: 21, font: 'Calibri' }),
              new TextRun({ text: ' for the year ending ', size: 21, font: 'Calibri' }),
              new TextRun({ text: fyeText, bold: true, size: 21, font: 'Calibri' }),
              new TextRun({
                text: ', We are not aware of any relationships between ',
                size: 21,
                font: 'Calibri',
              }),
              new TextRun({ text: clientName, bold: true, size: 21, font: 'Calibri' }),
              new TextRun({
                text: ' and us that, in our professional judgment, may create any threat from the beginning of the year to ',
                size: 21,
                font: 'Calibri',
              }),
              new TextRun({ text: fyeText, bold: true, size: 21, font: 'Calibri' }),
              new TextRun({ text: ', including:', size: 21, font: 'Calibri' }),
            ],
          }),
          ...INDEPENDENCE_THREAT_BULLETS.map(
            (bullet) =>
              new Paragraph({
                bullet: { level: 0 },
                spacing: { after: 90 },
                children: [new TextRun({ text: bullet, size: 20, font: 'Calibri' })],
              })
          ),
          new Paragraph({
            spacing: { before: 140, after: 260 },
            children: [
              new TextRun({
                text: 'We hereby confirm that we will promptly notify Ing Wang & Co. of any occurrence of the threats specified above when we become aware.',
                size: 21,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 140 },
            children: [new TextRun({ text: 'Declared by :', size: 21, font: 'Calibri' })],
          }),
          ...(signatureRows.length > 0
            ? [
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  rows: signatureRows,
                }),
              ]
            : []),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeClient = clientName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
  const safeRef = getSafeReferenceFilenamePart(engagement);
  const filename = `${safeRef}_${safeClient || 'Client'}_Independence_Declaration.docx`;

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
