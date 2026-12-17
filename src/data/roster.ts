import type {
  AdminSystemRole,
  AuditSection,
  Department,
  EngagementRole,
  StaffMember,
  SystemRole,
} from '../types/audit';

const STORAGE_ROSTER_KEY = 'meridian_timecost_roster_v6';
const STORAGE_POSITIONS_KEY = 'meridian_timecost_positions_v1';

export const DEFAULT_SEED_PASSWORD = '123456';

export const DEFAULT_POSITION_DESCRIPTIONS: string[] = [
  'Audit Associate',
  'Senior Audit Associate',
  'Audit Semi-Senior',
  'Audit Supervisor',
  'Assistant Audit Manager',
  'Audit Manager',
  'Engagement Partner',
  'Managing Partner',
  'Accounts Executive',
  'Finance Executive',
  'System Administrator',
];

const LEGACY_TITLE_TO_POSITION: Record<string, string> = {
  'Audit Associate (Executor L1)': 'Audit Associate',
  'Senior Associate (Executor L2)': 'Senior Audit Associate',
  'Accounts & Finance Executive (Executor L3)': 'Accounts Executive',
  'Audit Supervisor (1st Reviewer)': 'Audit Supervisor',
  'Audit Manager (2nd Reviewer · Level 1 Approver)': 'Audit Manager',
  'Audit Partner (Final Reviewer · Level 2 Approver)': 'Engagement Partner',
  'Managing Partner (Final Reviewer · Level 2 Approver)': 'Managing Partner',
  'System Administrator': 'System Administrator',
  'Staff Member': 'Audit Associate',
};

const SEED_ID_DEFAULT_POSITION: Record<string, string> = {
  'staff-weijie': 'Audit Associate',
  'staff-aina': 'Senior Audit Associate',
  'staff-kevin': 'Accounts Executive',
  'staff-meiling': 'Audit Supervisor',
  'staff-aminah': 'Audit Manager',
  'staff-darren': 'Engagement Partner',
  'staff-grace': 'Managing Partner',
  'staff-hafiz': 'System Administrator',
};

export function getStoredPositionDescriptions(): string[] {
  try {
    const saved = localStorage.getItem(STORAGE_POSITIONS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        const cleaned = Array.from(
          new Set(
            parsed
              .map((item) => (typeof item === 'string' ? item.trim() : ''))
              .filter((item) => item.length > 0)
          )
        );
        if (cleaned.length > 0) return cleaned;
      }
    }
  } catch {
    // Fallback to default starter list
  }
  savePositionDescriptions(DEFAULT_POSITION_DESCRIPTIONS);
  return [...DEFAULT_POSITION_DESCRIPTIONS];
}

