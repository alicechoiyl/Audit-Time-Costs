import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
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
  calculateYoYPercent,
  formatDateDisplay,
  formatPercent,
  formatRM,
} from './rpg7';

export async function downloadProposedAuditFeeDocx(
  engagement: AuditEngagement
): Promise<string> {
  const rpg7 = calculateRpg7Summary(
    engagement.financials.cy_revenue,
    engagement.financials.cy_assets,
    engagement.financials.cy_expenses,
    engagement.prior_fees.py_audit_fee
  );

  const decidedCy =
    engagement.approvals.decided_cy_audit_fee ?? engagement.prior_fees.py_audit_fee;
  const decidedMbrs = engagement.approvals.decided_mbrs_fee ?? 0;
  const decidedNy = engagement.approvals.decided_ny_audit_fee;
  const totalProposed = decidedCy + decidedMbrs;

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

  const letterDate = engagement.approvals.partner_approved_at
    ? formatDateDisplay(engagement.approvals.partner_approved_at)
    : formatDateDisplay(new Date().toISOString());

  const makeCell = (text: string, bold = false, alignRight = false, shaded = false) =>
    new TableCell({
      shading: shaded ? { fill: 'EFE8DD' } : undefined,
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      },
      children: [
        new Paragraph({
          alignment: alignRight ? AlignmentType.RIGHT : AlignmentType.LEFT,
          spacing: { before: 80, after: 80 },
          children: [
            new TextRun({
              text,
              bold,
              size: 20,
              font: 'Calibri',
              color: '303841',
            }),
          ],
        }),
      ],
    });

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: 'MERIDIAN AUDIT PLT',
                bold: true,
                size: 30,
                color: '303841',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: 'Chartered Accountants (AF 002194) · Audit, Accounts & Finance Practice',
                size: 18,
                color: '64748B',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: `Date: ${letterDate}    |    Our Ref: ${engagement.engagement_id}/FEE-REV`,
                size: 20,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 160, after: 40 },
            children: [
              new TextRun({
                text: 'The Board of Directors',
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: engagement.client_info.client_name || 'Client Company',
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 220 },
            children: [
              new TextRun({
                text: `Registration No.: ${engagement.client_info.registration_no || '—'}`,
                size: 20,
                color: '475569',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 140 },
            children: [new TextRun({ text: 'Dear Directors,', size: 22, font: 'Calibri' })],
          }),
          new Paragraph({
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: `LETTER OF PROPOSED AUDIT FEE FOR THE FINANCIAL YEAR ENDED ${formatDateDisplay(
                  engagement.client_info.fye_date
                ).toUpperCase()}`,
                bold: true,
                underline: {},
                size: 22,
                color: '303841',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: `We thank you for your continued confidence in our firm as statutory auditors of ${engagement.client_info.client_name}. Following our preliminary review of the Company's financial position and statutory audit scope, we summarize the key financial indicators below:`,
                size: 21,
                font: 'Calibri',
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell('Financial Metric', true, false, true),
                  makeCell('Prior Year (RM)', true, true, true),
                  makeCell('Current Year (RM)', true, true, true),
                  makeCell('YoY Change', true, true, true),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Total Gross Revenue'),
                  makeCell(formatRM(engagement.financials.py_revenue), false, true),
                  makeCell(formatRM(engagement.financials.cy_revenue), true, true),
                  makeCell(formatPercent(revYoY), false, true),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Total Assets (Excl. Intangibles)'),
                  makeCell(formatRM(engagement.financials.py_assets), false, true),
                  makeCell(formatRM(engagement.financials.cy_assets), true, true),
                  makeCell(formatPercent(assetsYoY), false, true),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Total Operating Expenses'),
                  makeCell(formatRM(engagement.financials.py_expenses), false, true),
                  makeCell(formatRM(engagement.financials.cy_expenses), true, true),
                  makeCell(formatPercent(opexYoY), false, true),
                ],
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 200, after: 160 },
            children: [
              new TextRun({
                text: `In accordance with the Malaysian Institute of Accountants (MIA) Recommended Practice Guide 7 (RPG 7, Revised), the guideline minimum audit fee benchmark applicable to the Company's ${rpg7.highestBenchmark.basis.toLowerCase()} is `,
                size: 21,
                font: 'Calibri',
              }),
              new TextRun({
                text: `${formatRM(rpg7.highestBenchmark.recommendedFee)}${
                  rpg7.highestBenchmark.isNegotiableFloor ? ' (minimum negotiable floor)' : ''
                }.`,
                bold: true,
                size: 21,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'Proposed Engagement Fee Schedule (Exclusive of SST & Out-of-Pocket Disbursements):',
                bold: true,
                size: 21,
                font: 'Calibri',
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell('Fee Component', true, false, true),
                  makeCell('Approved Amount (RM)', true, true, true),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Prior Year Statutory Audit Fee (Reference)'),
                  makeCell(
                    engagement.prior_fees.newly_incorporated
                      ? 'N/A (Newly Incorporated)'
                      : formatRM(engagement.prior_fees.py_audit_fee),
                    false,
                    true
                  ),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Proposed Current Year Audit Fee', true),
                  makeCell(formatRM(decidedCy), true, true),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('MBRS Conversion Fee', true),
                  makeCell(formatRM(decidedMbrs), true, true),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Total Current Year Statutory Fee (Audit + MBRS)', true, false, true),
                  makeCell(formatRM(totalProposed), true, true, true),
                ],
              }),
              ...(decidedNy
                ? [
                    new TableRow({
                      children: [
                        makeCell('Indicative Next Year Audit Fee'),
                        makeCell(formatRM(decidedNy), false, true),
                      ],
                    }),
                  ]
                : []),
            ],
          }),
          ...(engagement.approvals.fee_variance_reason
            ? [
                new Paragraph({
                  spacing: { before: 160, after: 120 },
                  children: [
                    new TextRun({
                      text: `Partner Pricing Rationale: ${engagement.approvals.fee_variance_reason}`,
                      italics: true,
                      size: 20,
                      color: '475569',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ]
            : []),
          new Paragraph({
            spacing: { before: 180, after: 140 },
            children: [
              new TextRun({
                text: `Internal Authorization Sign-Offs — Level 1 Approved by: ${
                  engagement.approvals.manager_approver_name || 'Audit Manager'
                } (${formatDateDisplay(
                  engagement.approvals.manager_approved_at
                )}) · Level 2 Approved by: ${
                  engagement.approvals.partner_approver_name || 'Managing Partner'
                } (${formatDateDisplay(engagement.approvals.partner_approved_at)}).`,
                size: 18,
                color: '475569',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 160, after: 280 },
            children: [
              new TextRun({
                text: 'Kindly indicate your agreement by signing and returning a copy of this letter prior to fieldwork commencement.',
                size: 21,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 60 },
            children: [new TextRun({ text: 'Yours faithfully,', size: 21, font: 'Calibri' })],
          }),
          new Paragraph({
            spacing: { before: 240, after: 40 },
            children: [
              new TextRun({
                text:
                  engagement.approvals.partner_approver_name ||
                  engagement.team_assignment.partner_name ||
                  'Managing Audit Partner',
                bold: true,
                size: 22,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: 'Managing Audit Partner · Meridian Audit PLT',
                size: 19,
                color: '64748B',
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeClient = (engagement.client_info.client_name || 'Client')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const filename = `${engagement.engagement_id}_${safeClient}_Letter_of_Proposed_Audit_Fee.docx`;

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
