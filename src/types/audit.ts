export type Department = 'AUDIT' | 'ACCOUNTS' | 'FINANCE';

export type SystemRole =
  | 'EXECUTOR'
  | 'REVIEWER'
  | 'MANAGER'
  | 'PARTNER'
  | 'AUDIT_ADMIN'
  | 'SYSTEM_ADMIN';

export type ExecutorTier = 'L1' | 'L2' | 'L3';

export type ActingCapacity =
  | 'EXECUTOR_L1'
  | 'EXECUTOR_L2'
  | 'EXECUTOR_L3'
  | 'REVIEWER'
  | 'PARTNER';

export type UserRole = SystemRole;

export interface StaffMember {
  id: string;
  name: string;
  title: string;
  roles: SystemRole[];
  role: SystemRole | null; // primary role for compatibility
  departments: Department[];
  executor_tier: ExecutorTier;
  supervisorId?: string | null;
  email: string;
  password_hash?: string;
  password_salt?: string;
  must_change_password?: boolean;
  is_active: boolean;
  is_locked: boolean;
  failed_login_attempts: number;
  account_status?: 'PENDING_APPROVAL' | 'ACTIVE' | 'INACTIVE' | 'LOCKED';
}

export type EngagementStatus =
  | 'DRAFT'
  | 'PENDING_LEVEL_1'
  | 'RETURNED_BY_LEVEL_1'
  | 'PENDING_LEVEL_2'
  | 'RETURNED_BY_LEVEL_2'
  | 'APPROVED_COMPLETED';

export type QuotationType = 'NONE' | 'FIXED' | 'GENERAL_RANGE';

export type SectionCategory =
  | 'Planning & Review'
  | 'Assets'
  | 'Liabilities'
  | 'Equity'
  | 'Income Statement'
  | 'Accounts & Finance';

export interface AuditSection {
  section_code: string;
  category: SectionCategory;
  section_name: string;
  planned_hours: number;
  assigned_role: ActingCapacity;
}

export type DocumentCategory =
  | 'CY_DRAFT_FS'
  | 'PY_AUDITED_FS'
  | 'PY_INVOICE_FEE_NOTE'
  | 'CY_QUOTATION'
  | 'OTHER';

export interface EngagementDocument {
  id: string;
  file_name: string;
  category: DocumentCategory;
  mime_type: string;
  file_size_bytes: number;
  data_url: string;
  uploaded_by_id: string;
  uploaded_by_name: string;
  uploaded_at: string;
}

export interface IndependenceSignOff {
  user_id: string;
  user_name: string;
  user_email: string;
  team_role: 'JOB_PIC' | 'FIRST_REVIEWER' | 'SECOND_REVIEWER';
  status: 'PENDING' | 'CONFIRMED';
  confirmed_at?: string;
  signature_hash?: string;
}

export interface MilestoneStep {
  key:
    | 'FIRST_REVIEW'
    | 'CLEAR_FIRST_REVIEW'
    | 'SECOND_REVIEW'
    | 'CLEAR_SECOND_REVIEW'
    | 'SEND_OUT_DRAFT';
  label: string;
  expected_date: string;
  first_extension_date: string;
  first_extension_reason: string;
  first_extension_approved_by?: string;
  second_extension_date: string;
  second_extension_reason: string;
  second_extension_approved_by?: string;
  actual_date: string;
}

export interface AiVerificationResult {
  status: 'NOT_CHECKED' | 'DOCUMENT_VERIFIED' | 'VALUE_MISMATCH_WARNING';
  checked_at?: string;
  summary_note?: string;
  extracted_snapshot?: {
    cy_revenue: number;
    py_revenue: number;
    cy_assets: number;
    py_assets: number;
    cy_expenses: number;
    py_expenses: number;
    quoted_audit_fee?: number;
  };
  mismatches: {
    field: string;
    submitted_value: number;
    extracted_value: number;
  }[];
}

export interface TimeCostAttachment {
  id: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  data_url: string;
}

export interface TimeCostEntry {
  id: string;
  engagement_id: string;
  department: Department;
  user_id: string;
  user_name: string;
  acting_capacity: ActingCapacity;
  hourly_rate: number;
  section_code: string;
  section_name: string;
  work_date: string;
  hours: number;
  cost_rm: number;
  notes: string;
  attachments: TimeCostAttachment[];
  created_at: string;
}

export interface EngagementNotification {
  id: string;
  engagement_id: string;
  client_name: string;
  department?: Department;
  timestamp: string;
  trigger_event:
    | 'SUBMITTED_TO_LEVEL_1'
    | 'SUBMITTED_TO_LEVEL_2'
    | 'INDEPENDENCE_REQUEST'
    | 'RETURNED_BY_LEVEL_1'
    | 'APPROVED_BY_LEVEL_1'
    | 'RETURNED_BY_LEVEL_2'
    | 'APPROVED_BY_LEVEL_2'
    | 'AUDIT_ADMIN_HANDOVER'
    | 'EXTENSION_UPDATED'
    | 'SECURITY_2FA_CODE';
  recipient_ids: string[];
  recipient_emails?: string[];
  recipient_labels: string[];
  title: string;
  message: string;
  details: { label: string; value: string }[];
  confirmation_link?: {
    engagement_id: string;
    recipient_user_id: string;
    recipient_name: string;
    label: string;
  };
  read_by: string[];
}

