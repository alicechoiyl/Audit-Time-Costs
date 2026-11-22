import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import type { AiVerificationResult, AuditLogEntry } from './src/types/audit.ts';
import {
  CAN_DELETE_AUDIT_LOGS,
  CAN_PURGE_AUDIT_LOGS,
  canAccessDangerZone,
  canDeleteEngagement,
  canViewAuditTrail,
} from './src/utils/permissions.ts';
import {
  createChainedAuditLog,
  GENESIS_AUDIT_HASH,
  type CreateAuditLogInput,
} from './src/utils/auditLogChain.ts';

dotenv.config();

const serverAuditLogs: AuditLogEntry[] = [];

function appendAuditLog(input: CreateAuditLogInput, prevHash?: string): AuditLogEntry {
  const resolvedPrevHash =
    prevHash ||
    (serverAuditLogs.length > 0
      ? serverAuditLogs[serverAuditLogs.length - 1].hash
      : GENESIS_AUDIT_HASH);
  const entry = createChainedAuditLog(input, resolvedPrevHash);
  serverAuditLogs.push(entry);
  return entry;
}

interface AuthenticatedRequest extends express.Request {
  user?: {
    id: string;
    name: string;
    role: string;
  };
}

function requireAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const role =
    (req.headers['x-user-role'] as string | undefined) ||
    (req.query.role as string | undefined);
  const id = (req.headers['x-user-id'] as string | undefined) || 'anonymous';
  const name = (req.headers['x-user-name'] as string | undefined) || 'User';

  if (!role) {
    return res.status(401).json({
      error: 'Unauthorized: Authentication required.',
    });
  }

  req.user = { id, name, role };
  next();
}

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildGeminiParts(documents: any[]): any[] {
  const parts: any[] = [];
  for (const doc of documents || []) {
    if (!doc?.data_url) continue;
    const commaIdx = doc.data_url.indexOf(',');
    const base64Data = commaIdx >= 0 ? doc.data_url.slice(commaIdx + 1) : doc.data_url;
    const mime = doc.mime_type || 'application/octet-stream';

    if (
      mime.includes('text') ||
      String(doc.file_name || '').endsWith('.csv') ||
      String(doc.file_name || '').endsWith('.txt')
    ) {
      try {
        const decodedText = Buffer.from(base64Data, 'base64').toString('utf-8');
        parts.push({
          text: `[Attached Document - Category: ${doc.category}, File: ${doc.file_name}]\n${decodedText}`,
        });
      } catch {
        parts.push({
          inlineData: { data: base64Data, mimeType: mime },
        });
      }
    } else {
      parts.push({
        inlineData: { data: base64Data, mimeType: mime },
      });
      parts.push({
        text: `[Above file is categorized as: ${doc.category}, Filename: ${doc.file_name}]`,
      });
    }
  }
  return parts;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  // GET /api/audit-logs
  app.get('/api/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
    const rolesHeader = req.headers['x-user-roles'];
    const roles =
      typeof rolesHeader === 'string' && rolesHeader.trim()
        ? rolesHeader.split(',').map((r) => r.trim())
        : req.user?.role;

    if (!canViewAuditTrail(roles)) {
      return res.status(403).json({
        error: 'Forbidden: Only System Admins can access the Activity Audit Trail.',
      });
    }

    const { entityId } = req.query;
    const results = entityId
      ? serverAuditLogs.filter(
          (log) => (log.entityId || log.engagement_id) === String(entityId)
        )
      : serverAuditLogs;

    return res.json(results);
  });

  // Explicitly block modification/deletion for ALL roles (including Admin)
  app.all('/api/audit-logs', (_req, res) => {
    if (!CAN_PURGE_AUDIT_LOGS || !CAN_DELETE_AUDIT_LOGS) {
      return res.status(405).json({
        error: 'Method Not Allowed: Audit logs are immutable and cannot be modified or deleted.',
      });
    }
    return res.status(405).json({
      error: 'Method Not Allowed: Audit logs are immutable and cannot be modified or deleted.',
    });
  });

  app.all('/api/audit-logs/*', (_req, res) => {
    return res.status(405).json({
      error: 'Method Not Allowed: Audit logs are immutable and cannot be modified or deleted.',
    });
  });

  // Danger Zone: Reset planned section hours
  app.post('/api/engagements/:id/reset-hours', (req, res) => {
    const engagementId = req.params.id;
    const { currentUser, engagement, prevHash } = req.body || {};

    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!currentUser || !canAccessDangerZone(userRoles)) {
      return res.status(403).json({
        error: 'Forbidden: Only Partner or System Admin can access the Danger Zone.',
      });
    }

    const clientName = engagement?.clientName || engagement?.client_info?.client_name || engagementId;
    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles),
        action: 'DANGER_ZONE_HOURS_RESET',
        entityType: 'ENGAGEMENT',
        entityId: engagementId,
        clientName,
        summary: `Reset all planned section hours and reverted "${clientName}" to Draft via Danger Zone`,
        metadata: {
          previousStatus: engagement?.status || 'DRAFT',
        },
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({ ok: true, auditLog: logEntry });
  });

  // Danger Zone: Delete engagement record (while auditLogs remains untouched)
  app.delete('/api/engagements/:id', (req, res) => {
    const engagementId = req.params.id;
    const { currentUser, engagement, prevHash } = req.body || {};

    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!currentUser || !canAccessDangerZone(userRoles)) {
      return res.status(403).json({
        error: 'Forbidden: Only Partner or System Admin can access the Danger Zone.',
      });
    }

    const status = engagement?.status || 'DRAFT';
    if (!canDeleteEngagement(userRoles, status)) {
      return res.status(403).json({
        error: 'Forbidden: Approved engagements can only be deleted by the Audit Partner.',
      });
    }

    const clientName = engagement?.clientName || engagement?.client_info?.client_name || engagementId;
    const proposedFee =
      engagement?.proposedFee ??
      engagement?.approvals?.decided_cy_audit_fee ??
      engagement?.prior_fees?.py_audit_fee ??
      null;

    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles),
        action: 'DANGER_ZONE_ENGAGEMENT_DELETED',
        entityType: 'ENGAGEMENT',
        entityId: engagementId,
        clientName,
        summary: `Permanently deleted engagement "${clientName}" via Danger Zone`,
        metadata: {
          deletedEngagementSnapshot: {
            clientName,
            proposedFee,
            status,
          },
        },
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({ ok: true, deletedEngagementId: engagementId, auditLog: logEntry });
  });

  // Gemini 2.5 Flash Financial Extraction
  app.post('/api/extract-financials', async (req, res) => {
    try {
      const { documents } = req.body || {};
      const ai = createGeminiClient();
      if (!ai) {
        return res.status(400).json({
          error: 'GEMINI_API_KEY is not configured on the server environment.',
        });
      }

      const parts = buildGeminiParts(documents);
      if (parts.length === 0) {
        return res.status(400).json({ error: 'No readable documents provided for extraction.' });
      }

      const prompt = `You are an expert Malaysian financial auditor assistant specializing in MIA audit documentation, SS V4/V5 Time Costing, and RPG 7 compliance.
Analyze the attached client supporting documents (CY_DRAFT_FS, PY_AUDITED_FS, PY_INVOICE_FEE_NOTE, CY_QUOTATION, OTHER).
Extract the following exact comparative figures:
1. client_name: Company name if found.
2. registration_no: Company registration number (e.g. SSM number) if found.
3. fye_date: Financial year end date in YYYY-MM-DD format if found.
4. py_revenue: Previous Year Total Gross Revenue / Turnover.
5. cy_revenue: Current Year Total Gross Revenue / Turnover.
6. py_assets: Previous Year Total Assets EXCLUDING Goodwill and Intangible Assets.
7. cy_assets: Current Year Total Assets EXCLUDING Goodwill and Intangible Assets.
8. py_expenses: Previous Year Total Operating Expenses EXCLUDING Cost of Sales / Direct Costs.
9. cy_expenses: Current Year Total Operating Expenses EXCLUDING Cost of Sales / Direct Costs.
10. py_audit_fee: Prior Year Statutory Audit Fee in RM (from PY Invoice / Fee Note or PY FS note) if present.
11. py_tax_fee: Prior Year Tax Fee in RM if present.
12. quotation_ref: CY Quotation reference number if quotation document is present.
13. quotation_date: Quotation date in YYYY-MM-DD format if present.
14. quoted_audit_fee: Quoted CY Audit/Engagement fee amount in RM if present.
15. quoted_tax_fee: Quoted CY Tax fee amount in RM if present.
16. extraction_notes: Brief accounting verification note explaining line-item mapping, exclusions, and source files used.

Return strict JSON matching the schema. Return numbers as plain numbers in RM without currency symbols or commas. If a number is not found, return 0.`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [...parts, { text: prompt }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              client_name: { type: Type.STRING },
              registration_no: { type: Type.STRING },
              fye_date: { type: Type.STRING },
              py_revenue: { type: Type.NUMBER },
              cy_revenue: { type: Type.NUMBER },
              py_assets: { type: Type.NUMBER },
              cy_assets: { type: Type.NUMBER },
              py_expenses: { type: Type.NUMBER },
              cy_expenses: { type: Type.NUMBER },
              py_audit_fee: { type: Type.NUMBER },
              py_tax_fee: { type: Type.NUMBER },
              quotation_ref: { type: Type.STRING },
              quotation_date: { type: Type.STRING },
              quoted_audit_fee: { type: Type.NUMBER },
              quoted_tax_fee: { type: Type.NUMBER },
              extraction_notes: { type: Type.STRING },
            },
            required: [
              'client_name',
              'fye_date',
              'py_revenue',
              'cy_revenue',
              'py_assets',
              'cy_assets',
              'py_expenses',
              'cy_expenses',
              'extraction_notes',
            ],
          },
        },
      });

      const text = response.text;
      if (!text) {
        return res.status(500).json({ error: 'No response received from Gemini 2.5 Flash.' });
      }

      return res.json(JSON.parse(text));
    } catch (err: any) {
      console.error('Gemini extraction error:', err);
      const errMsg = err?.message || '';
      if (
        errMsg.includes('API key') ||
        errMsg.includes('API_KEY') ||
        errMsg.includes('INVALID_ARGUMENT')
      ) {
        return res.status(400).json({
          error: 'Gemini API key is missing or invalid in the server environment.',
        });
      }
      return res.status(500).json({ error: errMsg || 'Internal server error during Gemini extraction.' });
    }
  });

  // Gemini 2.5 Flash Document Cross-Check Verification for Manager & Partner
  app.post('/api/verify-documents', async (req, res) => {
    try {
      const { documents, submittedValues } = req.body || {};
      const ai = createGeminiClient();
      if (!ai) {
        return res.status(400).json({
          error: 'GEMINI_API_KEY is not configured on the server environment.',
        });
      }

      const parts = buildGeminiParts(documents);
      if (parts.length === 0) {
        return res.status(400).json({
          error: 'At least one supporting document is required for AI cross-verification.',
        });
      }

      const prompt = `You are a Malaysian Audit Manager / Partner AI verification assistant.
Inspect the attached documents and extract these key figures for comparison against the submitted Time Cost sheet values:
- cy_revenue, py_revenue
- cy_assets (excl. goodwill/intangibles), py_assets
- cy_expenses (excl. cost of sales), py_expenses
- py_audit_fee, quoted_audit_fee

Return strict JSON with the extracted numbers and a short summary_note.`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [...parts, { text: prompt }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              cy_revenue: { type: Type.NUMBER },
              py_revenue: { type: Type.NUMBER },
              cy_assets: { type: Type.NUMBER },
              py_assets: { type: Type.NUMBER },
              cy_expenses: { type: Type.NUMBER },
              py_expenses: { type: Type.NUMBER },
              py_audit_fee: { type: Type.NUMBER },
              quoted_audit_fee: { type: Type.NUMBER },
              summary_note: { type: Type.STRING },
            },
            required: [
              'cy_revenue',
              'py_revenue',
              'cy_assets',
              'py_assets',
              'cy_expenses',
              'py_expenses',
              'summary_note',
            ],
          },
        },
      });

      const text = response.text;
      if (!text) {
        return res.status(500).json({ error: 'Empty verification response from Gemini 2.5 Flash.' });
      }

      const extracted = JSON.parse(text);
      const checks: { key: string; label: string; sub: number; ext: number }[] = [
        {
          key: 'cy_revenue',
          label: 'Total Revenue (CY)',
          sub: Number(submittedValues?.cy_revenue || 0),
          ext: Number(extracted.cy_revenue || 0),
        },
        {
          key: 'py_revenue',
          label: 'Total Revenue (PY)',
          sub: Number(submittedValues?.py_revenue || 0),
          ext: Number(extracted.py_revenue || 0),
        },
        {
          key: 'cy_assets',
          label: 'Total Assets (CY)',
          sub: Number(submittedValues?.cy_assets || 0),
          ext: Number(extracted.cy_assets || 0),
        },
        {
          key: 'py_assets',
          label: 'Total Assets (PY)',
          sub: Number(submittedValues?.py_assets || 0),
          ext: Number(extracted.py_assets || 0),
        },
        {
          key: 'cy_expenses',
          label: 'Total Operating Expenses (CY)',
          sub: Number(submittedValues?.cy_expenses || 0),
          ext: Number(extracted.cy_expenses || 0),
        },
        {
          key: 'py_expenses',
          label: 'Total Operating Expenses (PY)',
          sub: Number(submittedValues?.py_expenses || 0),
          ext: Number(extracted.py_expenses || 0),
        },
      ];

      if (Number(extracted.py_audit_fee || 0) > 0) {
        checks.push({
          key: 'py_audit_fee',
          label: 'Last Year Audit Fee',
          sub: Number(submittedValues?.py_audit_fee || 0),
          ext: Number(extracted.py_audit_fee || 0),
        });
      }
      if (Number(extracted.quoted_audit_fee || 0) > 0) {
        checks.push({
          key: 'quoted_audit_fee',
          label: 'Quoted Audit Fee',
          sub: Number(submittedValues?.quoted_audit_fee || 0),
          ext: Number(extracted.quoted_audit_fee || 0),
        });
      }

      const mismatches = checks
        .filter((c) => c.ext > 0 && Math.abs(c.sub - c.ext) > Math.max(10, c.ext * 0.01))
        .map((c) => ({
          field: c.label,
          submitted_value: c.sub,
          extracted_value: c.ext,
        }));

      const result: AiVerificationResult = {
        status: mismatches.length > 0 ? 'VALUE_MISMATCH_WARNING' : 'DOCUMENT_VERIFIED',
        checked_at: new Date().toISOString(),
        summary_note:
          mismatches.length > 0
            ? `${mismatches.length} discrepancy item(s) flagged against uploaded supporting documents. ${extracted.summary_note || ''}`
            : `All compared figures match uploaded documents. ${extracted.summary_note || ''}`,
        extracted_snapshot: {
          cy_revenue: Number(extracted.cy_revenue || 0),
          py_revenue: Number(extracted.py_revenue || 0),
          cy_assets: Number(extracted.cy_assets || 0),
          py_assets: Number(extracted.py_assets || 0),
          cy_expenses: Number(extracted.cy_expenses || 0),
          py_expenses: Number(extracted.py_expenses || 0),
          quoted_audit_fee: Number(extracted.quoted_audit_fee || 0),
        },
        mismatches,
      };

      return res.json(result);
    } catch (err: any) {
      console.error('Gemini verify error:', err);
      return res.status(500).json({
        error: err?.message || 'Internal server error during Gemini document verification.',
      });
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

startServer();
