import React, { useEffect, useState } from 'react';
import { Lock, Mail, Menu } from 'lucide-react';
import type {
  ApproverAmendmentEntry,
  AuditEngagement,
  AuditLogEntry,
  DeletedSubmissionBackup,
  Department,
  EngagementNotification,
  IndependenceSignOff,
  MilestoneStep,
  PartnerFeeDecisionPayload,
  StaffMember,
  TimeCostEntry,
} from './types/audit';
import {
  createAccountsFinanceSections,
  createEmpty26Sections,
  DEFAULT_SEED_PASSWORD,
  getDefaultFirstReviewer,
  getDefaultManager,
  getDefaultPartner,
  getStoredDepartmentRoster,
  INDUSTRY_OPTIONS,
  saveDepartmentRoster,
} from './data/roster';
import {
  createSeedEngagements,
  createSeedNotifications,
  createSeedTimeEntries,
} from './data/seedEngagements';
import {
  calculateHourBudgetBreakdown,
  computeActiveEngagementFee,
  formatDateDisplay,
  formatDateTimeDisplay,
  formatRM,
  getConfirmedFeeBreakdown,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getEngagementJobReference,
  getExecutorRateForTier,
  getSelectedTargetFeeCategories,
  resolveEngagementLastActivity,
  sanitizeAuditFileNumber,
} from './utils/rpg7';
import {
  buildEffectiveIndependenceDeclarations,
  getDeclarationDateIso,
  getDeclarationDateString,
} from './utils/independenceExporter';
import {
  canAccessDangerZone,
  canManageDeletedBackups,
  evaluateEngagementAccess,
  getAllowedDepartmentsForCreation,
  getPrimaryRoleLabel,
  hasAnyRole,
  hasEngagementRole,
  hasSystemRole,
  isDepartmentAllowedForUser,
} from './utils/permissions';
import {
  createChainedAuditLog,
  GENESIS_AUDIT_HASH,
  normalizeLegacyAuditLogs,
  type CreateAuditLogInput,
} from './utils/auditLogChain';
import { generateSalt, hashPassword, verifyPassword } from './utils/authCrypto';
import { EngagementList } from './components/EngagementList';
import { EngagementWorkspace } from './components/EngagementWorkspace';
import { TimeCostsLedgerView } from './components/TimeCostsLedgerView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { RosterView } from './components/RosterView';
import { Rpg7ReferenceView } from './components/Rpg7ReferenceView';
import { AuthLandingView } from './components/AuthLandingView';
import { IndependenceDeclarationModal } from './components/IndependenceDeclarationModal';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { LeftNavigationSidebar, type NavView } from './components/LeftNavigationSidebar';
import { MyProfileModal } from './components/MyProfileModal';
import {
  migrateLegacyEngagementsToIndexedDB,
  stripDocumentBinariesForLocalStorage,
} from './utils/documentStorage';

