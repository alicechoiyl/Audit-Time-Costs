import React, { useState } from 'react';
import { ArrowUpRight, CheckCheck, FileSignature, Mail, X } from 'lucide-react';
import type { EngagementNotification, StaffMember } from '../types/audit';
import { getDepartmentFirmEntity } from '../utils/rpg7';

interface NotificationDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: StaffMember;
  notifications: EngagementNotification[];
  onMarkAsRead: (notificationId: string) => void;
  onMarkAllRead: () => void;
  onSelectEngagement: (engagementId: string) => void;
  onOpenIndependenceLink?: (engagementId: string, targetUserId: string) => void;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  isOpen,
  onClose,
  currentUser,
  notifications,
  onMarkAsRead,
  onMarkAllRead,
  onSelectEngagement,
  onOpenIndependenceLink,
}) => {
  const [scope, setScope] = useState<'mine' | 'all'>('all');

  if (!isOpen) return null;

  const myNotifications = notifications.filter((n) =>
    n.recipient_ids.includes(currentUser.id)
  );
  const displayed = scope === 'mine' ? myNotifications : notifications;

  const unreadCount = myNotifications.filter(
    (n) => !n.read_by.includes(currentUser.id)
  ).length;

  const formatTimestamp = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-MY', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const eventTypeLabel = (event: EngagementNotification['trigger_event']) => {
    switch (event) {
      case 'SUBMITTED_TO_LEVEL_1':
        return 'Submitted → Level 1 Manager';
      case 'SUBMITTED_TO_LEVEL_2':
        return 'Submitted → Direct Level 2 Partner';
      case 'INDEPENDENCE_REQUEST':
        return 'Letter of Independence E-Sign';
      case 'RETURNED_BY_LEVEL_1':
        return 'Returned by Level 1';
      case 'APPROVED_BY_LEVEL_1':
        return 'Level 1 Approved';
      case 'RETURNED_BY_LEVEL_2':
        return 'Returned by Level 2';
      case 'APPROVED_BY_LEVEL_2':
        return 'Level 2 Approved (Finalized)';
      case 'AUDIT_ADMIN_HANDOVER':
        return 'Fee Letter Unlocked';
      case 'EXTENSION_UPDATED':
        return 'Deadline Extension Logged';
      case 'SECURITY_2FA_CODE':
        return 'Security 2FA Dispatch';
    }
  };

  const eventAccentColor = (event: EngagementNotification['trigger_event']) => {
    switch (event) {
      case 'APPROVED_BY_LEVEL_2':
      case 'APPROVED_BY_LEVEL_1':
      case 'AUDIT_ADMIN_HANDOVER':
        return 'text-[#76ABAE]';
      case 'RETURNED_BY_LEVEL_1':
      case 'RETURNED_BY_LEVEL_2':
      case 'INDEPENDENCE_REQUEST':
        return 'text-[#FF5722]';
      default:
        return 'text-[#303841]';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#303841]/35 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#303841]/20 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EFE8DD] bg-[#303841] px-6 py-4 text-white">
          <div>
            <h2 className="text-base font-semibold">Email Notification Outbox</h2>
            <p className="text-xs text-[#EFE8DD]/80">
              {currentUser.name} ({currentUser.email}) · {unreadCount} unread
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-[#EFE8DD]/75 hover:bg-white/15 hover:text-white transition-colors"
            aria-label="Close email outbox"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope Toggle + Mark All Read */}
        <div className="flex items-center justify-between border-b border-[#EFE8DD] bg-[#EFE8DD]/40 px-6 py-2.5">
          <div className="flex items-center gap-1 rounded-md bg-white p-0.5 border border-[#303841]/15">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`rounded px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                scope === 'mine'
                  ? 'bg-[#303841] text-white'
                  : 'text-[#303841]/70 hover:text-[#303841]'
              }`}
            >
              My Inbox ({myNotifications.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                scope === 'all'
                  ? 'bg-[#303841] text-white'
                  : 'text-[#303841]/70 hover:text-[#303841]'
              }`}
            >
              All Dispatches ({notifications.length})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF5722] hover:underline whitespace-nowrap"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
        </div>

        {/* Notification List */}
        <div className="flex-1 divide-y divide-[#EFE8DD] overflow-y-auto">
          {displayed.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <Mail className="mb-3 h-7 w-7 text-[#76ABAE]" />
              <p className="text-sm font-semibold text-[#303841]">Outbox is empty</p>
              <p className="mt-1 text-xs text-[#303841]/65">
                Independence declaration links, approval alerts, and 2FA dispatches appear here.
              </p>
            </div>
          ) : (
            displayed.map((item) => {
              const isForMe = item.recipient_ids.includes(currentUser.id);
              const isUnread = isForMe && !item.read_by.includes(currentUser.id);

              return (
                <div
                  key={item.id}
                  className={`px-6 py-4 transition-colors ${
                    isUnread ? 'bg-[#EFE8DD]/45' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-bold ${eventAccentColor(item.trigger_event)}`}>
                      {eventTypeLabel(item.trigger_event)}
                      {isUnread ? ' · UNREAD' : ''}
                    </span>
                    <span className="font-mono text-[11px] text-[#303841]/55 tabular-nums">
                      {formatTimestamp(item.timestamp)}
                    </span>
                  </div>

                  {item.department && (
                    <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-[#76ABAE]">
                      {getDepartmentFirmEntity(item.department).displayWithReg}
                    </p>
                  )}

                  <p className="mt-1.5 text-sm font-semibold text-[#303841]">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#303841]/75">{item.message}</p>

                  {item.details.length > 0 && (
                    <dl className="mt-2.5 space-y-1 border-t border-[#EFE8DD] pt-2 text-xs">
                      {item.details.map((d, idx) => (
                        <div key={idx} className="flex items-baseline justify-between gap-3">
                          <dt className="text-[#303841]/60 shrink-0">{d.label}</dt>
                          <dd className="font-mono text-right text-[#303841] tabular-nums">
                            {d.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {/* Clickable Letter of Independence E-Sign link */}
                  {item.confirmation_link && onOpenIndependenceLink && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (isUnread) onMarkAsRead(item.id);
                          onOpenIndependenceLink(
                            item.confirmation_link!.engagement_id,
                            item.confirmation_link!.recipient_user_id
                          );
                          onClose();
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#FF5722] px-3 py-2 text-xs font-semibold text-white hover:bg-[#e64a19]"
                      >
                        <FileSignature className="h-3.5 w-3.5" />
                        {item.confirmation_link.label} ({item.confirmation_link.recipient_name})
                      </button>
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EFE8DD] pt-2 text-xs">
                    <span className="truncate text-[#303841]/65">
                      To: {item.recipient_labels.join(', ')}
                    </span>
                    {item.engagement_id && item.engagement_id !== 'SYSTEM' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isUnread) onMarkAsRead(item.id);
                          onSelectEngagement(item.engagement_id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#303841] hover:text-[#FF5722] whitespace-nowrap shrink-0"
                      >
                        Open Job
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
