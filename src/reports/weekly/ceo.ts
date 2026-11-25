import type { ReportDocument } from '../../shared/ports/reports.js';
import type { IsoWeek } from '../../shared/time.js';
import { isEligible } from '../facts.js';
import { formatNumber, formatPercent, formatWeek } from '../format.js';
import type { WeeklyInput } from '../input.js';
import { LABELS } from '../labels.js';
import { findHotspots, type Hotspot } from '../metrics/hotspots.js';
import { pendingApprovals, pendingOverHours } from '../metrics/pending.js';
import { personnelChanges } from '../metrics/personnel.js';
import { absenceRate, attendanceRate, onTimeRate, type RateValue } from '../metrics/rates.js';
import { rankUnits, type UnitRank } from '../metrics/ranking.js';
import { complianceTrend, type ComplianceTrend } from '../metrics/trend.js';
import { repeatViolators, violationsOf } from '../metrics/violations.js';
import { previousWeek } from '../weeks.js';
import { reportDates, weekFacts } from './common.js';

const L = LABELS.ceoWeekly;

export interface CeoWeeklyData {
  week: IsoWeek;
  personnel: number;
  changes: { joined: number; left: number; transferred: number };
  attendance: RateValue;
  onTime: RateValue;
  absence: RateValue;
  exceptions: number;
  /** `null`: tuần trước chưa có dữ liệu, hiện "chưa có dữ liệu so sánh". */
  trend: ComplianceTrend | null;
  pendingApproval: { head: number; admin: number };
  ranking: UnitRank[];
  outstanding: string[];
  hotspots: Hotspot[];
  tasksAvailable: boolean;
}

/** Số liệu tổng hợp và xu hướng, không có tên nhân viên (spec 2.3.3). */
export function ceoWeeklyData(input: WeeklyInput): CeoWeeklyData {
  const { dataset, ctx, week, taskCounts } = input;
  const weekBefore = previousWeek(week);
  const weekBeforeThat = previousWeek(weekBefore);
  const current = weekFacts(input, week).filter((f) => f.eligible);
  const previous = weekFacts(input, weekBefore).filter((f) => f.eligible);
  const older = weekFacts(input, weekBeforeThat).filter((f) => f.eligible);

  const dates = reportDates(week, ctx.now);
  const lastDate = dates[dates.length - 1];
  const changes = personnelChanges(current, dataset.employees, dates);

  const pending = pendingApprovals(dataset);
  const overdue = pendingOverHours(pending, ctx.now, 24).length;
  const missingShifts = violationsOf(current).filter((v) => v.kind === 'MISSING_DATA').length;
  const repeaters = repeatViolators(current).length;
  const outstanding: string[] = [];
  if (repeaters > 0) outstanding.push(L.outstanding.repeatViolators(repeaters));
  if (missingShifts > 0) outstanding.push(L.outstanding.missingShifts(missingShifts));
  if (overdue > 0) outstanding.push(L.outstanding.pendingOver24h(overdue));

  return {
    week,
    personnel: lastDate === undefined ? 0 : dataset.employees.filter((e) => isEligible(e, lastDate)).length,
    changes: {
      joined: changes.joined.length,
      left: changes.left.length,
      transferred: changes.transferred.length,
    },
    attendance: attendanceRate(current),
    onTime: onTimeRate(current),
    absence: absenceRate(current),
    exceptions: violationsOf(current).length,
    trend: complianceTrend(current, previous),
    pendingApproval: {
      head: pending.filter((p) => p.approverRole === 'Head').length,
      admin: pending.filter((p) => p.approverRole === 'Admin').length,
    },
    ranking: rankUnits(current, dataset.employees, taskCounts),
    outstanding,
    hotspots: findHotspots({ weeks: [older, previous, current], pending, now: ctx.now }),
    tasksAvailable: taskCounts !== null,
  };
}

const metric = (label: string, value: number | string) => ({ label, value: String(value) });
const rateText = (r: RateValue) => `${formatPercent(r.value)} (${r.numerator}/${r.denominator})`;

export function renderCeoWeekly(data: CeoWeeklyData): ReportDocument {
  const H = L.headings;
  const M = L.metric;
  return {
    title: L.title(formatWeek(data.week)),
    sections: [
      {
        kind: 'metrics',
        heading: H.overview,
        items: [
          metric(M.personnel, data.personnel),
          metric(M.joined, data.changes.joined),
          metric(M.left, data.changes.left),
          metric(M.transferred, data.changes.transferred),
        ],
      },
      {
        kind: 'metrics',
        heading: H.kpi,
        items: [
          metric(M.attendance, rateText(data.attendance)),
          metric(M.onTime, rateText(data.onTime)),
          metric(M.absence, rateText(data.absence)),
          metric(M.exceptions, data.exceptions),
          metric(M.compliance, data.trend ?? L.noComparison),
        ],
      },
      {
        kind: 'metrics',
        heading: H.pending,
        items: [metric(M.pendingHead, data.pendingApproval.head), metric(M.pendingAdmin, data.pendingApproval.admin)],
      },
      {
        kind: 'table',
        heading: H.ranking,
        columns: [...L.rankingColumns],
        rows: data.ranking.map((r) => [
          String(r.rank),
          r.unit,
          formatPercent(r.attendance.value),
          formatPercent(r.onTime.value),
          r.tasksDone === null ? L.clickUpUnavailable : formatNumber(r.tasksDone),
        ]),
      },
      {
        kind: 'list',
        heading: H.outstanding,
        emptyText: L.emptyText.outstanding,
        items: data.outstanding.map((text) => ({ text, approvalRequestId: null })),
      },
      {
        kind: 'list',
        heading: H.hotspots,
        emptyText: L.emptyText.hotspots,
        items: data.hotspots.map((h) => ({ text: L.hotspotLine(h.text, h.suggestion), approvalRequestId: null })),
      },
    ],
  };
}