export function savePositionDescriptions(positions: string[]): void {
  try {
    const cleaned = Array.from(
      new Set(positions.map((item) => item.trim()).filter((item) => item.length > 0))
    );
    localStorage.setItem(STORAGE_POSITIONS_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota errors
  }
}

export function resolveStaffPosition(staff?: Partial<StaffMember> | null): string {
  if (!staff) return '';
  const rawPosition = typeof staff.position === 'string' ? staff.position.trim() : '';
  if (rawPosition) {
    return LEGACY_TITLE_TO_POSITION[rawPosition] || rawPosition;
  }
  const rawTitle = typeof staff.title === 'string' ? staff.title.trim() : '';
  if (rawTitle) {
    if (LEGACY_TITLE_TO_POSITION[rawTitle]) {
      return LEGACY_TITLE_TO_POSITION[rawTitle];
    }
    return rawTitle;
  }
  if (staff.id && SEED_ID_DEFAULT_POSITION[staff.id]) {
    return SEED_ID_DEFAULT_POSITION[staff.id];
  }
  const sysRoles = staff.system_roles || [];
  const engRoles = staff.engagement_roles || [];
  if (sysRoles.includes('SYSTEM_ADMIN') && engRoles.length === 0) {
    return 'System Administrator';
  }
  if (engRoles.includes('FINAL_REVIEWER') || sysRoles.includes('LEVEL_2_APPROVER')) {
    return 'Engagement Partner';
  }
  if (engRoles.includes('SECOND_REVIEWER') || sysRoles.includes('LEVEL_1_APPROVER')) {
    return 'Audit Manager';
  }
  if (engRoles.includes('FIRST_REVIEWER')) {
    return 'Audit Supervisor';
  }
  if (staff.departments?.includes('ACCOUNTS') && !staff.departments.includes('AUDIT')) {
    return 'Accounts Executive';
  }
  if (staff.departments?.includes('FINANCE') && !staff.departments.includes('AUDIT')) {
    return 'Finance Executive';
  }
  return staff.executor_tier === 'L2' ? 'Senior Audit Associate' : 'Audit Associate';
}

export const SEED_STAFF_IDS = [
  'staff-weijie',
  'staff-aina',
  'staff-kevin',
  'staff-meiling',
  'staff-aminah',
  'staff-darren',
  'staff-grace',
  'staff-hafiz',
] as const;

const VALID_ENGAGEMENT_ROLES: EngagementRole[] = [
  'EXECUTOR',
  'FIRST_REVIEWER',
  'SECOND_REVIEWER',
  'FINAL_REVIEWER',
];

const VALID_SYSTEM_ROLES: AdminSystemRole[] = [
  'LEVEL_1_APPROVER',
  'LEVEL_2_APPROVER',
  'SYSTEM_ADMIN',
];

/**
 * Derives compatibility legacy roles array for backend API headers & audit logs.
 * Strictly maps System Roles to approval/admin tokens so holding an Engagement Role
 * alone (e.g. FINAL_REVIEWER) never elevates backend System Role privileges.
 */
export function deriveLegacyRoles(
  engagementRoles: EngagementRole[],
  systemRoles: AdminSystemRole[]
): SystemRole[] {
  const out: SystemRole[] = [];
  if (engagementRoles.includes('EXECUTOR')) out.push('EXECUTOR');
  if (
    engagementRoles.includes('FIRST_REVIEWER') ||
    engagementRoles.includes('SECOND_REVIEWER')
  ) {
    out.push('REVIEWER');
  }
  if (systemRoles.includes('LEVEL_1_APPROVER')) out.push('MANAGER');
  if (systemRoles.includes('LEVEL_2_APPROVER')) out.push('PARTNER');
  if (systemRoles.includes('SYSTEM_ADMIN')) out.push('SYSTEM_ADMIN');
  return out;
}

export function normalizeStaffMember(raw: Partial<StaffMember>): StaffMember {
  let engagementRoles: EngagementRole[] = [];
  let systemRoles: AdminSystemRole[] = [];

  if (Array.isArray(raw.engagement_roles) || Array.isArray(raw.system_roles)) {
    engagementRoles = Array.from(
      new Set(
        (Array.isArray(raw.engagement_roles) ? raw.engagement_roles : []).filter(
          (r): r is EngagementRole => VALID_ENGAGEMENT_ROLES.includes(r as EngagementRole)
        )
      )
    );
    systemRoles = Array.from(
      new Set(
        (Array.isArray(raw.system_roles) ? raw.system_roles : []).filter(
          (r): r is AdminSystemRole => VALID_SYSTEM_ROLES.includes(r as AdminSystemRole)
        )
      )
    );
  } else {
    const legacyRaw: string[] = Array.isArray(raw.roles) && raw.roles.length > 0
      ? (raw.roles as string[])
      : raw.role
      ? [String(raw.role)]
      : ['EXECUTOR'];

    if (legacyRaw.includes('EXECUTOR')) engagementRoles.push('EXECUTOR');
    if (legacyRaw.includes('REVIEWER')) engagementRoles.push('FIRST_REVIEWER');
    if (legacyRaw.includes('MANAGER')) {
      engagementRoles.push('SECOND_REVIEWER');
      systemRoles.push('LEVEL_1_APPROVER');
    }
    if (legacyRaw.includes('PARTNER')) {
      engagementRoles.push('FINAL_REVIEWER');
      systemRoles.push('LEVEL_2_APPROVER');
    }
    if (legacyRaw.includes('SYSTEM_ADMIN')) {
      systemRoles.push('SYSTEM_ADMIN');
    }
    engagementRoles = Array.from(new Set(engagementRoles));
    systemRoles = Array.from(new Set(systemRoles));
  }

  if (engagementRoles.length === 0 && systemRoles.length === 0) {
    engagementRoles = ['EXECUTOR'];
  }

  const derivedRoles = deriveLegacyRoles(engagementRoles, systemRoles);
  const departments: Department[] =
    Array.isArray(raw.departments) && raw.departments.length > 0
      ? (raw.departments.filter(
          (d) => d === 'AUDIT' || d === 'ACCOUNTS' || d === 'FINANCE'
        ) as Department[])
      : ['AUDIT'];

  const resolvedPosition = resolveStaffPosition({
    ...raw,
    engagement_roles: engagementRoles,
    system_roles: systemRoles,
    departments: departments.length > 0 ? departments : ['AUDIT'],
    executor_tier: (raw.executor_tier as StaffMember['executor_tier']) || 'L1',
  });

  return {
    ...(raw as StaffMember),
    position: resolvedPosition,
    title: resolvedPosition,
    engagement_roles: engagementRoles,
    system_roles: systemRoles,
    roles: derivedRoles,
    role: derivedRoles[0] || null,
    departments: departments.length > 0 ? departments : ['AUDIT'],
    executor_tier: (raw.executor_tier as StaffMember['executor_tier']) || 'L1',
    is_active: raw.is_active !== undefined ? Boolean(raw.is_active) : true,
    is_locked: Boolean(raw.is_locked),
    failed_login_attempts: Number(raw.failed_login_attempts || 0),
  };
}

export function createSeedRoster(): StaffMember[] {
  const rawSeeds: Array<
    Omit<StaffMember, 'roles' | 'role'>
  > = [
    {
      id: 'staff-weijie',
      name: 'Lim Wei Jie',
      title: 'Audit Associate',
      position: 'Audit Associate',
      engagement_roles: ['EXECUTOR'],
      system_roles: [],
      departments: ['AUDIT'],
      executor_tier: 'L1',
      email: 'weijie.lim@ingwang.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-aina',
      name: 'Nurul Aina',
      title: 'Senior Audit Associate',
      position: 'Senior Audit Associate',
      engagement_roles: ['EXECUTOR'],
      system_roles: [],
      departments: ['AUDIT', 'ACCOUNTS'],
      executor_tier: 'L2',
      email: 'aina.nurul@ingwang.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-kevin',
      name: 'Kevin Tan',
      title: 'Accounts Executive',
      position: 'Accounts Executive',
      engagement_roles: ['EXECUTOR'],
      system_roles: [],
      departments: ['ACCOUNTS', 'FINANCE'],
      executor_tier: 'L3',
      email: 'kevin.tan@tjwgroup.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-meiling',
      name: 'Chong Mei Ling',
      title: 'Audit Supervisor',
      position: 'Audit Supervisor',
      engagement_roles: ['FIRST_REVIEWER'],
      system_roles: [],
      departments: ['AUDIT'],
      executor_tier: 'L3',
      email: 'meiling.chong@ingwang.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-aminah',
      name: 'Siti Aminah',
      title: 'Audit Manager',
      position: 'Audit Manager',
      engagement_roles: ['SECOND_REVIEWER'],
      system_roles: ['LEVEL_1_APPROVER'],
      departments: ['AUDIT', 'ACCOUNTS', 'FINANCE'],
      executor_tier: 'L3',
      email: 'aminah.siti@ingwang.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-darren',
      name: 'Darren Goh',
      title: 'Engagement Partner',
      position: 'Engagement Partner',
      engagement_roles: ['FINAL_REVIEWER'],
      system_roles: ['LEVEL_2_APPROVER'],
      departments: ['AUDIT'],
      executor_tier: 'L3',
      email: 'darren.goh@ingwang.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-grace',
      name: 'Datin Grace Lee',
      title: 'Managing Partner',
      position: 'Managing Partner',
      engagement_roles: ['FINAL_REVIEWER'],
      system_roles: ['LEVEL_2_APPROVER'],
      departments: ['AUDIT', 'ACCOUNTS', 'FINANCE'],
      executor_tier: 'L3',
      email: 'grace.lee@tjwgroup.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
    {
      id: 'staff-hafiz',
      name: 'Hafiz Rahman',
      title: 'System Administrator',
      position: 'System Administrator',
      engagement_roles: [],
      system_roles: ['SYSTEM_ADMIN'],
      departments: ['AUDIT', 'ACCOUNTS', 'FINANCE'],
      executor_tier: 'L3',
      email: 'hafiz.rahman@tjwgroup.my',
      is_active: true,
      is_locked: false,
      failed_login_attempts: 0,
      account_status: 'ACTIVE',
    },
  ];

  return rawSeeds.map((seed) => {
    const roles = deriveLegacyRoles(seed.engagement_roles, seed.system_roles);
    return {
      ...seed,
      roles,
      role: roles[0] || null,
    };
  });
}

export function getStoredDepartmentRoster(): StaffMember[] {
  try {
    const saved = localStorage.getItem(STORAGE_ROSTER_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((s) => normalizeStaffMember(s));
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
    const normalized = roster.map((s) => normalizeStaffMember(s));
    localStorage.setItem(STORAGE_ROSTER_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
}

export function getStaffById(id: string | null, roster?: StaffMember[]): StaffMember | undefined {
  if (!id) return undefined;
  const r = roster ?? getStoredDepartmentRoster();
  return r.find((s) => s.id === id);
}

export function getDefaultManager(
  roster?: StaffMember[],
  department?: Department
): StaffMember | undefined {
  const r = roster ?? getStoredDepartmentRoster();
  const inDept = (s: StaffMember) =>
    !department || s.departments.includes(department);
  return (
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        inDept(s) &&
        s.engagement_roles.includes('SECOND_REVIEWER') &&
        !s.engagement_roles.includes('EXECUTOR')
    ) ??
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        inDept(s) &&
        (s.engagement_roles.includes('SECOND_REVIEWER') ||
          s.system_roles.includes('LEVEL_1_APPROVER'))
    ) ??
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        (s.engagement_roles.includes('SECOND_REVIEWER') ||
          s.system_roles.includes('LEVEL_1_APPROVER'))
    )
  );
}

export function getDefaultFirstReviewer(
  roster?: StaffMember[],
  department?: Department
): StaffMember | undefined {
  const r = roster ?? getStoredDepartmentRoster();
  const inDept = (s: StaffMember) =>
    !department || s.departments.includes(department);
  return (
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        inDept(s) &&
        s.engagement_roles.includes('FIRST_REVIEWER')
    ) ??
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        s.engagement_roles.includes('FIRST_REVIEWER')
    )
  );
}

export function getDefaultPartner(
  roster?: StaffMember[],
  department?: Department
): StaffMember | undefined {
  const r = roster ?? getStoredDepartmentRoster();
  const inDept = (s: StaffMember) =>
    !department || s.departments.includes(department);
  return (
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        inDept(s) &&
        s.engagement_roles.includes('FINAL_REVIEWER')
    ) ??
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        inDept(s) &&
        s.system_roles.includes('LEVEL_2_APPROVER')
    ) ??
    r.find(
      (s) =>
        s.is_active &&
        !s.is_locked &&
        (s.engagement_roles.includes('FINAL_REVIEWER') ||
          s.system_roles.includes('LEVEL_2_APPROVER'))
    )
  );
}

export const INDUSTRY_OPTIONS = [
  'Manufacturing & Engineering',
  'Wholesale & Retail Trade',
  'Information Technology & Software',
  'Logistics, Freight & Warehousing',
  'Professional & Corporate Services',
  'Manufacturing & trading',
  'Insurance',
  'Banks & financial institutions',
  'Travel agencies/brokers',
  'Commission-based organisations',
  'Construction companies',
  'Other entities',
  'Wholesale & General Trading',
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
