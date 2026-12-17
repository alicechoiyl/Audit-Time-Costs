import { jsPDF } from 'jspdf';
import {
  AlignmentType,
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
import type { AuditEngagement } from '../types/audit';
import {
  calculateRpg7Summary,
  extractFyeYear,
  formatRM,
  getCompanyAddressLines,
  getConfirmedFeeBreakdown,
  getEngagementJobReference,
  getSafeReferenceFilenamePart,
  resolveOptionalFeeDisplay,
} from './rpg7';
import { formatLongMalaysiaDate } from './independenceExporter';

export const FEE_LETTER_COLOR_HEX = '1A1A1A';
const FEE_LETTER_COLOR_RGB: [number, number, number] = [26, 26, 26];

export const ING_WANG_LETTERHEAD = {
  firmName: 'ING WANG & CO.',
  firmNo: 'FIRM NO. AF-1499',
  qualification: 'CHARTERED ACCOUNTANTS (M)',
  addressLine: 'No. 23A, Jalan Sulam, Taman Sentosa, 80150 Johor Bahru, Johor, Malaysia.',
  contactLine: 'Tel: 07- 338 1184 / 011-3178 1438      Email: aud@tjwang.com.my',
} as const;

export interface ProposedAuditFeeLetterData {
  ourRef: string;
  generationDate: string;
  clientName: string;
  registrationNo: string;
  companyAddressLines: string[];
  fyeLong: string;
  fyeUpper: string;
  auditStartYear: string;
  cyAuditFeeFormatted: string;
  mbrsFeeFormatted: string;
  includeMbrsClause: boolean;
  feeScheduleItems: Array<{ label: string; displayText: string }>;
  totalConfirmedDisplay: string;
  paragraph1: string;
  paragraph2: string;
  paragraph3Prefix: string;
  paragraph3Year: string;
  paragraph3Suffix: string;
  paragraph4Prefix: string;
  paragraph4AuditFee: string;
  paragraph4Mid: string;
  paragraph4MbrsFee: string;
  paragraph4Mid2: string;
  paragraph4Fye: string;
  paragraph4Suffix: string;
  paragraph5: string;
  paragraph6: string;
}

function formatCurrentGenerationDate(now = new Date()): string {
  const day = now.getDate();
  const month = now.toLocaleString('en-GB', { month: 'long' });
  const year = now.getFullYear();
  return `${day} ${month} ${year}`;
}

function getPreparerOrManagerInitial(engagement: AuditEngagement): string {
  const candidate =
    engagement.approvals.manager_approver_name ||
    engagement.team_assignment.manager_name ||
    engagement.approvals.submitted_by_name ||
    engagement.team_assignment.lead_pic_name ||
    'M';
  const match = candidate.trim().match(/[A-Za-z]/);
  return (match ? match[0] : 'M').toUpperCase();
}

export function buildProposedAuditFeeLetterData(
  engagement: AuditEngagement,
  now = new Date()
): ProposedAuditFeeLetterData {
  const jobRef = getEngagementJobReference(engagement);
  const fyeYear = extractFyeYear(engagement.client_info.fye_date) || String(now.getFullYear());
  const initial = getPreparerOrManagerInitial(engagement);

  const clientName = engagement.client_info.client_name?.trim() || 'Client Company Sdn. Bhd.';
  const registrationNo = engagement.client_info.registration_no?.trim() || '—';
  const companyAddressLines = getCompanyAddressLines(engagement.client_info)
    .map((line) => line.trim())
    .filter(Boolean);
  const fyeLong = formatLongMalaysiaDate(engagement.client_info.fye_date);
  const fyeUpper = fyeLong.toUpperCase();
  const auditStartYear = engagement.client_info.audit_start_year?.trim() || fyeYear;

  const rpg7Fallback = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  ).recommendedMinFee;
  const cyAuditFee =
    engagement.approvals.decided_cy_audit_fee ??
    (engagement.prior_fees.py_audit_fee > 0
      ? engagement.prior_fees.py_audit_fee
      : rpg7Fallback);
  const resolvedMbrs = resolveOptionalFeeDisplay(
    engagement.approvals.decided_mbrs_fee,
    engagement.approvals.decided_mbrs_status
  );
  const includeMbrsClause = resolvedMbrs.isNumericConfirmed && resolvedMbrs.numericAmount > 0;
  const mbrsFee = resolvedMbrs.numericAmount;

  const cyAuditFeeFormatted = formatRM(cyAuditFee);
  const mbrsFeeFormatted = formatRM(mbrsFee);
  const confirmedBreakdown = getConfirmedFeeBreakdown(engagement);
  const feeScheduleItems = confirmedBreakdown.items
    .filter((item) => item.decisionMode !== 'N_A')
    .map((item) => ({
      label: item.label,
      displayText: item.displayText,
    }));
  const totalConfirmedDisplay = confirmedBreakdown.totalConfirmedDisplay;

  return {
    ourRef: `${jobRef} / ${initial}`,
    generationDate: formatCurrentGenerationDate(now),
    clientName,
    registrationNo,
    companyAddressLines,
    fyeLong,
    fyeUpper,
    auditStartYear,
    cyAuditFeeFormatted,
    mbrsFeeFormatted,
    includeMbrsClause,
    feeScheduleItems,
    totalConfirmedDisplay,
    paragraph1:
      'As your company’s Auditors, we wish to update you on the following information about the Malaysian Auditing Industry that affects you.',
    paragraph2:
      'All limited companies incorporated under the Malaysian Companies Act, 2016 have to have their financial statements audited and tabled at an Annual General Meeting for adoption by its shareholders annually. Company Auditors in Malaysia are licensed by the Malaysian Ministry of Finance and regulated by the Malaysian Institute of Accountants (MIA). Audit fees which are subject to review every year, are generally based on market rate, and estimated time costs occupied on the audit work by an Audit Firm.',
    paragraph3Prefix:
      'We have been handling the audit of your company’s financial statements since year ',
    paragraph3Year: auditStartYear,
    paragraph3Suffix:
      '. In recent years, the Malaysian Institute of Accountants (MIA) has strengthened its regulatory oversight of audit firms through its Practice Review Programme and other compliance measures. Accordingly, audit firms are required to comply with the International Standards on Auditing (ISAs) and the International Standard on Quality Management (ISQM) 1, Quality Management for Firms that Perform Audits or Reviews of Financial Statements, or Other Assurance or Related Services Engagements, and ISQM 2, Engagement Quality Reviews.',
    paragraph4Prefix: 'We are proposing an audit fee of ',
    paragraph4AuditFee: cyAuditFeeFormatted,
    paragraph4Mid: includeMbrsClause
      ? ' and MBRS Conversion Fee for submission to SSM (Mandatory after 1 March 2025) of '
      : '',
    paragraph4MbrsFee: includeMbrsClause ? mbrsFeeFormatted : '',
    paragraph4Mid2: ' for financial year ended ',
    paragraph4Fye: fyeLong,
    paragraph4Suffix: '.',
    paragraph5:
      'We seek your understanding and look forward to a long term and mutually satisfying working relationship with you.',
    paragraph6: 'Thank you.',
  };
}

