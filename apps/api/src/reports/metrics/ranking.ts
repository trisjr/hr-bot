import type { Employee } from '../../shared/model/employee.js';
import { sameUnit, type Unit } from '../../shared/model/unit.js';
import type { DayFact } from '../facts.js';
import { attendanceRate, onTimeRate, type RateValue } from './rates.js';

export interface UnitRank {
  unit: Unit;
  rank: number;
  attendance: RateValue;
  onTime: RateValue;
  /** Số dòng logwork trong tuần của người đang thuộc Unit. Chỉ hiển thị, không dùng để xếp hạng. */
  logworkLines: number;
}

/** Giảm dần, `null` xuống cuối. Làm tròn tới phần mười của phần trăm như số hiển thị. */
function compareDesc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return Math.round(b * 1000) - Math.round(a * 1000);
}

/**
 * Xếp hạng Unit theo Attendance Rate, bằng nhau thì On-time Rate; đồng hạng cùng số hạng (1, 2, 2, 4).
 * Danh sách Unit là Unit của người đang `Active` trong `employees` (không viết cứng): Unit không còn ai `Active` thì
 * không có dòng. Người không có Unit không vào xếp hạng.
 */
export function rankUnits(
  facts: DayFact[],
  employees: Employee[],
  logworkLines: Map<string, number>,
): UnitRank[] {
  const units = [
    ...new Map(employees.flatMap((e) => (e.active && e.unit !== null ? [[e.unit.id, e.unit] as const] : []))).values(),
  ];

  const rows = units.map((unit) => {
    const unitFacts = facts.filter((f) => sameUnit(f.unit, unit));
    let lines = 0;
    for (const e of employees) {
      if (sameUnit(e.unit, unit)) lines += logworkLines.get(e.personnelId) ?? 0;
    }
    return {
      unit,
      attendance: attendanceRate(unitFacts),
      onTime: onTimeRate(unitFacts),
      logworkLines: lines,
    };
  });

  rows.sort(
    (a, b) =>
      compareDesc(a.attendance.value, b.attendance.value) ||
      compareDesc(a.onTime.value, b.onTime.value) ||
      a.unit.name.localeCompare(b.unit.name),
  );

  const ranked: UnitRank[] = [];
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    const tied =
      prev !== undefined &&
      compareDesc(prev.attendance.value, row.attendance.value) === 0 &&
      compareDesc(prev.onTime.value, row.onTime.value) === 0;
    ranked.push({ ...row, rank: tied ? ranked[i - 1]!.rank : i + 1 });
  });
  return ranked;
}
