import crypto from 'node:crypto';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import type {
  AiVerificationResult,
  AuditLogEntry,
  DeletedSubmissionBackup,
} from './src/types/audit.ts';
import {
  CAN_DELETE_AUDIT_LOGS,
  CAN_PURGE_AUDIT_LOGS,
  canAccessDangerZone,
  canDeleteEngagement,
  canManageDeletedBackups,
  canViewAuditTrail,
} from './src/utils/permissions.ts';
import {
  createChainedAuditLog,
  GENESIS_AUDIT_HASH,
  type CreateAuditLogInput,
} from './src/utils/auditLogChain.ts';

dotenv.config();

const serverAuditLogs: AuditLogEntry[] = [];
const serverDeletedBackups: DeletedSubmissionBackup[] = [];

interface PurgeOtpRecord {
  code: string;
  actorId: string;
  expiresAt: number;
  attempts: number;
}
const purgeOtpStore = new Map<string, PurgeOtpRecord>();

interface PartnerCredentialRecord {
  salt: string;
  hash: string;
  failedAttempts: number;
  locked: boolean;
}
const partnerCredentialStore = new Map<string, PartnerCredentialRecord>();
const MAX_PARTNER_AUTH_ATTEMPTS = 5;

function timingSafeStringMatch(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function hashServerScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function hashLegacyWebCryptoSha256(password: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
}

function validateStrongPassword(password: string): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include uppercase, lowercase, and a numeric digit.';
  }
  return null;
}

function rolesInclude(roles: string | string[] | undefined, target: string): boolean {
  if (!roles) return false;
  if (Array.isArray(roles)) {
    return roles.map((r) => String(r).toUpperCase()).includes(target);
  }
  return String(roles)
    .split(',')
    .map((r) => r.trim().toUpperCase())
    .includes(target);
}

