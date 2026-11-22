import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Calculator,
  Clock,
  FileCheck2,
  Lock,
  Mail,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AuditEngagement,
  AuditLogEntry,
  Department,
  EngagementNotification,
  IndependenceSignOff,
  MilestoneStep,
  StaffMember,
  TimeCostEntry,
} from './types/audit';
import {
  createAccountsFinanceSections,
  createEmpty26Sections,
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
  formatDateDisplay,
  formatRM,
  getDepartmentLabel,
  getExecutorRateForTier,
} from './utils/rpg7';
import {
  canDeleteEngagement,
  canAccessDangerZone,
  evaluateEngagementAccess,
  getPrimaryRoleLabel,
  hasAnyRole,
} from './utils/permissions';
import {
  createChainedAuditLog,
  GENESIS_AUDIT_HASH,
  normalizeLegacyAuditLogs,
  type CreateAuditLogInput,
} from './utils/auditLogChain';
import { EngagementList } from './components/EngagementList';
import { EngagementWorkspace } from './components/EngagementWorkspace';
import { TimeCostsLedgerView } from './components/TimeCostsLedgerView';
import { AuditAdminHandoverView } from './components/AuditAdminHandoverView';
import { NotificationDrawer } from './components/NotificationDrawer';
import { RosterView } from './components/RosterView';
import { Rpg7ReferenceView } from './components/Rpg7ReferenceView';
import { AuthLandingView } from './components/AuthLandingView';
import { IndependenceDeclarationModal } from './components/IndependenceDeclarationModal';

const STORAGE_ENGAGEMENTS_KEY = 'meridian_timecost_engagements_v4';
const STORAGE_TIME_ENTRIES_KEY = 'meridian_timecost_entries_v4';
const STORAGE_NOTIFICATIONS_KEY = 'meridian_timecost_notifications_v4';
const STORAGE_SESSION_KEY = 'meridian_timecost_session_v4';
const STORAGE_AUDIT_LOGS_KEY = 'meridian_timecost_audit_logs_v4';

type NavView = 'engagements' | 'time_ledger' | 'handover' | 'rpg7' | 'roster';

