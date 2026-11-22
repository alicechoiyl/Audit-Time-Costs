import type { AuditSection, Department, StaffMember } from '../types/audit';

const STORAGE_ROSTER_KEY = 'meridian_timecost_roster_v4';

export function createSeedRoster(): StaffMember[] {
  return [
    {
      id: 'staff-exec-1',
      name: 'Alice Tan',
      title: 'Audit Associate (Executor L1)',
      roles: ['EXECUTOR'],
      role: 'EXECUTOR',
      departments: ['AUDIT', 'ACCOUNTS'],
      executor_tier: 'L1',
      email: 'alice.tan@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-exec-2',
      name: 'Daniel Lim',
      title: 'Senior Associate (Executor L2)',
      roles: ['EXECUTOR'],
      role: 'EXECUTOR',
      departments: ['AUDIT', 'FINANCE'],
      executor_tier: 'L2',
      email: 'daniel.lim@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-exec-3',
      name: 'Farah Nadia',
      title: 'Assistant Manager (Executor L3 · Multi-Role L1)',
      roles: ['EXECUTOR', 'MANAGER'],
      role: 'EXECUTOR',
      departments: ['AUDIT', 'ACCOUNTS', 'FINANCE'],
      executor_tier: 'L3',
      email: 'farah.nadia@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-rev-1',
      name: 'Kenneth Wong',
      title: 'Audit Reviewer (1st / 2nd Reviewer)',
      roles: ['REVIEWER'],
      role: 'REVIEWER',
      departments: ['AUDIT'],
      executor_tier: 'L3',
      email: 'kenneth.wong@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-mgr-1',
      name: 'Priya Nair',
      title: 'Audit Manager (Level 1 Approver & 2nd Reviewer)',
      roles: ['MANAGER', 'REVIEWER'],
      role: 'MANAGER',
      departments: ['AUDIT'],
      executor_tier: 'L3',
      email: 'priya.nair@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-partner-1',
      name: 'Dato’ Raymond Chong',
      title: 'Managing Partner (Level 2 Approver)',
      roles: ['PARTNER'],
      role: 'PARTNER',
      departments: ['AUDIT', 'ACCOUNTS', 'FINANCE'],
      executor_tier: 'L3',
      email: 'raymond.chong@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-audit-admin',
      name: 'Mei Ling Khor',
      title: 'Audit Admin (Handover Coordinator)',
      roles: ['AUDIT_ADMIN'],
      role: 'AUDIT_ADMIN',
      departments: ['AUDIT'],
      executor_tier: 'L1',
      email: 'meiling.khor@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-sys-admin',
      name: 'Hafizuddin Razak',
      title: 'System Administrator',
      roles: ['SYSTEM_ADMIN'],
      role: 'SYSTEM_ADMIN',
      departments: ['AUDIT', 'ACCOUNTS', 'FINANCE'],
      executor_tier: 'L3',
      email: 'sysadmin@meridian-firm.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-locked-1',
      name: 'Jason Koh (Locked Test User)',
      title: 'Junior Associate (Executor L1 — Locked)',
      roles: ['EXECUTOR'],
      role: 'EXECUTOR',
      departments: ['AUDIT'],
      executor_tier: 'L1',
      email: 'jason.koh@meridian-firm.my',
      is_active: true,
      is_locked: true,
      failed_login_attempts: 5,
      account_status: 'LOCKED',
    },
  ];
}

export function getStoredDepartmentRoster(): StaffMember[] {
  try {
    const saved = localStorage.getItem(STORAGE_ROSTER_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((s) => {
          const roles = Array.isArray(s.roles) && s.roles.length > 0
            ? s.roles
            : s.role
            ? [s.role]
            : ['EXECUTOR'];
          const departments: Department[] =
            Array.isArray(s.departments) && s.departments.length > 0
              ? s.departments
              : ['AUDIT'];
          return {
            ...s,
            roles,
            role: roles[0] || null,
            departments,
            executor_tier: s.executor_tier || 'L1',
            is_active: s.is_active !== undefined ? s.is_active : true,
            is_locked: Boolean(s.is_locked),
            failed_login_attempts: Number(s.failed_login_attempts || 0),
          } as StaffMember;
        });
      }
    }
  } catch {
    // Fallback
  }
  const seeded = createSeedRoster();
  saveDepartmentRoster(seeded);
  return seeded;
}

export function saveDepartmentRoster(roster: StaffMember[]): void {
  try {
    localStorage.setItem(STORAGE_ROSTER_KEY, JSON.stringify(roster));
  } catch {
    // Ignore storage quota errors
  }
}

export function getStaffById(id: string | null, roster?: StaffMember[]): StaffMember | undefined {
  if (!id) return undefined;
  const r = roster ?? getStoredDepartmentRoster();
  return r.find((s) => s.id === id);
}