function verifyPartnerAuthorization(params: {
  actorId: string;
  providedPassword: string;
  clientSalt?: string;
  clientHash?: string;
  clientFailedAttempts?: number;
  clientLocked?: boolean;
}): {
  ok: boolean;
  status: number;
  error?: string;
  failedAttempts: number;
  locked: boolean;
} {
  const { actorId, providedPassword, clientSalt, clientHash, clientFailedAttempts = 0, clientLocked = false } = params;
  const existing = partnerCredentialStore.get(actorId);
  const currentAttempts = Math.max(existing?.failedAttempts ?? 0, Number(clientFailedAttempts) || 0);
  const isCurrentlyLocked = Boolean(existing?.locked || clientLocked || currentAttempts >= MAX_PARTNER_AUTH_ATTEMPTS);

  if (isCurrentlyLocked) {
    return {
      ok: false,
      status: 423,
      error: 'Partner account is LOCKED after 5 failed password attempts. Contact System Admin to unlock.',
      failedAttempts: MAX_PARTNER_AUTH_ATTEMPTS,
      locked: true,
    };
  }

  const envPasscode = (process.env.PARTNER_ACTION_PASSCODE || '').trim();
  const hasServerHash = Boolean(existing?.salt && existing?.hash);
  const hasClientHash =
    typeof clientSalt === 'string' &&
    clientSalt.length > 0 &&
    typeof clientHash === 'string' &&
    /^[a-f0-9]{64}$/i.test(clientHash);

  if (!envPasscode && !hasServerHash && !hasClientHash) {
    return {
      ok: false,
      status: 412,
      error: 'Partner password is not set yet. Configure your Partner password first.',
      failedAttempts: currentAttempts,
      locked: false,
    };
  }

  let matched = false;
  if (providedPassword) {
    if (envPasscode && timingSafeStringMatch(envPasscode, providedPassword)) {
      matched = true;
    } else if (hasServerHash && existing) {
      const candidate = hashServerScrypt(providedPassword, existing.salt);
      if (timingSafeStringMatch(existing.hash, candidate)) {
        matched = true;
      }
    } else if (hasClientHash && clientSalt && clientHash) {
      const candidate = hashLegacyWebCryptoSha256(providedPassword, clientSalt);
      if (timingSafeStringMatch(clientHash.toLowerCase(), candidate.toLowerCase())) {
        matched = true;
      }
    }
  }

  if (!matched) {
    const nextAttempts = currentAttempts + 1;
    const locked = nextAttempts >= MAX_PARTNER_AUTH_ATTEMPTS;
    if (existing) {
      existing.failedAttempts = nextAttempts;
      existing.locked = locked;
    } else {
      partnerCredentialStore.set(actorId, {
        salt: '',
        hash: '',
        failedAttempts: nextAttempts,
        locked,
      });
    }
    return {
      ok: false,
      status: locked ? 423 : 403,
      error: locked
        ? 'Invalid Partner Password — Account LOCKED (5/5 failed attempts). Contact System Admin to unlock.'
        : `Invalid Partner Password (${nextAttempts}/${MAX_PARTNER_AUTH_ATTEMPTS} failed attempts).`,
      failedAttempts: nextAttempts,
      locked,
    };
  }

  if (existing) {
    existing.failedAttempts = 0;
    existing.locked = false;
  }
  return { ok: true, status: 200, failedAttempts: 0, locked: false };
}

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

  // Partner Password Status (never exposes secrets/hashes)
  app.get('/api/auth/partner-password/status', (_req, res) => {
    const claimedUserIds = Array.from(partnerCredentialStore.entries())
      .filter(([, rec]) => Boolean(rec.hash))
      .map(([id]) => id);
    return res.json({
      envConfigured: Boolean((process.env.PARTNER_ACTION_PASSCODE || '').trim()),
      claimedUserIds,
    });
  });

  // One-time First-Run Partner Password Setup (scrypt hashed on server)
  app.post('/api/auth/partner-password/claim', (req, res) => {
    const { currentUser, password, prevHash } = req.body || {};
    if (!currentUser?.id) {
      return res.status(401).json({ error: 'Unauthorized: Authenticated user context is required.' });
    }
    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!rolesInclude(userRoles, 'PARTNER')) {
      return res.status(403).json({
        error: 'Forbidden: Only a Partner can configure a Partner authorization password.',
      });
    }

    const existing = partnerCredentialStore.get(currentUser.id);
    if (existing?.locked) {
      return res.status(423).json({
        error: 'Partner account is LOCKED. Contact System Admin to unlock before configuring a password.',
      });
    }
    if (existing?.hash) {
      return res.status(409).json({
        error: 'Partner password is already configured for this account.',
      });
    }

    const cleanPassword = typeof password === 'string' ? password : '';
    const policyErr = validateStrongPassword(cleanPassword);
    if (policyErr) {
      return res.status(400).json({ error: policyErr });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashServerScrypt(cleanPassword, salt);
    partnerCredentialStore.set(currentUser.id, {
      salt,
      hash,
      failedAttempts: 0,
      locked: false,
    });

    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'PARTNER'),
        action: 'PARTNER_PASSWORD_CONFIGURED',
        entityType: 'SYSTEM',
        entityId: currentUser.id,
        clientName: 'Security Governance',
        summary: `Partner ${currentUser.name} configured their Partner authorization password for Danger Zone controls`,
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({ ok: true, auditLog: logEntry });
  });

  app.post('/api/auth/partner-password/update', (req, res) => {
    const { currentUser, currentPassword, newPassword, partnerAuthProof, prevHash } = req.body || {};
    if (!currentUser?.id) {
      return res.status(401).json({ error: 'Unauthorized: Authenticated user context is required.' });
    }
    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!rolesInclude(userRoles, 'PARTNER')) {
      return res.status(403).json({
        error: 'Forbidden: Only a Partner can rotate a Partner authorization password.',
      });
    }

    const existing = partnerCredentialStore.get(currentUser.id);
    if (existing?.locked) {
      return res.status(423).json({
        error: 'Partner account is LOCKED. Contact System Admin to unlock before updating password.',
      });
    }

    const cleanNewPassword = typeof newPassword === 'string' ? newPassword : '';
    if (cleanNewPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    if (existing?.hash && existing?.salt) {
      const provided = typeof currentPassword === 'string' ? currentPassword : '';
      const candidate = hashServerScrypt(provided, existing.salt);
      if (!provided || !timingSafeStringMatch(existing.hash, candidate)) {
        return res.status(403).json({ error: 'Current password is incorrect.' });
      }
    } else if (partnerAuthProof?.salt && partnerAuthProof?.hash) {
      const provided = typeof currentPassword === 'string' ? currentPassword : '';
      const candidate = hashLegacyWebCryptoSha256(provided, String(partnerAuthProof.salt));
      if (
        !provided ||
        !timingSafeStringMatch(String(partnerAuthProof.hash).toLowerCase(), candidate.toLowerCase())
      ) {
        return res.status(403).json({ error: 'Current password is incorrect.' });
      }
    } else {
      return res.status(403).json({
        error: 'Current password verification proof is required to rotate Partner credentials.',
      });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashServerScrypt(cleanNewPassword, salt);
    partnerCredentialStore.set(currentUser.id, {
      salt,
      hash,
      failedAttempts: 0,
      locked: false,
    });

    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'PARTNER'),
        action: 'PARTNER_PASSWORD_CONFIGURED',
        entityType: 'SYSTEM',
        entityId: currentUser.id,
        clientName: 'Security Governance',
        summary: `Partner ${currentUser.name} updated their personal login password and Partner authorization PIN via My Profile`,
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({ ok: true, auditLog: logEntry });
  });

  // System Admin unlock endpoint to clear server-side Partner password lockout
  app.post('/api/auth/partner-password/unlock', (req, res) => {
    const { currentUser, targetUserId } = req.body || {};
    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!currentUser?.id || !rolesInclude(userRoles, 'SYSTEM_ADMIN')) {
      return res.status(403).json({
        error: 'Forbidden: Only System Admins can unlock Partner accounts.',
      });
    }
    if (typeof targetUserId === 'string' && targetUserId.trim()) {
      const existing = partnerCredentialStore.get(targetUserId.trim());
      if (existing) {
        existing.failedAttempts = 0;
        existing.locked = false;
      }
    }
    return res.json({ ok: true });
  });

  // Danger Zone: Reset planned section hours
  app.post('/api/engagements/:id/reset-hours', (req, res) => {
    const engagementId = req.params.id;
    const {
      currentUser,
      engagement,
      reason,
      partnerPassword,
      partnerAuthProof,
      prevHash,
    } = req.body || {};

    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!currentUser || !canAccessDangerZone(userRoles)) {
      return res.status(403).json({
        error: 'Forbidden: Only Partner or System Admin can access the Danger Zone.',
      });
    }

    const resetReason = typeof reason === 'string' ? reason.trim() : '';
    if (!resetReason) {
      return res.status(400).json({
        error: 'Bad Request: A mandatory Reason for Resetting Hours is required.',
      });
    }

    const clientName = engagement?.clientName || engagement?.client_info?.client_name || engagementId;
    const isPartnerActor = rolesInclude(userRoles, 'PARTNER');
    let partnerPasswordVerified = false;

    if (isPartnerActor) {
      const verification = verifyPartnerAuthorization({
        actorId: currentUser.id,
        providedPassword: typeof partnerPassword === 'string' ? partnerPassword : '',
        clientSalt: partnerAuthProof?.salt,
        clientHash: partnerAuthProof?.hash,
        clientFailedAttempts: currentUser.failed_login_attempts,
        clientLocked: currentUser.is_locked,
      });

      if (!verification.ok) {
        appendAuditLog(
          {
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles),
            action: verification.locked ? 'USER_LOCKED_OUT' : 'PARTNER_AUTH_FAILED',
            entityType: 'ENGAGEMENT',
            entityId: engagementId,
            clientName,
            summary: `Blocked Reset Hours on "${clientName}" — ${verification.error}`,
            metadata: {
              attemptedAction: 'RESET_PLANNED_HOURS',
              failedAttempts: verification.failedAttempts,
              locked: verification.locked,
            },
          },
          typeof prevHash === 'string' ? prevHash : undefined
        );
        return res.status(verification.status).json({
          error: verification.error,
          failedAttempts: verification.failedAttempts,
          locked: verification.locked,
        });
      }
      partnerPasswordVerified = true;
    }

    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles),
        action: 'DANGER_ZONE_HOURS_RESET',
        entityType: 'ENGAGEMENT',
        entityId: engagementId,
        clientName,
        summary: `Reset all planned section hours and reverted "${clientName}" to Draft via Danger Zone${
          partnerPasswordVerified ? ' (Partner Password Verified)' : ''
        } — Reason: ${resetReason}`,
        metadata: {
          previousStatus: engagement?.status || 'DRAFT',
          reason: resetReason,
          partnerPasswordVerified,
        },
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({ ok: true, partnerPasswordVerified, auditLog: logEntry });
  });

  // Role-based engagement deletion (Draft hard-delete for creator; Submitted soft-delete to backup archive for Partner)
  app.delete('/api/engagements/:id', (req, res) => {
    const engagementId = req.params.id;
    const {
      currentUser,
      engagement,
      backupSnapshot,
      reason,
      partnerPassword,
      partnerAuthProof,
      prevHash,
    } = req.body || {};

    if (!currentUser?.id) {
      return res.status(401).json({
        error: 'Unauthorized: Authenticated user context is required.',
      });
    }

    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    const status = String(engagement?.status || 'DRAFT');
    const clientName =
      engagement?.clientName || engagement?.client_info?.client_name || 'Untitled New Engagement';
    const jobRef = engagement?.jobRef || engagementId;
    const proposedFee =
      engagement?.proposedFee ??
      engagement?.approvals?.decided_cy_audit_fee ??
      engagement?.prior_fees?.py_audit_fee ??
      null;

    if (status === 'DRAFT') {
      const isCreator =
        currentUser.id === engagement?.createdById ||
        (Boolean(engagement?.submittedById) && currentUser.id === engagement?.submittedById);
      if (!canDeleteEngagement(userRoles, status, isCreator)) {
        return res.status(403).json({
          error: 'Forbidden: Only the creating Executor / Submitter can delete a Draft engagement.',
        });
      }

      const logEntry = appendAuditLog(
        {
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'EXECUTOR'),
          action: 'DRAFT_ENGAGEMENT_DELETED',
          entityType: 'ENGAGEMENT',
          entityId: engagementId,
          clientName,
          summary: `${currentUser.name} deleted Draft engagement "${clientName}" (${jobRef}) and all unsaved time entries`,
          metadata: {
            clientName,
            jobRef,
            deletedAt: new Date().toISOString(),
            previousStatus: status,
          },
        },
        typeof prevHash === 'string' ? prevHash : undefined
      );

      return res.json({ ok: true, deletedEngagementId: engagementId, auditLog: logEntry });
    }

    // Post-submission deletion: strictly Partner-only override -> soft-delete into Backup Archive
    if (!canDeleteEngagement(userRoles, status, false)) {
      return res.status(403).json({
        error: 'Forbidden: Post-submission records can only be deleted by a Partner.',
      });
    }

    const deletionReason = typeof reason === 'string' ? reason.trim() : '';
    if (!deletionReason) {
      return res.status(400).json({
        error: 'Bad Request: A mandatory Deletion Reason is required for Partner deletion.',
      });
    }

    const verification = verifyPartnerAuthorization({
      actorId: currentUser.id,
      providedPassword: typeof partnerPassword === 'string' ? partnerPassword : '',
      clientSalt: partnerAuthProof?.salt,
      clientHash: partnerAuthProof?.hash,
      clientFailedAttempts: currentUser.failed_login_attempts,
      clientLocked: currentUser.is_locked,
    });

    if (!verification.ok) {
      appendAuditLog(
        {
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'PARTNER'),
          action: verification.locked ? 'USER_LOCKED_OUT' : 'PARTNER_AUTH_FAILED',
          entityType: 'ENGAGEMENT',
          entityId: engagementId,
          clientName,
          summary: `Blocked Partner deletion of "${clientName}" (${jobRef}) — ${verification.error}`,
          metadata: {
            attemptedAction: 'DELETE_SUBMITTED_ENGAGEMENT',
            jobRef,
            failedAttempts: verification.failedAttempts,
            locked: verification.locked,
          },
        },
        typeof prevHash === 'string' ? prevHash : undefined
      );
      return res.status(verification.status).json({
        error: verification.error,
        failedAttempts: verification.failedAttempts,
        locked: verification.locked,
      });
    }

    const deletedAt = new Date().toISOString();
    const backupId =
      typeof backupSnapshot?.backup_id === 'string' && backupSnapshot.backup_id.trim()
        ? backupSnapshot.backup_id.trim()
        : `BKP-${Date.now().toString(36).toUpperCase()}`;

    if (backupSnapshot && typeof backupSnapshot === 'object') {
      const normalizedBackup: DeletedSubmissionBackup = {
        ...backupSnapshot,
        backup_id: backupId,
        engagement_id: engagementId,
        job_ref: jobRef,
        client_name: clientName,
        deleted_by_id: currentUser.id,
        deleted_by_name: currentUser.name,
        deleted_by_role: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'PARTNER'),
        deletion_reason: deletionReason,
        deleted_at: deletedAt,
      };
      const existingIdx = serverDeletedBackups.findIndex((b) => b.backup_id === backupId);
      if (existingIdx >= 0) {
        serverDeletedBackups[existingIdx] = normalizedBackup;
      } else {
        serverDeletedBackups.unshift(normalizedBackup);
      }
    }

    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'PARTNER'),
        action: 'PARTNER_SUBMISSION_DELETED',
        entityType: 'ENGAGEMENT',
        entityId: engagementId,
        clientName,
        summary: `Partner ${currentUser.name} soft-deleted submitted engagement "${clientName}" (${jobRef}) to System Admin Backup Archive (${backupId}) (Partner Password Verified) — Reason: ${deletionReason}`,
        metadata: {
          backupId,
          clientName,
          jobRef,
          partnerName: currentUser.name,
          reason: deletionReason,
          deletedAt,
          partnerPasswordVerified: true,
          deletedEngagementSnapshot: {
            clientName,
            jobRef,
            proposedFee,
            status,
          },
        },
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({
      ok: true,
      softDeleted: true,
      partnerPasswordVerified: true,
      backupId,
      deletedEngagementId: engagementId,
      auditLog: logEntry,
    });
  });

  // GET /api/deleted-backups — Strictly System Admin Only
  app.get('/api/deleted-backups', requireAuth, (req: AuthenticatedRequest, res) => {
    const rolesHeader = req.headers['x-user-roles'];
    const roles =
      typeof rolesHeader === 'string' && rolesHeader.trim()
        ? rolesHeader.split(',').map((r) => r.trim())
        : req.user?.role;

    if (!canManageDeletedBackups(roles)) {
      return res.status(403).json({
        error: 'Forbidden: Only System Admins can access the Deleted Submissions Backup Archive.',
      });
    }

    return res.json(serverDeletedBackups);
  });

  // POST /api/deleted-backups/:backupId/restore — Strictly System Admin Only
  app.post('/api/deleted-backups/:backupId/restore', (req, res) => {
    const { backupId } = req.params;
    const { currentUser, backupSummary, prevHash } = req.body || {};

    if (!currentUser?.id) {
      return res.status(401).json({
        error: 'Unauthorized: Authenticated user context is required.',
      });
    }

    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!canManageDeletedBackups(userRoles)) {
      return res.status(403).json({
        error: 'Forbidden: Only System Admins can restore deleted submissions from backup.',
      });
    }

    const idx = serverDeletedBackups.findIndex((b) => b.backup_id === backupId);
    const removed = idx >= 0 ? serverDeletedBackups.splice(idx, 1)[0] : null;
    purgeOtpStore.delete(backupId);

    const clientName = removed?.client_name || backupSummary?.clientName || 'Restored Engagement';
    const jobRef = removed?.job_ref || backupSummary?.jobRef || backupId;
    const engagementId = removed?.engagement_id || backupSummary?.engagementId || backupId;
    const previousStatus = removed?.previous_status || backupSummary?.previousStatus || 'PENDING_LEVEL_1';

    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'SYSTEM_ADMIN'),
        action: 'SUBMISSION_RESTORED_FROM_BACKUP',
        entityType: 'ENGAGEMENT',
        entityId: engagementId,
        clientName,
        summary: `System Admin ${currentUser.name} restored "${clientName}" (${jobRef}) from Backup Archive (${backupId}) to status ${previousStatus}`,
        metadata: {
          backupId,
          jobRef,
          clientName,
          restoredStatus: previousStatus,
          restoredAt: new Date().toISOString(),
        },
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({
      ok: true,
      restoredBackupId: backupId,
      auditLog: logEntry,
    });
  });

  // POST /api/deleted-backups/:backupId/request-purge-otp — Strictly System Admin Only (2FA)
  app.post('/api/deleted-backups/:backupId/request-purge-otp', (req, res) => {
    const { backupId } = req.params;
    const { currentUser } = req.body || {};

    if (!currentUser?.id) {
      return res.status(401).json({
        error: 'Unauthorized: Authenticated user context is required.',
      });
    }

    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!canManageDeletedBackups(userRoles)) {
      return res.status(403).json({
        error: 'Forbidden: Only System Admins can request permanent purge 2FA verification.',
      });
    }

    const code = String(crypto.randomInt(100000, 999999));
    const ttlSeconds = 300;
    purgeOtpStore.set(backupId, {
      code,
      actorId: currentUser.id,
      expiresAt: Date.now() + ttlSeconds * 1000,
      attempts: 0,
    });

    return res.json({
      ok: true,
      backupId,
      expiresInSeconds: ttlSeconds,
      // Delivered to System Admin's in-app Email Outbox in this sandbox environment
      outboxOtpCode: code,
    });
  });

  // DELETE /api/deleted-backups/:backupId/purge — Strictly System Admin Only (Requires 2FA OTP + Retention Review)
  app.delete('/api/deleted-backups/:backupId/purge', (req, res) => {
    const { backupId } = req.params;
    const { currentUser, otpCode, retentionNote, backupSummary, prevHash } = req.body || {};

    if (!currentUser?.id) {
      return res.status(401).json({
        error: 'Unauthorized: Authenticated user context is required.',
      });
    }

    const userRoles = currentUser?.roles?.length ? currentUser.roles : currentUser?.role;
    if (!canManageDeletedBackups(userRoles)) {
      return res.status(403).json({
        error: 'Forbidden: Only System Admins can permanently purge archived backups.',
      });
    }

    const cleanNote = typeof retentionNote === 'string' ? retentionNote.trim() : '';
    if (!cleanNote) {
      return res.status(400).json({
        error: 'Bad Request: A mandatory retention review note is required before permanent purge.',
      });
    }

    const cleanOtp = typeof otpCode === 'string' ? otpCode.trim() : '';
    const record = purgeOtpStore.get(backupId);
    if (!record || record.actorId !== currentUser.id) {
      return res.status(400).json({
        error: '2FA verification required: Request a fresh 6-digit OTP code before purging.',
      });
    }
    if (Date.now() > record.expiresAt) {
      purgeOtpStore.delete(backupId);
      return res.status(400).json({
        error: '2FA code expired. Please request a new 6-digit verification code.',
      });
    }
    if (record.attempts >= 5) {
      purgeOtpStore.delete(backupId);
      return res.status(429).json({
        error: 'Too many invalid 2FA attempts. Request a new verification code.',
      });
    }

    if (!timingSafeStringMatch(record.code, cleanOtp)) {
      record.attempts += 1;
      return res.status(403).json({
        error: `Invalid 2FA verification code (${5 - record.attempts} attempts remaining).`,
      });
    }

    purgeOtpStore.delete(backupId);
    const idx = serverDeletedBackups.findIndex((b) => b.backup_id === backupId);
    const purged = idx >= 0 ? serverDeletedBackups.splice(idx, 1)[0] : null;

    const clientName = purged?.client_name || backupSummary?.clientName || 'Archived Engagement';
    const jobRef = purged?.job_ref || backupSummary?.jobRef || backupId;
    const engagementId = purged?.engagement_id || backupSummary?.engagementId || backupId;

    const logEntry = appendAuditLog(
      {
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: Array.isArray(userRoles) ? userRoles.join(', ') : String(userRoles || 'SYSTEM_ADMIN'),
        action: 'DELETED_BACKUP_PERMANENTLY_PURGED',
        entityType: 'ENGAGEMENT',
        entityId: engagementId,
        clientName,
        summary: `System Admin ${currentUser.name} permanently purged backup "${clientName}" (${jobRef}, ${backupId}) after 2FA & retention review — Note: ${cleanNote}`,
        metadata: {
          backupId,
          jobRef,
          clientName,
          retentionNote: cleanNote,
          originalPartnerReason: purged?.deletion_reason || backupSummary?.deletionReason || '',
          purgedAt: new Date().toISOString(),
          verified2FA: true,
        },
      },
      typeof prevHash === 'string' ? prevHash : undefined
    );

    return res.json({
      ok: true,
      purgedBackupId: backupId,
      auditLog: logEntry,
    });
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
Analyze the attached client supporting documents (CY_DRAFT_FS, PY_AUDITED_FS, PY_INVOICE_FEE_NOTE, PY_AUDIT_INVOICE, PY_TAX_INVOICE, PY_COMPILATION_INVOICE, CY_QUOTATION, TU_AUDIT_CONFIRMATION, TU_TAX_CONFIRMATION, TU_COMPILATION_CONFIRMATION, TU_COMBINED_CONFIRMATION, OTHER).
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
12. py_compilation_fee: Prior Year Compilation Fee in RM if present.
13. quotation_ref: CY Quotation reference number if quotation document is present.
14. quotation_date: Quotation date in YYYY-MM-DD format if present.
15. quoted_audit_fee: Quoted CY Audit/Engagement fee amount in RM if present.
16. quoted_tax_fee: Quoted CY Tax fee amount in RM if present.
17. quoted_compilation_fee: Quoted CY Compilation fee amount in RM if present.
18. tu_confirmed_audit_fee: TU confirmed Current Year Audit Fee in RM (from TU confirmation email, fee schedule, or TU_*_CONFIRMATION documents) if present.
19. tu_confirmed_tax_fee: TU confirmed Current Year Tax Fee in RM (from TU confirmation email, fee schedule, or TU_*_CONFIRMATION documents) if present.
20. tu_confirmed_compilation_fee: TU confirmed Current Year Compilation Fee in RM (from TU confirmation email, fee schedule, or TU_*_CONFIRMATION documents) if present.
21. extraction_notes: Brief accounting verification note explaining line-item mapping, exclusions, and source files used.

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
              py_compilation_fee: { type: Type.NUMBER },
              quotation_ref: { type: Type.STRING },
              quotation_date: { type: Type.STRING },
              quoted_audit_fee: { type: Type.NUMBER },
              quoted_tax_fee: { type: Type.NUMBER },
              quoted_compilation_fee: { type: Type.NUMBER },
              tu_confirmed_audit_fee: { type: Type.NUMBER },
              tu_confirmed_tax_fee: { type: Type.NUMBER },
              tu_confirmed_compilation_fee: { type: Type.NUMBER },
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
