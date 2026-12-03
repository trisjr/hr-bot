import type { LeaveHalf, LeaveType } from '../../shared/model/leave.js';
import { isOpenRequest } from '../../shared/model/request.js';
import type { ReportDocument } from '../../shared/ports/reports.js';
import { localDateOf, type LocalDate } from '../../shared/time.js';
import { buildFacts, isEligible, type PersonRef } from '../facts.js';
import { formatDate, formatDateTime } from '../../shared/format.js';
import { formatPercent } from '../format.js';
import type { ReportInput } from '../input.js';
import { LABELS } from '../labels.js';
import { dataErrors, notificationFailures, type DataError, type NotificationFailure } from '../metrics/data-errors.js';
import {
  checkInStatus,
  checkOutStatus,
  leaveEntries,
  missingEntries,
} from '../metrics/day-status.js';
import {
  createdOnDate,
  EXPLANATION_TYPES,
  pendingApprovals,
  pendingFor,
  waitsForAdmin,
  type PendingItem,
} from '../metrics/pending.js';
import { attendanceRate, onTimeRate, type RateValue } from '../metrics/rates.js';
import { lateItems, type LateItem } from '../metrics/violations.js';

const L = LABELS.adminDaily;

export interface AdminDailyData {
  date: LocalDate;
  activeCount: number;
  checkIn: { done: number; notYet: PersonRef[] };
  checkOut: { done: number; notYet: PersonRef[] };
  openShifts: number;
  onTime: RateValue;
  late: LateItem[];
  leaves: { person: PersonRef; type: LeaveType; half: LeaveHalf }[];
  missing: { person: PersonRef; missingPunches: string[] }[];
  audit: { sent: number; pending: number; approved: number; rejected: number };
  exceptions: { proxyCases: number; adjustCases: number; autoFillCases: number; dataErrors: number };
  pending: PendingItem[];
  actionItems: string[];
  dataErrors: DataError[];
  notificationFailures: NotificationFailure[];
}

const countDistinct = (ids: string[]) => new Set(ids).size;

export function adminDailyData(input: ReportInput, date: LocalDate): AdminDailyData {
  const { dataset, ctx, rules, shifts } = input;
  const facts = buildFacts({ dataset, dates: [date], ctx, rules, shifts });
  const eligible = facts.filter((f) => f.eligible);

  const explanations = dataset.requests.filter(
    (r) => EXPLANATION_TYPES.includes(r.type) && createdOnDate(r) === date,
  );
  const logsOfDay = dataset.logs.filter((l) => localDateOf(l.at) === date);
  const errors = dataErrors(dataset, date, rules);
  const pending = pendingFor({ role: 'Admin' }, pendingApprovals(dataset));
  const missing = missingEntries(eligible);
  const holidays = dataset.holidays.map((h) => h.date);

  const actionItems = [
    ...missing.map((m) =>
      L.actionMissing(
        m.person.fullName,
        m.missingPunches,
        formatDateTime(rules.explanationDeadline(date, holidays)),
      ),
    ),
    ...pending
      .filter(waitsForAdmin)
      .map((p) => L.actionPending(p.requesterName, LABELS.common.requestType[p.request.type])),
    ...errors.map((e) => e.text),
  ];

  return {
    date,
    activeCount: dataset.employees.filter((e) => isEligible(e, date)).length,
    checkIn: checkInStatus(eligible),
    checkOut: checkOutStatus(eligible),
    openShifts: attendanceRate(eligible).openShifts,
    onTime: onTimeRate(eligible),
    late: lateItems(eligible),
    leaves: leaveEntries(eligible),
    missing,
    audit: {
      sent: explanations.length,
      pending: explanations.filter((r) => isOpenRequest(r.status)).length,
      approved: explanations.filter((r) => r.status === 'Đã duyệt').length,
      rejected: explanations.filter((r) => r.status === 'Từ chối').length,
    },
    exceptions: {
      proxyCases: countDistinct(logsOfDay.filter((l) => l.source === 'ADMIN_PROXY').map((l) => l.recordId)),
      adjustCases: countDistinct(logsOfDay.filter((l) => l.source === 'Giải trình duyệt').map((l) => l.recordId)),
      autoFillCases: countDistinct(logsOfDay.filter((l) => l.source === 'Tự điền').map((l) => l.recordId)),
      dataErrors: errors.length,
    },
    pending,
    actionItems,
    dataErrors: errors,
    notificationFailures: notificationFailures(dataset, date, ctx.now),
  };
}