export function App() {
  const [roster, setRoster] = useState<StaffMember[]>(() => getStoredDepartmentRoster());

  const [currentUser, setCurrentUser] = useState<StaffMember>(() => {
    const initialRoster = getStoredDepartmentRoster();
    try {
      const savedSession = localStorage.getItem(STORAGE_SESSION_KEY);
      if (savedSession) {
        const parsed = JSON.parse(savedSession);
        const match = initialRoster.find((s) => s.id === parsed?.id);
        if (match) return match;
      }
    } catch {
      // Ignore
    }
    return initialRoster[0]; // Default to Alice Tan (Executor L1) for instant workspace + Demo Switcher access
  });

  const [showAuthPortal, setShowAuthPortal] = useState(false);

  const [engagements, setEngagements] = useState<AuditEngagement[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ENGAGEMENTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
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
        if (Array.isArray(parsed)) return parsed;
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

  const [activeNav, setActiveNav] = useState<NavView>('engagements');
  const [selectedEngagementId, setSelectedEngagementId] = useState<string | null>(null);
  const [isOutboxOpen, setIsOutboxOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [independenceModal, setIndependenceModal] = useState<{
    engagementId: string;
    targetUserId?: string;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(currentUser));
    } catch {
      // Ignore
    }
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ENGAGEMENTS_KEY, JSON.stringify(engagements));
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
      prev.map((e) => (e.engagement_id === updated.engagement_id ? updated : e))
    );
  };

  if (showAuthPortal) {
    return (
      <AuthLandingView
        roster={roster}
        onLoginSuccess={(staff) => {
          setCurrentUser(staff);
          setShowAuthPortal(false);
          showToast(`Signed in via 2FA as ${staff.name} (${getPrimaryRoleLabel(staff)}).`);
        }}
        onUpdateRosterMember={(updated) => {
          const next = roster.map((s) => (s.id === updated.id ? updated : s));
          setRoster(next);
          saveDepartmentRoster(next);
          if (currentUser.id === updated.id) setCurrentUser(updated);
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
        onCancelToDemo={() => setShowAuthPortal(false)}
      />
    );
  }

  const unreadNotifCount = notifications.filter(
    (n) => n.recipient_ids.includes(currentUser.id) && !n.read_by.includes(currentUser.id)
  ).length;

  const handleDemoUserSwitch = (staffId: string) => {
    const target = roster.find((s) => s.id === staffId);
    if (!target) return;
    setCurrentUser(target);
    if (selectedEngagementId) {
      const currentEng = engagements.find((e) => e.engagement_id === selectedEngagementId);
      if (!currentEng || !evaluateEngagementAccess(target, currentEng).canView) {
        setSelectedEngagementId(null);
      }
    }
    if (target.is_locked) {
      showToast(
        `${target.name} is currently LOCKED (5/5 failed attempts). Switch to System Admin to unlock ID.`
      );
    } else {
      showToast(`Switched preview identity to ${target.name} (${getPrimaryRoleLabel(target)}).`);
    }
  };

  const handleCreateNewEngagement = (dept: Department) => {
    const prefix = dept === 'AUDIT' ? 'ENG' : dept === 'ACCOUNTS' ? 'ACC' : 'FIN';
    const nextNum = engagements.length + 1;
    const newId = `${prefix}-2026-${String(nextNum).padStart(3, '0')}`;
    const sections =
      dept === 'AUDIT' ? createEmpty26Sections() : createAccountsFinanceSections(dept);
    const mgr = getDefaultManager(roster);
    const partner = getDefaultPartner(roster);
    const rate = getExecutorRateForTier(currentUser.executor_tier);

    const created: AuditEngagement = {
      engagement_id: newId,
      department: dept,
      status: 'DRAFT',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by_id: currentUser.id,
      client_info: {
        client_name: '',
        registration_no: '',
        fye_date: '',
        industry: INDUSTRY_OPTIONS[0],
      },
      team_assignment: {
        pic_ids: [currentUser.id],
        first_reviewer_ids:
          dept === 'AUDIT'
            ? roster
                .filter((s) => s.roles.includes('REVIEWER') && s.is_active)
                .slice(0, 1)
                .map((s) => s.id)
            : [],
        second_reviewer_ids: dept === 'AUDIT' && mgr ? [mgr.id] : [],
        manager_id: dept === 'AUDIT' ? mgr?.id || '' : '',
        manager_name: dept === 'AUDIT' ? mgr?.name || 'Audit Manager' : `Bypassed (${getDepartmentLabel(dept)})`,
        partner_id: partner?.id || '',
        partner_name: partner?.name || 'Managing Partner',
        lead_pic_id: currentUser.id,
        lead_pic_name: currentUser.name,
        lead_pic_email: currentUser.email,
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
      },
      quotation: {
        quotation_issued: false,
        quotation_type: 'NONE',
        quotation_ref: '',
        quotation_date: '',
        tax_included: false,
        fixed_audit_fee: 0,
        fixed_tax_fee: 0,
        range_audit_min: 0,
        range_audit_max: 0,
        range_tax_min: 0,
        range_tax_max: 0,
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
        executor_tier: currentUser.executor_tier || 'L1',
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
        decided_ny_audit_fee: null,
        fee_variance_reason: '',
        last_return_note: '',
        last_returned_by: '',
        audit_admin_work_completed: false,
        audit_admin_completed_at: '',
        audit_admin_completed_by: '',
      },
      documents: [],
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
      summary: `Created ${getDepartmentLabel(dept)} draft engagement ${newId}`,
    });
    showToast(`Created ${getDepartmentLabel(dept)} engagement draft ${newId}.`);
  };

  // Exact Department-Routed Submit + Return Resubmission Logic
  const handleSubmitEngagement = (eng: AuditEngagement) => {
    const isAudit = eng.department === 'AUDIT';
    const rate = getExecutorRateForTier(currentUser.executor_tier);

    // Direct Partner Level 2 routing if Accounts/Finance OR if returning from Level 2!
    const routeDirectToLevel2 =
      !isAudit || eng.approvals.return_origin === 'LEVEL_2';
    const nextStatus = routeDirectToLevel2 ? 'PENDING_LEVEL_2' : 'PENDING_LEVEL_1';

    // Auto-generate Independence Declaration items for Audit on submission
    let nextDeclarations = eng.independence.declarations || [];
    if (isAudit) {
      const existingByKey = new Map(
        nextDeclarations.map((d) => [`${d.user_id}:${d.team_role}`, d])
      );
      const assembled: IndependenceSignOff[] = [];
      const addMembers = (ids: string[], role: IndependenceSignOff['team_role']) => {
        ids.forEach((uid) => {
          const staff = roster.find((s) => s.id === uid);
          if (!staff) return;
          const prev = existingByKey.get(`${uid}:${role}`);
          assembled.push(
            prev || {
              user_id: staff.id,
              user_name: staff.name,
              user_email: staff.email,
              team_role: role,
              status: 'PENDING',
            }
          );
        });
      };
      addMembers(eng.team_assignment.pic_ids, 'JOB_PIC');
      addMembers(eng.team_assignment.first_reviewer_ids, 'FIRST_REVIEWER');
      addMembers(eng.team_assignment.second_reviewer_ids, 'SECOND_REVIEWER');
      nextDeclarations = assembled;
    }

    const updated: AuditEngagement = {
      ...eng,
      status: nextStatus,
      updated_at: new Date().toISOString(),
      independence: isAudit
        ? {
            generated_at: eng.independence.generated_at || new Date().toISOString(),
            declarations: nextDeclarations,
          }
        : eng.independence,
      approvals: {
        ...eng.approvals,
        submitted_by_id: currentUser.id,
        submitted_by_name: currentUser.name,
        submitted_by_tier_label: `Executor ${currentUser.executor_tier} (RM ${rate}/hr)`,
        submitted_by_rate: rate,
        submitted_at: new Date().toISOString(),
        last_return_note: '',
        last_returned_by: '',
      },
    };
    handleUpdateEngagement(updated);

    // Notify Level 1 or Level 2 approvers
    if (nextStatus === 'PENDING_LEVEL_1') {
      const managers = roster.filter((s) => s.roles.includes('MANAGER') && s.is_active);
      pushNotification({
        engagement_id: eng.engagement_id,
        client_name: eng.client_info.client_name,
        department: eng.department,
        trigger_event: 'SUBMITTED_TO_LEVEL_1',
        recipient_ids: managers.map((m) => m.id),
        recipient_labels: managers.map((m) => `${m.name} (Manager L1)`),
        title: `Level 1 Approval Required — ${eng.client_info.client_name}`,
        message: `${currentUser.name} submitted Audit budget (${eng.time_budget.total_planned_hours.toFixed(
          1
        )} / ${eng.time_budget.allowed_hours_cap.toFixed(1)} hrs) for Level 1 review.`,
        details: [
          { label: 'Department', value: 'Audit' },
          { label: 'Active Pool', value: formatRM(eng.time_budget.active_engagement_fee) },
        ],
      });

      // Dispatch clickable Independence E-Sign email outbox notifications for every team member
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
            recipient_labels: [`${decl.user_name} <${decl.user_email}>`],
            title: `Action Required: E-Sign Letter of Independence (${eng.client_info.client_name})`,
            message: `You are assigned to ${eng.client_info.client_name}. Open the declaration link below to confirm independence.`,
            details: [
              { label: 'Client', value: eng.client_info.client_name },
              { label: 'Team Role', value: decl.team_role },
            ],
            confirmation_link: {
              engagement_id: eng.engagement_id,
              recipient_user_id: decl.user_id,
              recipient_name: decl.user_name,
              label: 'Open Independence Declaration & E-Sign',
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
        summary: `Submitted ${eng.engagement_id} to Level 1 Manager & dispatched ${nextDeclarations.length} Independence links`,
      });
      showToast(`Submitted ${eng.client_info.client_name} to Level 1 Manager & sent Independence emails.`);
    } else {
      const partners = roster.filter((s) => s.roles.includes('PARTNER') && s.is_active);
      pushNotification({
        engagement_id: eng.engagement_id,
        client_name: eng.client_info.client_name,
        department: eng.department,
        trigger_event: 'SUBMITTED_TO_LEVEL_2',
        recipient_ids: partners.map((p) => p.id),
        recipient_labels: partners.map((p) => `${p.name} (Partner L2)`),
        title: `Direct Level 2 Partner Review — ${eng.client_info.client_name}`,
        message: `${currentUser.name} submitted ${getDepartmentLabel(eng.department)} job directly to Level 2 Partner${
          eng.approvals.return_origin === 'LEVEL_2' ? ' (L2 Return Resubmission)' : ' (L1 Bypassed)'
        }.`,
        details: [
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
        summary: `Routed ${eng.engagement_id} (${getDepartmentLabel(eng.department)}) directly to Level 2 Partner`,
      });
      showToast(`Submitted ${eng.client_info.client_name} directly to Level 2 Partner.`);
    }
  };

  const handleConfirmIndependenceESign = (engagementId: string, signerUserId: string) => {
    const targetEng = engagements.find((e) => e.engagement_id === engagementId);
    if (!targetEng) return;

    const now = new Date().toISOString();
    const updatedDecls: IndependenceSignOff[] = targetEng.independence.declarations.map((d) =>
      d.user_id === signerUserId
        ? {
            ...d,
            status: 'CONFIRMED' as const,
            confirmed_at: now,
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
      independence: {
        ...targetEng.independence,
        declarations: updatedDecls,
      },
    };
    handleUpdateEngagement(updated);

    const signer = updatedDecls.find((d) => d.user_id === signerUserId);
    appendAuditLog({
      actorId: signerUserId,
      actorName: signer?.user_name || currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'INDEPENDENCE_ESIGNED',
      entityType: 'ENGAGEMENT',
      entityId: engagementId,
      clientName: targetEng.client_info.client_name,
      summary: `${signer?.user_name || signerUserId} digitally e-signed Independence Declaration for ${targetEng.client_info.client_name}`,
    });
    showToast(`Recorded Independence e-signature for ${signer?.user_name || 'team member'}.`);
  };

  const handleLevel1Approve = (eng: AuditEngagement, notes: string) => {
    const updated: AuditEngagement = {
      ...eng,
      status: 'PENDING_LEVEL_2',
      updated_at: new Date().toISOString(),
      approvals: {
        ...eng.approvals,
        manager_approved: true,
        manager_approver_id: currentUser.id,
        manager_approver_name: currentUser.name,
        manager_approved_at: new Date().toISOString(),
        manager_notes: notes,
      },
    };
    handleUpdateEngagement(updated);

    const partners = roster.filter((s) => s.roles.includes('PARTNER') && s.is_active);
    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'APPROVED_BY_LEVEL_1',
      recipient_ids: partners.map((p) => p.id),
      recipient_labels: partners.map((p) => `${p.name} (Partner L2)`),
      title: `Level 1 Approved — Ready for Partner Decision`,
      message: `${currentUser.name} approved Level 1 review for ${eng.client_info.client_name}. Ready for Level 2 Partner CY Fee & MBRS Fee decision.`,
      details: [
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
      summary: `Level 1 approved ${eng.engagement_id} and routed to Partner`,
    });
    showToast(`Level 1 approved ${eng.client_info.client_name} and routed to Partner.`);
  };

  const handleLevel1Return = (eng: AuditEngagement, note: string) => {
    const updated: AuditEngagement = {
      ...eng,
      status: 'RETURNED_BY_LEVEL_1',
      updated_at: new Date().toISOString(),
      approvals: {
        ...eng.approvals,
        return_origin: 'LEVEL_1',
        last_return_note: note,
        last_returned_by: `${currentUser.name} (Manager L1)`,
      },
    };
    handleUpdateEngagement(updated);

    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'RETURNED_BY_LEVEL_1',
      recipient_ids: eng.team_assignment.pic_ids,
      recipient_labels: [eng.team_assignment.lead_pic_name],
      title: `Returned by Level 1 — ${eng.client_info.client_name}`,
      message: `${currentUser.name} returned the job: "${note}".`,
      details: [{ label: 'Return Origin', value: 'Level 1 Manager' }],
    });

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_1_RETURNED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Returned ${eng.engagement_id} from Level 1: ${note}`,
    });
    showToast(`Returned ${eng.client_info.client_name} to Executor.`);
  };

  const handleLevel2Approve = (
    eng: AuditEngagement,
    cyFee: number,
    mbrsFee: number,
    nyFee: number | null,
    reason: string
  ) => {
    const updated: AuditEngagement = {
      ...eng,
      status: 'APPROVED_COMPLETED',
      updated_at: new Date().toISOString(),
      approvals: {
        ...eng.approvals,
        partner_approved: true,
        partner_approver_id: currentUser.id,
        partner_approver_name: currentUser.name,
        partner_approved_at: new Date().toISOString(),
        decided_cy_audit_fee: cyFee,
        decided_mbrs_fee: mbrsFee,
        decided_ny_audit_fee: nyFee,
        fee_variance_reason: reason,
        return_origin: null,
      },
    };
    handleUpdateEngagement(updated);

    // Notify team + Audit Admin ONLY if Audit department
    const auditAdmins =
      eng.department === 'AUDIT'
        ? roster.filter((s) => s.roles.includes('AUDIT_ADMIN') && s.is_active)
        : [];

    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'APPROVED_BY_LEVEL_2',
      recipient_ids: eng.team_assignment.pic_ids,
      recipient_labels: [eng.team_assignment.lead_pic_name],
      title: `Level 2 Approved (Finalized) — ${eng.client_info.client_name}`,
      message: `${currentUser.name} finalized CY Fee at ${formatRM(cyFee)} and MBRS Fee at ${formatRM(
        mbrsFee
      )}.`,
      details: [
        { label: 'CY Fee', value: formatRM(cyFee) },
        { label: 'MBRS Fee', value: formatRM(mbrsFee) },
      ],
    });

    if (eng.department === 'AUDIT' && auditAdmins.length > 0) {
      pushNotification({
        engagement_id: eng.engagement_id,
        client_name: eng.client_info.client_name,
        department: 'AUDIT',
        trigger_event: 'AUDIT_ADMIN_HANDOVER',
        recipient_ids: auditAdmins.map((a) => a.id),
        recipient_labels: auditAdmins.map((a) => `${a.name} (Audit Admin)`),
        title: `Audit Admin Handover Unlocked — ${eng.client_info.client_name}`,
        message: `Partner finalized CY Fee (${formatRM(cyFee)}) + MBRS (${formatRM(
          mbrsFee
        )}). Download .docx fee letter and mark Work Completed.`,
        details: [
          { label: 'CY Audit Fee', value: formatRM(cyFee) },
          { label: 'MBRS Fee', value: formatRM(mbrsFee) },
        ],
      });
    }

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_2_APPROVED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Level 2 finalized ${eng.engagement_id} · CY Fee ${formatRM(cyFee)} · MBRS ${formatRM(mbrsFee)}`,
    });
    showToast(`Finalized Level 2 Approval for ${eng.client_info.client_name}.`);
  };

  const handleLevel2Return = (eng: AuditEngagement, note: string) => {
    const updated: AuditEngagement = {
      ...eng,
      status: 'RETURNED_BY_LEVEL_2',
      updated_at: new Date().toISOString(),
      approvals: {
        ...eng.approvals,
        return_origin: 'LEVEL_2',
        last_return_note: note,
        last_returned_by: `${currentUser.name} (Partner L2)`,
      },
    };
    handleUpdateEngagement(updated);

    pushNotification({
      engagement_id: eng.engagement_id,
      client_name: eng.client_info.client_name,
      department: eng.department,
      trigger_event: 'RETURNED_BY_LEVEL_2',
      recipient_ids: eng.team_assignment.pic_ids,
      recipient_labels: [eng.team_assignment.lead_pic_name],
      title: `Returned by Level 2 Partner — ${eng.client_info.client_name}`,
      message: `${currentUser.name} returned the job: "${note}". Resubmission routes directly back to Partner (Level 2).`,
      details: [{ label: 'Resubmit Path', value: 'Direct to Partner (Level 2)' }],
    });

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'LEVEL_2_RETURNED',
      entityType: 'ENGAGEMENT',
      entityId: eng.engagement_id,
      clientName: eng.client_info.client_name,
      summary: `Returned ${eng.engagement_id} from Level 2: ${note}`,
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

    handleUpdateEngagement({
      ...eng,
      updated_at: new Date().toISOString(),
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

  const handleDeleteEngagement = async (engagementId: string): Promise<void> => {
    const eng = engagements.find((e) => e.engagement_id === engagementId);
    if (!eng) return;
    if (!canDeleteEngagement(currentUser.roles, eng.status)) {
      showToast('Permission denied: Only Partner can delete approved engagements.');
      return;
    }

    const clientName = eng.client_info.client_name || engagementId;
    const latestPrevHash =
      auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].hash : GENESIS_AUDIT_HASH;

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
          },
          engagement: {
            id: eng.engagement_id,
            clientName,
            proposedFee: eng.approvals.decided_cy_audit_fee ?? eng.prior_fees.py_audit_fee,
            status: eng.status,
          },
          prevHash: latestPrevHash,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        serverLog = data.auditLog ?? null;
      }
    } catch {
      // Local immutable fallback
    }

    setEngagements((prev) => prev.filter((e) => e.engagement_id !== engagementId));
    if (selectedEngagementId === engagementId) setSelectedEngagementId(null);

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
            action: 'DANGER_ZONE_ENGAGEMENT_DELETED',
            entityType: 'ENGAGEMENT',
            entityId: eng.engagement_id,
            clientName,
            summary: `Permanently deleted engagement "${clientName}" via Danger Zone`,
          },
          currentPrev
        ),
      ];
    });
    showToast(`Deleted engagement ${engagementId}.`);
  };

  const handleResetBudgetHours = async (engagementId: string): Promise<void> => {
    const eng = engagements.find((e) => e.engagement_id === engagementId);
    if (!eng || !canAccessDangerZone(currentUser.roles)) return;

    const resetSections = eng.time_budget.sections.map((s) => ({ ...s, planned_hours: 0 }));
    handleUpdateEngagement({
      ...eng,
      status: 'DRAFT',
      updated_at: new Date().toISOString(),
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
        decided_mbrs_fee: null,
      },
    });

    appendAuditLog({
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.roles.join(', '),
      action: 'DANGER_ZONE_HOURS_RESET',
      entityType: 'ENGAGEMENT',
      entityId: engagementId,
      clientName: eng.client_info.client_name,
      summary: `Reset planned section hours and reverted "${eng.client_info.client_name}" to Draft`,
    });
    showToast(`Reset section hours for ${engagementId}.`);
  };

  const selectedEngagement = selectedEngagementId
    ? engagements.find((e) => e.engagement_id === selectedEngagementId) ?? null
    : null;
  const selectedAllowed =
    selectedEngagement && evaluateEngagementAccess(currentUser, selectedEngagement).canView
      ? selectedEngagement
      : null;

  const modalEngagement = independenceModal
    ? engagements.find((e) => e.engagement_id === independenceModal.engagementId) ?? null
    : null;

  const canViewHandover = hasAnyRole(currentUser, ['AUDIT_ADMIN', 'SYSTEM_ADMIN']);

  return (
    <div className="min-h-screen bg-[#EFE8DD] text-[#303841] flex flex-col">
      {/* Primary Dark Charcoal Navigation Header */}
      <header className="no-print sticky top-0 z-30 border-b border-white/10 bg-[#303841] text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex h-14 items-center justify-between gap-4">
            {/* Brand + Desktop Nav */}
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => {
                  setActiveNav('engagements');
                  setSelectedEngagementId(null);
                }}
                className="flex items-center gap-2 text-left shrink-0"
              >
                <span className="h-6 w-1.5 rounded-full bg-[#FF5722]" />
                <div>
                  <p className="text-sm font-bold tracking-tight whitespace-nowrap">
                    Meridian Time Costs
                  </p>
                  <p className="text-[10px] text-[#76ABAE] font-mono">SS V4 &amp; V5 · RPG 7</p>
                </div>
              </button>

              <nav className="hidden lg:flex items-center gap-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('engagements');
                    setSelectedEngagementId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                    activeNav === 'engagements'
                      ? 'bg-[#76ABAE] text-[#303841]'
                      : 'text-[#EFE8DD]/85 hover:bg-white/10'
                  }`}
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  Engagements
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('time_ledger');
                    setSelectedEngagementId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                    activeNav === 'time_ledger'
                      ? 'bg-[#76ABAE] text-[#303841]'
                      : 'text-[#EFE8DD]/85 hover:bg-white/10'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Time Cost Ledger
                </button>
                {canViewHandover && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNav('handover');
                      setSelectedEngagementId(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                      activeNav === 'handover'
                        ? 'bg-[#76ABAE] text-[#303841]'
                        : 'text-[#EFE8DD]/85 hover:bg-white/10'
                    }`}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    Audit Admin (.docx)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('rpg7');
                    setSelectedEngagementId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                    activeNav === 'rpg7'
                      ? 'bg-[#76ABAE] text-[#303841]'
                      : 'text-[#EFE8DD]/85 hover:bg-white/10'
                  }`}
                >
                  <Calculator className="h-3.5 w-3.5" />
                  MIA RPG 7
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('roster');
                    setSelectedEngagementId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
                    activeNav === 'roster'
                      ? 'bg-[#76ABAE] text-[#303841]'
                      : 'text-[#EFE8DD]/85 hover:bg-white/10'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Staff &amp; Admin
                </button>
              </nav>
            </div>

            {/* Right Toolbar: Demo User Switcher + Email Outbox Drawer + Auth 2FA Portal */}
            <div className="flex items-center gap-2.5">
              <div className="hidden sm:flex items-center gap-2 rounded-md border border-white/15 bg-white/5 px-2.5 py-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#76ABAE] whitespace-nowrap">
                  Demo Identity:
                </span>
                <select
                  aria-label="Demo User & Role Switcher"
                  value={currentUser.id}
                  onChange={(e) => handleDemoUserSwitch(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-white focus:outline-none max-w-[230px]"
                >
                  {roster.map((staff) => (
                    <option key={staff.id} value={staff.id} className="bg-[#303841] text-white">
                      {staff.name} — {getPrimaryRoleLabel(staff)}
                      {staff.is_locked ? ' [LOCKED]' : !staff.is_active ? ' [INACTIVE]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setIsOutboxOpen(true)}
                className="relative inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap"
              >
                <Mail className="h-3.5 w-3.5 text-[#76ABAE]" />
                <span className="hidden md:inline">Outbox</span>
                {unreadNotifCount > 0 && (
                  <span className="rounded-full bg-[#FF5722] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowAuthPortal(true)}
                className="inline-flex items-center gap-1 rounded-md bg-[#FF5722] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Auth &amp; 2FA</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden rounded p-1.5 text-white hover:bg-white/10"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* Mobile Drawer Menu */}
          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-white/10 py-3 space-y-2 text-xs">
              <div className="pb-2">
                <label className="block text-[10px] font-semibold uppercase text-[#76ABAE] mb-1">
                  Switch Demo User
                </label>
                <select
                  value={currentUser.id}
                  onChange={(e) => {
                    handleDemoUserSwitch(e.target.value);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full rounded border border-white/20 bg-[#303841] px-2.5 py-1.5 text-xs text-white"
                >
                  {roster.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {getPrimaryRoleLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('engagements');
                    setSelectedEngagementId(null);
                    setMobileMenuOpen(false);
                  }}
                  className="rounded bg-white/10 px-3 py-1.5 font-semibold"
                >
                  Engagements
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('time_ledger');
                    setSelectedEngagementId(null);
                    setMobileMenuOpen(false);
                  }}
                  className="rounded bg-white/10 px-3 py-1.5 font-semibold"
                >
                  Time Cost Ledger
                </button>
                {canViewHandover && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNav('handover');
                      setSelectedEngagementId(null);
                      setMobileMenuOpen(false);
                    }}
                    className="rounded bg-white/10 px-3 py-1.5 font-semibold"
                  >
                    Audit Admin (.docx)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('rpg7');
                    setSelectedEngagementId(null);
                    setMobileMenuOpen(false);
                  }}
                  className="rounded bg-white/10 px-3 py-1.5 font-semibold"
                >
                  MIA RPG 7
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveNav('roster');
                    setSelectedEngagementId(null);
                    setMobileMenuOpen(false);
                  }}
                  className="rounded bg-white/10 px-3 py-1.5 font-semibold"
                >
                  Staff &amp; Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Locked / Inactive User Banner if previewing locked account */}
      {(currentUser.is_locked || !currentUser.is_active) && (
        <div className="no-print bg-[#FF5722] text-white text-xs px-4 py-2.5 text-center font-semibold flex items-center justify-center gap-2">
          <Lock className="h-3.5 w-3.5" />
          <span>
            {currentUser.name} is {currentUser.is_locked ? 'LOCKED (5 failed login attempts)' : 'NON-ACTIVE'}. Switch to System Admin (Hafizuddin Razak) in Staff &amp; Admin to unlock ID.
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
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {selectedAllowed ? (
          <EngagementWorkspace
            engagement={selectedAllowed}
            currentUser={currentUser}
            roster={roster}
            timeEntries={timeEntries}
            auditLogs={auditLogs}
            onBack={() => setSelectedEngagementId(null)}
            onUpdateEngagement={handleUpdateEngagement}
            onSubmitEngagement={handleSubmitEngagement}
            onLevel1Approve={handleLevel1Approve}
            onLevel1Return={handleLevel1Return}
            onLevel2Approve={handleLevel2Approve}
            onLevel2Return={handleLevel2Return}
            onUpdateExtension={handleUpdateExtension}
            onOpenIndependenceModal={(id, targetUid) =>
              setIndependenceModal({ engagementId: id, targetUserId: targetUid })
            }
            onOpenTimeLedger={() => {
              setSelectedEngagementId(null);
              setActiveNav('time_ledger');
            }}
            onAuditAdminDocxDownload={(eng, filename) => {
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'AUDIT_ADMIN_DOCX_DOWNLOADED',
                entityType: 'ENGAGEMENT',
                entityId: eng.engagement_id,
                clientName: eng.client_info.client_name,
                summary: `Downloaded Proposed Audit Fee Word letter (${filename})`,
              });
              showToast(`Generated ${filename}`);
            }}
            onAuditAdminToggleCompleted={(eng, completed) => {
              handleUpdateEngagement({
                ...eng,
                approvals: {
                  ...eng.approvals,
                  audit_admin_work_completed: completed,
                  audit_admin_completed_at: completed ? new Date().toISOString() : '',
                  audit_admin_completed_by: completed ? currentUser.name : '',
                },
              });
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'AUDIT_ADMIN_WORK_COMPLETED',
                entityType: 'ENGAGEMENT',
                entityId: eng.engagement_id,
                clientName: eng.client_info.client_name,
                summary: `Audit Admin marked "${eng.client_info.client_name}" as ${
                  completed ? 'Work Completed' : 'Pending Completion'
                }`,
              });
              showToast(
                completed ? 'Marked Audit Admin handover Work Completed.' : 'Reopened handover task.'
              );
            }}
            onDeleteEngagement={handleDeleteEngagement}
            onResetBudgetHours={handleResetBudgetHours}
          />
        ) : activeNav === 'time_ledger' ? (
          <TimeCostsLedgerView
            currentUser={currentUser}
            engagements={engagements}
            timeEntries={timeEntries}
            onAddTimeEntry={(entry) => {
              setTimeEntries((prev) => [entry, ...prev]);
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
        ) : activeNav === 'handover' ? (
          <AuditAdminHandoverView
            currentUser={currentUser}
            engagements={engagements}
            onDocxDownloaded={(eng, filename) => {
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'AUDIT_ADMIN_DOCX_DOWNLOADED',
                entityType: 'ENGAGEMENT',
                entityId: eng.engagement_id,
                clientName: eng.client_info.client_name,
                summary: `Audit Admin downloaded ${filename}`,
              });
              showToast(`Downloaded ${filename}`);
            }}
            onToggleWorkCompleted={(eng, completed) => {
              handleUpdateEngagement({
                ...eng,
                approvals: {
                  ...eng.approvals,
                  audit_admin_work_completed: completed,
                  audit_admin_completed_at: completed ? new Date().toISOString() : '',
                  audit_admin_completed_by: completed ? currentUser.name : '',
                },
              });
              appendAuditLog({
                actorId: currentUser.id,
                actorName: currentUser.name,
                actorRole: currentUser.roles.join(', '),
                action: 'AUDIT_ADMIN_WORK_COMPLETED',
                entityType: 'ENGAGEMENT',
                entityId: eng.engagement_id,
                clientName: eng.client_info.client_name,
                summary: `Audit Admin marked "${eng.client_info.client_name}" as ${
                  completed ? 'Work Completed' : 'Pending Completion'
                }`,
              });
              showToast(
                completed ? 'Handover marked Work Completed.' : 'Reopened Audit Admin handover.'
              );
            }}
            onOpenEngagement={(id) => {
              setSelectedEngagementId(id);
              setActiveNav('engagements');
            }}
          />
        ) : activeNav === 'rpg7' ? (
          <Rpg7ReferenceView />
        ) : activeNav === 'roster' ? (
          <RosterView
            currentUser={currentUser}
            auditLogs={auditLogs}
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

      {/* Independence Declaration & E-Sign Modal */}
      {modalEngagement && (
        <IndependenceDeclarationModal
          engagement={modalEngagement}
          currentUser={currentUser}
          targetUserId={independenceModal?.targetUserId}
          onConfirmESign={handleConfirmIndependenceESign}
          onClose={() => setIndependenceModal(null)}
        />
      )}
    </div>
  );
}
export default App;
