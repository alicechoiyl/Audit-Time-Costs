import React, { useMemo } from 'react';
import type { AuditLogEntry } from '../types/audit';
import { canViewAuditTrail } from '../utils/permissions';

interface AuditTrailProps {
  logs: readonly AuditLogEntry[];
  userRole: string;
  engagementId?: string;
}

export const AuditTrailPanel: React.FC<AuditTrailProps> = ({
  logs,
  userRole,
  engagementId,
}) => {
  const filteredLogs = useMemo(() => {
    const list = engagementId
      ? logs.filter((log) => (log.entityId || log.engagement_id) === engagementId)
      : logs;
    return [...list].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [logs, engagementId]);

  const chainIntact = useMemo(() => {
    for (let i = 0; i < logs.length; i++) {
      if (!logs[i].hash) return false;
      if (i > 0 && logs[i].prevHash !== logs[i - 1].hash) return false;
    }
    return true;
  }, [logs]);

  // Strictly hidden for all roles except System Admin
  if (!canViewAuditTrail(userRole)) {
    return null;
  }

  return (
    <div className="border border-[#303841]/15 rounded-lg bg-white p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE8DD] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[#303841]">
              System Admin — Activity Audit Trail
            </h3>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#303841] text-white">
              Admin Only
            </span>
          </div>
          <p className="text-xs text-[#303841]/65 mt-0.5">
            Append-only SHA-256 hash-chained record. Deletion and modification are permanently disabled for all roles.
          </p>
        </div>
        <span
          className={`text-xs font-semibold px-2.5 py-1 rounded border ${
            chainIntact
              ? 'bg-[#76ABAE]/15 text-[#303841] border-[#76ABAE]/50'
              : 'bg-[#FF5722]/15 text-[#FF5722] border-[#FF5722]/50'
          }`}
        >
          {chainIntact ? 'SHA-256 Chain Verified' : 'Integrity Warning'}
        </span>
      </div>

      <div className="divide-y divide-[#EFE8DD] max-h-96 overflow-y-auto">
        {filteredLogs.length === 0 ? (
          <p className="text-xs text-[#303841]/55 py-6 text-center">No audit events recorded yet.</p>
        ) : (
          filteredLogs.map((log) => {
            const meta = log.metadata as
              | {
                  clientName?: string;
                  jobRef?: string;
                  partnerName?: string;
                  reason?: string;
                }
              | undefined;
            return (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-[#303841]">
                    {log.actorName || log.actor_name}{' '}
                    <span className="text-[#303841]/55 font-normal">
                      ({log.actorRole || log.actor_role})
                    </span>
                  </p>
                  <p className="text-[#303841]/85">{log.summary || log.details}</p>
                  {log.action === 'PARTNER_SUBMISSION_DELETED' && meta?.reason && (
                    <div className="rounded border border-[#FF5722]/30 bg-[#FF5722]/5 px-2.5 py-1.5 text-[11px] text-[#303841]">
                      <span className="font-semibold text-[#FF5722]">Partner Deletion Record:</span>{' '}
                      Client: <strong>{meta.clientName || log.client_name}</strong> · Job Ref:{' '}
                      <strong className="font-mono">{meta.jobRef || log.entityId}</strong> · Partner:{' '}
                      <strong>{meta.partnerName || log.actorName}</strong> · Reason:{' '}
                      <em>&ldquo;{meta.reason}&rdquo;</em>
                    </div>
                  )}
                  <p className="text-[11px] text-[#303841]/55 font-mono">
                    Action: {log.action} · Hash: {(log.hash || '').slice(0, 12)}…
                  </p>
                </div>
                <span className="text-[11px] text-[#303841]/55 whitespace-nowrap font-mono tabular-nums">
                  {new Date(log.timestamp).toLocaleString()}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