const STORAGE_ENGAGEMENTS_KEY = 'meridian_timecost_engagements_v6';
const STORAGE_TIME_ENTRIES_KEY = 'meridian_timecost_entries_v6';
const STORAGE_NOTIFICATIONS_KEY = 'meridian_timecost_notifications_v6';
const STORAGE_LEGACY_SESSION_KEY = 'meridian_timecost_session_v6';
const STORAGE_AUDIT_LOGS_KEY = 'meridian_timecost_audit_logs_v6';
const STORAGE_DELETED_BACKUPS_KEY = 'meridian_timecost_deleted_backups_v6';
const STORAGE_SIDEBAR_COLLAPSED_KEY = 'meridian_sidebar_collapsed_v1';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function App() {
  const [roster, setRoster] = useState<StaffMember[]>(() => getStoredDepartmentRoster());

  // Enforce explicit Work Email + Password login on app open and keep active session in memory
  const [currentUser, setCurrentUser] = useState<StaffMember | null>(null);
  const [lastLoginEmail, setLastLoginEmail] = useState<string>('');
  const [signedOutNotice, setSignedOutNotice] = useState<string>('');

  const [engagements, setEngagements] = useState<AuditEngagement[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ENGAGEMENTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((eng: AuditEngagement) => {
            let nextEng = eng;
            if (!nextEng.lastActivityAt) {
              const resolved = resolveEngagementLastActivity(nextEng);
              nextEng = {
                ...nextEng,
                lastActivityAt: resolved.timestamp || nextEng.updated_at || nextEng.created_at,
                lastActivityLabel: nextEng.lastActivityLabel || resolved.label,
              };
            }
            if (nextEng.department !== 'AUDIT') return nextEng;
            if (nextEng.client_info?.file_number) {
              const legacyYearFirst = nextEng.client_info.file_number
                .trim()
                .match(/^AUD-\d{4}-(\d+)$/i);
              const normalizedFileNo = legacyYearFirst
                ? legacyYearFirst[1]
                : sanitizeAuditFileNumber(nextEng.client_info.file_number);
              if (normalizedFileNo !== nextEng.client_info.file_number) {
                nextEng = {
                  ...nextEng,
                  client_info: {
                    ...nextEng.client_info,
                    file_number: normalizedFileNo,
                  },
                };
              }
            }
            const rate =
              nextEng.time_budget?.charge_out_rate ||
              getExecutorRateForTier(nextEng.time_budget?.executor_tier);
            const activeFee = computeActiveEngagementFee(nextEng);
            const hourBreakdown = calculateHourBudgetBreakdown(activeFee, rate);
            return {
              ...nextEng,
              time_budget: {
                ...nextEng.time_budget,
                charge_out_rate: rate,
                active_engagement_fee: activeFee,
                total_allowable_hours: hourBreakdown.totalAllowableHours,
                clear_review_reserve_hours: hourBreakdown.clearReviewReserveHours,
                allowed_hours_cap: hourBreakdown.plannableSectionCapHours,
              },
            };
          });
        }
      }
    } catch {
      // Fallback
    }
    return createSeedEngagements();
  });

  const [timeEntries, setTimeEntries] = useState<TimeCostEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_TIME_ENTRIES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fallback
    }
    return createSeedTimeEntries();
  });

  const [notifications, setNotifications] = useState<EngagementNotification[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_NOTIFICATIONS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (n: EngagementNotification) =>
              n.id !== 'notif-seed-admin' && n.trigger_event !== 'AUDIT_ADMIN_HANDOVER'
          );
        }
      }
    } catch {
      // Fallback
    }
    return createSeedNotifications();
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AUDIT_LOGS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return normalizeLegacyAuditLogs(parsed);
      }
    } catch {
      // Fallback
    }
    return [];
  });

  const [deletedBackups, setDeletedBackups] = useState<DeletedSubmissionBackup[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_DELETED_BACKUPS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fallback
    }
    return [];
  });

  const [activeNav, setActiveNav] = useState<NavView>('engagements');
  const [selectedEngagementId, setSelectedEngagementId] = useState<string | null>(() => {
    try {
      const param = new URLSearchParams(window.location.search).get('engagement');
      return param ? param.trim() : null;
    } catch {
      return null;
    }
  });
  const [isOutboxOpen, setIsOutboxOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [independenceModal, setIndependenceModal] = useState<{
    engagementId: string;
    targetUserId?: string;
  } | null>(null);
  const [partnerEnvConfigured, setPartnerEnvConfigured] = useState(false);
  const [serverClaimedPartnerIds, setServerClaimedPartnerIds] = useState<string[]>([]);
  const [approverBaselines, setApproverBaselines] = useState<Record<string, AuditEngagement>>({});

  useEffect(() => {
    let active = true;
    fetch('/api/auth/partner-password/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setPartnerEnvConfigured(Boolean(data.envConfigured));
        if (Array.isArray(data.claimedUserIds)) {
          setServerClaimedPartnerIds(data.claimedUserIds);
        }
      })
      .catch(() => {
        // Ignore offline status check
      });
    return () => {
      active = false;
    };
  }, []);

  // Remove any legacy persisted session object from localStorage and bootstrap salted seed password hashes
  useEffect(() => {
    try {
      localStorage.removeItem(STORAGE_LEGACY_SESSION_KEY);
    } catch {
      // Ignore
    }

    let cancelled = false;
    const missingHash = roster.some((s) => !s.password_hash || !s.password_salt);
    if (!missingHash) return;

    (async () => {
      const updatedRoster = await Promise.all(
        roster.map(async (member) => {
          if (member.password_hash && member.password_salt) return member;
          const salt = generateSalt();
          const hash = await hashPassword(DEFAULT_SEED_PASSWORD, salt);
          return {
            ...member,
            password_salt: salt,
            password_hash: hash,
          };
        })
      );
      if (cancelled) return;
      setRoster(updatedRoster);
      saveDepartmentRoster(updatedRoster);
    })();

    return () => {
      cancelled = true;
    };
    // Run once on initial boot to hash uninitialized seed staff accounts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed));
    } catch {
      // Ignore
    }
  }, [sidebarCollapsed]);

  // Sync ?engagement= query parameter with selectedEngagementId and listen for back/forward URL navigation
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (selectedEngagementId) {
        url.searchParams.set('engagement', selectedEngagementId);
      } else {
        url.searchParams.delete('engagement');
      }
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history API restrictions in sandboxed iframes
    }
  }, [selectedEngagementId]);

  useEffect(() => {
    const onPopState = () => {
      try {
        const param = new URLSearchParams(window.location.search).get('engagement');
        setSelectedEngagementId(param ? param.trim() : null);
      } catch {
        setSelectedEngagementId(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Automatically leave Staff & Admin view if active user loses or does not hold System Admin role
  useEffect(() => {
    if (currentUser && activeNav === 'roster' && !hasSystemRole(currentUser, 'SYSTEM_ADMIN')) {
      setActiveNav('engagements');
    }
  }, [activeNav, currentUser]);

  useEffect(() => {
    let active = true;
    migrateLegacyEngagementsToIndexedDB(engagements)
      .then(({ engagements: migrated, migratedCount }) => {
        if (active && migratedCount > 0) {
          setEngagements(migrated);
        }
      })
      .catch(() => {
        // Ignore IndexedDB unavailable in non-standard contexts
      });
    return () => {
      active = false;
    };
    // Run once on initial boot to offload any legacy localStorage data_url payloads into IndexedDB
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      const compactEngagements = stripDocumentBinariesForLocalStorage(engagements);
      localStorage.setItem(STORAGE_ENGAGEMENTS_KEY, JSON.stringify(compactEngagements));
    } catch {
      // Ignore
    }
  }, [engagements]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TIME_ENTRIES_KEY, JSON.stringify(timeEntries));
    } catch {
      // Ignore
    }
  }, [timeEntries]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_NOTIFICATIONS_KEY, JSON.stringify(notifications));
    } catch {
      // Ignore
    }
  }, [notifications]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AUDIT_LOGS_KEY, JSON.stringify(auditLogs));
    } catch {
      // Ignore
    }
  }, [auditLogs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DELETED_BACKUPS_KEY, JSON.stringify(deletedBackups));
    } catch {
      // Ignore
    }
  }, [deletedBackups]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? '' : curr));
    }, 4500);
  };

  const pushNotification = (
    notif: Omit<EngagementNotification, 'id' | 'timestamp' | 'read_by'>
  ) => {
    const newNotif: EngagementNotification = {
      ...notif,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      read_by: [],
    };
    setNotifications((prev) => [newNotif, ...prev]);
  };

  const appendAuditLog = (input: CreateAuditLogInput) => {
    setAuditLogs((prev) => {
      const prevHash = prev.length > 0 ? prev[prev.length - 1].hash : GENESIS_AUDIT_HASH;
      return [...prev, createChainedAuditLog(input, prevHash)];
    });
  };

  const handleUpdateEngagement = (updated: AuditEngagement) => {
    setEngagements((prev) =>
      prev.map((e) => {
        if (e.engagement_id !== updated.engagement_id) return e;
        if (
          updated.status === 'DRAFT' &&
          updated.department !== e.department &&
          !isDepartmentAllowedForUser(currentUser, updated.department)
        ) {
          return e;
        }
        const isEditablePrepStatus =
          updated.status === 'DRAFT' ||
          updated.status === 'RETURNED_BY_LEVEL_1' ||
          updated.status === 'RETURNED_BY_LEVEL_2';
        const hasExplicitNewActivity =
          Boolean(updated.lastActivityAt) && updated.lastActivityAt !== e.lastActivityAt;
        if (isEditablePrepStatus && !hasExplicitNewActivity) {
          const now = new Date().toISOString();
          return {
            ...updated,
            updated_at: now,
            lastActivityAt: now,
            lastActivityLabel: 'Draft Saved',
          };
        }
        return updated;
      })
    );
  };

  const selectedEngagement = selectedEngagementId
    ? engagements.find((e) => e.engagement_id === selectedEngagementId) ?? null
    : null;
  const selectedAllowed =
    currentUser &&
    selectedEngagement &&
    evaluateEngagementAccess(currentUser, selectedEngagement).canView
      ? selectedEngagement
      : null;

  useEffect(() => {
    if (!selectedAllowed) return;
    if (
      selectedAllowed.status !== 'PENDING_LEVEL_1' &&
      selectedAllowed.status !== 'PENDING_LEVEL_2'
    ) {
      return;
    }
    const key = `${selectedAllowed.engagement_id}:${selectedAllowed.status}`;
    setApproverBaselines((prev) => {
      if (prev[key]) return prev;
      return {
        ...prev,
        [key]: structuredClone(selectedAllowed),
      };
    });
  }, [selectedAllowed]);

  if (!currentUser) {
    return (
      <AuthLandingView
        roster={roster}
        initialEmail={lastLoginEmail}
        signedOutNotice={signedOutNotice}
        onLoginSuccess={(staff) => {
          setCurrentUser(staff);
          setLastLoginEmail(staff.email);
          setSignedOutNotice('');
          const landingView: NavView = staff.default_landing_view || 'engagements';
          setActiveNav(landingView);
          if (selectedEngagementId) {
            const targetEng = engagements.find((e) => e.engagement_id === selectedEngagementId);
            if (!targetEng || !evaluateEngagementAccess(staff, targetEng).canView) {
              setSelectedEngagementId(null);
            }
          }
          showToast(`Signed in as ${staff.name} (${getPrimaryRoleLabel(staff)}).`);
        }}
        onUpdateRosterMember={(updated) => {
          const next = roster.map((s) => (s.id === updated.id ? updated : s));
          setRoster(next);
          saveDepartmentRoster(next);
        }}
        onRegisterMember={(created) => {
          const next = [created, ...roster];
          setRoster(next);
          saveDepartmentRoster(next);
        }}
        onSend2FACodeNotification={(email, name, code, purpose) => {
          pushNotification({
            engagement_id: 'SYSTEM',
            client_name: 'Security Governance',
            trigger_event: 'SECURITY_2FA_CODE',
            recipient_ids: [],
            recipient_emails: [email],
            recipient_labels: [`${name} <${email}>`],
            title: `2FA Verification Code (${purpose})`,
            message: `Your 6-digit verification code is ${code}. Valid for this session.`,
            details: [
              { label: 'Recipient', value: email },
              { label: '2FA OTP', value: code },
            ],
          });
        }}
        onAuditSecurityEvent={(action, staff, summary) => {
          appendAuditLog({
            actorId: staff.id,
            actorName: staff.name,
            actorRole: staff.roles.join(', '),
            action,
            entityType: 'SYSTEM',
            entityId: staff.id,
            clientName: 'Security Authentication',
            summary,
          });
        }}
      />
    );
  }

  const unreadNotifCount = notifications.filter(
    (n) => n.recipient_ids.includes(currentUser.id) && !n.read_by.includes(currentUser.id)
  ).length;

  const handleSignOut = () => {
    const previousEmail = currentUser.email;
    setLastLoginEmail(previousEmail);
    setSignedOutNotice(`Signed out from ${previousEmail}. Sign in with your Work Email & Password.`);
    setSelectedEngagementId(null);
    setIsProfileModalOpen(false);
    setIsOutboxOpen(false);
    setMobileMenuOpen(false);
    setCurrentUser(null);
    try {
      localStorage.removeItem(STORAGE_LEGACY_SESSION_KEY);
    } catch {
      // Ignore
    }
  };

  const handleUpdateMyProfile = (updates: {
    name: string;
    email: string;
    default_landing_view: 'engagements' | 'time_ledger';
  }): { ok: boolean; error?: string } => {
    const trimmedName = updates.name.trim();
    const normalizedEmail = updates.email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      return { ok: false, error: 'Display Name must be at least 2 characters.' };
    }
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      return { ok: false, error: 'Please enter a valid Work Email address.' };
    }
    const duplicate = roster.find(
      (s) => s.id !== currentUser.id && s.email.trim().toLowerCase() === normalizedEmail
    );
    if (duplicate) {
      return {
        ok: false,
        error: `Work Email "${normalizedEmail}" is already assigned to ${duplicate.name}.`,
      };
    }

    const emailChanged = normalizedEmail !== currentUser.email.trim().toLowerCase();
    const updatedUser: StaffMember = {
      ...currentUser,
      name: trimmedName,
      email: normalizedEmail,
      default_landing_view: updates.default_landing_view,
    };
    const nextRoster = roster.map((s) => (s.id === currentUser.id ? updatedUser : s));
    setRoster(nextRoster);
    saveDepartmentRoster(nextRoster);
    setCurrentUser(updatedUser);
    setLastLoginEmail(normalizedEmail);

    appendAuditLog({
      actorId: updatedUser.id,
      actorName: updatedUser.name,
      actorRole: updatedUser.roles.join(', '),
      action: 'USER_ROLE_RATE_UPDATED',
      entityType: 'ROSTER',
      entityId: updatedUser.id,
      clientName: 'User Profile',
      summary: `${updatedUser.name} updated personal profile preferences${
        emailChanged ? ` (Work Email changed to ${normalizedEmail})` : ''
      } (Landing View: ${
        updates.default_landing_view === 'time_ledger' ? 'Time Cost Ledger' : 'Engagements'
      })`,
    });
    showToast(
      emailChanged
        ? `Profile saved and Work Email updated to ${normalizedEmail}.`
        : 'Personal profile preferences updated.'
    );
    return { ok: true };
  };

  const handleChangeMyPassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (currentUser.password_hash && currentUser.password_salt) {
      const validCurrent = await verifyPassword(
        currentPassword,
        currentUser.password_salt,
        currentUser.password_hash
      );
      if (!validCurrent) {
        return { ok: false, error: 'Current password is incorrect.' };
      }
    }

    const latestPrevHash =
      auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].hash : GENESIS_AUDIT_HASH;
    let serverLog: AuditLogEntry | null = null;

    if (hasSystemRole(currentUser, 'LEVEL_2_APPROVER')) {
      try {
        const res = await fetch('/api/auth/partner-password/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentUser: {
              id: currentUser.id,
              name: currentUser.name,
              role: currentUser.roles[0],
              roles: currentUser.roles,
            },
            currentPassword,
            newPassword,
            partnerAuthProof:
              currentUser.password_salt && currentUser.password_hash
                ? { salt: currentUser.password_salt, hash: currentUser.password_hash }
                : undefined,
            prevHash: latestPrevHash,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          return { ok: false, error: data?.error || 'Unable to update Partner password.' };
        }
        serverLog = data?.auditLog ?? null;
        setServerClaimedPartnerIds((prev) =>
          prev.includes(currentUser.id) ? prev : [...prev, currentUser.id]
        );
      } catch {
        // Offline local fallback continues below
      }
    }

    const salt = generateSalt();
    const hash = await hashPassword(newPassword, salt);
    const updatedUser: StaffMember = {
      ...currentUser,
      password_salt: salt,
      password_hash: hash,
      must_change_password: false,
      failed_login_attempts: 0,
    };
    const nextRoster = roster.map((s) => (s.id === currentUser.id ? updatedUser : s));
    setRoster(nextRoster);
    saveDepartmentRoster(nextRoster);
    setCurrentUser(updatedUser);

    setAuditLogs((prev) => {
      const currentPrev = prev.length > 0 ? prev[prev.length - 1].hash : GENESIS_AUDIT_HASH;
      if (serverLog && serverLog.hash && serverLog.prevHash === currentPrev) {
        return [...prev, serverLog];
      }
      return [
        ...prev,
        createChainedAuditLog(
          {
            actorId: updatedUser.id,
            actorName: updatedUser.name,
            actorRole: updatedUser.roles.join(', '),
            action: 'USER_PASSWORD_RESET',
            entityType: 'SYSTEM',
            entityId: updatedUser.id,
            clientName: 'Security Governance',
            summary: `${updatedUser.name} updated their personal login password / approval PIN via My Profile`,
          },
          currentPrev
        ),
      ];
    });
    showToast('Password / approval PIN updated successfully.');
    return { ok: true };
  };

  const handleCreateNewEngagement = (requestedDept?: Department) => {
    const allowedDepts = getAllowedDepartmentsForCreation(currentUser);
    if (allowedDepts.length === 0) {
      showToast('No department assigned — contact System Admin.');
      return;
    }
    if (requestedDept && !allowedDepts.includes(requestedDept)) {
      showToast(
        `Cannot create engagement: you are not assigned to the ${getDepartmentLabel(requestedDept)} department.`
      );
      return;
    }
    const dept: Department = requestedDept ?? allowedDepts[0];
    const prefix = dept === 'AUDIT' ? 'ENG' : dept === 'ACCOUNTS' ? 'ACC' : 'FIN';
    const maxExistingNum = engagements.reduce((max, item) => {
      const audMatch = item.engagement_id.match(/^AUD-(\d+)-\d{4}$/i);
      const stdMatch = item.engagement_id.match(/^(?:ENG|ACC|FIN)-\d{4}-(\d+)$/i);
      const num = audMatch
        ? parseInt(audMatch[1], 10)
        : stdMatch
        ? parseInt(stdMatch[1], 10)
        : 0;
      return num > max ? num : max;
    }, 0);
    const nextNum = Math.max(engagements.length, maxExistingNum) + 1;
    const newId = `${prefix}-2026-${String(nextNum).padStart(3, '0')}`;
    const sections =
      dept === 'AUDIT' ? createEmpty26Sections() : createAccountsFinanceSections(dept);

    const isAuditDept = dept === 'AUDIT';
    const leadExecutor = isAuditDept
      ? hasEngagementRole(currentUser, 'EXECUTOR') && currentUser.departments.includes(dept)
        ? currentUser
        : roster.find(
            (s) =>
              s.is_active &&
              !s.is_locked &&
              s.departments.includes(dept) &&
              hasEngagementRole(s, 'EXECUTOR')
          ) || currentUser
      : currentUser;
    const firstReviewer = isAuditDept ? getDefaultFirstReviewer(roster, dept) : undefined;
    const secondReviewer = isAuditDept ? getDefaultManager(roster, dept) : undefined;
    const finalReviewer = isAuditDept ? getDefaultPartner(roster, dept) : undefined;
    const rate = getExecutorRateForTier(leadExecutor.executor_tier);

    const now = new Date().toISOString();
    const created: AuditEngagement = {
      engagement_id: newId,
      department: dept,
      status: 'DRAFT',
      created_at: now,
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Created',
      created_by_id: currentUser.id,
      client_info: {
        ...(dept === 'AUDIT'
          ? {
              file_number: '',
              audit_start_year: '',
              company_address: '',
              company_address_line1: '',
              company_address_line2: '',
              company_address_line3: '',
              company_address_line4: '',
              target_fee_category: 'AUDIT_FEE' as const,
              target_fee_categories: ['AUDIT_FEE' as const],
            }
          : {
              target_fee_categories: [],
            }),
        client_name: '',
        registration_no: '',
        fye_date: '',
        industry: INDUSTRY_OPTIONS[0],
      },
      team_assignment: {
        pic_ids: isAuditDept && leadExecutor ? [leadExecutor.id] : [currentUser.id],
        first_reviewer_ids: isAuditDept && firstReviewer ? [firstReviewer.id] : [],
        second_reviewer_ids: isAuditDept && secondReviewer ? [secondReviewer.id] : [],
        final_reviewer_ids: isAuditDept && finalReviewer ? [finalReviewer.id] : [],
        manager_id: isAuditDept ? secondReviewer?.id || '' : '',
        manager_name: isAuditDept ? secondReviewer?.name || '' : '',
        partner_id: isAuditDept ? finalReviewer?.id || '' : '',
        partner_name: isAuditDept ? finalReviewer?.name || '' : '',
        lead_pic_id: leadExecutor?.id || currentUser.id,
        lead_pic_name: leadExecutor?.name || currentUser.name,
        lead_pic_email: leadExecutor?.email || currentUser.email,
      },
      financials: {
        cy_revenue: 0,
        py_revenue: 0,
        cy_assets: 0,
        py_assets: 0,
        cy_expenses: 0,
        py_expenses: 0,
      },
      prior_fees: {
        newly_incorporated: false,
        py_audit_fee: 0,
        tax_handled_by_firm: false,
        tax_agent_external: false,
        py_tax_fee: 0,
        accountancy_na: false,
        py_accountancy_fee: 0,
        compilation_na: false,
        py_compilation_fee: 0,
        mbrs_na: false,
        py_mbrs_fee: 0,
        mitrs_na: false,
        py_mitrs_fee: 0,
        other_na: false,
        py_other_fee: 0,
      },
      quotation: {
        quotation_issued: false,
        quotation_type: 'NONE',
        tax_included: false,
        fixed_audit_fee: 0,
        fixed_tax_fee: 0,
        fixed_accountancy_fee: 0,
        fixed_compilation_fee: 0,
        fixed_mbrs_fee: 0,
        fixed_mitrs_fee: 0,
        fixed_other_fee: 0,
        audit_is_range: false,
        accountancy_is_range: false,
        compilation_is_range: false,
        mbrs_is_range: false,
        tax_is_range: false,
        mitrs_is_range: false,
        other_is_range: false,
        range_audit_min: 0,
        range_audit_max: 0,
        range_tax_min: 0,
        range_tax_max: 0,
        range_accountancy_min: 0,
        range_accountancy_max: 0,
        range_compilation_min: 0,
        range_compilation_max: 0,
        range_mbrs_min: 0,
        range_mbrs_max: 0,
        range_mitrs_min: 0,
        range_mitrs_max: 0,
        range_other_min: 0,
        range_other_max: 0,
      },
      schedule: {
        commencement_date: '',
        target_completion_date: '',
        milestones: {
          first_review_date: '',
          clear_first_review_date: '',
          second_review_date: '',
          clear_second_review_date: '',
          send_out_draft_date: '',
        },
        milestone_items: [],
      },
      time_budget: {
        executor_tier: leadExecutor.executor_tier || 'L1',
        charge_out_rate: rate,
        active_engagement_fee: 0,
        total_allowable_hours: 0,
        clear_review_reserve_hours: 0,
        allowed_hours_cap: 0,
        total_planned_hours: 0,
        sections,
      },
      independence: {
        generated_at: '',
        ...(dept === 'AUDIT' ? { declaration_date: new Date().toISOString().slice(0, 10) } : {}),
        declarations: [],
      },
      ai_verification: {
        status: 'NOT_CHECKED',
        mismatches: [],
      },
      approvals: {
        submitted_by_id: '',
        submitted_by_name: '',
        submitted_by_tier_label: `Executor ${currentUser.executor_tier} (RM ${rate}/hr)`,
        submitted_by_rate: rate,
        submitted_at: '',
        return_origin: null,
        manager_approved: false,
        manager_approver_id: '',
        manager_approver_name: '',
        manager_approved_at: '',
        manager_notes: '',
        partner_approved: false,
        partner_approver_id: '',
        partner_approver_name: '',
        partner_approved_at: '',
        decided_cy_audit_fee: null,
        decided_mbrs_fee: null,
        decided_tax_fee: null,
        fee_variance_reason: '',
        last_return_note: '',
        last_returned_by: '',
        audit_admin_work_completed: false,
        audit_admin_completed_at: '',
        audit_admin_completed_by: '',
      },
      documents: [],
      amendment_history: [],
    };

    setEngagements((prev) => [created, ...prev]);
    setSelectedEngagementId(newId);
    setActiveNav('engagements');
    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'ENGAGEMENT_CREATED',
      entityType: 'ENGAGEMENT',
      entityId: newId,
      clientName: 'New Engagement',
      summary:
        dept === 'AUDIT'
          ? `Created Audit draft engagement (pending File Number & FYE)`
          : `Created ${getDepartmentLabel(dept)} draft engagement ${newId}`,
    });
    showToast(
      dept === 'AUDIT'
        ? 'Created Audit engagement draft — enter File Number and FYE to generate Job Reference.'
        : `Created ${getDepartmentLabel(dept)} engagement draft ${newId}.`
    );
  };

  const handleSaveDraft = (eng: AuditEngagement) => {
    if (
      eng.status === 'DRAFT' &&
      !isDepartmentAllowedForUser(currentUser, eng.department)
    ) {
      showToast(
        `Cannot save draft: you are not assigned to the ${getDepartmentLabel(eng.department)} department.`
      );
      return;
    }
    if (
      getSelectedTargetFeeCategories(eng).includes('OTHER_FEE') &&
      !eng.client_info.other_fee_description?.trim()
    ) {
      showToast('Please specify the fee name for "Others" before saving.');
      return;
    }
    const now = new Date().toISOString();
    const saved: AuditEngagement = {
      ...eng,
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Draft Saved',
    };
    handleUpdateEngagement(saved);
    const clientLabel = saved.client_info.client_name?.trim() || 'Untitled New Engagement';
    const jobRef = getEngagementJobReference(saved);
    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'ENGAGEMENT_DRAFT_SAVED',
      entityType: 'ENGAGEMENT',
      entityId: saved.engagement_id,
      clientName: clientLabel,
      summary: `Saved draft progress for "${clientLabel}" (${jobRef}) without triggering approval or e-signature emails`,
    });
    showToast(`Saved draft "${clientLabel}" — no approval or e-signature emails triggered.`);
  };

  // Exact Department-Routed Submit + Return Resubmission Logic
  const handleSubmitEngagement = (eng: AuditEngagement) => {
    if (
      (eng.status === 'DRAFT' ||
        eng.status === 'RETURNED_BY_LEVEL_1' ||
        eng.status === 'RETURNED_BY_LEVEL_2') &&
      !isDepartmentAllowedForUser(currentUser, eng.department)
    ) {
      showToast(
        `Cannot submit engagement: you are not assigned to the ${getDepartmentLabel(eng.department)} department.`
      );
      return;
    }
    if (
      getSelectedTargetFeeCategories(eng).includes('OTHER_FEE') &&
      !eng.client_info.other_fee_description?.trim()
    ) {
      showToast('Please specify the fee name for "Others" before submitting.');
      return;
    }
    const isAudit = eng.department === 'AUDIT';
    if (isAudit) {
      const hasExecutor = (eng.team_assignment.pic_ids || []).length > 0;
      const hasAnyReviewer =
        (eng.team_assignment.first_reviewer_ids || []).length > 0 ||
        (eng.team_assignment.second_reviewer_ids || []).length > 0;
      const hasFinalReviewer =
        (eng.team_assignment.final_reviewer_ids !== undefined
          ? eng.team_assignment.final_reviewer_ids
          : eng.team_assignment.partner_id
          ? [eng.team_assignment.partner_id]
          : []
        ).length > 0;

      if (!hasExecutor || !hasFinalReviewer || !hasAnyReviewer) {
        if (hasExecutor && hasFinalReviewer && !hasAnyReviewer) {
          showToast(
            'Assign at least one reviewer: 1st Reviewer (Supervisor) or 2nd Reviewer (Manager).'
          );
        } else {
          showToast(
            'Please assign Executor, Final Reviewer (Partner), and at least one Reviewer (Supervisor and/or Manager) before submitting.'
          );
        }
        return;
      }
    }
    const rate = getExecutorRateForTier(currentUser.executor_tier);

    // Direct Partner Level 2 routing if Accounts/Finance OR if returning from Level 2!
    const routeDirectToLevel2 =
      !isAudit || eng.approvals.return_origin === 'LEVEL_2';
    const nextStatus = routeDirectToLevel2 ? 'PENDING_LEVEL_2' : 'PENDING_LEVEL_1';

    // Auto-generate Independence Declaration items for Audit on submission
    // (Includes Job PIC(s), 1st Reviewer(s), 2nd Reviewer(s), AND Audit Partner)
    const nextDeclarations: IndependenceSignOff[] = isAudit
      ? buildEffectiveIndependenceDeclarations(eng, roster)
      : eng.independence.declarations || [];

    const now = new Date().toISOString();
    const updated: AuditEngagement = {
      ...eng,
      status: nextStatus,
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Submitted',
      independence: isAudit
        ? {
            generated_at: eng.independence.generated_at || now,
            declarations: nextDeclarations,
          }
        : eng.independence,
      approvals: {
        ...eng.approvals,
        submitted_by_id: currentUser.id,
        submitted_by_name: currentUser.name,
        submitted_by_tier_label: `Executor ${currentUser.executor_tier} (RM ${rate}/hr)`,
        submitted_by_rate: rate,
        submitted_at: now,
        last_return_note: '',
        last_returned_by: '',
      },
    };
    handleUpdateEngagement(updated);
    setApproverBaselines((prev) => ({
      ...prev,
      [`${updated.engagement_id}:${updated.status}`]: structuredClone(updated),
    }));

    // Notify Level 1 or Level 2 approvers
    const entity = getDepartmentFirmEntity(eng.department);
    if (nextStatus === 'PENDING_LEVEL_1') {
      const managers = roster.filter(
        (s) =>
          hasSystemRole(s, 'LEVEL_1_APPROVER') &&
          s.is_active &&
          !s.is_locked &&
          s.departments.includes(eng.department)
      );
      pushNotification({
        engagement_id: eng.engagement_id,
        client_name: eng.client_info.client_name,
        department: eng.department,
        trigger_event: 'SUBMITTED_TO_LEVEL_1',
        recipient_ids: managers.map((m) => m.id),
        recipient_labels: managers.map((m) => `${m.name} (Manager L1)`),
        title: `[${entity.displayWithReg}] Level 1 Approval Required — ${eng.client_info.client_name}`,
        message: `${currentUser.name} submitted ${entity.displayWithReg} Audit budget (${eng.time_budget.total_planned_hours.toFixed(
          1
        )} / ${eng.time_budget.allowed_hours_cap.toFixed(1)} hrs) for Level 1 review.`,
        details: [
          { label: 'Entity', value: entity.displayWithReg },
          { label: 'Department', value: 'Audit' },
          { label: 'Active Pool', value: formatRM(eng.time_budget.active_engagement_fee) },
        ],
      });

      // Dispatch direct Confirm & E-Sign email links to every assigned Audit team member (PICs, Reviewers, Partner)
      const declDateLabel = getDeclarationDateString(updated);
      nextDeclarations
        .filter((d) => d.status === 'PENDING')
        .forEach((decl) => {
          pushNotification({
            engagement_id: eng.engagement_id,
            client_name: eng.client_info.client_name,
            department: 'AUDIT',
            trigger_event: 'INDEPENDENCE_REQUEST',
            recipient_ids: [decl.user_id],
            recipient_emails: [decl.user_email],
            recipient_labels: [`${decl.user_name} (${decl.position_title || decl.team_role})`],
            title: `[Ing Wang & Co. (Firm No. AF-1499)] E-Sign Letter of Independence (${eng.client_info.client_name})`,
            message: `You are assigned as ${decl.position_title || decl.team_role} on ${eng.client_info.client_name}. Click the Confirm & E-Sign link below to confirm your Ing Wang & Co. (Firm No. AF-1499) Independence Declaration dated ${declDateLabel}.`,
            details: [
              { label: 'Entity', value: 'Ing Wang & Co. (Firm No. AF-1499)' },
              { label: 'Client', value: eng.client_info.client_name },
              { label: 'Declaration Date', value: declDateLabel },
              { label: 'Position', value: decl.position_title || decl.team_role },
            ],
            confirmation_link: {
              engagement_id: eng.engagement_id,
              recipient_user_id: decl.user_id,
              recipient_name: decl.user_name,
              label: 'Confirm & E-Sign Independence Declaration',
            },
          });
        });

      appendAuditLog({
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.roles.join(', '),
        action: 'SUBMITTED_TO_LEVEL_1',
        entityType: 'ENGAGEMENT',
        entityId: eng.engagement_id,
        clientName: eng.client_info.client_name,
        summary: `Submitted ${getEngagementJobReference(eng)} to Level 1 Manager & dispatched ${nextDeclarations.length} Independence links`,
      });
      showToast(`Submitted ${eng.client_info.client_name} to Level 1 Manager & sent Independence emails.`);
    } else {
      const partners = roster.filter(
        (s) =>
          hasSystemRole(s, 'LEVEL_2_APPROVER') &&
          s.is_active &&
          !s.is_locked &&
          s.departments.includes(eng.department)
      );
      pushNotification({
        engagement_id: eng.engagement_id,
        client_name: eng.client_info.client_name,
        department: eng.department,
        trigger_event: 'SUBMITTED_TO_LEVEL_2',
        recipient_ids: partners.map((p) => p.id),
        recipient_labels: partners.map((p) => `${p.name} (Partner L2)`),
        title: `[${entity.displayWithReg}] Direct Level 2 Partner Review — ${eng.client_info.client_name}`,
        message: `${currentUser.name} submitted ${entity.displayWithReg} (${getDepartmentLabel(eng.department)}) job directly to Level 2 Partner${
          eng.approvals.return_origin === 'LEVEL_2' ? ' (L2 Return Resubmission)' : ' (L1 Bypassed)'
        }.`,
        details: [
          { label: 'Entity', value: entity.displayWithReg },
          { label: 'Department', value: getDepartmentLabel(eng.department) },
          { label: 'Active Pool', value: formatRM(eng.time_budget.active_engagement_fee) },
        ],
      });

      appendAuditLog({
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.roles.join(', '),
        action: 'SUBMITTED_TO_LEVEL_2',
        entityType: 'ENGAGEMENT',
        entityId: eng.engagement_id,
        clientName: eng.client_info.client_name,
        summary: `Routed ${getEngagementJobReference(eng)} (${entity.displayWithReg} · ${getDepartmentLabel(eng.department)}) directly to Level 2 Partner`,
      });
      showToast(`Submitted ${eng.client_info.client_name} directly to Level 2 Partner.`);
    }
  };

  const handleConfirmIndependenceESign = (engagementId: string, signerUserId: string) => {
    const targetEng = engagements.find((e) => e.engagement_id === engagementId);
    if (!targetEng || targetEng.department !== 'AUDIT') return;

    const now = new Date().toISOString();
    const effectiveDeclDate = getDeclarationDateIso(targetEng) || now.slice(0, 10);
    const effective = buildEffectiveIndependenceDeclarations(targetEng, roster);
    const updatedDecls: IndependenceSignOff[] = effective.map((d) =>
      d.user_id === signerUserId
        ? {
            ...d,
            status: 'CONFIRMED' as const,
            confirmed_at: now,
            declaration_date: effectiveDeclDate,
            signature_hash: `IND-${d.user_id.slice(-4).toUpperCase()}-${Math.random()
              .toString(16)
              .slice(2, 6)
              .toUpperCase()}`,
          }
        : d
    );

    const updated: AuditEngagement = {
      ...targetEng,
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Independence E-Signed',
      independence: {
        generated_at: targetEng.independence.generated_at || now,
        declaration_date: targetEng.independence.declaration_date || effectiveDeclDate,
        declarations: updatedDecls,
      },
    };
    handleUpdateEngagement(updated);

    const signer = updatedDecls.find((d) => d.user_id === signerUserId);
    const formattedDeclDate = getDeclarationDateString(updated);
    appendAuditLog({
      actorId: signerUserId,
      actorName: signer?.user_name || currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'INDEPENDENCE_ESIGNED',
      entityType: 'ENGAGEMENT',
      entityId: engagementId,
      clientName: targetEng.client_info.client_name,
      summary: `${signer?.user_name || signerUserId} digitally e-signed Independence Declaration (dated ${formattedDeclDate}) for ${targetEng.client_info.client_name}`,
    });
    showToast(
      `Recorded Independence e-signature for ${signer?.user_name || 'team member'} (Declaration Date: ${formattedDeclDate}).`
    );
  };

  const handleSaveApproverAmendments = (
    eng: AuditEngagement,
    entries: ApproverAmendmentEntry[]
  ) => {
    if (entries.length === 0) return;
    const now = new Date().toISOString();
    const updated: AuditEngagement = {
      ...eng,
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Field Amended',
      amendment_history: [...(eng.amendment_history || []), ...entries],
    };
    handleUpdateEngagement(updated);
    setApproverBaselines((prev) => ({
      ...prev,
      [`${updated.engagement_id}:${updated.status}`]: structuredClone(updated),
    }));
    const clientLabel = updated.client_info.client_name?.trim() || updated.engagement_id;
    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'APPROVER_AMENDMENTS_SAVED',
      entityType: 'ENGAGEMENT',
      entityId: updated.engagement_id,
      clientName: clientLabel,
      summary: `Saved ${entries.length} approver amendment${entries.length === 1 ? '' : 's'} on ${getEngagementJobReference(updated)}: ${entries
        .map((e) => `${e.field_label} (${e.old_value} → ${e.new_value})`)
        .join('; ')}`,
    });
    showToast(
      `Saved ${entries.length} approver amendment${entries.length === 1 ? '' : 's'} to Approval & Amendment History Log.`
    );
  };

  const handleLevel1Approve = (
    eng: AuditEngagement,
    notes: string,
    pendingAmendments: ApproverAmendmentEntry[] = []
  ) => {
    const now = new Date().toISOString();
    const mergedAmendments =
      pendingAmendments.length > 0
        ? [...(eng.amendment_history || []), ...pendingAmendments]
        : eng.amendment_history;
    const updated: AuditEngagement = {
      ...eng,
      status: 'PENDING_LEVEL_2',
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'L1 Approved',
      amendment_history: mergedAmendments,
      approvals: {
        ...eng.approvals,
        manager_approved: true,
        manager_approver_id: currentUser.id,
        manager_approver_name: currentUser.name,
        manager_approved_at: now,
        manager_notes: notes,
      },
    };
    handleUpdateEngagement(updated);
    setApproverBaselines((prev) => {
      const next = { ...prev };
      delete next[`${eng.engagement_id}:PENDING_LEVEL_1`];
      next[`${updated.engagement_id}:PENDING_LEVEL_2`] = structuredClone(updated);
      return next;
    });

    if (pendingAmendments.length > 0) {
      appendAuditLog({
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.roles.join(', '),
        action: 'APPROVER_AMENDMENTS_SAVED',
        entityType: 'ENGAGEMENT',
        entityId: eng.engagement_id,
        clientName: eng.client_info.client_name,
        summary: `Level 1 Manager amended ${pendingAmendments.length} field(s) prior to approval: ${pendingAmendments
          .map((e) => `${e.field_label} (${e.old_value} → ${e.new_value})`)
          .join('; ')}`,
      });
    }

    const partners = roster.filter(
      (s) =>
        hasSystemRole(s, 'LEVEL_2_APPROVER') &&
        s.is_active &&
        !s.is_locked &&
        s.departments.includes(eng.department)
    );
    const l1Entity = getDepartmentFirmEntity(eng.department);
    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'APPROVED_BY_LEVEL_1',
      recipient_ids: partners.map((p) => p.id),
      recipient_labels: partners.map((p) => `${p.name} (Partner L2)`),
      title: `[${l1Entity.displayWithReg}] Level 1 Approved — Ready for Partner Decision`,
      message: `${currentUser.name} approved Level 1 review for ${eng.client_info.client_name} (${l1Entity.displayWithReg}). Ready for Level 2 Partner CY Fee & MBRS Fee decision.`,
      details: [
        { label: 'Entity', value: l1Entity.displayWithReg },
        { label: 'L1 Approver', value: currentUser.name },
        { label: 'Hours Planned', value: `${eng.time_budget.total_planned_hours.toFixed(1)} hrs` },
      ],
    });

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_1_APPROVED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Level 1 approved ${getEngagementJobReference(eng)} and routed to Partner`,
    });
    showToast(`Level 1 approved ${eng.client_info.client_name} and routed to Partner.`);
  };

  const handleLevel1Return = (
    eng: AuditEngagement,
    note: string,
    pendingAmendments: ApproverAmendmentEntry[] = []
  ) => {
    const now = new Date().toISOString();
    const mergedAmendments =
      pendingAmendments.length > 0
        ? [...(eng.amendment_history || []), ...pendingAmendments]
        : eng.amendment_history;
    const updated: AuditEngagement = {
      ...eng,
      status: 'RETURNED_BY_LEVEL_1',
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Returned',
      amendment_history: mergedAmendments,
      approvals: {
        ...eng.approvals,
        return_origin: 'LEVEL_1',
        last_return_note: note,
        last_returned_by: `${currentUser.name} (Manager L1)`,
      },
    };
    handleUpdateEngagement(updated);
    setApproverBaselines((prev) => {
      const next = { ...prev };
      delete next[`${eng.engagement_id}:PENDING_LEVEL_1`];
      return next;
    });

    if (pendingAmendments.length > 0) {
      appendAuditLog({
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.roles.join(', '),
        action: 'APPROVER_AMENDMENTS_SAVED',
        entityType: 'ENGAGEMENT',
        entityId: eng.engagement_id,
        clientName: eng.client_info.client_name,
        summary: `Level 1 Manager amended ${pendingAmendments.length} field(s) prior to return: ${pendingAmendments
          .map((e) => `${e.field_label} (${e.old_value} → ${e.new_value})`)
          .join('; ')}`,
      });
    }

    const retL1Entity = getDepartmentFirmEntity(eng.department);
    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'RETURNED_BY_LEVEL_1',
      recipient_ids: eng.team_assignment.pic_ids,
      recipient_labels: [eng.team_assignment.lead_pic_name],
      title: `[${retL1Entity.displayWithReg}] Returned by Level 1 — ${eng.client_info.client_name}`,
      message: `${currentUser.name} returned the job: "${note}".`,
      details: [
        { label: 'Entity', value: retL1Entity.displayWithReg },
        { label: 'Return Origin', value: 'Level 1 Manager' },
      ],
    });

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_1_RETURNED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Returned ${getEngagementJobReference(eng)} from Level 1: ${note}`,
    });
    showToast(`Returned ${eng.client_info.client_name} to Executor.`);
  };

  const handleLevel2Approve = (
    eng: AuditEngagement,
    payload: PartnerFeeDecisionPayload,
    pendingAmendments: ApproverAmendmentEntry[] = []
  ) => {
    const now = new Date().toISOString();
    const mergedAmendments =
      pendingAmendments.length > 0
        ? [...(eng.amendment_history || []), ...pendingAmendments]
        : eng.amendment_history;

    const legacyPrimaryFee =
      payload.cyAuditStatus === 'CONFIRMED' && payload.cyAuditFee !== null
        ? payload.cyAuditFee
        : payload.cyAccountancyStatus === 'CONFIRMED' && payload.cyAccountancyFee !== null
        ? payload.cyAccountancyFee
        : payload.cyCompilationStatus === 'CONFIRMED' && payload.cyCompilationFee !== null
        ? payload.cyCompilationFee
        : payload.cyAuditFee !== null
        ? payload.cyAuditFee
        : payload.cyAccountancyFee !== null
        ? payload.cyAccountancyFee
        : payload.cyCompilationFee !== null
        ? payload.cyCompilationFee
        : null;

    const updated: AuditEngagement = {
      ...eng,
      status: 'APPROVED_COMPLETED',
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'L2 Approved',
      amendment_history: mergedAmendments,
      approvals: {
        ...eng.approvals,
        partner_approved: true,
        partner_approver_id: currentUser.id,
        partner_approver_name: currentUser.name,
        partner_approved_at: now,
        decided_cy_audit_fee:
          payload.cyAuditStatus === 'CONFIRMED' ? payload.cyAuditFee : legacyPrimaryFee,
        decided_cy_audit_status: payload.cyAuditStatus,
        decided_cy_audit_range_min:
          payload.cyAuditStatus === 'RANGE' ? payload.cyAuditRangeMin ?? null : null,
        decided_cy_audit_range_max:
          payload.cyAuditStatus === 'RANGE' ? payload.cyAuditRangeMax ?? null : null,
        decided_cy_audit_source: payload.cyAuditSource,
        decided_cy_accountancy_fee:
          payload.cyAccountancyStatus === 'CONFIRMED' ? payload.cyAccountancyFee : null,
        decided_cy_accountancy_status: payload.cyAccountancyStatus,
        decided_cy_accountancy_range_min:
          payload.cyAccountancyStatus === 'RANGE' ? payload.cyAccountancyRangeMin ?? null : null,
        decided_cy_accountancy_range_max:
          payload.cyAccountancyStatus === 'RANGE' ? payload.cyAccountancyRangeMax ?? null : null,
        decided_cy_accountancy_source: payload.cyAccountancySource,
        decided_cy_compilation_fee:
          payload.cyCompilationStatus === 'CONFIRMED' ? payload.cyCompilationFee : null,
        decided_cy_compilation_status: payload.cyCompilationStatus,
        decided_cy_compilation_range_min:
          payload.cyCompilationStatus === 'RANGE' ? payload.cyCompilationRangeMin ?? null : null,
        decided_cy_compilation_range_max:
          payload.cyCompilationStatus === 'RANGE' ? payload.cyCompilationRangeMax ?? null : null,
        decided_cy_compilation_source: payload.cyCompilationSource,
        decided_mbrs_fee: payload.mbrsStatus === 'CONFIRMED' ? payload.mbrsFee : 0,
        decided_mbrs_status: payload.mbrsStatus,
        decided_mbrs_range_min:
          payload.mbrsStatus === 'RANGE' ? payload.mbrsRangeMin ?? null : null,
        decided_mbrs_range_max:
          payload.mbrsStatus === 'RANGE' ? payload.mbrsRangeMax ?? null : null,
        decided_mbrs_source: payload.mbrsSource,
        decided_tax_fee: payload.taxStatus === 'CONFIRMED' ? payload.taxFee : 0,
        decided_tax_status: payload.taxStatus,
        decided_tax_range_min:
          payload.taxStatus === 'RANGE' ? payload.taxRangeMin ?? null : null,
        decided_tax_range_max:
          payload.taxStatus === 'RANGE' ? payload.taxRangeMax ?? null : null,
        decided_tax_source: payload.taxSource,
        decided_mitrs_fee: payload.mitrsStatus === 'CONFIRMED' ? payload.mitrsFee : 0,
        decided_mitrs_status: payload.mitrsStatus,
        decided_mitrs_range_min:
          payload.mitrsStatus === 'RANGE' ? payload.mitrsRangeMin ?? null : null,
        decided_mitrs_range_max:
          payload.mitrsStatus === 'RANGE' ? payload.mitrsRangeMax ?? null : null,
        decided_mitrs_source: payload.mitrsSource,
        decided_other_fee: payload.otherStatus === 'CONFIRMED' ? payload.otherFee ?? 0 : 0,
        decided_other_status: payload.otherStatus,
        decided_other_range_min:
          payload.otherStatus === 'RANGE' ? payload.otherRangeMin ?? null : null,
        decided_other_range_max:
          payload.otherStatus === 'RANGE' ? payload.otherRangeMax ?? null : null,
        decided_other_source: payload.otherSource,
        fee_variance_reason: payload.varianceReason,
        return_origin: null,
      },
    };
    const breakdown = getConfirmedFeeBreakdown(updated);
    const feeNarrative = breakdown.items
      .map((item) => `${item.label} at ${item.displayText}`)
      .join(', ');

    handleUpdateEngagement(updated);
    setApproverBaselines((prev) => {
      const next = { ...prev };
      delete next[`${eng.engagement_id}:PENDING_LEVEL_2`];
      return next;
    });

    if (pendingAmendments.length > 0) {
      appendAuditLog({
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.roles.join(', '),
        action: 'APPROVER_AMENDMENTS_SAVED',
        entityType: 'ENGAGEMENT',
        entityId: eng.engagement_id,
        clientName: eng.client_info.client_name,
        summary: `Level 2 Partner amended ${pendingAmendments.length} field(s) prior to approval: ${pendingAmendments
          .map((e) => `${e.field_label} (${e.old_value} → ${e.new_value})`)
          .join('; ')}`,
      });
    }

    const l2Entity = getDepartmentFirmEntity(eng.department);
    const auditTeamRecipientIds =
      eng.department === 'AUDIT'
        ? Array.from(
            new Set([
              ...eng.team_assignment.pic_ids,
              ...(eng.team_assignment.first_reviewer_ids || []),
              ...(eng.team_assignment.second_reviewer_ids || []),
              ...(eng.team_assignment.manager_id ? [eng.team_assignment.manager_id] : []),
            ])
          )
        : eng.team_assignment.pic_ids.length > 0
        ? eng.team_assignment.pic_ids
        : [eng.approvals.submitted_by_id || eng.created_by_id].filter(Boolean);

    const auditTeamRecipientLabels =
      eng.department === 'AUDIT'
        ? Array.from(
            new Set([
              eng.team_assignment.lead_pic_name,
              ...roster
                .filter((s) => auditTeamRecipientIds.includes(s.id))
                .map((s) => s.name),
            ])
          ).filter(Boolean)
        : [eng.team_assignment.lead_pic_name];

    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'APPROVED_BY_LEVEL_2',
      recipient_ids: auditTeamRecipientIds,
      recipient_labels: auditTeamRecipientLabels,
      title: `[${l2Entity.displayWithReg}] Level 2 Approved (Finalized) — ${eng.client_info.client_name}`,
      message:
        eng.department === 'AUDIT'
          ? `${currentUser.name} finalized ${feeNarrative} under ${l2Entity.displayWithReg}. The Proposed Audit Fee Letter (.docx & .pdf) and Mark Work Completed controls are now unlocked for the Audit Engagement Team.`
          : `${currentUser.name} finalized ${feeNarrative} under ${l2Entity.displayWithReg}.`,
      details: [
        { label: 'Entity', value: l2Entity.displayWithReg },
        ...breakdown.items.map((item) => ({ label: item.label, value: item.displayText })),
        { label: 'Total Confirmed', value: formatRM(breakdown.totalConfirmed) },
      ],
    });

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_2_APPROVED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Level 2 finalized ${getEngagementJobReference(eng)} · ${breakdown.items
        .map((item) => `${item.label} ${item.displayText}`)
        .join(' · ')} · Total ${formatRM(breakdown.totalConfirmed)}`,
    });
    showToast(`Finalized Level 2 Approval for ${eng.client_info.client_name}.`);
  };

  const handleReviseConfirmedFee = (
    eng: AuditEngagement,
    payload: PartnerFeeDecisionPayload,
    revisionReason: string
  ) => {
    const trimmedReason = revisionReason.trim();
    if (
      !hasSystemRole(currentUser, 'LEVEL_2_APPROVER') ||
      !currentUser.departments.includes(eng.department) ||
      eng.status !== 'APPROVED_COMPLETED' ||
      !trimmedReason
    ) {
      return;
    }

    const now = new Date().toISOString();
    const formattedTs = formatDateTimeDisplay(now);
    const beforeBreakdown = getConfirmedFeeBreakdown(eng);
    const beforeRationale = (eng.approvals.fee_variance_reason || '').trim();

    const legacyPrimaryFee =
      payload.cyAuditStatus === 'CONFIRMED' && payload.cyAuditFee !== null
        ? payload.cyAuditFee
        : payload.cyAccountancyStatus === 'CONFIRMED' && payload.cyAccountancyFee !== null
        ? payload.cyAccountancyFee
        : payload.cyCompilationStatus === 'CONFIRMED' && payload.cyCompilationFee !== null
        ? payload.cyCompilationFee
        : payload.cyAuditFee !== null
        ? payload.cyAuditFee
        : payload.cyAccountancyFee !== null
        ? payload.cyAccountancyFee
        : payload.cyCompilationFee !== null
        ? payload.cyCompilationFee
        : null;

    const updatedWithApprovals: AuditEngagement = {
      ...eng,
      status: 'APPROVED_COMPLETED',
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Fee Amended',
      approvals: {
        ...eng.approvals,
        partner_approved: true,
        partner_approver_id: eng.approvals.partner_approver_id || currentUser.id,
        partner_approver_name: eng.approvals.partner_approver_name || currentUser.name,
        partner_approved_at: eng.approvals.partner_approved_at || now,
        partner_revised_at: now,
        partner_revised_by_id: currentUser.id,
        partner_revised_by_name: currentUser.name,
        partner_revision_reason: trimmedReason,
        decided_cy_audit_fee:
          payload.cyAuditStatus === 'CONFIRMED' ? payload.cyAuditFee : legacyPrimaryFee,
        decided_cy_audit_status: payload.cyAuditStatus,
        decided_cy_audit_range_min:
          payload.cyAuditStatus === 'RANGE' ? payload.cyAuditRangeMin ?? null : null,
        decided_cy_audit_range_max:
          payload.cyAuditStatus === 'RANGE' ? payload.cyAuditRangeMax ?? null : null,
        decided_cy_audit_source: payload.cyAuditSource,
        decided_cy_accountancy_fee:
          payload.cyAccountancyStatus === 'CONFIRMED' ? payload.cyAccountancyFee : null,
        decided_cy_accountancy_status: payload.cyAccountancyStatus,
        decided_cy_accountancy_range_min:
          payload.cyAccountancyStatus === 'RANGE' ? payload.cyAccountancyRangeMin ?? null : null,
        decided_cy_accountancy_range_max:
          payload.cyAccountancyStatus === 'RANGE' ? payload.cyAccountancyRangeMax ?? null : null,
        decided_cy_accountancy_source: payload.cyAccountancySource,
        decided_cy_compilation_fee:
          payload.cyCompilationStatus === 'CONFIRMED' ? payload.cyCompilationFee : null,
        decided_cy_compilation_status: payload.cyCompilationStatus,
        decided_cy_compilation_range_min:
          payload.cyCompilationStatus === 'RANGE' ? payload.cyCompilationRangeMin ?? null : null,
        decided_cy_compilation_range_max:
          payload.cyCompilationStatus === 'RANGE' ? payload.cyCompilationRangeMax ?? null : null,
        decided_cy_compilation_source: payload.cyCompilationSource,
        decided_mbrs_fee: payload.mbrsStatus === 'CONFIRMED' ? payload.mbrsFee : 0,
        decided_mbrs_status: payload.mbrsStatus,
        decided_mbrs_range_min:
          payload.mbrsStatus === 'RANGE' ? payload.mbrsRangeMin ?? null : null,
        decided_mbrs_range_max:
          payload.mbrsStatus === 'RANGE' ? payload.mbrsRangeMax ?? null : null,
        decided_mbrs_source: payload.mbrsSource,
        decided_tax_fee: payload.taxStatus === 'CONFIRMED' ? payload.taxFee : 0,
        decided_tax_status: payload.taxStatus,
        decided_tax_range_min:
          payload.taxStatus === 'RANGE' ? payload.taxRangeMin ?? null : null,
        decided_tax_range_max:
          payload.taxStatus === 'RANGE' ? payload.taxRangeMax ?? null : null,
        decided_tax_source: payload.taxSource,
        decided_mitrs_fee: payload.mitrsStatus === 'CONFIRMED' ? payload.mitrsFee : 0,
        decided_mitrs_status: payload.mitrsStatus,
        decided_mitrs_range_min:
          payload.mitrsStatus === 'RANGE' ? payload.mitrsRangeMin ?? null : null,
        decided_mitrs_range_max:
          payload.mitrsStatus === 'RANGE' ? payload.mitrsRangeMax ?? null : null,
        decided_mitrs_source: payload.mitrsSource,
        decided_other_fee: payload.otherStatus === 'CONFIRMED' ? payload.otherFee ?? 0 : 0,
        decided_other_status: payload.otherStatus,
        decided_other_range_min:
          payload.otherStatus === 'RANGE' ? payload.otherRangeMin ?? null : null,
        decided_other_range_max:
          payload.otherStatus === 'RANGE' ? payload.otherRangeMax ?? null : null,
        decided_other_source: payload.otherSource,
        fee_variance_reason: payload.varianceReason,
      },
    };

    const rate =
      eng.time_budget?.charge_out_rate ||
      getExecutorRateForTier(eng.time_budget?.executor_tier);
    const activeFee = computeActiveEngagementFee(updatedWithApprovals);
    const hourBreakdown = calculateHourBudgetBreakdown(activeFee, rate);

    const afterBreakdown = getConfirmedFeeBreakdown(updatedWithApprovals);
    const beforeItemsByCategory = new Map(
      beforeBreakdown.items.map((item) => [item.category, item])
    );

    const revisionEntries: ApproverAmendmentEntry[] = [];
    afterBreakdown.items.forEach((afterItem, idx) => {
      const beforeItem = beforeItemsByCategory.get(afterItem.category);
      const oldText = beforeItem ? beforeItem.displayText : '—';
      const newText = afterItem.displayText;
      const oldSource = beforeItem?.sourceLabel || '';
      const newSource = afterItem.sourceLabel || '';

      if (oldText !== newText || oldSource !== newSource) {
        const displayOld =
          oldText === newText && oldSource !== newSource
            ? `${oldText} (${oldSource || 'Manual'})`
            : oldText;
        const displayNew =
          oldText === newText && oldSource !== newSource
            ? `${newText} (${newSource || 'Manual'})`
            : newText;

        revisionEntries.push({
          id: `AMEND-REV-${Date.now()}-${idx}-${Math.random().toString(16).slice(2, 6)}`,
          timestamp: now,
          actor_id: currentUser.id,
          actor_name: currentUser.name,
          actor_role_label: 'Level 2 Partner',
          stage: 'POST_APPROVAL_REVISION',
          field_label: `Confirmed ${afterItem.label}`,
          old_value: displayOld,
          new_value: displayNew,
          revision_reason: trimmedReason,
          summary: `Revised by ${currentUser.name} (Level 2 Partner) on ${formattedTs}: Confirmed ${afterItem.label} changed from ${displayOld} to ${displayNew} (Reason: ${trimmedReason})`,
        });
      }
    });

    const afterRationale = (payload.varianceReason || '').trim();
    if (beforeRationale !== afterRationale) {
      revisionEntries.push({
        id: `AMEND-REV-NOTES-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: now,
        actor_id: currentUser.id,
        actor_name: currentUser.name,
        actor_role_label: 'Level 2 Partner',
        stage: 'POST_APPROVAL_REVISION',
        field_label: 'Partner Fee Justification / Variance Rationale',
        old_value: beforeRationale || '—',
        new_value: afterRationale || '—',
        revision_reason: trimmedReason,
        summary: `Revised by ${currentUser.name} (Level 2 Partner) on ${formattedTs}: Partner Fee Justification updated (Reason: ${trimmedReason})`,
      });
    }

    if (revisionEntries.length === 0) {
      revisionEntries.push({
        id: `AMEND-REV-RECONFIRM-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: now,
        actor_id: currentUser.id,
        actor_name: currentUser.name,
        actor_role_label: 'Level 2 Partner',
        stage: 'POST_APPROVAL_REVISION',
        field_label: 'Confirmed Fee Review',
        old_value: beforeBreakdown.totalConfirmedDisplay,
        new_value: afterBreakdown.totalConfirmedDisplay,
        revision_reason: trimmedReason,
        summary: `Re-confirmed by ${currentUser.name} (Level 2 Partner) on ${formattedTs} without fee amount changes (Reason: ${trimmedReason})`,
      });
    }

    const updated: AuditEngagement = {
      ...updatedWithApprovals,
      amendment_history: [...(eng.amendment_history || []), ...revisionEntries],
      time_budget: {
        ...eng.time_budget,
        charge_out_rate: rate,
        active_engagement_fee: activeFee,
        total_allowable_hours: hourBreakdown.totalAllowableHours,
        clear_review_reserve_hours: hourBreakdown.clearReviewReserveHours,
        allowed_hours_cap: hourBreakdown.plannableSectionCapHours,
      },
    };

    handleUpdateEngagement(updated);

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_2_FEE_REVISED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Partner revised confirmed fee for ${getEngagementJobReference(eng)} · ${revisionEntries
        .map((e) => `${e.field_label} (${e.old_value} → ${e.new_value})`)
        .join('; ')} · Total ${afterBreakdown.totalConfirmedDisplay} · Reason: ${trimmedReason}`,
    });

    showToast(
      `Revised & re-locked confirmed fee for ${eng.client_info.client_name} (${afterBreakdown.totalConfirmedDisplay}).`
    );
  };

  const handleLevel2Return = (
    eng: AuditEngagement,
    note: string,
    pendingAmendments: ApproverAmendmentEntry[] = []
  ) => {
    const now = new Date().toISOString();
    const mergedAmendments =
      pendingAmendments.length > 0
        ? [...(eng.amendment_history || []), ...pendingAmendments]
        : eng.amendment_history;
    const updated: AuditEngagement = {
      ...eng,
      status: 'RETURNED_BY_LEVEL_2',
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Returned',
      amendment_history: mergedAmendments,
      approvals: {
        ...eng.approvals,
        return_origin: 'LEVEL_2',
        last_return_note: note,
        last_returned_by: `${currentUser.name} (Partner L2)`,
      },
    };
    handleUpdateEngagement(updated);
    setApproverBaselines((prev) => {
      const next = { ...prev };
      delete next[`${eng.engagement_id}:PENDING_LEVEL_2`];
      return next;
    });

    if (pendingAmendments.length > 0) {
      appendAuditLog({
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.roles.join(', '),
        action: 'APPROVER_AMENDMENTS_SAVED',
        entityType: 'ENGAGEMENT',
        entityId: eng.engagement_id,
        clientName: eng.client_info.client_name,
        summary: `Level 2 Partner amended ${pendingAmendments.length} field(s) prior to return: ${pendingAmendments
          .map((e) => `${e.field_label} (${e.old_value} → ${e.new_value})`)
          .join('; ')}`,
      });
    }

    const retL2Entity = getDepartmentFirmEntity(eng.department);
    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'RETURNED_BY_LEVEL_2',
      recipient_ids:
        eng.team_assignment.pic_ids.length > 0
          ? eng.team_assignment.pic_ids
          : [eng.approvals.submitted_by_id || eng.created_by_id].filter(Boolean),
      recipient_labels: [
        eng.approvals.submitted_by_name || eng.team_assignment.lead_pic_name || 'Submitter',
      ],
      title: `[${retL2Entity.displayWithReg}] Returned by Level 2 Partner — ${eng.client_info.client_name}`,
      message: `${currentUser.name} returned the job: "${note}". Resubmission routes directly back to Partner (Level 2).`,
      details: [
        { label: 'Entity', value: retL2Entity.displayWithReg },
        { label: 'Resubmit Path', value: 'Direct to Partner (Level 2)' },
      ],
    });

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_2_RETURNED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Returned ${getEngagementJobReference(eng)} from Level 2: ${note}`,
    });
    showToast(`Returned ${eng.client_info.client_name} from Level 2 (resubmission goes directly to Partner).`);
  };

  const handleUpdateExtension = (
    eng: AuditEngagement,
    milestoneKey: MilestoneStep['key'],
    tier: 'FIRST' | 'SECOND' | 'ACTUAL',
    date: string,
    reason: string
  ) => {
    const updatedSteps = eng.schedule.milestone_items.map((m) => {
      if (m.key !== milestoneKey) return m;
      if (tier === 'FIRST') {
        return {
          ...m,
          first_extension_date: date,
          first_extension_reason: reason,
          first_extension_approved_by: currentUser.name,
        };
      }
      if (tier === 'SECOND') {
        return {
          ...m,
          second_extension_date: date,
          second_extension_reason: reason,
          second_extension_approved_by: currentUser.name,
        };
      }
      return { ...m, actual_date: date };
    });

    const now = new Date().toISOString();
    handleUpdateEngagement({
      ...eng,
      updated_at: now,
      lastActivityAt: now,
      lastActivityLabel: 'Milestone Updated',
      schedule: { ...eng.schedule, milestone_items: updatedSteps },
    });

    if (tier !== 'ACTUAL') {
      appendAuditLog({
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.roles.join(', '),
        action: tier === 'FIRST' ? 'FIRST_EXTENSION' : 'SECOND_EXTENSION',
        entityType: 'ENGAGEMENT',
        entityId: eng.engagement_id,
        clientName: eng.client_info.client_name,
        summary: `Updated ${tier} extension on ${milestoneKey} to ${formatDateDisplay(date)}: ${reason}`,
      });
    }
    showToast(`Updated milestone ${milestoneKey} (${tier}).`);
  };

  const isCurrentPartnerPasswordConfigured = Boolean(
    partnerEnvConfigured ||
      currentUser.password_hash ||
      serverClaimedPartnerIds.includes(currentUser.id)
  );

  const handleClaimPartnerPassword = async (
    newPassword: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!hasAnyRole(currentUser, ['PARTNER'])) {
      return { ok: false, error: 'Only a Partner can configure a Partner authorization password.' };
    }
    const latestPrevHash =
      auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].hash : GENESIS_AUDIT_HASH;

    let serverLog: AuditLogEntry | null = null;
    try {
      const res = await fetch('/api/auth/partner-password/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentUser: {
            id: currentUser.id,
            name: currentUser.name,
            role: currentUser.roles[0],
            roles: currentUser.roles,
          },
          password: newPassword,
          prevHash: latestPrevHash,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Unable to configure Partner password.' };
      }
      serverLog = data?.auditLog ?? null;
    } catch {
      return { ok: false, error: 'Server unreachable while configuring Partner password.' };
    }

    const salt = generateSalt();
    const hash = await hashPassword(newPassword, salt);
    const updatedUser: StaffMember = {
      ...currentUser,
      password_salt: salt,
      password_hash: hash,
      must_change_password: false,
      failed_login_attempts: 0,
    };
    const nextRoster = roster.map((s) => (s.id === currentUser.id ? updatedUser : s));
    setRoster(nextRoster);
    saveDepartmentRoster(nextRoster);
    setCurrentUser(updatedUser);
    setServerClaimedPartnerIds((prev) =>
      prev.includes(currentUser.id) ? prev : [...prev, currentUser.id]
    );

    setAuditLogs((prev) => {
      const currentPrev = prev.length > 0 ? prev[prev.length - 1].hash : GENESIS_AUDIT_HASH;
      if (serverLog && serverLog.hash && serverLog.prevHash === currentPrev) {
        return [...prev, serverLog];
      }
      return [
        ...prev,
        createChainedAuditLog(
          {
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.roles.join(', '),
            action: 'PARTNER_PASSWORD_CONFIGURED',
            entityType: 'SYSTEM',
            entityId: currentUser.id,
            clientName: 'Security Governance',
            summary: `Partner ${currentUser.name} configured their Partner authorization password for Danger Zone controls`,
          },
          currentPrev
        ),
      ];
    });

    showToast(`Partner password configured for ${currentUser.name}. Re-enter it to authorize.`);
    return { ok: true };
  };

  const recordPartnerAuthFailure = (
    actionLabel: string,
    eng: AuditEngagement,
    serverFailedAttempts?: number,
    serverLocked?: boolean
  ) => {
    const nextAttempts = Math.max(
      (currentUser.failed_login_attempts || 0) + 1,
      Number(serverFailedAttempts) || 0
    );
    const shouldLock = Boolean(serverLocked || nextAttempts >= 5);
    const updatedUser: StaffMember = {
      ...currentUser,
      failed_login_attempts: nextAttempts,
      is_locked: shouldLock,
      account_status: shouldLock ? 'LOCKED' : currentUser.account_status,
    };
    const nextRoster = roster.map((s) => (s.id === currentUser.id ? updatedUser : s));
    setRoster(nextRoster);
    saveDepartmentRoster(nextRoster);
    setCurrentUser(updatedUser);

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: shouldLock ? 'USER_LOCKED_OUT' : 'PARTNER_AUTH_FAILED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name || eng.engagement_id,
      summary: shouldLock
        ? `Partner ${currentUser.name} LOCKED (5/5 failed attempts) during ${actionLabel} on "${eng.client_info.client_name || eng.engagement_id}"`
        : `Invalid Partner Password (${nextAttempts}/5) during ${actionLabel} on "${eng.client_info.client_name || eng.engagement_id}"`,
      metadata: {
        attemptedAction: actionLabel,
        failedAttempts: nextAttempts,
        locked: shouldLock,
      },
    });
  };

  const clearPartnerAuthFailures = () => {
    if ((currentUser.failed_login_attempts || 0) === 0) return;
    const updatedUser: StaffMember = {
      ...currentUser,
      failed_login_attempts: 0,
    };
    const nextRoster = roster.map((s) => (s.id === currentUser.id ? updatedUser : s));
    setRoster(nextRoster);
    saveDepartmentRoster(nextRoster);
    setCurrentUser(updatedUser);
  };

  const handleDeleteEngagement = async (
    engagementId: string,
    reason?: string,
    partnerPassword?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const eng = engagements.find((e) => e.engagement_id === engagementId);
    if (!eng) return { ok: false, error: 'Engagement not found.' };

    const access = evaluateEngagementAccess(currentUser, eng);
    const isDraft = eng.status === 'DRAFT';
    const trimmedReason = (reason || '').trim();

    if (isDraft) {
      if (!access.canDeleteDraft) {
        const msg = 'Permission denied: Only the creating Executor / Submitter can delete this Draft.';
        showToast(msg);
        return { ok: false, error: msg };
      }
    } else {
      if (!access.canPartnerDeleteSubmitted) {
        const msg = 'Permission denied: Post-submission deletion is restricted exclusively to Partners.';
        showToast(msg);
        return { ok: false, error: msg };
      }
      if (currentUser.is_locked) {
        return {
          ok: false,
          error: 'Partner account is LOCKED (5/5 failed attempts). Contact System Admin to unlock.',
        };
      }
      if (!trimmedReason) {
        return {
          ok: false,
          error: 'A mandatory Deletion Reason is required before a Partner can delete a submitted record.',
        };
      }
      if (!partnerPassword) {
        return { ok: false, error: 'Partner Password is required to authorize deletion.' };
      }
    }

    const clientName = eng.client_info.client_name?.trim() || 'Untitled New Engagement';
    const jobRef = getEngagementJobReference(eng);
    const deletedAt = new Date().toISOString();
    const latestPrevHash =
      auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].hash : GENESIS_AUDIT_HASH;

    const linkedEntries = timeEntries.filter((t) => t.engagement_id === engagementId);
    const linkedNotifications = notifications.filter((n) => n.engagement_id === engagementId);
    const totalActualHours =
      Math.round(linkedEntries.reduce((sum, e) => sum + e.hours, 0) * 10) / 10;
    const totalActualCostRm = Math.round(linkedEntries.reduce((sum, e) => sum + e.cost_rm, 0));
    const proposedFee = eng.approvals.decided_cy_audit_fee ?? eng.prior_fees.py_audit_fee ?? null;

    // For submitted engagements deleted by a Partner, build a complete soft-delete backup snapshot
    const backupSnapshot: DeletedSubmissionBackup | null = !isDraft
      ? {
          backup_id: `BKP-${Date.now().toString(36).toUpperCase()}`,
          engagement_id: eng.engagement_id,
          job_ref: jobRef,
          client_name: clientName,
          department: eng.department,
          previous_status: eng.status,
          deleted_by_id: currentUser.id,
          deleted_by_name: currentUser.name,
          deleted_by_role: currentUser.roles.join(', '),
          deletion_reason: trimmedReason,
          deleted_at: deletedAt,
          proposed_fee: proposedFee,
          total_actual_hours: totalActualHours,
          total_actual_cost_rm: totalActualCostRm,
          engagement_snapshot: eng,
          time_entries_snapshot: linkedEntries,
          notifications_snapshot: linkedNotifications,
        }
      : null;

    let serverLog: AuditLogEntry | null = null;
    try {
      const res = await fetch(`/api/engagements/${encodeURIComponent(engagementId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentUser: {
            id: currentUser.id,
            name: currentUser.name,
            role: currentUser.roles[0],
            roles: currentUser.roles,
            failed_login_attempts: currentUser.failed_login_attempts,
            is_locked: currentUser.is_locked,
          },
          engagement: {
            id: eng.engagement_id,
            jobRef,
            clientName,
            createdById: eng.created_by_id,
            submittedById: eng.approvals.submitted_by_id,
            proposedFee,
            status: eng.status,
          },
          backupSnapshot: backupSnapshot ?? undefined,
          reason: trimmedReason || undefined,
          partnerPassword: !isDraft ? partnerPassword : undefined,
          partnerAuthProof:
            !isDraft && currentUser.password_salt && currentUser.password_hash
              ? { salt: currentUser.password_salt, hash: currentUser.password_hash }
              : undefined,
          prevHash: latestPrevHash,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (!isDraft && (res.status === 403 || res.status === 423)) {
          recordPartnerAuthFailure(
            'Delete Submitted Engagement',
            eng,
            data?.failedAttempts,
            data?.locked
          );
        }
        return { ok: false, error: data?.error || 'Invalid Partner Password' };
      }
      serverLog = data?.auditLog ?? null;
    } catch {
      if (!isDraft) {
        return {
          ok: false,
          error: 'Unable to verify Partner Password with the server. Deletion blocked.',
        };
      }
    }

    if (!isDraft) {
      clearPartnerAuthFailures();
    }

    if (backupSnapshot) {
      setDeletedBackups((prev) => [backupSnapshot, ...prev]);
    }

    setEngagements((prev) => prev.filter((e) => e.engagement_id !== engagementId));
    setTimeEntries((prev) => prev.filter((t) => t.engagement_id !== engagementId));
    setNotifications((prev) => prev.filter((n) => n.engagement_id !== engagementId));
    if (selectedEngagementId === engagementId) setSelectedEngagementId(null);

    setAuditLogs((prev) => {
      const currentPrev = prev.length > 0 ? prev[prev.length - 1].hash : GENESIS_AUDIT_HASH;
      if (serverLog && serverLog.hash && serverLog.prevHash === currentPrev) {
        return [...prev, serverLog];
      }
      if (isDraft) {
        return [
          ...prev,
          createChainedAuditLog(
            {
              actorId: currentUser.id,
              actorName: currentUser.name,
              actorRole: currentUser.roles.join(', '),
              action: 'DRAFT_ENGAGEMENT_DELETED',
              entityType: 'ENGAGEMENT',
              entityId: eng.engagement_id,
              clientName,
              summary: `${currentUser.name} deleted Draft engagement "${clientName}" (${jobRef}) and all unsaved time entries`,
              metadata: {
                clientName,
                jobRef,
                deletedAt,
                previousStatus: eng.status,
              },
            },
            currentPrev
          ),
        ];
      }
      return [
        ...prev,
        createChainedAuditLog(
          {
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.roles.join(', '),
            action: 'PARTNER_SUBMISSION_DELETED',
            entityType: 'ENGAGEMENT',
            entityId: eng.engagement_id,
            clientName,
            summary: `Partner ${currentUser.name} soft-deleted submitted engagement "${clientName}" (${jobRef}) to System Admin Backup Archive (${backupSnapshot?.backup_id || ''}) (Partner Password Verified) — Reason: ${trimmedReason}`,
            metadata: {
              backupId: backupSnapshot?.backup_id,
              clientName,
              jobRef,
              partnerName: currentUser.name,
              reason: trimmedReason,
              deletedAt,
              partnerPasswordVerified: true,
              deletedEngagementSnapshot: {
                clientName,
                jobRef,
                proposedFee,
                status: eng.status,
              },
            },
          },
          currentPrev
        ),
      ];
    });

    showToast(
      isDraft
        ? `Deleted draft "${clientName}" (${jobRef}) and linked time entries.`
        : `Partner password verified — soft-deleted "${clientName}" (${jobRef}) to Backup Archive.`
    );
    return { ok: true };
  };

  const handleRestoreDeletedBackup = async (backupId: string): Promise<void> => {
    if (!canManageDeletedBackups(currentUser.roles)) {
      showToast('Permission denied: Only System Admins can restore deleted submissions.');
      return;
    }
    const backup = deletedBackups.find((b) => b.backup_id === backupId);
    if (!backup) return;

    const latestPrevHash =
      auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].hash : GENESIS_AUDIT_HASH;

    let serverLog: AuditLogEntry | null = null;
    try {
      const res = await fetch(
        `/api/deleted-backups/${encodeURIComponent(backupId)}/restore`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentUser: {
              id: currentUser.id,
              name: currentUser.name,
              role: currentUser.roles[0],
              roles: currentUser.roles,
            },
            backupSummary: {
              clientName: backup.client_name,
              jobRef: backup.job_ref,
              engagementId: backup.engagement_id,
              previousStatus: backup.previous_status,
            },
            prevHash: latestPrevHash,
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        serverLog = data.auditLog ?? null;
      }
    } catch {
      // Local immutable fallback
    }

    const restoredAt = new Date().toISOString();
    const restoredEngagement: AuditEngagement = {
      ...backup.engagement_snapshot,
      status: backup.previous_status,
      updated_at: restoredAt,
      lastActivityAt: restoredAt,
      lastActivityLabel: 'Restored',
    };

    setEngagements((prev) => [
      restoredEngagement,
      ...prev.filter((e) => e.engagement_id !== restoredEngagement.engagement_id),
    ]);
    if (backup.time_entries_snapshot.length > 0) {
      setTimeEntries((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const toAdd = backup.time_entries_snapshot.filter((t) => !existingIds.has(t.id));
        return [...toAdd, ...prev];
      });
    }
    if (backup.notifications_snapshot && backup.notifications_snapshot.length > 0) {
      setNotifications((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const toAdd = (backup.notifications_snapshot || []).filter(
          (n) => !existingIds.has(n.id)
        );
        return [...toAdd, ...prev];
      });
    }
    setDeletedBackups((prev) => prev.filter((b) => b.backup_id !== backupId));

    setAuditLogs((prev) => {
      const currentPrev = prev.length > 0 ? prev[prev.length - 1].hash : GENESIS_AUDIT_HASH;
      if (serverLog && serverLog.hash && serverLog.prevHash === currentPrev) {
        return [...prev, serverLog];
      }
      return [
        ...prev,
        createChainedAuditLog(
          {
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.roles.join(', '),
            action: 'SUBMISSION_RESTORED_FROM_BACKUP',
            entityType: 'ENGAGEMENT',
            entityId: backup.engagement_id,
            clientName: backup.client_name,
            summary: `System Admin ${currentUser.name} restored "${backup.client_name}" (${backup.job_ref}) from Backup Archive (${backupId}) to status ${backup.previous_status}`,
            metadata: {
              backupId,
              jobRef: backup.job_ref,
              clientName: backup.client_name,
              restoredStatus: backup.previous_status,
              restoredAt: new Date().toISOString(),
            },
          },
          currentPrev
        ),
      ];
    });

    showToast(
      `Restored "${backup.client_name}" (${backup.job_ref}) to active list at status ${backup.previous_status}.`
    );
  };

  const handleRequestPurgeOtp = async (
    backupId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageDeletedBackups(currentUser.roles)) {
      return { ok: false, error: 'Only System Admins can authorize permanent purge.' };
    }
    const backup = deletedBackups.find((b) => b.backup_id === backupId);
    if (!backup) {
      return { ok: false, error: 'Backup record not found.' };
    }

    try {
      const res = await fetch(
        `/api/deleted-backups/${encodeURIComponent(backupId)}/request-purge-otp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentUser: {
              id: currentUser.id,
              name: currentUser.name,
              role: currentUser.roles[0],
              roles: currentUser.roles,
            },
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Could not generate 2FA code.' };
      }

      const otp = String(data.outboxOtpCode || '');
      pushNotification({
        engagement_id: backup.engagement_id,
        client_name: backup.client_name,
        department: backup.department,
        trigger_event: 'SECURITY_2FA_CODE',
        recipient_ids: [currentUser.id],
        recipient_emails: [currentUser.email],
        recipient_labels: [`${currentUser.name} (System Admin)`],
        title: `2FA Purge Verification Code — ${backup.client_name} (${backup.job_ref})`,
        message: `Use verification code ${otp} to authorize permanent purge of Backup ${backup.backup_id}. Valid for 5 minutes.`,
        details: [
          { label: 'Backup ID', value: backup.backup_id },
          { label: 'Job Ref', value: backup.job_ref },
          { label: '2FA Purge OTP', value: otp },
        ],
      });
      showToast('2FA purge verification code sent to your Email Outbox (valid 5 min).');
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while requesting 2FA verification code.' };
    }
  };

  const handlePurgeDeletedBackup = async (
    backupId: string,
    otpCode: string,
    retentionNote: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!canManageDeletedBackups(currentUser.roles)) {
      return { ok: false, error: 'Only System Admins can permanently purge archived backups.' };
    }
    const backup = deletedBackups.find((b) => b.backup_id === backupId);
    if (!backup) {
      return { ok: false, error: 'Backup record not found.' };
    }

    const latestPrevHash =
      auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].hash : GENESIS_AUDIT_HASH;

    let serverLog: AuditLogEntry | null = null;
    try {
      const res = await fetch(
        `/api/deleted-backups/${encodeURIComponent(backupId)}/purge`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentUser: {
              id: currentUser.id,
              name: currentUser.name,
              role: currentUser.roles[0],
              roles: currentUser.roles,
            },
            otpCode,
            retentionNote,
            backupSummary: {
              clientName: backup.client_name,
              jobRef: backup.job_ref,
              engagementId: backup.engagement_id,
              deletionReason: backup.deletion_reason,
            },
            prevHash: latestPrevHash,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error || '2FA verification failed.' };
      }
      serverLog = data.auditLog ?? null;
    } catch {
      return { ok: false, error: 'Server verification failed. Backup was not purged.' };
    }

    setDeletedBackups((prev) => prev.filter((b) => b.backup_id !== backupId));

    setAuditLogs((prev) => {
      const currentPrev = prev.length > 0 ? prev[prev.length - 1].hash : GENESIS_AUDIT_HASH;
      if (serverLog && serverLog.hash && serverLog.prevHash === currentPrev) {
        return [...prev, serverLog];
      }
      return [
        ...prev,
        createChainedAuditLog(
          {
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.roles.join(', '),
            action: 'DELETED_BACKUP_PERMANENTLY_PURGED',
            entityType: 'ENGAGEMENT',
            entityId: backup.engagement_id,
            clientName: backup.client_name,
            summary: `System Admin ${currentUser.name} permanently purged backup "${backup.client_name}" (${backup.job_ref}, ${backupId}) after 2FA & retention review — Note: ${retentionNote}`,
            metadata: {
              backupId,
              jobRef: backup.job_ref,
              clientName: backup.client_name,
              retentionNote,
              originalPartnerReason: backup.deletion_reason,
              purgedAt: new Date().toISOString(),
              verified2FA: true,
            },
          },
          currentPrev
        ),
      ];
    });

    showToast(
      `Permanently purged backup "${backup.client_name}" (${backup.job_ref}) — logged in Immutable Audit Trail.`
    );
    return { ok: true };
  };

  const handleResetBudgetHours = async (
    engagementId: string,
    reason: string,
    partnerPassword?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const eng = engagements.find((e) => e.engagement_id === engagementId);
    if (!eng || !canAccessDangerZone(currentUser.roles)) {
      return { ok: false, error: 'Permission denied: Only Partner or System Admin can reset hours.' };
    }

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      return { ok: false, error: 'A mandatory Reason for Resetting Hours is required.' };
    }

    const isPartnerActor = hasAnyRole(currentUser, ['PARTNER']);
    if (isPartnerActor) {
      if (currentUser.is_locked) {
        return {
          ok: false,
          error: 'Partner account is LOCKED (5/5 failed attempts). Contact System Admin to unlock.',
        };
      }
      if (!partnerPassword) {
        return { ok: false, error: 'Partner Password is required to reset section hours.' };
      }
    }

    const latestPrevHash =
      auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].hash : GENESIS_AUDIT_HASH;
    const clientName = eng.client_info.client_name?.trim() || eng.engagement_id;

    let serverLog: AuditLogEntry | null = null;
    try {
      const res = await fetch(
        `/api/engagements/${encodeURIComponent(engagementId)}/reset-hours`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentUser: {
              id: currentUser.id,
              name: currentUser.name,
              role: currentUser.roles[0],
              roles: currentUser.roles,
              failed_login_attempts: currentUser.failed_login_attempts,
              is_locked: currentUser.is_locked,
            },
            engagement: {
              id: eng.engagement_id,
              clientName,
              status: eng.status,
            },
            reason: trimmedReason,
            partnerPassword: isPartnerActor ? partnerPassword : undefined,
            partnerAuthProof:
              isPartnerActor && currentUser.password_salt && currentUser.password_hash
                ? { salt: currentUser.password_salt, hash: currentUser.password_hash }
                : undefined,
            prevHash: latestPrevHash,
          }),
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (isPartnerActor && (res.status === 403 || res.status === 423)) {
          recordPartnerAuthFailure(
            'Reset Planned Section Hours',
            eng,
            data?.failedAttempts,
            data?.locked
          );
        }
        return { ok: false, error: data?.error || 'Invalid Partner Password' };
      }
      serverLog = data?.auditLog ?? null;
    } catch {
      return {
        ok: false,
        error: 'Unable to verify authorization with the server. Reset blocked.',
      };
    }

    if (isPartnerActor) {
      clearPartnerAuthFailures();
    }

    const resetAt = new Date().toISOString();
    const resetSections = eng.time_budget.sections.map((s) => ({ ...s, planned_hours: 0 }));
    handleUpdateEngagement({
      ...eng,
      status: 'DRAFT',
      updated_at: resetAt,
      lastActivityAt: resetAt,
      lastActivityLabel: 'Hours Reset',
      time_budget: {
        ...eng.time_budget,
        total_planned_hours: 0,
        sections: resetSections,
      },
      approvals: {
        ...eng.approvals,
        manager_approved: false,
        manager_approved_at: '',
        partner_approved: false,
        partner_approved_at: '',
        decided_cy_audit_fee: null,
        decided_cy_audit_status: undefined,
        decided_cy_audit_range_min: null,
        decided_cy_audit_range_max: null,
        decided_cy_audit_source: undefined,
        decided_cy_accountancy_fee: null,
        decided_cy_accountancy_status: undefined,
        decided_cy_accountancy_range_min: null,
        decided_cy_accountancy_range_max: null,
        decided_cy_accountancy_source: undefined,
        decided_cy_compilation_fee: null,
        decided_cy_compilation_status: undefined,
        decided_cy_compilation_range_min: null,
        decided_cy_compilation_range_max: null,
        decided_cy_compilation_source: undefined,
        decided_mbrs_fee: null,
        decided_mbrs_status: undefined,
        decided_mbrs_range_min: null,
        decided_mbrs_range_max: null,
        decided_mbrs_source: undefined,
        decided_tax_fee: null,
        decided_tax_status: undefined,
        decided_tax_range_min: null,
        decided_tax_range_max: null,
        decided_tax_source: undefined,
        decided_mitrs_fee: null,
        decided_mitrs_status: undefined,
        decided_mitrs_range_min: null,
        decided_mitrs_range_max: null,
        decided_mitrs_source: undefined,
        decided_other_fee: null,
        decided_other_status: undefined,
        decided_other_range_min: null,
        decided_other_range_max: null,
        decided_other_source: undefined,
      },
    });

    setAuditLogs((prev) => {
      const currentPrev = prev.length > 0 ? prev[prev.length - 1].hash : GENESIS_AUDIT_HASH;
      if (serverLog && serverLog.hash && serverLog.prevHash === currentPrev) {
        return [...prev, serverLog];
      }
      return [
        ...prev,
        createChainedAuditLog(
          {
            actorId: currentUser.id,
            actorName: currentUser.name,
            actorRole: currentUser.roles.join(', '),
            action: 'DANGER_ZONE_HOURS_RESET',
            entityType: 'ENGAGEMENT',
            entityId: engagementId,
            clientName,
            summary: `Reset all planned section hours and reverted "${clientName}" to Draft via Danger Zone${
              isPartnerActor ? ' (Partner Password Verified)' : ''
            } — Reason: ${trimmedReason}`,
            metadata: {
              previousStatus: eng.status,
              reason: trimmedReason,
              partnerPasswordVerified: isPartnerActor,
            },
          },
          currentPrev
        ),
      ];
    });

    showToast(
      isPartnerActor
        ? `Partner password verified — reset section hours for ${getEngagementJobReference(eng)}.`
        : `Reset section hours for ${getEngagementJobReference(eng)}.`
    );
    return { ok: true };
  };

  const modalEngagement = independenceModal
    ? engagements.find((e) => e.engagement_id === independenceModal.engagementId) ?? null
    : null;

  const actionableEngagementsCount = engagements.filter((eng) => {
    const acc = evaluateEngagementAccess(currentUser, eng);
    if (!acc.canView) return false;
    return acc.canLevel1Review || acc.canLevel2Review || acc.canSubmit;
  }).length;

  return (
    <div className="min-h-screen bg-[#EFE8DD] text-[#303841] flex">
      {/* Fixed Collapsible Left Navigation Sidebar */}
      <LeftNavigationSidebar
        activeNav={activeNav}
        onSelectNav={(nav) => {
          setActiveNav(nav);
          setSelectedEngagementId(null);
        }}
        selectedEngagement={selectedAllowed}
        actionableCount={actionableEngagementsCount}
        currentUser={currentUser}
        unreadNotifCount={unreadNotifCount}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenOutbox={() => setIsOutboxOpen(true)}
        onOpenProfileModal={() => setIsProfileModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Right Workspace Column (Shifts right of Fixed Sidebar on Desktop, Full-Width on Print) */}
      <div
        className={`flex-1 min-w-0 flex flex-col transition-[padding] duration-200 print-full-width ${
          sidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64'
        }`}
      >
        {/* Compact Mobile Top Bar (< lg only) */}
        <header className="no-print lg:hidden sticky top-0 z-30 flex h-13 items-center justify-between gap-3 border-b border-white/10 bg-[#303841] px-4 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation sidebar"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/15 bg-white/5 text-white hover:bg-white/15"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-tight truncate">
                ING WANG &amp; CO. (AF-1499)
              </p>
              <p className="text-[10px] font-mono text-[#76ABAE] truncate">
                TJW GROUP · {currentUser.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsOutboxOpen(true)}
            aria-label="Open Email Outbox"
            className="relative inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            <Mail className="h-3.5 w-3.5 text-[#76ABAE]" />
            {unreadNotifCount > 0 && (
              <span className="rounded-full bg-[#FF5722] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                {unreadNotifCount}
              </span>
            )}
          </button>
        </header>

        {/* Locked / Inactive User Banner if previewing locked account */}
        {(currentUser.is_locked || !currentUser.is_active) && (
          <div className="no-print bg-[#FF5722] text-white text-xs px-4 py-2.5 text-center font-semibold flex items-center justify-center gap-2">
            <Lock className="h-3.5 w-3.5" />
            <span>
              {currentUser.name} is {currentUser.is_locked ? 'LOCKED (5 failed login attempts)' : 'NON-ACTIVE'}. Switch to System Admin (Hafiz Rahman) in Staff &amp; Admin to unlock ID.
            </span>
          </div>
        )}

        {/* Toast Feedback */}
        {toastMessage && (
          <div className="no-print fixed bottom-5 right-5 z-40 rounded-md bg-[#303841] px-4 py-3 text-xs font-medium text-white shadow-lg border-b-2 border-[#FF5722] max-w-sm">
            {toastMessage}
          </div>
        )}

        {/* Main Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 print-full-width">
        {selectedEngagementId && !selectedAllowed ? (
          <div className="mx-auto max-w-xl rounded-lg border border-[#FECACA] bg-white p-8 text-center space-y-4">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FEF2F2] text-[#B91C1C]">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-[#303841]">
                Access Restricted · Unauthorized Engagement
              </h1>
              <p className="text-xs text-[#303841]/75">
                You are not assigned to this engagement&apos;s team and do not hold a relevant System Role for this submission.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedEngagementId(null);
                setActiveNav('engagements');
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#303841] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a31]"
            >
              Return to Accessible Engagements
            </button>
          </div>
        ) : selectedAllowed ? (
          <EngagementWorkspace
            engagement={selectedAllowed}
            approverBaseline={
              selectedAllowed.status === 'PENDING_LEVEL_1' ||
              selectedAllowed.status === 'PENDING_LEVEL_2'
                ? approverBaselines[`${selectedAllowed.engagement_id}:${selectedAllowed.status}`] ||
                  selectedAllowed
                : undefined
            }
            currentUser={currentUser}
            roster={roster}
            timeEntries={timeEntries}
            auditLogs={auditLogs}
            onBack={() => setSelectedEngagementId(null)}
            onUpdateEngagement={handleUpdateEngagement}
            onSaveDraft={handleSaveDraft}
            onSaveApproverAmendments={handleSaveApproverAmendments}
            onSubmitEngagement={handleSubmitEngagement}
            onLevel1Approve={handleLevel1Approve}
            onLevel1Return={handleLevel1Return}
            onLevel2Approve={handleLevel2Approve}
            onReviseConfirmedFee={handleReviseConfirmedFee}
            onLevel2Return={handleLevel2Return}
            onUpdateExtension={handleUpdateExtension}
            onOpenIndependenceModal={(id, targetUid) =>
              setIndependenceModal({ engagementId: id, targetUserId: targetUid })
            }
            onOpenTimeLedger={() => {
              setSelectedEngagementId(null);
              setActiveNav('time_ledger');
            }}
            onFeeLetterDownload={(eng, filename) => {
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'FEE_LETTER_DOWNLOADED',
                entityType: 'ENGAGEMENT',
                entityId: eng.engagement_id,
                clientName: eng.client_info.client_name,
                summary: `Downloaded Proposed Audit Fee Letter (${filename})`,
              });
              showToast(`Generated ${filename}`);
            }}
            onToggleWorkCompleted={(eng, completed) => {
              const now = new Date().toISOString();
              handleUpdateEngagement({
                ...eng,
                updated_at: now,
                lastActivityAt: now,
                lastActivityLabel: completed ? 'Work Completed' : 'Reopened',
                approvals: {
                  ...eng.approvals,
                  audit_admin_work_completed: completed,
                  audit_admin_completed_at: completed ? now : '',
                  audit_admin_completed_by: completed ? currentUser.name : '',
                },
              });
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'ENGAGEMENT_WORK_COMPLETED',
                entityType: 'ENGAGEMENT',
                entityId: eng.engagement_id,
                clientName: eng.client_info.client_name,
                summary: `${currentUser.name} marked "${eng.client_info.client_name}" as ${
                  completed ? 'Work Completed' : 'Pending Completion'
                }`,
              });
              showToast(
                completed ? 'Marked engagement Work Completed.' : 'Reopened engagement completion status.'
              );
            }}
            partnerPasswordConfigured={isCurrentPartnerPasswordConfigured}
            onClaimPartnerPassword={handleClaimPartnerPassword}
            onDeleteEngagement={handleDeleteEngagement}
            onResetBudgetHours={handleResetBudgetHours}
          />
        ) : activeNav === 'time_ledger' ? (
          <TimeCostsLedgerView
            currentUser={currentUser}
            engagements={engagements}
            timeEntries={timeEntries}
            onAddTimeEntry={(entry) => {
              const activityTs = entry.created_at || new Date().toISOString();
              setTimeEntries((prev) => [entry, ...prev]);
              setEngagements((prev) =>
                prev.map((eng) =>
                  eng.engagement_id === entry.engagement_id
                    ? {
                        ...eng,
                        updated_at: activityTs,
                        lastActivityAt: activityTs,
                        lastActivityLabel: 'Time Logged',
                      }
                    : eng
                )
              );
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'TIME_ENTRY_LOGGED',
                entityType: 'ENGAGEMENT',
                entityId: entry.engagement_id,
                clientName: entry.engagement_id,
                summary: `Logged ${entry.hours.toFixed(1)} hrs (${entry.acting_capacity} @ RM${
                  entry.hourly_rate
                }/hr = ${formatRM(entry.cost_rm)}) on ${entry.section_code}`,
              });
              showToast(`Recorded ${entry.hours.toFixed(1)} hrs (${formatRM(entry.cost_rm)}).`);
            }}
            onOpenEngagement={(id) => {
              setSelectedEngagementId(id);
              setActiveNav('engagements');
            }}
          />
        ) : activeNav === 'rpg7' ? (
          <Rpg7ReferenceView />
        ) : activeNav === 'roster' && hasSystemRole(currentUser, 'SYSTEM_ADMIN') ? (
          <RosterView
            currentUser={currentUser}
            auditLogs={auditLogs}
            deletedBackups={deletedBackups}
            onRosterUpdated={(nextRoster, reason) => {
              setRoster(nextRoster);
              const refreshedSelf = nextRoster.find((s) => s.id === currentUser.id);
              if (refreshedSelf) setCurrentUser(refreshedSelf);
              if (reason) {
                appendAuditLog({
                  actorId: currentUser.id,
                  actorName: currentUser.name,
                  actorRole: currentUser.roles.join(', '),
                  action: 'USER_ROLE_RATE_UPDATED',
                  entityType: 'ROSTER',
                  entityId: currentUser.id,
                  clientName: 'Staff Governance',
                  summary: reason,
                });
                showToast(reason);
              }
            }}
            onUnlockAccount={(target) => {
              const unlocked = roster.map((s) =>
                s.id === target.id
                  ? {
                      ...s,
                      is_locked: false,
                      failed_login_attempts: 0,
                      account_status: s.is_active ? ('ACTIVE' as const) : ('INACTIVE' as const),
                    }
                  : s
              );
              setRoster(unlocked);
              saveDepartmentRoster(unlocked);
              fetch('/api/auth/partner-password/unlock', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  currentUser: {
                    id: currentUser.id,
                    name: currentUser.name,
                    role: currentUser.roles[0],
                    roles: currentUser.roles,
                  },
                  targetUserId: target.id,
                }),
              }).catch(() => {
                // Local unlock already applied
              });
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'USER_UNLOCKED',
                entityType: 'ROSTER',
                entityId: target.id,
                clientName: 'Security Governance',
                summary: `System Admin unlocked ID for ${target.name} (${target.email})`,
              });
              showToast(`Unlocked ID for ${target.name}.`);
            }}
            onTriggerPasswordReset={(target) => {
              const updated = roster.map((s) =>
                s.id === target.id ? { ...s, must_change_password: true } : s
              );
              setRoster(updated);
              saveDepartmentRoster(updated);
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'USER_PASSWORD_RESET',
                entityType: 'ROSTER',
                entityId: target.id,
                clientName: 'Security Governance',
                summary: `System Admin triggered password reset notice for ${target.name}`,
              });
              showToast(`Password reset triggered for ${target.name} (2FA verified upon next reset).`);
            }}
            onRestoreBackup={handleRestoreDeletedBackup}
            onRequestPurgeOtp={handleRequestPurgeOtp}
            onPurgeBackup={handlePurgeDeletedBackup}
            onNotifyBackupDownload={(msg) => showToast(msg)}
          />
        ) : (
          <EngagementList
            currentUser={currentUser}
            engagements={engagements}
            onSelectEngagement={(id) => setSelectedEngagementId(id)}
            onCreateNew={handleCreateNewEngagement}
          />
        )}
        </main>
      </div>

      {/* Email Notification Outbox Drawer */}
      <NotificationDrawer
        isOpen={isOutboxOpen}
        onClose={() => setIsOutboxOpen(false)}
        currentUser={currentUser}
        notifications={notifications}
        onMarkAsRead={(nid) =>
          setNotifications((prev) =>
            prev.map((n) =>
              n.id === nid && !n.read_by.includes(currentUser.id)
                ? { ...n, read_by: [...n.read_by, currentUser.id] }
                : n
            )
          )
        }
        onMarkAllRead={() =>
          setNotifications((prev) =>
            prev.map((n) =>
              n.recipient_ids.includes(currentUser.id) && !n.read_by.includes(currentUser.id)
                ? { ...n, read_by: [...n.read_by, currentUser.id] }
                : n
            )
          )
        }
        onSelectEngagement={(id) => {
          setSelectedEngagementId(id);
          setActiveNav('engagements');
        }}
        onOpenIndependenceLink={(engId, targetUid) =>
          setIndependenceModal({ engagementId: engId, targetUserId: targetUid })
        }
      />

      {/* My Profile & Security Self-Service Modal */}
      <MyProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        currentUser={currentUser}
        roster={roster}
        onSaveProfile={handleUpdateMyProfile}
        onChangePassword={handleChangeMyPassword}
      />

      {/* Independence Declaration & E-Sign Modal (Audit Only) */}
      {modalEngagement && modalEngagement.department === 'AUDIT' && (
        <IndependenceDeclarationModal
          engagement={modalEngagement}
          roster={roster}
          currentUser={currentUser}
          targetUserId={independenceModal?.targetUserId}
          onConfirmESign={handleConfirmIndependenceESign}
          onClose={() => setIndependenceModal(null)}
        />
      )}

      {/* Global Floating Scroll to Top Button */}
      <ScrollToTopButton />
    </div>
  );
}
export default App;
