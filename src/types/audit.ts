export type Department = 'AUDIT' | 'ACCOUNTS' | 'FINANCE';

export type EngagementRole =
  | 'EXECUTOR'
  | 'FIRST_REVIEWER'
  | 'SECOND_REVIEWER'
  | 'FINAL_REVIEWER';

export type AdminSystemRole =
  | 'LEVEL_1_APPROVER'
  | 'LEVEL_2_APPROVER'
  | 'SYSTEM_ADMIN';

// Legacy combined role union retained for server API and audit log compatibility
export type SystemRole =
  | 'EXECUTOR'
  | 'REVIEWER'
  | 'MANAGER'
  | 'PARTNER'
  | 'SYSTEM_ADMIN';

export type ExecutorTier = 'L1' | 'L2' | 'L3';

export type ActingCapacity =
  | 'EXECUTOR_L1'
  | 'EXECUTOR_L2'
  | 'EXECUTOR_L3'
  | 'REVIEWER'
  | 'PARTNER';

export type UserRole = SystemRole;

export type OptionalFeeStatus = 'CONFIRMED' | 'RANGE' | 'N_A' | 'TO_BE_DECIDED';

export type PartnerFeeSourceTag =
  | 'PY_SUGGESTED'
  | 'QUOTE_SUGGESTED'
  | 'TU_SUGGESTED'
  | 'MANUAL_FIXED'
  | 'MANUAL_RANGE'
  | 'DEFERRED';

export type TargetFeeCategory =
  | 'AUDIT_FEE'
  | 'ACCOUNTANCY_FEE'
  | 'COMPILATION_FEE'
  | 'MBRS_CONVERSION_FEE'
  | 'TAX_FEE'
  | 'MITRS_SUBMISSION_FEE'
  | 'OTHER_FEE';

export interface PartnerFeeCategoryDecision {
  mode: 'FIXED' | 'RANGE' | 'TO_BE_DECIDED';
  fixedAmount: number | null;
  rangeMin: number | null;
  rangeMax: number | null;
}

