import type { LogworkEntry } from '../../shared/model/logwork.js';
import { isoWeekOf, type IsoWeek } from '../../shared/time.js';

/** Số dòng logwork của mỗi người (khóa `personnelId`) trong tuần ISO `week`. Dòng trùng nhau vẫn đếm riêng. */
export function logworkLinesByPerson(lines: LogworkEntry[], week: IsoWeek): Map<string, number> {
  const counts = new Map<string, number>();
  for (const l of lines) {
    const w = isoWeekOf(l.workDate);
    if (w.year !== week.year || w.week !== week.week) continue;
    counts.set(l.personnelId, (counts.get(l.personnelId) ?? 0) + 1);
  }
  return counts;
}
