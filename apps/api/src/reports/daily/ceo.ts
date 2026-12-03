import type { ReportDocument } from '../../shared/ports/reports.js';
import type { LocalDate } from '../../shared/time.js';
import { buildFacts, isEligible } from '../facts.js';
import { formatDate } from '../../shared/format.js';
import { formatPercent } from '../format.js';
import type { ReportInput } from '../input.js';
import { LABELS } from '../labels.js';
import { pendingApprovals, waitsForAdmin } from '../metrics/pending.js';
import { absenceRate, attendanceRate, onTimeRate, type RateValue } from '../metrics/rates.js';
import { violationsOf } from '../metrics/violations.js';

const L = LABELS.ceoDaily;

export interface CeoDailyData {
  date: LocalDate;
  personnel: number;
  attendance: RateValue & { openShifts: number };
  onTime: RateValue;
  absence: { shifts: number; people: number };
  exceptions: number;
  pendingHead: { total: number; byUnit: Record<string, number> };
  pendingAdmin: number;
}

/** Số liệu tổng hợp, không có tên nhân viên (spec 2.2 phần 3). */
export function ceoDailyData(input: ReportInput, date: LocalDate): CeoDailyData {
  const { dataset, ctx, rules, shifts } = input;
  const facts = buildFacts({ dataset, dates: [date], ctx, rules, shifts }).filter((f) => f.eligible);
  const absence = absenceRate(facts);
  const absentPeople = new Set(
    facts
      .filter((f) =>
        f.shifts.some(
          (s) =>
            s.cell !== '—' &&
            (s.status === 'Nghỉ phép (P)' ||
              s.status === 'Nghỉ không lương (KL)' ||
              s.status === 'Nghỉ ốm (Ô)' ||
              s.status === 'Vắng (Ro)'),
        ),
      )
      .map((f) => f.personnelId),
  );

  const pending = pendingApprovals(dataset);
  const byUnit: Record<string, number> = {};
  const headPending = pending.filter((p) => p.approverRole === 'Head');
  for (const p of headPending) {
    const unit = p.requesterUnit ?? LABELS.common.noUnit;
    byUnit[unit] = (byUnit[unit] ?? 0) + 1;
  }

  return {
    date,
    personnel: dataset.employees.filter((e) => isEligible(e, date)).length,
    attendance: attendanceRate(facts),
    onTime: onTimeRate(facts),
    absence: { shifts: absence.numerator, people: absentPeople.size },
    exceptions: violationsOf(facts).length,
    pendingHead: { total: headPending.length, byUnit },
    pendingAdmin: pending.filter(waitsForAdmin).length,
  };
}

export function renderCeoDaily(data: CeoDailyData): ReportDocument {
  const M = L.metric;
  const byUnit = Object.entries(data.pendingHead.byUnit)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([unit, count]) => L.unitCount(unit, count))
    .join(', ');
  return {
    title: L.title(formatDate(data.date)),
    sections: [
      {
        kind: 'metrics',
        heading: L.headings.kpi,
        items: [
          { label: M.personnel, value: String(data.personnel) },
          {
            label: M.attendance,
            value: LABELS.common.attendanceDetail(
              formatPercent(data.attendance.value),
              data.attendance,
              data.attendance.openShifts,
            ),
          },
          { label: M.onTime, value: LABELS.common.rateDetail(data.onTime, formatPercent(data.onTime.value)) },
          { label: M.absence, value: L.absenceDetail(data.absence.shifts, data.absence.people) },
          { label: M.exceptions, value: String(data.exceptions) },
        ],
      },
      {
        kind: 'metrics',
        heading: L.headings.bottleneck,
        items: [
          { label: M.pendingHead, value: L.pendingHeadDetail(data.pendingHead.total, byUnit) },
          { label: M.pendingAdmin, value: String(data.pendingAdmin) },
        ],
      },
    ],
  };
}
