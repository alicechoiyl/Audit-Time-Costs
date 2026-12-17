import React, { useEffect, useMemo, useState } from 'react';
import { FileEdit, Lock, Plus, Search } from 'lucide-react';
import type {
  AuditEngagement,
  Department,
  EngagementStatus,
  StaffMember,
} from '../types/audit';
import {
  calculateRpg7Summary,
  formatDateDisplay,
  formatDateTimeDisplay,
  formatRM,
  getConfirmedFeeBreakdown,
  getDepartmentFirmEntity,
  getDepartmentLabel,
  getEngagementActivityEpoch,
  getEngagementJobReference,
  getStatusLabel,
  resolveEngagementLastActivity,
} from '../utils/rpg7';
import {
  canUserCreateEngagement,
  evaluateEngagementAccess,
  getAllowedDepartmentsForCreation,
} from '../utils/permissions';

interface EngagementListProps {
  currentUser: StaffMember;
  engagements: AuditEngagement[];
  onSelectEngagement: (id: string) => void;
  onCreateNew: (department: Department) => void;
}

const STATUS_FILTERS: { key: 'ALL' | EngagementStatus; label: string }[] = [
  { key: 'ALL', label: 'All Statuses' },
  { key: 'DRAFT', label: 'Draft' },
  { key: 'PENDING_LEVEL_1', label: 'Pending Level 1' },
  { key: 'RETURNED_BY_LEVEL_1', label: 'Returned L1' },
  { key: 'PENDING_LEVEL_2', label: 'Pending Level 2' },
  { key: 'RETURNED_BY_LEVEL_2', label: 'Returned L2' },
  { key: 'APPROVED_COMPLETED', label: 'Approved Completed' },
];