const item = (text: string) => ({ text, approvalRequestId: null });

export function renderAdminDaily(data: AdminDailyData): ReportDocument {
  const H = L.headings;
  const M = L.metric;
  const checkInTotal = data.checkIn.done + data.checkIn.notYet.length;
  const checkOutTotal = data.checkOut.done + data.checkOut.notYet.length;
  return {
    title: L.title(formatDate(data.date)),
    sections: [
      {
        kind: 'metrics',
        heading: H.activeCount,
        items: [
          { label: M.active, value: String(data.activeCount) },
          { label: M.openShifts, value: String(data.openShifts) },
        ],
      },
      {
        kind: 'list',
        heading: H.checkIn,
        emptyText: LABELS.common.noData,
        items: [
          item(L.checkedIn(data.checkIn.done, checkInTotal)),
          ...data.checkIn.notYet.map((p) => item(L.notCheckedIn(p.fullName))),
        ],
      },
      {
        kind: 'list',
        heading: H.checkOut,
        emptyText: LABELS.common.noData,
        items: [
          item(L.checkedOut(data.checkOut.done, checkOutTotal)),
          ...data.checkOut.notYet.map((p) => item(L.notCheckedOut(p.fullName))),
        ],
      },
      {
        kind: 'metrics',
        heading: H.onTime,
        items: [
          {
            label: M.onTime,
            value: `${data.onTime.numerator}/${data.onTime.denominator} (${formatPercent(data.onTime.value)})`,
          },
        ],
      },
      {
        kind: 'list',
        heading: H.late,
        emptyText: L.emptyText.late,
        items: data.late.map((l) =>
          item(L.lateLine(l.fullName, l.lateMinutes, l.shift === 'Sáng' ? LABELS.common.morning : LABELS.common.afternoon, l.graced)),
        ),
      },
      {
        kind: 'list',
        heading: H.leaves,
        emptyText: L.emptyText.leaves,
        items: data.leaves.map((l) =>
          item(L.leaveLine(l.person.fullName, LABELS.common.leaveType[l.type], LABELS.common.leaveHalf[l.half])),
        ),
      },
      {
        kind: 'list',
        heading: H.missing,
        emptyText: L.emptyText.missing,
        items: data.missing.map((m) => item(L.missingLine(m.person.fullName, m.missingPunches))),
      },
      {
        kind: 'metrics',
        heading: H.audit,
        items: [
          { label: M.sent, value: String(data.audit.sent) },
          { label: M.pending, value: String(data.audit.pending) },
          { label: M.approved, value: String(data.audit.approved) },
          { label: M.rejected, value: String(data.audit.rejected) },
        ],
      },
      {
        kind: 'metrics',
        heading: H.exceptions,
        items: [
          { label: M.proxy, value: String(data.exceptions.proxyCases) },
          { label: M.adjust, value: String(data.exceptions.adjustCases) },
          { label: M.autoFill, value: String(data.exceptions.autoFillCases) },
          { label: M.dataErrors, value: String(data.exceptions.dataErrors) },
        ],
      },
      {
        kind: 'list',
        heading: H.actions,
        emptyText: L.emptyText.actions,
        items: data.actionItems.map(item),
      },
      {
        kind: 'list',
        heading: H.pending,
        emptyText: L.emptyText.pending,
        items: data.pending.map((p) => ({
          text: L.pendingLine(
            p.requesterName,
            LABELS.common.requestType[p.request.type],
            formatDate(p.request.workDate),
            p.request.reason,
          ),
          approvalRequestId: p.request.requestId,
        })),
      },
      {
        kind: 'list',
        heading: H.dataErrors,
        emptyText: L.emptyText.dataErrors,
        items: data.dataErrors.map((e) => item(e.text)),
      },
      {
        kind: 'list',
        heading: H.notifications,
        emptyText: L.emptyText.notifications,
        items: data.notificationFailures.map((n) => item(L.notificationLine(n.recipient, n.kind, n.error))),
      },
    ],
  };
}
