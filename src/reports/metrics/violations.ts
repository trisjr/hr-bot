import type { ShiftName } from '../../shared/model/attendance.js';
import type { Violation } from '../../shared/ports/attendance-rules.js';
import type { LocalDate } from '../../shared/time.js';
import type { DayFact } from '../facts.js';

export interface ViolationItem {
  personnelId: string;
  fullName: string;
  unit: string | null;
  date: LocalDate;
  /** `null` với vi phạm của cả ngày (`NO_LOGWORK`). */
  shift: ShiftName | null;
  kind: Violation;
}

/**
 * Mỗi vi phạm một dòng. Nguồn là `describeDay` (design 7); mỗi vi phạm xuất hiện đúng một lần,
 * ở `shift.violations` hoặc `dayViolations`. Báo cáo không tự suy vi phạm.
 */
export function violationsOf(facts: DayFact[]): ViolationItem[] {
  const items: ViolationItem[] = [];
  for (const f of facts) {
    const base = { personnelId: f.personnelId, fullName: f.fullName, unit: f.unit, date: f.date };
    for (const s of f.shifts) {
      for (const kind of s.violations) items.push({ ...base, shift: s.shift, kind });
    }
    for (const kind of f.dayViolations) items.push({ ...base, shift: null, kind });
  }
  return items;
}

export interface RepeatViolator {
  personnelId: string;
  fullName: string;
  unit: string | null;
  count: number;
}

/** Repeat Violator: từ `min` (mặc định 2) vi phạm trở lên trong các fact đưa vào. */
export function repeatViolators(facts: DayFact[], min = 2): RepeatViolator[] {
  const byPerson = new Map<string, RepeatViolator>();
  for (const item of violationsOf(facts)) {
    const current = byPerson.get(item.personnelId);
    if (current) {
      current.count += 1;
      current.unit = item.unit;
    } else {
      byPerson.set(item.personnelId, {
        personnelId: item.personnelId,
        fullName: item.fullName,
        unit: item.unit,
        count: 1,
      });
    }
  }
  return [...byPerson.values()].filter((v) => v.count >= min);
}

export interface LateItem {
  personnelId: string;
  fullName: string;
  shift: ShiftName;
  lateMinutes: number;
  /** Có `LATE_NOTICE` (hoặc `LATE_GRACE` có `preNotified`) cho ca đó. */
  preNotified: boolean;
  graced: boolean;
}

export function lateItems(facts: DayFact[]): LateItem[] {
  const items: LateItem[] = [];
  for (const f of facts) {
    for (const s of f.shifts) {
      if (s.cell === '—' || s.lateMinutes <= 0) continue;
      const preNotified = f.requests.some(
        (r) =>
          (r.type === 'LATE_NOTICE' || (r.type === 'LATE_GRACE' && r.preNotified)) &&
          (r.shift === null || r.shift === s.shift),
      );
      items.push({
        personnelId: f.personnelId,
        fullName: f.fullName,
        shift: s.shift,
        lateMinutes: s.lateMinutes,
        preNotified,
        graced: s.graced,
      });
    }
  }
  return items;
}