export const EngagementList: React.FC<EngagementListProps> = ({
  currentUser,
  engagements,
  onSelectEngagement,
  onCreateNew,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<'ALL' | Department>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EngagementStatus>('ALL');
  const creatableDepartments: Department[] = useMemo(
    () => getAllowedDepartmentsForCreation(currentUser),
    [currentUser]
  );

  const [newDept, setNewDept] = useState<Department | ''>(creatableDepartments[0] || '');

  useEffect(() => {
    if (creatableDepartments.length === 0) {
      if (newDept !== '') setNewDept('');
      return;
    }
    if (!newDept || !creatableDepartments.includes(newDept)) {
      setNewDept(creatableDepartments[0]);
    }
  }, [creatableDepartments, newDept]);

  const canCreate = canUserCreateEngagement(currentUser);
  const hasAssignableDepartment = creatableDepartments.length > 0 && Boolean(newDept);

  const visible = useMemo(() => {
    return engagements
      .filter((eng) => {
        if (!evaluateEngagementAccess(currentUser, eng).canView) return false;
        if (deptFilter !== 'ALL' && eng.department !== deptFilter) return false;
        if (statusFilter !== 'ALL' && eng.status !== statusFilter) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const matchName = eng.client_info.client_name.toLowerCase().includes(q);
          const matchRef = getEngagementJobReference(eng).toLowerCase().includes(q);
          const matchId = eng.engagement_id.toLowerCase().includes(q);
          if (!matchName && !matchRef && !matchId) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = getEngagementActivityEpoch(b) - getEngagementActivityEpoch(a);
        if (diff !== 0) return diff;
        return Date.parse(b.created_at || '') - Date.parse(a.created_at || '');
      });
  }, [engagements, currentUser, deptFilter, statusFilter, search]);

  const allAccessible = useMemo(
    () => engagements.filter((e) => evaluateEngagementAccess(currentUser, e).canView),
    [engagements, currentUser]
  );

  const pendingReviewCount = allAccessible.filter(
    (e) => e.status === 'PENDING_LEVEL_1' || e.status === 'PENDING_LEVEL_2'
  ).length;
  const approvedCount = allAccessible.filter((e) => e.status === 'APPROVED_COMPLETED').length;
  const draftOrReturnedCount = allAccessible.filter(
    (e) =>
      e.status === 'DRAFT' ||
      e.status === 'RETURNED_BY_LEVEL_1' ||
      e.status === 'RETURNED_BY_LEVEL_2'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#303841]">
            Client Engagements &amp; Budgets
          </h1>
          <p className="mt-1 text-xs text-[#303841]/70">
            Ing Wang &amp; Co. (Firm No. AF-1499) for Audit · TJW Group for Accounts &amp; Finance · Row-level privacy enforced.
          </p>
        </div>

        {canCreate && (
          <div className="flex items-center gap-2">
            {creatableDepartments.length > 1 ? (
              <select
                value={newDept}
                onChange={(e) => setNewDept(e.target.value as Department)}
                className="rounded-md border border-[#303841]/25 bg-white px-2.5 py-2 text-xs font-semibold text-[#303841]"
              >
                {creatableDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {getDepartmentLabel(dept)} Dept
                  </option>
                ))}
              </select>
            ) : creatableDepartments.length === 1 ? (
              <span
                title={`Assigned to ${getDepartmentLabel(creatableDepartments[0])} Department`}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#303841]/20 bg-[#EFE8DD]/50 px-2.5 py-2 text-xs font-semibold text-[#303841]"
              >
                <Lock className="h-3 w-3 text-[#303841]/60" />
                Department: {getDepartmentLabel(creatableDepartments[0])}
              </span>
            ) : null}
            <button
              type="button"
              disabled={!hasAssignableDepartment}
              title={
                !hasAssignableDepartment
                  ? 'No department assigned — contact System Admin'
                  : `Create new ${getDepartmentLabel(newDept as Department)} engagement`
              }
              onClick={() => {
                if (!hasAssignableDepartment || !newDept) return;
                onCreateNew(newDept);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                hasAssignableDepartment
                  ? 'bg-[#FF5722] text-white hover:bg-[#e64a19]'
                  : 'cursor-not-allowed bg-[#303841]/20 text-[#303841]/55'
              }`}
            >
              <Plus className="h-4 w-4" />
              New Engagement
            </button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-lg border border-[#303841]/15 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
            Accessible Jobs
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#303841] tabular-nums">
            {allAccessible.length}
          </p>
          <p className="text-[11px] text-[#303841]/60">Assigned or governance scope</p>
        </div>
        <div className="rounded-lg border border-[#303841]/15 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
            Pending Approval
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#FF5722] tabular-nums">
            {pendingReviewCount}
          </p>
          <p className="text-[11px] text-[#303841]/60">Level 1 &amp; Level 2 queue</p>
        </div>
        <div className="rounded-lg border border-[#303841]/15 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
            Approved Completed
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#76ABAE] tabular-nums">
            {approvedCount}
          </p>
          <p className="text-[11px] text-[#303841]/60">Partner-finalized jobs</p>
        </div>
        <div className="rounded-lg border border-[#303841]/15 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
            Draft &amp; Returned
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#303841]/75 tabular-nums">
            {draftOrReturnedCount}
          </p>
          <p className="text-[11px] text-[#303841]/60 flex items-center gap-1">
            <FileEdit className="h-3 w-3" /> In preparation or revision
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#303841]/15 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'AUDIT', 'ACCOUNTS', 'FINANCE'] as const).map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setDeptFilter(dept)}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                deptFilter === dept
                  ? 'bg-[#303841] text-white'
                  : 'bg-[#EFE8DD]/55 text-[#303841] hover:bg-[#EFE8DD]'
              }`}
            >
              {dept === 'ALL' ? 'All Departments' : getDepartmentLabel(dept)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | EngagementStatus)}
            className="rounded-md border border-[#303841]/25 bg-white px-2.5 py-1.5 text-xs font-medium text-[#303841]"
          >
            {STATUS_FILTERS.map((st) => (
              <option key={st.key} value={st.key}>
                {st.label}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#303841]/50" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client or ref..."
              className="rounded-md border border-[#303841]/25 bg-white pl-8 pr-3 py-1.5 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Engagements Table */}
      <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#303841] text-white">
                <th className="px-4 py-3 text-left font-semibold">Client &amp; Department</th>
                <th className="px-4 py-3 text-left font-semibold">FYE</th>
                <th className="px-4 py-3 text-right font-semibold">CY Revenue</th>
                <th className="px-4 py-3 text-right font-semibold">RPG 7 Min</th>
                <th className="px-4 py-3 text-right font-semibold">Planned / Cap (90%)</th>
                <th className="px-4 py-3 text-left font-semibold">Workflow Status</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD]">
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-[#303841]/60">
                    No engagements visible under your current role, department, and filters.
                  </td>
                </tr>
              ) : (
                visible.map((eng) => {
                  const rpg7 = calculateRpg7Summary(
                    eng.financials.cy_revenue,
                    eng.financials.cy_assets,
                    eng.financials.cy_expenses,
                    eng.prior_fees.py_audit_fee
                  );
                  const access = evaluateEngagementAccess(currentUser, eng);

                  const statusBadgeClasses =
                    eng.status === 'APPROVED_COMPLETED'
                      ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                      : eng.status === 'RETURNED_BY_LEVEL_1' ||
                        eng.status === 'RETURNED_BY_LEVEL_2'
                      ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                      : eng.status === 'PENDING_LEVEL_1' ||
                        eng.status === 'PENDING_LEVEL_2'
                      ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                      : 'border-[#CBD5E1] bg-[#F1F5F9] text-[#64748B]';

                  const isOverHours =
                    eng.time_budget.allowed_hours_cap > 0 &&
                    eng.time_budget.total_planned_hours > eng.time_budget.allowed_hours_cap;
                  const lastActivity = resolveEngagementLastActivity(eng);

                  return (
                    <tr
                      key={eng.engagement_id}
                      onClick={() => onSelectEngagement(eng.engagement_id)}
                      className="cursor-pointer even:bg-[#F8F6F2]/70 hover:bg-[#EFE8DD]/55 transition-colors"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#1E293B]">
                            {eng.client_info.client_name || 'Untitled New Engagement'}
                          </span>
                          {eng.status === 'APPROVED_COMPLETED' && (
                            <Lock className="h-3 w-3 text-[#15803D]" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#64748B] font-mono">
                          {getDepartmentFirmEntity(eng.department).displayWithReg} ·{' '}
                          {getEngagementJobReference(eng)} · {getDepartmentLabel(eng.department)} · Lead:{' '}
                          {eng.team_assignment.lead_pic_name}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[#1E293B] tabular-nums whitespace-nowrap">
                        {formatDateDisplay(eng.client_info.fye_date)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[#1E293B] tabular-nums whitespace-nowrap">
                        {formatRM(eng.financials.cy_revenue)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-[#1E293B] tabular-nums whitespace-nowrap">
                        {formatRM(rpg7.highestBenchmark.recommendedFee)}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          isOverHours ? 'font-bold text-[#B91C1C]' : 'text-[#1E293B]'
                        }`}
                      >
                        {eng.time_budget.total_planned_hours.toFixed(1)} /{' '}
                        {eng.time_budget.allowed_hours_cap.toFixed(1)} hrs
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses}`}
                        >
                          {getStatusLabel(eng.status)}
                        </span>
                        {eng.status === 'APPROVED_COMPLETED' && (
                          <div className="mt-1">
                            <span className="inline-flex items-center rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 font-mono text-[10px] font-bold text-[#15803D] tabular-nums whitespace-nowrap">
                              Confirmed Fee:{' '}
                              {getConfirmedFeeBreakdown(eng).totalConfirmedDisplay}
                            </span>
                          </div>
                        )}
                        <p className="mt-0.5 text-[11px] text-[#64748B]">{access.accessModeLabel}</p>
                        {lastActivity.timestamp && (
                          <p className="mt-0.5 text-[10px] text-[#64748B]/90 tabular-nums">
                            Updated: {formatDateTimeDisplay(lastActivity.timestamp)} ·{' '}
                            <span className="font-medium text-[#303841]/80">
                              {lastActivity.label}
                            </span>
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEngagement(eng.engagement_id);
                          }}
                          className="rounded border border-[#E2DDD5] bg-white px-3 py-1.5 text-xs font-semibold text-[#303841] hover:border-[#303841] hover:bg-[#303841] hover:text-white transition-colors whitespace-nowrap"
                        >
                          Open Sheet
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
