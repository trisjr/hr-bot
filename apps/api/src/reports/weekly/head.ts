import type { LeaveType } from '../../shared/model/leave.js';
import type { ReportDocument } from '../../shared/ports/reports.js';
import type { IsoWeek } from '../../shared/time.js';
import { headUnitOf } from '../daily/head.js';
import type { PersonRef } from '../facts.js';
import { formatDate } from '../../shared/format.js';
import { formatNumber, formatPercent, formatWeek } from '../format.js';
import type { WeeklyInput } from '../input.js';
import { LABELS } from '../labels.js';
import { personOf } from '../metrics/day-status.js';
import { pendingApprovals, pendingFor } from '../metrics/pending.js';
import { attendanceRate, onTimeRate, scheduledShifts, type RateValue } from '../metrics/rates.js';
import {
  repeatViolators,
  violationsOf,
  type RepeatViolator,
  type ViolationItem,
} from '../metrics/violations.js';
import { scopeFacts } from '../scope.js';
import { auditCounts, leaveDays, reportDates, shiftWord, weekFacts, type AuditCounts } from './common.js';

const L = LABELS.headWeekly;

export interface HeadWeeklyData {
  week: IsoWeek;
  unit: string;
  members: number;
  attendance: RateValue;
  onTime: RateValue;
  perMember: { person: PersonRef; late: number; early: number }[];
  leaves: Record<LeaveType, number>;
  exceptions: ViolationItem[];
  audit: AuditCounts;
  repeatViolators: RepeatViolator[];
  /** `null` khi `taskCounts = null` (không đọc được ClickUp). */
  tasks: { done: number; inProgress: number } | null;
  actionItems: string[];
}

export function headWeeklyData(input: WeeklyInput): HeadWeeklyData {
  const { audience, dataset, ctx, week, taskCounts } = input;
  const unit = headUnitOf(audience);
  const facts = scopeFacts(audience, weekFacts(input, week)).filter((f) => f.eligible);
  const dates = new Set(reportDates(week, ctx.now));

  // Chỉ tính đơn của người đó vào đúng ngày họ thuộc Unit này.
  const inScope = new Set(facts.map((f) => `${f.personnelId}|${f.date}`));
  const requests = dataset.requests.filter(
    (r) => dates.has(r.workDate) && inScope.has(`${r.personnelId}|${r.workDate}`),
  );

  const people = new Map<string, PersonRef>();
  for (const f of facts) people.set(f.personnelId, personOf(f));
  const perMember = [...people.values()].map((person) => {
    const shifts = scheduledShifts(facts.filter((f) => f.personnelId === person.personnelId));
    return {
      person,
      late: shifts.filter((s) => s.lateMinutes > 0).length,
      early: shifts.filter((s) => s.earlyMinutes > 0).length,
    };
  });

  let tasks: HeadWeeklyData['tasks'] = null;
  if (taskCounts !== null) {
    tasks = { done: 0, inProgress: 0 };
    for (const e of dataset.employees) {
      if (e.unit !== unit || e.clickUpUserId === null) continue;
      tasks.done += taskCounts[e.clickUpUserId]?.done ?? 0;
      tasks.inProgress += taskCounts[e.clickUpUserId]?.inProgress ?? 0;
    }
  }

  const repeat = repeatViolators(facts);
  const pending = pendingFor(audience, pendingApprovals(dataset));

  return {
    week,
    unit,
    members: people.size,
    attendance: attendanceRate(facts),
    onTime: onTimeRate(facts),
    perMember,
    leaves: leaveDays(facts),
    exceptions: violationsOf(facts).filter((v) => v.kind === 'MISSING_DATA'),
    audit: auditCounts(requests),
    repeatViolators: repeat,
    tasks,
    actionItems: [
      ...pending.map((p) => L.actionPending(p.requesterName, LABELS.common.requestType[p.request.type])),
      ...repeat.map((v) => L.actionRepeat(v.fullName)),
    ],
  };
}

const item = (text: string) => ({ text, approvalRequestId: null });
const metric = (label: string, value: number | string) => ({ label, value: String(value) });

export function renderHeadWeekly(data: HeadWeeklyData): ReportDocument {
  const H = L.headings;
  const M = L.metric;
  const T = LABELS.common.leaveType;
  return {
    title: L.title(data.unit, formatWeek(data.week)),
    sections: [
      {
        kind: 'metrics',
        heading: H.members,
        items: [metric(M.members, data.members)],
      },
      {
        kind: 'metrics',
        heading: H.attendance,
        items: [
          metric(M.attendance, formatPercent(data.attendance.value)),
          metric(M.onTime, formatPercent(data.onTime.value)),
        ],
      },
      data.members === 0
        ? { kind: 'list', heading: H.compliance, emptyText: L.emptyText.compliance, items: [] }
        : {
            kind: 'table',
            heading: H.compliance,
            columns: [...L.memberColumns],
            rows: data.perMember.map((m) => [m.person.fullName, String(m.late), String(m.early)]),
          },
      {
        kind: 'metrics',
        heading: H.leaves,
        items: (['P', 'KL', 'Ô'] as const).map((t) => metric(T[t], formatNumber(data.leaves[t]))),
      },
      {
        kind: 'list',
        heading: H.exceptions,
        emptyText: L.emptyText.exceptions,
        items: data.exceptions.map((v) => item(L.exceptionLine(v.fullName, formatDate(v.date), shiftWord(v.shift ?? 'Sáng')))),
      },
      {
        kind: 'metrics',
        heading: H.audit,
        items: [metric(M.approved, data.audit.approved), metric(M.rejected, data.audit.rejected), metric(M.pending, data.audit.pending)],
      },
      {
        kind: 'list',
        heading: H.repeat,
        emptyText: L.emptyText.repeat,
        items: data.repeatViolators.map((v) => item(L.repeatLine(v.fullName, v.count))),
      },
      {
        kind: 'metrics',
        heading: H.tasks,
        items:
          data.tasks === null
            ? [metric(M.done, LABELS.ceoWeekly.clickUpUnavailable)]
            : [metric(M.done, data.tasks.done), metric(M.inProgress, data.tasks.inProgress)],
      },
      {
        kind: 'list',
        heading: H.actions,
        emptyText: L.emptyText.actions,
        items: data.actionItems.map(item),
      },
    ],
  };
}
