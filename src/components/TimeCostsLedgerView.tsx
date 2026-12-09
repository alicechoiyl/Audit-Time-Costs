import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Paperclip, Plus, Trash2 } from 'lucide-react';
import type {
  ActingCapacity,
  AuditEngagement,
  Department,
  StaffMember,
  TimeCostAttachment,
  TimeCostEntry,
} from '../types/audit';
import {
  ACTING_CAPACITY_RATES,
  formatDateDisplay,
  formatRM,
  getCapacityShortLabel,
  getChargeRateForCapacity,
  getDepartmentLabel,
  getEngagementJobReference,
} from '../utils/rpg7';
import {
  evaluateEngagementAccess,
  getAssignedEngagementSlotLabels,
  getRecommendedActingCapacityForEngagement,
} from '../utils/permissions';

interface TimeCostsLedgerViewProps {
  currentUser: StaffMember;
  engagements: AuditEngagement[];
  timeEntries: TimeCostEntry[];
  onAddTimeEntry: (entry: TimeCostEntry) => void;
  onOpenEngagement: (engagementId: string) => void;
}

export const TimeCostsLedgerView: React.FC<TimeCostsLedgerViewProps> = ({
  currentUser,
  engagements,
  timeEntries,
  onAddTimeEntry,
  onOpenEngagement,
}) => {
  const loggableEngagements = useMemo(
    () => engagements.filter((eng) => evaluateEngagementAccess(currentUser, eng).canLogTimeCost),
    [engagements, currentUser]
  );

  const visibleEngagementIds = useMemo(
    () =>
      new Set(
        engagements
          .filter((eng) => evaluateEngagementAccess(currentUser, eng).canView)
          .map((e) => e.engagement_id)
      ),
    [engagements, currentUser]
  );

  const defaultDept: Department = currentUser.departments?.[0] || 'AUDIT';

  const [selectedDept, setSelectedDept] = useState<Department>(defaultDept);
  const filteredForDept = loggableEngagements.filter((e) => e.department === selectedDept);
  const initialEngId =
    filteredForDept[0]?.engagement_id || loggableEngagements[0]?.engagement_id || '';

  const [selectedEngId, setSelectedEngId] = useState<string>(initialEngId);
  const activeEngagement =
    loggableEngagements.find((e) => e.engagement_id === selectedEngId) ||
    filteredForDept[0] ||
    loggableEngagements[0] ||
    null;

  const [actingCapacity, setActingCapacity] = useState<ActingCapacity>(() =>
    getRecommendedActingCapacityForEngagement(currentUser, activeEngagement)
  );
  const [sectionCode, setSectionCode] = useState<string>(
    activeEngagement?.time_budget.sections[0]?.section_code || ''
  );
  const [workDate, setWorkDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [hours, setHours] = useState<number>(2.0);
  const [notes, setNotes] = useState<string>('');
  const [attachments, setAttachments] = useState<TimeCostAttachment[]>([]);
  const [filterEngId, setFilterEngId] = useState<string>('ALL');

  // Auto-sync Acting Capacity & rate with the user's assigned Engagement Team role on the selected engagement
  useEffect(() => {
    setActingCapacity(getRecommendedActingCapacityForEngagement(currentUser, activeEngagement));
  }, [currentUser, activeEngagement?.engagement_id, activeEngagement?.team_assignment]);

  // Reset job filter if switched user can no longer view the previously filtered engagement
  useEffect(() => {
    if (filterEngId !== 'ALL' && !visibleEngagementIds.has(filterEngId)) {
      setFilterEngId('ALL');
    }
  }, [filterEngId, visibleEngagementIds]);

  const assignedSlotLabels = activeEngagement
    ? getAssignedEngagementSlotLabels(currentUser, activeEngagement)
    : [];

  const resolvedSection =
    activeEngagement?.time_budget.sections.find((s) => s.section_code === sectionCode) ||
    activeEngagement?.time_budget.sections[0];

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
      if (file.size > 5 * 1024 * 1024) return;
      const reader = new FileReader();
      reader.onload = () => {
        setAttachments((prev) => [
          ...prev,
          {
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            file_name: file.name,
            mime_type: file.type || 'application/octet-stream',
            file_size_bytes: file.size,
            data_url: String(reader.result || ''),
          },
        ]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleRecordEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEngagement || !resolvedSection || hours <= 0) return;
    const rate = getChargeRateForCapacity(actingCapacity);
    const roundedHours = Math.round(hours * 10) / 10;
    const entry: TimeCostEntry = {
      id: `tc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      engagement_id: activeEngagement.engagement_id,
      department: activeEngagement.department,
      user_id: currentUser.id,
      user_name: currentUser.name,
      acting_capacity: actingCapacity,
      hourly_rate: rate,
      section_code: resolvedSection.section_code,
      section_name: resolvedSection.section_name,
      work_date: workDate,
      hours: roundedHours,
      cost_rm: Math.round(roundedHours * rate),
      notes: notes.trim(),
      attachments,
      created_at: new Date().toISOString(),
    };
    onAddTimeEntry(entry);
    setNotes('');
    setAttachments([]);
    setHours(1.0);
  };

  const visibleEntries = useMemo(() => {
    return timeEntries
      .filter((t) => visibleEngagementIds.has(t.engagement_id))
      .filter((t) => filterEngId === 'ALL' || t.engagement_id === filterEngId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [timeEntries, visibleEngagementIds, filterEngId]);

  const totalHours = Math.round(visibleEntries.reduce((s, e) => s + e.hours, 0) * 10) / 10;
  const totalCost = Math.round(visibleEntries.reduce((s, e) => s + e.cost_rm, 0));

  const tierSummary = useMemo(() => {
    const caps: ActingCapacity[] = [
      'EXECUTOR_L1',
      'EXECUTOR_L2',
      'EXECUTOR_L3',
      'REVIEWER',
      'PARTNER',
    ];
    return caps.map((cap) => {
      const rate = ACTING_CAPACITY_RATES[cap].rate;
      const list = visibleEntries.filter((e) => e.acting_capacity === cap);
      const hrs = Math.round(list.reduce((s, e) => s + e.hours, 0) * 10) / 10;
      const rm = Math.round(list.reduce((s, e) => s + e.cost_rm, 0));
      return {
        cap,
        label: ACTING_CAPACITY_RATES[cap].shortLabel,
        rate,
        hrs,
        rm,
      };
    });
  }, [visibleEntries]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#303841]">
            Time Cost Submissions Ledger
          </h1>
          <p className="mt-1 text-xs text-[#303841]/70">
            Record chargeable hours against assigned engagements with snapshotted staff charge-out rates (RM 50 – RM 100/hr) and supporting attachments.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
          <span className="text-[#303841]/70">
            Visible Logged: <strong className="text-[#303841]">{totalHours.toFixed(1)} hrs</strong> ·{' '}
            <strong className="text-[#303841]">{formatRM(totalCost)}</strong>
          </span>
        </div>
      </div>

      {/* Record Time Entry Card */}
      <div className="rounded-lg border border-[#303841]/15 bg-white">
        <div className="flex items-center justify-between border-b border-[#EFE8DD] bg-[#303841] px-6 py-3.5 text-white rounded-t-lg">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#76ABAE]" />
            <h2 className="text-sm font-semibold">Log Actual Time Cost Entry</h2>
          </div>
          <span className="font-mono text-xs text-[#EFE8DD] tabular-nums">
            Selected Rate: RM {getChargeRateForCapacity(actingCapacity)}/hr
          </span>
        </div>

        {loggableEngagements.length === 0 ? (
          <div className="p-6 text-xs text-[#303841]/70">
            No active unapproved engagements are assigned to your profile for time logging.
          </div>
        ) : (
          <form onSubmit={handleRecordEntry} className="p-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-[#303841]">Department</label>
                <select
                  value={selectedDept}
                  onChange={(e) => {
                    const dept = e.target.value as Department;
                    setSelectedDept(dept);
                    const match = loggableEngagements.find((g) => g.department === dept);
                    if (match) {
                      setSelectedEngId(match.engagement_id);
                      setSectionCode(match.time_budget.sections[0]?.section_code || '');
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs font-medium text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                >
                  <option value="AUDIT">Audit</option>
                  <option value="ACCOUNTS">Accounts</option>
                  <option value="FINANCE">Finance</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#303841]">
                  Client Engagement
                </label>
                <select
                  value={activeEngagement?.engagement_id || ''}
                  onChange={(e) => {
                    const engId = e.target.value;
                    setSelectedEngId(engId);
                    const eng = loggableEngagements.find((g) => g.engagement_id === engId);
                    if (eng) {
                      setSelectedDept(eng.department);
                      setSectionCode(eng.time_budget.sections[0]?.section_code || '');
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs font-medium text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                >
                  {(filteredForDept.length > 0 ? filteredForDept : loggableEngagements).map(
                    (eng) => (
                      <option key={eng.engagement_id} value={eng.engagement_id}>
                        [{getEngagementJobReference(eng)}] {eng.client_info.client_name || eng.engagement_id}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#303841]">
                  Acting Capacity &amp; Rate
                </label>
                <select
                  value={actingCapacity}
                  onChange={(e) => setActingCapacity(e.target.value as ActingCapacity)}
                  className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs font-medium text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                >
                  {(Object.keys(ACTING_CAPACITY_RATES) as ActingCapacity[]).map((cap) => (
                    <option key={cap} value={cap}>
                      {ACTING_CAPACITY_RATES[cap].label}
                    </option>
                  ))}
                </select>
                {assignedSlotLabels.length > 0 && (
                  <p className="mt-1 text-[10px] font-medium text-[#76ABAE]">
                    Synced with Team Slot: {assignedSlotLabels.join(', ')}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#303841]">
                  Work Area / Section
                </label>
                <select
                  value={resolvedSection?.section_code || ''}
                  onChange={(e) => setSectionCode(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#303841]/25 bg-white px-3 py-2 text-xs font-medium text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                >
                  {activeEngagement?.time_budget.sections.map((sec) => (
                    <option key={sec.section_code} value={sec.section_code}>
                      {sec.section_code} · {sec.section_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-[#303841]">Work Date</label>
                <input
                  type="date"
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#303841]">Hours Worked</label>
                <input
                  type="number"
                  min={0.5}
                  max={24}
                  step={0.5}
                  value={hours}
                  onChange={(e) => setHours(Math.max(0.5, Number(e.target.value) || 0.5))}
                  required
                  className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 font-mono text-xs tabular-nums text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#303841]">
                  Work Performed / Audit Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe work performed, vouching sample, or review queries cleared..."
                  className="mt-1 w-full rounded-md border border-[#303841]/25 px-3 py-2 text-xs text-[#303841] focus:border-[#76ABAE] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE8DD] pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#303841]/25 bg-[#EFE8DD]/40 px-3 py-1.5 text-xs font-medium text-[#303841] hover:bg-[#EFE8DD]/70">
                  <Paperclip className="h-3.5 w-3.5 text-[#76ABAE]" />
                  Attach Supporting File
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.xlsx,.xls,.csv,.jpg,.jpeg,.png,.doc,.docx"
                    onChange={handleAttachFile}
                    className="hidden"
                  />
                </label>
                {attachments.map((att) => (
                  <span
                    key={att.id}
                    className="inline-flex items-center gap-1.5 rounded border border-[#EFE8DD] bg-[#EFE8DD]/35 px-2.5 py-1 text-[11px] text-[#303841]"
                  >
                    {att.file_name}
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                      }
                      className="text-[#FF5722] hover:opacity-75"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-4">
                <span className="font-mono text-xs text-[#303841] tabular-nums">
                  Computed Cost:{' '}
                  <strong>
                    {formatRM(Math.round(hours * getChargeRateForCapacity(actingCapacity)))}
                  </strong>
                </span>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#FF5722] px-4 py-2 text-xs font-semibold text-white hover:bg-[#e64a19] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Record Time Cost Entry
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Tier Breakdown Summary Strip */}
      <div className="rounded-lg border border-[#303841]/15 bg-white">
        <div className="border-b border-[#EFE8DD] px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#303841]">
            Recorded Actuals by Personnel Tier
          </h3>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#303841]/60">Filter Job:</span>
            <select
              value={filterEngId}
              onChange={(e) => setFilterEngId(e.target.value)}
              className="rounded border border-[#303841]/25 bg-white px-2.5 py-1 text-xs font-medium text-[#303841]"
            >
              <option value="ALL">All Accessible Engagements</option>
              {engagements
                .filter((g) => visibleEngagementIds.has(g.engagement_id))
                .map((g) => (
                  <option key={g.engagement_id} value={g.engagement_id}>
                    {getEngagementJobReference(g)} · {g.client_info.client_name || 'Untitled'}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 divide-y sm:grid-cols-5 sm:divide-x sm:divide-y-0 divide-[#EFE8DD]">
          {tierSummary.map((tier) => (
            <div key={tier.cap} className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#303841]/60">
                {tier.label} · RM {tier.rate}/h
              </p>
              <p className="mt-1 font-mono text-base font-bold text-[#303841] tabular-nums">
                {tier.hrs.toFixed(1)} hrs
              </p>
              <p className="font-mono text-xs text-[#76ABAE] font-semibold tabular-nums">
                {formatRM(tier.rm)}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="overflow-hidden rounded-lg border border-[#303841]/15 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#303841] text-white">
                <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                <th className="px-4 py-2.5 text-left font-semibold">Engagement</th>
                <th className="px-4 py-2.5 text-left font-semibold">Staff &amp; Capacity</th>
                <th className="px-4 py-2.5 text-left font-semibold">Section / Area</th>
                <th className="px-4 py-2.5 text-right font-semibold">Hours</th>
                <th className="px-4 py-2.5 text-right font-semibold">Rate</th>
                <th className="px-4 py-2.5 text-right font-semibold">Cost (RM)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8DD]">
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[#303841]/60">
                    No time cost entries match the current filter.
                  </td>
                </tr>
              ) : (
                visibleEntries.map((entry) => {
                  const eng = engagements.find((e) => e.engagement_id === entry.engagement_id);
                  return (
                    <tr key={entry.id} className="even:bg-[#EFE8DD]/25 hover:bg-[#EFE8DD]/45">
                      <td className="px-4 py-3 font-mono text-[#303841]/80 tabular-nums whitespace-nowrap">
                        {formatDateDisplay(entry.work_date)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenEngagement(entry.engagement_id)}
                          className="text-left font-semibold text-[#303841] hover:text-[#FF5722]"
                        >
                          {eng?.client_info.client_name || entry.engagement_id}
                        </button>
                        <p className="text-[11px] text-[#303841]/60 font-mono">
                          {eng ? getEngagementJobReference(eng) : entry.engagement_id} ·{' '}
                          {getDepartmentLabel(entry.department)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#303841]">{entry.user_name}</p>
                        <p className="text-[11px] text-[#76ABAE] font-medium">
                          {getCapacityShortLabel(entry.acting_capacity)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#303841]">
                          <span className="font-mono text-[#303841]/70">{entry.section_code}</span> ·{' '}
                          {entry.section_name}
                        </p>
                        {entry.notes && (
                          <p className="mt-0.5 text-[11px] text-[#303841]/65">{entry.notes}</p>
                        )}
                        {entry.attachments.length > 0 && (
                          <p className="mt-1 text-[11px] font-medium text-[#76ABAE]">
                            {entry.attachments.length} attachment(s):{' '}
                            {entry.attachments.map((a) => a.file_name).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#303841] tabular-nums">
                        {entry.hours.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[#303841]/75 tabular-nums">
                        RM {entry.hourly_rate}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#303841] tabular-nums">
                        {formatRM(entry.cost_rm)}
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
