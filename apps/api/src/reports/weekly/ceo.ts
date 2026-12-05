import type { ReportDocument } from '../../shared/ports/reports.js';
import type { IsoWeek } from '../../shared/time.js';
import { formatNumber, formatPercent, formatWeek } from '../format.js';
import type { WeeklyInput } from '../input.js';
import { LABELS } from '../labels.js';
import { logworkLinesByPerson } from '../metrics/logwork.js';
import { absenceRate, attendanceRate, onTimeRate, type RateValue } from '../metrics/rates.js';
import { rankUnits, type UnitRank } from '../metrics/ranking.js';
import { complianceTrend, type ComplianceTrend } from '../metrics/trend.js';
import { violationsOf } from '../metrics/violations.js';
import { previousWeek } from '../weeks.js';
import { weekFacts } from './common.js';

const L = LABELS.ceoWeekly;

export interface CeoWeeklyData {
  week: IsoWeek;
  attendance: RateValue;
  onTime: RateValue;
  absence: RateValue;
  exceptions: number;
  /** `null`: tuần trước chưa có dữ liệu, hiện "chưa có dữ liệu so sánh". */
  trend: ComplianceTrend | null;
  ranking: UnitRank[];
}

/** Chỉ tỷ lệ toàn công ty và xếp hạng Unit, không hotspot, không tên nhân viên (issue #39). */
export function ceoWeeklyData(input: WeeklyInput): CeoWeeklyData {
  const { dataset, week } = input;
  const current = weekFacts(input, week).filter((f) => f.eligible);
  const previous = weekFacts(input, previousWeek(week)).filter((f) => f.eligible);

  return {
    week,
    attendance: attendanceRate(current),
    onTime: onTimeRate(current),
    absence: absenceRate(current),
    exceptions: violationsOf(current).length,
    trend: complianceTrend(current, previous),
    ranking: rankUnits(current, dataset.employees, logworkLinesByPerson(dataset.logwork, week)),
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
        kind: 'table',
        heading: H.ranking,
        columns: [...L.rankingColumns],
        rows: data.ranking.map((r) => [
          String(r.rank),
          r.unit.name,
          formatPercent(r.attendance.value),
          formatPercent(r.onTime.value),
          formatNumber(r.logworkLines),
        ]),
      },
    ],
  };
}
