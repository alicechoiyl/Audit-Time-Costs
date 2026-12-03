import type { AiVerificationResult, EngagementDocument } from '../types/audit';

export interface ExtractedFinancials {
  client_name: string;
  registration_no?: string;
  fye_date: string;
  py_revenue: number;
  cy_revenue: number;
  py_assets: number;
  cy_assets: number;
  py_expenses: number;
  cy_expenses: number;
  py_audit_fee?: number;
  py_tax_fee?: number;
  py_compilation_fee?: number;
  quotation_ref?: string;
  quotation_date?: string;
  quoted_audit_fee?: number;
  quoted_tax_fee?: number;
  quoted_compilation_fee?: number;
  tu_confirmed_audit_fee?: number;
  tu_confirmed_tax_fee?: number;
  tu_confirmed_compilation_fee?: number;
  extraction_notes: string;
}

export async function extractFinancialsFromEngagementDocs(
  documents: EngagementDocument[]
): Promise<ExtractedFinancials> {
  const response = await fetch('/api/extract-financials', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      documents,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Failed to extract financials from Gemini server.');
  }

  return data as ExtractedFinancials;
}

export async function verifyEngagementDocsWithAi(payload: {
  documents: EngagementDocument[];
  submittedValues: {
    cy_revenue: number;
    py_revenue: number;
    cy_assets: number;
    py_assets: number;
    cy_expenses: number;
    py_expenses: number;
    py_audit_fee: number;
    quoted_audit_fee: number;
  };
}): Promise<AiVerificationResult> {
  const response = await fetch('/api/verify-documents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Failed to verify engagement documents.');
  }

  return data as AiVerificationResult;
}