export interface AuditEngagement {
  engagement_id: string;
  department: Department;
  status: EngagementStatus;
  created_at: string;
  updated_at: string;
  created_by_id: string;
  client_info: {
    client_name: string;
    registration_no: string;
    fye_date: string;
    industry: string;
  };
  team_assignment: {
    pic_ids: string[];
    first_reviewer_ids: string[];
    second_reviewer_ids: string[];
    manager_id?: string;
    manager_name?: string;
    partner_id?: string;
    partner_name?: string;
    lead_pic_id: string;
    lead_pic_name: string;
    lead_pic_email: string;
  };
  financials: {
    cy_revenue: number;
    py_revenue: number;
    cy_assets: number;
    py_assets: number;
    cy_expenses: number;
    py_expenses: number;
  };
  prior_fees: {
    newly_incorporated: boolean;
    py_audit_fee: number;
    tax_handled_by_firm: boolean;
    tax_agent_external: boolean;
    py_tax_fee: number;
  };
  quotation: {
    quotation_issued: boolean;
    quotation_type: QuotationType;
    quotation_ref: string;
    quotation_date: string;
    tax_included: boolean;
    fixed_audit_fee: number;
    fixed_tax_fee: number;
    range_audit_min: number;
    range_audit_max: number;
    range_tax_min: number;
    range_tax_max: number;
  };
  schedule: {
    commencement_date: string;
    target_completion_date: string;
    milestones: {
      first_review_date: string;
      clear_first_review_date: string;
      second_review_date: string;
      clear_second_review_date: string;
      send_out_draft_date: string;
    };
    milestone_items: MilestoneStep[];
  };
  time_budget: {
    executor_tier: ExecutorTier;
    charge_out_rate: number;
    active_engagement_fee: number;
    total_allowable_hours: number; // C = (Active Fee * 70%) / Executor Rate
    clear_review_reserve_hours: number; // 10% of C
    allowed_hours_cap: number; // 90% of C (Plannable Section Cap)
    total_planned_hours: number;
    sections: AuditSection[];
  };
  independence: {
    generated_at: string;
    declarations: IndependenceSignOff[];
  };
  ai_verification: AiVerificationResult;
  approvals: {
    submitted_by_id: string;
    submitted_by_name: string;
    submitted_by_tier_label: string;
    submitted_by_rate: number;
    submitted_at: string;
    return_origin: 'LEVEL_1' | 'LEVEL_2' | null;
    manager_approved: boolean;
    manager_approver_id: string;
    manager_approver_name: string;
    manager_approved_at: string;
    manager_notes: string;
    partner_approved: boolean;
    partner_approver_id: string;
    partner_approver_name: string;
    partner_approved_at: string;
    decided_cy_audit_fee: number | null;
    decided_mbrs_fee: number | null;
    decided_ny_audit_fee: number | null;
    fee_variance_reason: string;
    last_return_note: string;
    last_returned_by: string;
    audit_admin_work_completed: boolean;
    audit_admin_completed_at: string;
    audit_admin_completed_by: string;
  };
  documents: EngagementDocument[];
}

export interface Rpg7TierBreakdown {
  band: string;
  amountInBand: number;
  rateLabel: string;
  fee: number;
}

export interface Rpg7ScaleResult {
  basis: 'Gross Revenue' | 'Total Operating Expenses' | 'Total Assets (Excl. Intangibles)';
  inputAmount: number;
  recommendedFee: number;
  isNegotiableFloor: boolean;
  floorThreshold: number;
  breakdown: Rpg7TierBreakdown[];
}

export interface Rpg7Summary {
  revenue: Rpg7ScaleResult;
  expenses: Rpg7ScaleResult;
  assets: Rpg7ScaleResult;
  highestBenchmark: Rpg7ScaleResult;
  shortfallVsPy: number;
  recoveryPercent: number;
}

export type AuditActionType =
  | 'ENGAGEMENT_CREATED'
  | 'TIME_ENTRY_LOGGED'
  | 'SUBMITTED_TO_LEVEL_1'
  | 'SUBMITTED_TO_LEVEL_2'
  | 'INDEPENDENCE_ESIGNED'
  | 'LEVEL_1_APPROVED'
  | 'LEVEL_1_RETURNED'
  | 'LEVEL_2_APPROVED'
  | 'LEVEL_2_RETURNED'
  | 'FIRST_EXTENSION'
  | 'SECOND_EXTENSION'
  | 'AUDIT_ADMIN_DOCX_DOWNLOADED'
  | 'AUDIT_ADMIN_WORK_COMPLETED'
  | 'USER_UNLOCKED'
  | 'USER_ROLE_RATE_UPDATED'
  | 'USER_REGISTERED'
  | 'USER_PASSWORD_RESET'
  | 'USER_LOCKED_OUT'
  | 'DANGER_ZONE_HOURS_RESET'
  | 'DANGER_ZONE_ENGAGEMENT_DELETED';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  engagement_id: string;
  client_name: string;
  action: AuditActionType;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  details: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  entityType: 'ENGAGEMENT' | 'ROSTER' | 'SYSTEM';
  entityId: string;
  summary: string;
  hash: string;
  prevHash: string;
  metadata?: Record<string, unknown>;
}