export interface PartnerFeeDecisionPayload {
  cyAuditFee: number | null;
  cyAuditStatus?: OptionalFeeStatus;
  cyAuditRangeMin?: number | null;
  cyAuditRangeMax?: number | null;
  cyAuditSource?: PartnerFeeSourceTag;
  cyAccountancyFee: number | null;
  cyAccountancyStatus?: OptionalFeeStatus;
  cyAccountancyRangeMin?: number | null;
  cyAccountancyRangeMax?: number | null;
  cyAccountancySource?: PartnerFeeSourceTag;
  cyCompilationFee: number | null;
  cyCompilationStatus?: OptionalFeeStatus;
  cyCompilationRangeMin?: number | null;
  cyCompilationRangeMax?: number | null;
  cyCompilationSource?: PartnerFeeSourceTag;
  mbrsFee: number | null;
  mbrsStatus: OptionalFeeStatus;
  mbrsRangeMin?: number | null;
  mbrsRangeMax?: number | null;
  mbrsSource?: PartnerFeeSourceTag;
  taxFee: number | null;
  taxStatus: OptionalFeeStatus;
  taxRangeMin?: number | null;
  taxRangeMax?: number | null;
  taxSource?: PartnerFeeSourceTag;
  mitrsFee: number | null;
  mitrsStatus: OptionalFeeStatus;
  mitrsRangeMin?: number | null;
  mitrsRangeMax?: number | null;
  mitrsSource?: PartnerFeeSourceTag;
  otherFee?: number | null;
  otherStatus?: OptionalFeeStatus;
  otherRangeMin?: number | null;
  otherRangeMax?: number | null;
  otherSource?: PartnerFeeSourceTag;
  varianceReason: string;
  revisionReason?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  title: string;
  position?: string;
  engagement_roles: EngagementRole[];
  system_roles: AdminSystemRole[];
  roles: SystemRole[];
  role: SystemRole | null; // primary role for compatibility
  departments: Department[];
  executor_tier: ExecutorTier;
  supervisorId?: string | null;
  email: string;
  contact_extension?: string;
  default_landing_view?: 'engagements' | 'time_ledger';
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
  | 'PY_AUDIT_INVOICE'
  | 'PY_COMPILATION_INVOICE'
  | 'PY_MBRS_INVOICE'
  | 'PY_TAX_INVOICE'
  | 'PY_MITRS_INVOICE'
  | 'CY_QUOTATION'
  | 'TU_AUDIT_CONFIRMATION'
  | 'TU_COMPILATION_CONFIRMATION'
  | 'TU_MBRS_CONFIRMATION'
  | 'TU_TAX_CONFIRMATION'
  | 'TU_MITRS_CONFIRMATION'
  | 'TU_COMBINED_CONFIRMATION'
  | 'OTHER';

export type DocumentSlotKey =
  | 'financial_statements'
  | 'invoice_audit'
  | 'invoice_compilation'
  | 'invoice_mbrs'
  | 'invoice_tax'
  | 'invoice_mitrs'
  | 'invoice_combined'
  | 'quotation'
  | 'tu_confirmation_audit'
  | 'tu_confirmation_compilation'
  | 'tu_confirmation_mbrs'
  | 'tu_confirmation_tax'
  | 'tu_confirmation_mitrs'
  | 'tu_confirmation_combined';

export interface EngagementDocument {
  id: string;
  file_name: string;
  category: DocumentCategory;
  slot_category?: DocumentSlotKey;
  storage_key?: string;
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
  team_role: 'JOB_PIC' | 'FIRST_REVIEWER' | 'SECOND_REVIEWER' | 'PARTNER';
  position_title?: string;
  status: 'PENDING' | 'CONFIRMED';
  confirmed_at?: string;
  declaration_date?: string;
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

export interface ApproverAmendmentEntry {
  id: string;
  timestamp: string;
  actor_id: string;
  actor_name: string;
  actor_role_label: 'Level 1 Manager' | 'Level 2 Partner' | 'System Admin';
  stage: 'PENDING_LEVEL_1' | 'PENDING_LEVEL_2' | 'POST_APPROVAL_REVISION';
  field_label: string;
  old_value: string;
  new_value: string;
  summary: string;
  revision_reason?: string;
}

export interface AuditEngagement {
  engagement_id: string;
  department: Department;
  status: EngagementStatus;
  created_at: string;
  updated_at: string;
  lastActivityAt?: string;
  lastActivityLabel?: string;
  created_by_id: string;
  client_info: {
    file_number?: string;
    audit_start_year?: string;
    client_name: string;
    registration_no: string;
    company_address?: string;
    company_address_line1?: string;
    company_address_line2?: string;
    company_address_line3?: string;
    company_address_line4?: string;
    fye_date: string;
    industry: string;
    target_fee_category?: TargetFeeCategory;
    target_fee_categories?: TargetFeeCategory[];
    other_fee_description?: string;
  };
  team_assignment: {
    pic_ids: string[];
    first_reviewer_ids: string[];
    second_reviewer_ids: string[];
    final_reviewer_ids?: string[];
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
    accountancy_na?: boolean;
    py_accountancy_fee?: number;
    compilation_na?: boolean;
    py_compilation_fee?: number;
    mbrs_na?: boolean;
    py_mbrs_fee?: number;
    mitrs_na?: boolean;
    py_mitrs_fee?: number;
    other_na?: boolean;
    py_other_fee?: number;
  };
  quotation: {
    quotation_issued: boolean;
    quotation_type: QuotationType;
    quotation_ref?: string;
    quotation_date?: string;
    tax_included: boolean;
    fixed_audit_fee: number;
    fixed_tax_fee: number;
    fixed_accountancy_fee?: number;
    fixed_compilation_fee?: number;
    fixed_mbrs_fee?: number;
    fixed_mitrs_fee?: number;
    fixed_other_fee?: number;
    audit_is_range?: boolean;
    accountancy_is_range?: boolean;
    compilation_is_range?: boolean;
    mbrs_is_range?: boolean;
    tax_is_range?: boolean;
    mitrs_is_range?: boolean;
    other_is_range?: boolean;
    range_audit_min: number;
    range_audit_max: number;
    range_tax_min: number;
    range_tax_max: number;
    range_accountancy_min?: number;
    range_accountancy_max?: number;
    range_compilation_min?: number;
    range_compilation_max?: number;
    range_mbrs_min?: number;
    range_mbrs_max?: number;
    range_mitrs_min?: number;
    range_mitrs_max?: number;
    range_other_min?: number;
    range_other_max?: number;
  };
  tu_confirmed_fees?: {
    accounts_done_by_tu?: boolean;
    audit_fee_na?: boolean;
    audit_fee: number;
    accountancy_fee_na?: boolean;
    accountancy_fee?: number;
    compilation_fee_na?: boolean;
    compilation_fee: number;
    mbrs_fee?: number;
    tax_fee_na?: boolean;
    tax_fee: number;
    mitrs_fee?: number;
    other_fee?: number;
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
    declaration_date?: string;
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
    decided_cy_audit_status?: OptionalFeeStatus;
    decided_cy_audit_range_min?: number | null;
    decided_cy_audit_range_max?: number | null;
    decided_cy_audit_source?: PartnerFeeSourceTag;
    decided_cy_accountancy_fee?: number | null;
    decided_cy_accountancy_status?: OptionalFeeStatus;
    decided_cy_accountancy_range_min?: number | null;
    decided_cy_accountancy_range_max?: number | null;
    decided_cy_accountancy_source?: PartnerFeeSourceTag;
    decided_cy_compilation_fee?: number | null;
    decided_cy_compilation_status?: OptionalFeeStatus;
    decided_cy_compilation_range_min?: number | null;
    decided_cy_compilation_range_max?: number | null;
    decided_cy_compilation_source?: PartnerFeeSourceTag;
    decided_mbrs_fee: number | null;
    decided_mbrs_status?: OptionalFeeStatus;
    decided_mbrs_range_min?: number | null;
    decided_mbrs_range_max?: number | null;
    decided_mbrs_source?: PartnerFeeSourceTag;
    decided_tax_fee: number | null;
    decided_tax_status?: OptionalFeeStatus;
    decided_tax_range_min?: number | null;
    decided_tax_range_max?: number | null;
    decided_tax_source?: PartnerFeeSourceTag;
    decided_mitrs_fee?: number | null;
    decided_mitrs_status?: OptionalFeeStatus;
    decided_mitrs_range_min?: number | null;
    decided_mitrs_range_max?: number | null;
    decided_mitrs_source?: PartnerFeeSourceTag;
    decided_other_fee?: number | null;
    decided_other_status?: OptionalFeeStatus;
    decided_other_range_min?: number | null;
    decided_other_range_max?: number | null;
    decided_other_source?: PartnerFeeSourceTag;
    fee_variance_reason: string;
    partner_revised_at?: string;
    partner_revised_by_id?: string;
    partner_revised_by_name?: string;
    partner_revision_reason?: string;
    last_return_note: string;
    last_returned_by: string;
    audit_admin_work_completed: boolean;
    audit_admin_completed_at: string;
    audit_admin_completed_by: string;
  };
  documents: EngagementDocument[];
  amendment_history?: ApproverAmendmentEntry[];
}

export interface Rpg7TierBreakdown {
  band: string;
  amountInBand: number;
  rateLabel: string;
  fee: number;
}

export interface Rpg7ScaleResult {
  basis: 'Gross Revenue' | 'Total Expenses' | 'Total Assets (Excl. Intangibles)';
  inputAmount: number;
  recommendedFee: number;
  isNegotiableFloor: boolean;
  isMinFloorApplied?: boolean;
  floorThreshold: number;
  breakdown: Rpg7TierBreakdown[];
}

export interface Rpg7Summary {
  revenue: Rpg7ScaleResult;
  expenses: Rpg7ScaleResult;
  assets: Rpg7ScaleResult;
  topTwoBases: [Rpg7ScaleResult, Rpg7ScaleResult];
  topTwoShortLabels: [string, string];
  recommendedMinFee: number;
  recommendedMinFeeExact: number;
  isMinFloorApplied?: boolean;
  activeBasisLabel: string;
  highestBenchmark: {
    basis: string;
    inputAmount: number;
    recommendedFee: number;
    isNegotiableFloor: boolean;
    floorThreshold: number;
    breakdown: Rpg7TierBreakdown[];
  };
  shortfallVsPy: number;
  recoveryPercent: number;
}

export type AuditActionType =
  | 'ENGAGEMENT_CREATED'
  | 'ENGAGEMENT_DRAFT_SAVED'
  | 'DRAFT_ENGAGEMENT_DELETED'
  | 'PARTNER_SUBMISSION_DELETED'
  | 'SUBMISSION_RESTORED_FROM_BACKUP'
  | 'DELETED_BACKUP_PERMANENTLY_PURGED'
  | 'TIME_ENTRY_LOGGED'
  | 'SUBMITTED_TO_LEVEL_1'
  | 'SUBMITTED_TO_LEVEL_2'
  | 'INDEPENDENCE_ESIGNED'
  | 'LEVEL_1_APPROVED'
  | 'LEVEL_1_RETURNED'
  | 'LEVEL_2_APPROVED'
  | 'LEVEL_2_FEE_REVISED'
  | 'LEVEL_2_RETURNED'
  | 'APPROVER_AMENDMENTS_SAVED'
  | 'FIRST_EXTENSION'
  | 'SECOND_EXTENSION'
  | 'FEE_LETTER_DOWNLOADED'
  | 'ENGAGEMENT_WORK_COMPLETED'
  | 'AUDIT_ADMIN_DOCX_DOWNLOADED'
  | 'AUDIT_ADMIN_WORK_COMPLETED'
  | 'USER_UNLOCKED'
  | 'USER_ROLE_RATE_UPDATED'
  | 'USER_REGISTERED'
  | 'USER_PASSWORD_RESET'
  | 'USER_LOCKED_OUT'
  | 'PARTNER_PASSWORD_CONFIGURED'
  | 'PARTNER_AUTH_FAILED'
  | 'DANGER_ZONE_HOURS_RESET'
  | 'DANGER_ZONE_ENGAGEMENT_DELETED';

export interface DeletedSubmissionBackup {
  backup_id: string;
  engagement_id: string;
  job_ref: string;
  client_name: string;
  department: Department;
  previous_status: EngagementStatus;
  deleted_by_id: string;
  deleted_by_name: string;
  deleted_by_role: string;
  deletion_reason: string;
  deleted_at: string;
  proposed_fee: number | null;
  total_actual_hours: number;
  total_actual_cost_rm: number;
  engagement_snapshot: AuditEngagement;
  time_entries_snapshot: TimeCostEntry[];
  notifications_snapshot?: EngagementNotification[];
}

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