/**
 * Generates and downloads an editable Microsoft Word (.docx) Letter of Proposed Audit Fee
 * matching the official Ing Wang & Co. template in uniform #1A1A1A dark text and today's generation date.
 */
export async function downloadProposedAuditFeeDocx(
  engagement: AuditEngagement
): Promise<string> {
  const data = buildProposedAuditFeeLetterData(engagement, new Date());

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  const makeRun = (text: string, opts?: { bold?: boolean; size?: number; underline?: boolean }) =>
    new TextRun({
      text,
      bold: opts?.bold ?? false,
      underline: opts?.underline ? {} : undefined,
      size: opts?.size ?? 21,
      font: 'Calibri',
      color: FEE_LETTER_COLOR_HEX,
    });

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          // Official Letterhead
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 40 },
            children: [
              makeRun(
                `${ING_WANG_LETTERHEAD.firmName}  |  ${ING_WANG_LETTERHEAD.firmNo}  |  ${ING_WANG_LETTERHEAD.qualification}`,
                { bold: true, size: 22 }
              ),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 30 },
            children: [makeRun(ING_WANG_LETTERHEAD.addressLine, { size: 19 })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            border: {
              bottom: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: FEE_LETTER_COLOR_HEX,
              },
            },
            children: [makeRun(ING_WANG_LETTERHEAD.contactLine, { size: 19 })],
          }),

          // Our Ref & Dynamic Generation Date
          new Paragraph({
            spacing: { before: 160, after: 80 },
            children: [makeRun(`Our Ref : ${data.ourRef}`, { size: 21 })],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [makeRun(`Date: ${data.generationDate}`, { size: 21 })],
          }),

          // Recipient Block (Client Name, Company No., Company Address)
          new Paragraph({
            spacing: { after: 30 },
            children: [makeRun(data.clientName, { bold: true, size: 21 })],
          }),
          new Paragraph({
            spacing: { after: data.companyAddressLines.length > 0 ? 30 : 220 },
            children: [makeRun(`Company No.: ${data.registrationNo}`, { size: 21 })],
          }),
          ...data.companyAddressLines.map(
            (addrLine, idx) =>
              new Paragraph({
                spacing: {
                  after: idx === data.companyAddressLines.length - 1 ? 220 : 25,
                },
                children: [makeRun(addrLine, { size: 21 })],
              })
          ),

          // Salutation & Bold Subject Title
          new Paragraph({
            spacing: { after: 180 },
            children: [makeRun('Dear Sirs / Madam,', { size: 21 })],
          }),
          new Paragraph({
            spacing: { after: 40 },
            children: [makeRun(data.clientName, { bold: true, size: 21 })],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              makeRun(`AUDIT FOR THE YEAR ENDED ${data.fyeUpper}`, {
                bold: true,
                underline: true,
                size: 21,
              }),
            ],
          }),

          // Verbatim Body Paragraphs (All uniform #1A1A1A)
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 160 },
            children: [makeRun(data.paragraph1)],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 160 },
            children: [makeRun(data.paragraph2)],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 160 },
            children: [
              makeRun(data.paragraph3Prefix),
              makeRun(data.paragraph3Year, { bold: true }),
              makeRun(data.paragraph3Suffix),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 160 },
            children: [
              makeRun(data.paragraph4Prefix),
              makeRun(data.paragraph4AuditFee, { bold: true }),
              ...(data.includeMbrsClause
                ? [
                    makeRun(data.paragraph4Mid),
                    makeRun(data.paragraph4MbrsFee, { bold: true }),
                  ]
                : []),
              makeRun(data.paragraph4Mid2),
              makeRun(data.paragraph4Fye, { bold: true }),
              makeRun(data.paragraph4Suffix),
            ],
          }),
          ...(data.feeScheduleItems.length > 0
            ? [
                new Paragraph({
                  spacing: { before: 40, after: 80 },
                  children: [makeRun('Summary of Proposed / Confirmed Fees:', { bold: true, size: 20 })],
                }),
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  rows: [
                    new TableRow({
                      children: [
                        new TableCell({
                          width: { size: 65, type: WidthType.PERCENTAGE },
                          children: [
                            new Paragraph({
                              spacing: { before: 40, after: 40 },
                              children: [makeRun('Fee Description', { bold: true, size: 19 })],
                            }),
                          ],
                        }),
                        new TableCell({
                          width: { size: 35, type: WidthType.PERCENTAGE },
                          children: [
                            new Paragraph({
                              alignment: AlignmentType.RIGHT,
                              spacing: { before: 40, after: 40 },
                              children: [makeRun('Proposed Fee (RM)', { bold: true, size: 19 })],
                            }),
                          ],
                        }),
                      ],
                    }),
                    ...data.feeScheduleItems.map(
                      (item) =>
                        new TableRow({
                          children: [
                            new TableCell({
                              width: { size: 65, type: WidthType.PERCENTAGE },
                              children: [
                                new Paragraph({
                                  spacing: { before: 30, after: 30 },
                                  children: [makeRun(item.label, { size: 19 })],
                                }),
                              ],
                            }),
                            new TableCell({
                              width: { size: 35, type: WidthType.PERCENTAGE },
                              children: [
                                new Paragraph({
                                  alignment: AlignmentType.RIGHT,
                                  spacing: { before: 30, after: 30 },
                                  children: [makeRun(item.displayText, { bold: true, size: 19 })],
                                }),
                              ],
                            }),
                          ],
                        })
                    ),
                    new TableRow({
                      children: [
                        new TableCell({
                          width: { size: 65, type: WidthType.PERCENTAGE },
                          children: [
                            new Paragraph({
                              spacing: { before: 40, after: 40 },
                              children: [makeRun('Total Confirmed Fee', { bold: true, size: 19 })],
                            }),
                          ],
                        }),
                        new TableCell({
                          width: { size: 35, type: WidthType.PERCENTAGE },
                          children: [
                            new Paragraph({
                              alignment: AlignmentType.RIGHT,
                              spacing: { before: 40, after: 40 },
                              children: [
                                makeRun(data.totalConfirmedDisplay, { bold: true, size: 19 }),
                              ],
                            }),
                          ],
                        }),
                      ],
                    }),
                  ],
                }),
                new Paragraph({ spacing: { after: 140 }, children: [] }),
              ]
            : []),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 160 },
            children: [makeRun(data.paragraph5)],
          }),
          new Paragraph({
            spacing: { after: 260 },
            children: [makeRun(data.paragraph6)],
          }),

          // Two-Column Footer Sign-Off
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: 55, type: WidthType.PERCENTAGE },
                    borders: noBorders,
                    children: [
                      new Paragraph({
                        spacing: { after: 720 },
                        children: [makeRun('Yours faithfully,')],
                      }),
                      new Paragraph({
                        spacing: { after: 40 },
                        children: [makeRun('Ing Wang & Co.', { bold: true })],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: 45, type: WidthType.PERCENTAGE },
                    borders: noBorders,
                    children: [
                      new Paragraph({
                        spacing: { after: 720 },
                        children: [makeRun('Acknowledge receipt')],
                      }),
                      new Paragraph({
                        spacing: { after: 40 },
                        children: [makeRun('……………………………')],
                      }),
                      new Paragraph({
                        spacing: { after: 30 },
                        children: [makeRun('Director')],
                      }),
                      new Paragraph({
                        children: [makeRun('(Please chop and sign)')],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeClient = data.clientName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const safeRef = getSafeReferenceFilenamePart(engagement);
  const filename = `${safeRef}_${safeClient || 'Client'}_Letter_of_Proposed_Audit_Fee.docx`;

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

/**
 * Generates and downloads a print-ready A4 PDF copy of the exact same official
 * Ing Wang & Co. Letter of Proposed Audit Fee in uniform #1A1A1A dark text and today's generation date.
 */
export function downloadProposedAuditFeePdf(engagement: AuditEngagement): string {
  const data = buildProposedAuditFeeLetterData(engagement, new Date());
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;

  // Enforce single uniform dark color (#1A1A1A) everywhere
  doc.setTextColor(...FEE_LETTER_COLOR_RGB);
  doc.setDrawColor(...FEE_LETTER_COLOR_RGB);

  let y = 19;

  // Official Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    `${ING_WANG_LETTERHEAD.firmName}  |  ${ING_WANG_LETTERHEAD.firmNo}  |  ${ING_WANG_LETTERHEAD.qualification}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(ING_WANG_LETTERHEAD.addressLine, pageWidth / 2, y, { align: 'center' });
  y += 4.5;
  doc.text(ING_WANG_LETTERHEAD.contactLine, pageWidth / 2, y, { align: 'center' });
  y += 3.5;

  doc.setLineWidth(0.35);
  doc.line(margin, y, pageWidth - margin, y);
  y += 9;

  // Our Ref & Dynamic Generation Date
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Our Ref : ${data.ourRef}`, margin, y);
  y += 6.5;
  doc.text(`Date: ${data.generationDate}`, margin, y);
  y += 9;

  // Recipient (Client Name, Company No., Multi-line Company Address)
  doc.setFont('helvetica', 'bold');
  doc.text(data.clientName, margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.text(`Company No.: ${data.registrationNo}`, margin, y);
  if (data.companyAddressLines.length > 0) {
    y += 5;
    data.companyAddressLines.forEach((addrLine) => {
      const wrapped = doc.splitTextToSize(addrLine, contentWidth);
      doc.text(wrapped, margin, y);
      y += wrapped.length * 4.8;
    });
    y += 4;
  } else {
    y += 9;
  }

  // Salutation
  doc.text('Dear Sirs / Madam,', margin, y);
  y += 7.5;

  // Subject
  doc.setFont('helvetica', 'bold');
  doc.text(data.clientName, margin, y);
  y += 5.2;
  const subjectText = `AUDIT FOR THE YEAR ENDED ${data.fyeUpper}`;
  doc.text(subjectText, margin, y);
  const subjectWidth = doc.getTextWidth(subjectText);
  doc.setLineWidth(0.25);
  doc.line(margin, y + 1, margin + Math.min(subjectWidth, contentWidth), y + 1);
  y += 8.5;

  // Body Paragraphs (uniform #1A1A1A)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);

  const writeParagraph = (text: string, spaceAfter = 4.5) => {
    const lines = doc.splitTextToSize(text, contentWidth);
    if (y + lines.length * 4.8 > pageHeight - 25) {
      doc.addPage();
      doc.setTextColor(...FEE_LETTER_COLOR_RGB);
      y = 20;
    }
    doc.text(lines, margin, y);
    y += lines.length * 4.8 + spaceAfter;
  };

  writeParagraph(data.paragraph1);
  writeParagraph(data.paragraph2);
  writeParagraph(`${data.paragraph3Prefix}${data.paragraph3Year}${data.paragraph3Suffix}`);
  writeParagraph(
    `${data.paragraph4Prefix}${data.paragraph4AuditFee}${
      data.includeMbrsClause ? `${data.paragraph4Mid}${data.paragraph4MbrsFee}` : ''
    }${data.paragraph4Mid2}${data.paragraph4Fye}${data.paragraph4Suffix}`
  );

  // Confirmed Fee Schedule Table (includes Accountancy Fee and all confirmed categories)
  if (data.feeScheduleItems.length > 0) {
    const rowHeight = 6.2;
    const tableHeight = (data.feeScheduleItems.length + 2) * rowHeight + 8;
    if (y + tableHeight > pageHeight - 25) {
      doc.addPage();
      doc.setTextColor(...FEE_LETTER_COLOR_RGB);
      doc.setDrawColor(...FEE_LETTER_COLOR_RGB);
      y = 20;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Summary of Proposed / Confirmed Fees:', margin, y);
    y += 3.5;

    doc.setLineWidth(0.25);
    // Header row
    doc.rect(margin, y, contentWidth, rowHeight);
    doc.text('Fee Description', margin + 2.5, y + 4.3);
    doc.text('Proposed Fee (RM)', pageWidth - margin - 2.5, y + 4.3, { align: 'right' });
    y += rowHeight;

    // Fee rows
    data.feeScheduleItems.forEach((item) => {
      doc.rect(margin, y, contentWidth, rowHeight);
      doc.setFont('helvetica', 'normal');
      doc.text(item.label, margin + 2.5, y + 4.3);
      doc.setFont('helvetica', 'bold');
      doc.text(item.displayText, pageWidth - margin - 2.5, y + 4.3, { align: 'right' });
      y += rowHeight;
    });

    // Total row
    doc.rect(margin, y, contentWidth, rowHeight);
    doc.setFont('helvetica', 'bold');
    doc.text('Total Confirmed Fee', margin + 2.5, y + 4.3);
    doc.text(data.totalConfirmedDisplay, pageWidth - margin - 2.5, y + 4.3, { align: 'right' });
    y += rowHeight + 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
  }

  writeParagraph(data.paragraph5);
  writeParagraph(data.paragraph6, 8);

  // Two-Column Footer Sign-Off
  if (y + 42 > pageHeight - 16) {
    doc.addPage();
    doc.setTextColor(...FEE_LETTER_COLOR_RGB);
    y = 22;
  }

  const rightColX = margin + contentWidth * 0.58;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Yours faithfully,', margin, y);
  doc.text('Acknowledge receipt', rightColX, y);

  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.text('Ing Wang & Co.', margin, y);

  doc.setFont('helvetica', 'normal');
  doc.text('……………………………', rightColX, y);
  y += 5;
  doc.text('Director', rightColX, y);
  y += 4.8;
  doc.text('(Please chop and sign)', rightColX, y);

  const safeClient = data.clientName
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const safeRef = getSafeReferenceFilenamePart(engagement);
  const filename = `${safeRef}_${safeClient || 'Client'}_Letter_of_Proposed_Audit_Fee.pdf`;
  doc.save(filename);
  return filename;
}