export function getDefaultManager(roster?: StaffMember[]): StaffMember | undefined {
  const r = roster ?? getStoredDepartmentRoster();
  return r.find((s) => s.roles.includes('MANAGER') && !s.roles.includes('EXECUTOR') && s.is_active)
    ?? r.find((s) => s.roles.includes('MANAGER') && s.is_active);
}

export function getDefaultPartner(roster?: StaffMember[]): StaffMember | undefined {
  const r = roster ?? getStoredDepartmentRoster();
  return r.find((s) => s.roles.includes('PARTNER') && s.is_active);
}

export const INDUSTRY_OPTIONS = [
  'Manufacturing & trading',
  'Insurance',
  'Banks & financial institutions',
  'Travel agencies/brokers',
  'Commission-based organisations',
  'Construction companies',
  'Other entities',
  'Wholesale & General Trading',
  'Logistics, Freight & Warehousing',
  'Healthcare & Medical Devices',
] as const;

export function createEmpty26Sections(): AuditSection[] {
  return [
    // Planning & Review / Completion (6)
    { section_code: 'P01', category: 'Planning & Review', section_name: 'Audit plan', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'P02', category: 'Planning & Review', section_name: 'Reporting & completion', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'P03', category: 'Planning & Review', section_name: 'Review of work papers', planned_hours: 0, assigned_role: 'REVIEWER' },
    { section_code: 'P04', category: 'Planning & Review', section_name: 'Admin matters', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'P05', category: 'Planning & Review', section_name: 'Internal control', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'P06', category: 'Planning & Review', section_name: 'Compliance test', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },

    // Assets (8)
    { section_code: 'A01', category: 'Assets', section_name: 'PPE', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'A02', category: 'Assets', section_name: 'Investments', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'A03', category: 'Assets', section_name: 'Intangibles', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'A04', category: 'Assets', section_name: 'Investment property', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'A05', category: 'Assets', section_name: 'Inventories', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'A06', category: 'Assets', section_name: 'Receivables', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'A07', category: 'Assets', section_name: 'Cash management', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'A08', category: 'Assets', section_name: 'Related party balances (Assets)', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },

    // Liabilities (6)
    { section_code: 'L01', category: 'Liabilities', section_name: 'Payables', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'L02', category: 'Liabilities', section_name: 'Provisions', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'L03', category: 'Liabilities', section_name: 'Current/deferred tax', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'L04', category: 'Liabilities', section_name: 'Bank borrowings', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'L05', category: 'Liabilities', section_name: 'Hire purchase/leases', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'L06', category: 'Liabilities', section_name: 'Related party balances (Liabilities)', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },

    // Equity (2)
    { section_code: 'E01', category: 'Equity', section_name: 'Share capital', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'E02', category: 'Equity', section_name: 'Reserves & dividends', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },

    // Income Statement (6)
    { section_code: 'I01', category: 'Income Statement', section_name: 'Revenue', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'I02', category: 'Income Statement', section_name: 'Cost of sales', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'I03', category: 'Income Statement', section_name: 'Operating expenses', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'I04', category: 'Income Statement', section_name: 'Other operating income', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'I05', category: 'Income Statement', section_name: 'Payroll expenses', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
    { section_code: 'I06', category: 'Income Statement', section_name: 'Tax expenses', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
  ];
}

export function createAccountsFinanceSections(dept: 'ACCOUNTS' | 'FINANCE'): AuditSection[] {
  if (dept === 'ACCOUNTS') {
    return [
      { section_code: 'AF01', category: 'Accounts & Finance', section_name: 'Bookkeeping & General Ledger Posting', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
      { section_code: 'AF02', category: 'Accounts & Finance', section_name: 'Bank & Balance Sheet Reconciliations', planned_hours: 0, assigned_role: 'EXECUTOR_L1' },
      { section_code: 'AF03', category: 'Accounts & Finance', section_name: 'Draft Unaudited Financial Statements & Schedules', planned_hours: 0, assigned_role: 'EXECUTOR_L2' },
      { section_code: 'AF04', category: 'Accounts & Finance', section_name: 'MBRS / Statutory Filing Support', planned_hours: 0, assigned_role: 'EXECUTOR_L2' },
    ];
  }
  return [
    { section_code: 'FN01', category: 'Accounts & Finance', section_name: 'Cashflow Forecasting & Treasury Analysis', planned_hours: 0, assigned_role: 'EXECUTOR_L2' },
    { section_code: 'FN02', category: 'Accounts & Finance', section_name: 'Management Reporting & Variance Pack', planned_hours: 0, assigned_role: 'EXECUTOR_L2' },
    { section_code: 'FN03', category: 'Accounts & Finance', section_name: 'Financial Advisory & Budgeting Support', planned_hours: 0, assigned_role: 'EXECUTOR_L3' },
  ];
}
