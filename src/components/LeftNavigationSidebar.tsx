import React from 'react';
import {
  Briefcase,
  Calculator,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Lock,
  LogOut,
  Mail,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { AuditEngagement, StaffMember } from '../types/audit';
import { getDepartmentLabel, getEngagementJobReference } from '../utils/rpg7';
import {
  getEngagementRolesLabel,
  getSystemRolesLabel,
  hasSystemRole,
} from '../utils/permissions';

export type NavView = 'engagements' | 'time_ledger' | 'rpg7' | 'roster';

interface LeftNavigationSidebarProps {
  activeNav: NavView;
  onSelectNav: (nav: NavView) => void;
  selectedEngagement: AuditEngagement | null;
  actionableCount: number;
  currentUser: StaffMember;
  unreadNotifCount: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenOutbox: () => void;
  onOpenProfileModal: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const cleaned = name
    .replace(/^(Dato'|Datin|Dr\.|Ir\.|Mr\.|Ms\.|Mrs\.)\s+/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const LeftNavigationSidebar: React.FC<LeftNavigationSidebarProps> = ({
  activeNav,
  onSelectNav,
  selectedEngagement,
  actionableCount,
  currentUser,
  unreadNotifCount,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenOutbox,
  onOpenProfileModal,
  onSignOut,
}) => {
  const isSystemAdmin = hasSystemRole(currentUser, 'SYSTEM_ADMIN');

  const showPartnerSectionJump = Boolean(
    selectedEngagement &&
      (selectedEngagement.status === 'PENDING_LEVEL_2' ||
        selectedEngagement.status === 'APPROVED_COMPLETED')
  );

  const departmentsText =
    currentUser.departments && currentUser.departments.length > 0
      ? currentUser.departments.map((d) => getDepartmentLabel(d)).join(' · ')
      : 'No Department';

  const systemRolesRaw = getSystemRolesLabel(currentUser, true);
  const systemRolesText = systemRolesRaw === 'None' ? 'No System Role' : systemRolesRaw;

  const engagementRolesRaw = getEngagementRolesLabel(currentUser, true);
  const engagementRolesText =
    engagementRolesRaw === 'None' ? 'No Engagement Role' : engagementRolesRaw;

  const handleJumpToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    onCloseMobile();
  };

  const quickJumpItems: Array<{ id: string; label: string }> = selectedEngagement
    ? [
        { id: 'section-job-profile', label: 'Job Commencement Profile' },
        { id: 'section-part-a', label: 'Part A — Financial Figures' },
        { id: 'section-parts-bcd', label: 'Parts B, C & D — Fee Comparison' },
        ...(showPartnerSectionJump
          ? [{ id: 'section-partner-fee', label: 'Partner Final Fee Determination' }]
          : []),
      ]
    : [];

  const renderSidebarBody = (isCompact: boolean) => (
    <div className="flex h-full flex-col bg-[#303841] text-white select-none">
      {/* Brand Header */}
      <div
        className={`flex items-center border-b border-white/10 ${
          isCompact ? 'flex-col gap-2 px-2 py-3.5' : 'justify-between gap-2 px-4 py-3.5'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelectNav('engagements');
            onCloseMobile();
          }}
          className={`flex items-center gap-2.5 text-left min-w-0 ${
            isCompact ? 'justify-center' : ''
          }`}
          title="Ing Wang & Co. (AF-1499) / TJW Group"
        >
          <span className="h-8 w-1.5 shrink-0 rounded-full bg-[#FF5722]" />
          {isCompact ? (
            <span className="font-mono text-xs font-bold tracking-tight text-white">IW</span>
          ) : (
            <div className="min-w-0">
              <p className="text-[12px] font-bold tracking-tight text-white leading-tight truncate">
                ING WANG &amp; CO. (AF-1499)
              </p>
              <p className="text-[10px] font-semibold tracking-wide text-[#EFE8DD]/80 leading-tight truncate">
                TJW GROUP
              </p>
              <p className="mt-0.5 text-[10px] font-mono text-[#76ABAE] leading-tight truncate">
                Time Cost &amp; Engagement System
              </p>
            </div>
          )}
        </button>

        {/* Desktop Collapse/Expand Toggle */}
        <button
          type="button"
          onClick={onToggleCollapse}
          title={isCompact ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
          aria-label={isCompact ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
          className="hidden lg:inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/5 text-[#EFE8DD]/80 hover:bg-white/15 hover:text-white transition-colors"
        >
          {isCompact ? (
            <ChevronsRight className="h-4 w-4" />
          ) : (
            <ChevronsLeft className="h-4 w-4" />
          )}
        </button>

        {/* Mobile Close Button */}
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/5 text-[#EFE8DD]/80 hover:bg-white/15 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Middle Primary Navigation */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3.5 space-y-5">
        <nav aria-label="Primary navigation" className="space-y-1">
          {!isCompact && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#EFE8DD]/45">
              Workspaces
            </p>
          )}

          {/* 1. Engagements */}
          <div>
            <button
              type="button"
              onClick={() => {
                onSelectNav('engagements');
                onCloseMobile();
              }}
              title={isCompact ? `Engagements (${actionableCount} pending)` : undefined}
              className={`group relative flex w-full items-center rounded-md text-xs font-semibold transition-colors ${
                isCompact ? 'justify-center px-2 py-2.5' : 'justify-between gap-2 px-2.5 py-2'
              } ${
                activeNav === 'engagements'
                  ? 'bg-[#76ABAE] text-[#303841]'
                  : 'text-[#EFE8DD]/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              {activeNav === 'engagements' && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#FF5722]" />
              )}
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Briefcase className="h-4 w-4 shrink-0" />
                {!isCompact && <span className="whitespace-nowrap truncate">Engagements</span>}
              </span>
              {!isCompact && actionableCount > 0 && (
                <span
                  title={`${actionableCount} actionable or pending engagement${
                    actionableCount === 1 ? '' : 's'
                  }`}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    activeNav === 'engagements'
                      ? 'bg-[#303841] text-white'
                      : 'bg-[#FF5722] text-white'
                  }`}
                >
                  {actionableCount}
                </span>
              )}
              {isCompact && actionableCount > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF5722] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                  {actionableCount}
                </span>
              )}
            </button>

            {/* Contextual Quick-Jump Sub-Menu when inside an Active Engagement */}
            {!isCompact && selectedEngagement && quickJumpItems.length > 0 && (
              <div className="mt-1.5 ml-3.5 border-l border-[#76ABAE]/40 pl-3 py-1 space-y-0.5">
                <p
                  className="px-1.5 pb-1 font-mono text-[10px] font-semibold text-[#76ABAE] truncate"
                  title={`${getEngagementJobReference(selectedEngagement)} · ${
                    selectedEngagement.client_info.client_name || 'Active Engagement'
                  }`}
                >
                  {getEngagementJobReference(selectedEngagement)}
                </p>
                {quickJumpItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleJumpToSection(item.id)}
                    className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11px] font-medium text-[#EFE8DD]/80 hover:bg-white/10 hover:text-white transition-colors"
                  >
                    <span className="text-[#FF5722] text-[10px] leading-none">•</span>
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Time Cost Ledger */}
          <button
            type="button"
            onClick={() => {
              onSelectNav('time_ledger');
              onCloseMobile();
            }}
            title={isCompact ? 'Time Cost Ledger' : undefined}
            className={`relative flex w-full items-center rounded-md text-xs font-semibold transition-colors ${
              isCompact ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-2.5 py-2'
            } ${
              activeNav === 'time_ledger' && !selectedEngagement
                ? 'bg-[#76ABAE] text-[#303841]'
                : 'text-[#EFE8DD]/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            {activeNav === 'time_ledger' && !selectedEngagement && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#FF5722]" />
            )}
            <Clock className="h-4 w-4 shrink-0" />
            {!isCompact && <span className="whitespace-nowrap truncate">Time Cost Ledger</span>}
          </button>

          {/* 3. MIA RPG 7 */}
          <button
            type="button"
            onClick={() => {
              onSelectNav('rpg7');
              onCloseMobile();
            }}
            title={isCompact ? 'MIA RPG 7 Benchmark Calculator' : undefined}
            className={`relative flex w-full items-center rounded-md text-xs font-semibold transition-colors ${
              isCompact ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-2.5 py-2'
            } ${
              activeNav === 'rpg7' && !selectedEngagement
                ? 'bg-[#76ABAE] text-[#303841]'
                : 'text-[#EFE8DD]/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            {activeNav === 'rpg7' && !selectedEngagement && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#FF5722]" />
            )}
            <Calculator className="h-4 w-4 shrink-0" />
            {!isCompact && <span className="whitespace-nowrap truncate">MIA RPG 7</span>}
          </button>

          {/* 4. Staff & Admin (System Admin Only) */}
          {isSystemAdmin && (
            <button
              type="button"
              onClick={() => {
                onSelectNav('roster');
                onCloseMobile();
              }}
              title={isCompact ? 'Staff & Admin' : undefined}
              className={`relative flex w-full items-center rounded-md text-xs font-semibold transition-colors ${
                isCompact ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-2.5 py-2'
              } ${
                activeNav === 'roster' && !selectedEngagement
                  ? 'bg-[#76ABAE] text-[#303841]'
                  : 'text-[#EFE8DD]/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              {activeNav === 'roster' && !selectedEngagement && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[#FF5722]" />
              )}
              <Users className="h-4 w-4 shrink-0" />
              {!isCompact && <span className="whitespace-nowrap truncate">Staff &amp; Admin</span>}
            </button>
          )}
        </nav>

        {/* Communications Utility */}
        <div className="border-t border-white/10 pt-3.5 space-y-1">
          {!isCompact && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#EFE8DD]/45">
              Notifications
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              onOpenOutbox();
              onCloseMobile();
            }}
            title={isCompact ? `Email Outbox (${unreadNotifCount} unread)` : undefined}
            className={`relative flex w-full items-center rounded-md text-xs font-semibold text-[#EFE8DD]/85 hover:bg-white/10 hover:text-white transition-colors ${
              isCompact ? 'justify-center px-2 py-2' : 'justify-between gap-2 px-2.5 py-2'
            }`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Mail className="h-4 w-4 shrink-0 text-[#76ABAE]" />
              {!isCompact && <span className="whitespace-nowrap">Outbox</span>}
            </span>
            {!isCompact && unreadNotifCount > 0 && (
              <span className="rounded bg-[#FF5722] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                {unreadNotifCount}
              </span>
            )}
            {isCompact && unreadNotifCount > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF5722] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                {unreadNotifCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Bottom Docked User Profile & Sign Out */}
      <div className="border-t border-white/10 bg-[#262d35] p-2.5">
        {isCompact ? (
          <div className="flex flex-col items-center gap-2 py-0.5">
            <button
              type="button"
              onClick={() => {
                onOpenProfileModal();
                onCloseMobile();
              }}
              title={`${currentUser.name} (${currentUser.email}) · Open My Profile`}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-[#76ABAE]/40 bg-[#76ABAE]/20 font-mono text-xs font-bold text-[#76ABAE] hover:bg-[#76ABAE]/30 transition-colors"
            >
              {getInitials(currentUser.name)}
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenProfileModal();
                onCloseMobile();
              }}
              title="My Profile & Security"
              aria-label="Open My Profile & Security"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-[#EFE8DD]/80 hover:bg-white/15 hover:text-white transition-colors"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onSignOut();
              }}
              title="Sign Out"
              aria-label="Sign Out"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#FF5722]/35 bg-[#FF5722]/15 text-[#FF5722] hover:bg-[#FF5722] hover:text-white transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="rounded-md border border-white/10 bg-[#303841]/90 p-2.5 space-y-2">
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#76ABAE]/40 bg-[#76ABAE]/15 font-mono text-xs font-bold text-[#76ABAE]">
                {getInitials(currentUser.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <p className="text-xs font-bold text-white truncate" title={currentUser.name}>
                    {currentUser.name}
                  </p>
                  {currentUser.is_locked && (
                    <Lock className="h-3 w-3 shrink-0 text-[#FF5722]" aria-label="Account locked" />
                  )}
                </div>
                <p
                  className="text-[10px] font-mono text-[#EFE8DD]/70 truncate"
                  title={currentUser.email}
                >
                  {currentUser.email}
                </p>
                <p className="text-[10px] font-medium text-[#76ABAE] truncate" title={departmentsText}>
                  {departmentsText}
                </p>
              </div>
            </div>

            <div className="space-y-0.5 border-t border-white/10 pt-2 text-[10px] leading-snug">
              <p className="text-[#EFE8DD]/85 truncate" title={`System Roles: ${systemRolesText}`}>
                <span className="text-[#EFE8DD]/50">Sys: </span>
                <span className="font-semibold text-white">{systemRolesText}</span>
              </p>
              <p
                className="text-[#EFE8DD]/85 truncate"
                title={`Engagement Roles: ${engagementRolesText}`}
              >
                <span className="text-[#EFE8DD]/50">Eng: </span>
                <span className="font-medium text-[#EFE8DD]">{engagementRolesText}</span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  onOpenProfileModal();
                  onCloseMobile();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-[#EFE8DD] hover:border-[#76ABAE]/60 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5 text-[#76ABAE]" />
                <span>My Profile</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onSignOut();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#FF5722]/40 bg-[#FF5722]/15 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-[#FF5722] transition-colors whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Left Sidebar */}
      <aside
        aria-label="Main Sidebar"
        className={`no-print hidden lg:flex fixed inset-y-0 left-0 z-30 flex-col border-r border-white/10 shadow-md transition-[width] duration-200 ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        {renderSidebarBody(collapsed)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[#303841]/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile Sidebar"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-white/10 shadow-2xl"
          >
            {renderSidebarBody(false)}
          </aside>
        </div>
      )}
    </>
  );
};
