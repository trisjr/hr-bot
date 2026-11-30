import type { LeaveType } from '../../shared/model/leave.js';
import type { ReportDocument } from '../../shared/ports/reports.js';
import type { IsoWeek } from '../../shared/time.js';
import { isEligible } from '../facts.js';
import { formatDate } from '../../shared/format.js';
import { formatNumber, formatWeek } from '../format.js';
import type { WeeklyInput } from '../input.js';
import { LABELS } from '../labels.js';
import { scheduledShifts } from '../metrics/rates.js';
import { pendingApprovals, pendingFor, type PendingItem } from '../metrics/pending.js';
import { personnelChanges, type PersonnelChange } from '../metrics/personnel.js';
import {
  repeatViolators,
  violationsOf,
  type RepeatViolator,
  type ViolationItem,
} from '../metrics/violations.js';
import { auditCounts, leaveDays, proxyLogsOf, reportDates, shiftWord, weekFacts, type AuditCounts } from './common.js';

const L = LABELS.adminWeekly;

export interface AdminWeeklyData {
  week: IsoWeek;
  activeCount: number;
  changes: PersonnelChange;
  checkIns: number;
  checkOuts: number;
  fullDays: number;
  missingShifts: number;
  late: number;
  early: number;
  shortfallMinutes: number;
  leaves: Record<LeaveType, number>;
  missing: ViolationItem[];
  audit: AuditCounts;
  adjustments: { cases: number; byActor: Record<string, number> };
  backlog: PendingItem[];
  repeatViolators: RepeatViolator[];
}

export function adminWeeklyData(input: WeeklyInput): AdminWeeklyData {
  const { dataset, ctx, week } = input;
  const dates = reportDates(week, ctx.now);
  const facts = weekFacts(input, week).filter((f) => f.eligible);
  const shifts = scheduledShifts(facts);
  const lastDate = dates[dates.length - 1];

  const missing = violationsOf(facts).filter((v) => v.kind === 'MISSING_DATA');
  const inWeek = new Set(dates);
  const requests = dataset.requests.filter((r) => inWeek.has(r.workDate));

  const names = new Map(dataset.employees.map((e) => [e.personnelId, e.fullName]));
  const proxy = proxyLogsOf(dataset.logs, week, ctx.now);
  const byActor: Record<string, Set<string>> = {};
  for (const log of proxy) {
    const actor = names.get(log.actor) ?? log.actor;
    (byActor[actor] ??= new Set()).add(log.recordId);
  }

  return {
    week,
    activeCount: lastDate === undefined ? 0 : dataset.employees.filter((e) => isEligible(e, lastDate)).length,
    changes: personnelChanges(facts, dataset.employees, dates),
    checkIns: shifts.filter((s) => s.hasIn).length,
    checkOuts: shifts.filter((s) => s.hasOut).length,
    fullDays: facts.filter((f) =>
      f.shifts.every((s) => s.status === 'Đúng giờ' || s.status === 'Muộn'),
    ).length,
    missingShifts: missing.length,
    late: shifts.filter((s) => s.lateMinutes > 0).length,
    early: shifts.filter((s) => s.earlyMinutes > 0).length,
    shortfallMinutes: facts.reduce((sum, f) => sum + f.shortfallMinutes, 0),
    leaves: leaveDays(facts),
    missing,
    audit: auditCounts(requests),
    adjustments: {
      cases: new Set(proxy.map((l) => l.recordId)).size,
      byActor: Object.fromEntries(Object.entries(byActor).map(([actor, ids]) => [actor, ids.size])),
    },
    backlog: pendingFor({ role: 'Admin' }, pendingApprovals(dataset)),
    repeatViolators: repeatViolators(facts),
  };
}

const item = (text: string) => ({ text, approvalRequestId: null });
const metric = (label: string, value: number | string) => ({ label, value: String(value) });

export function renderAdminWeekly(data: AdminWeeklyData): ReportDocument {
  const H = L.headings;
  const M = L.metric;
  const T = LABELS.common.leaveType;
  return {
    title: L.title(formatWeek(data.week)),
    sections: [
      {
        kind: 'metrics',
        heading: H.personnel,
        items: [
          metric(M.active, data.activeCount),
          metric(M.joined, data.changes.joined.length),
          metric(M.left, data.changes.left.length),
          metric(M.transferred, data.changes.transferred.length),
        ],
      },
      {
        kind: 'metrics',
        heading: H.attendance,
        items: [
          metric(M.checkIns, data.checkIns),
          metric(M.checkOuts, data.checkOuts),
          metric(M.fullDays, data.fullDays),
          metric(M.missingShifts, data.missingShifts),
        ],
      },
      {
        kind: 'metrics',
        heading: H.compliance,
        items: [metric(M.late, data.late), metric(M.early, data.early), metric(M.shortfall, data.shortfallMinutes)],
      },
      {
        kind: 'metrics',
        heading: H.leaves,
        items: (['P', 'KL', 'Ô'] as const).map((t) => metric(T[t], formatNumber(data.leaves[t]))),
      },
      {
        kind: 'list',
        heading: H.missing,
        emptyText: L.emptyText.missing,
        items: data.missing.map((v) => item(L.missingLine(v.fullName, formatDate(v.date), shiftWord(v.shift ?? 'Sáng')))),
      },
      {
        kind: 'metrics',
        heading: H.audit,
        items: [metric(M.approved, data.audit.approved), metric(M.rejected, data.audit.rejected), metric(M.pending, data.audit.pending)],
      },
      {
        kind: 'metrics',
        heading: H.adjustments,
        items: [
          metric(M.cases, data.adjustments.cases),
          ...Object.entries(data.adjustments.byActor).map(([actor, n]) => metric(actor, n)),
        ],
      },
      {
        kind: 'list',
        heading: H.backlog,
        emptyText: L.emptyText.backlog,
        items: data.backlog.map((p) => ({
          text: L.backlogLine(p.requesterName, LABELS.common.requestType[p.request.type], formatDate(p.request.workDate)),
          approvalRequestId: p.request.requestId,
        })),
      },
      {
        kind: 'list',
        heading: H.repeat,
        emptyText: L.emptyText.repeat,
        items: data.repeatViolators.map((v) => item(L.repeatLine(v.fullName, v.count))),
      },
    ],
  };
}
