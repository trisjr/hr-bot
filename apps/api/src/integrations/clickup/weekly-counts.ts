import type { LogworkLine } from '../../shared/ports/logwork.js';
import { isoWeekOf } from '../../shared/time.js';
import type { IsoWeek, LocalDate } from '../../shared/time.js';
import { parseDescription } from './parser.js';

export interface WeeklyLine {
  taskId: string;
  date: LocalDate;
  line: LogworkLine;
}

/** Chỉ lấy dòng có ngày tiêu đề thuộc đúng tuần ISO `week` (kể cả năm). */
export function collectWeeklyLines(taskId: string, markdown: string, week: IsoWeek): WeeklyLine[] {
  return parseDescription(markdown)
    .days.filter((day) => {
      const w = isoWeekOf(day.date);
      return w.year === week.year && w.week === week.week;
    })
    .flatMap((day) => day.lines.map((line) => ({ taskId, date: day.date, line })));
}

const squash = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();

/**
 * Gộp các dòng trùng (task + hạng mục + nội dung), lấy trạng thái mới nhất theo (ngày, giờ),
 * cùng ngày giờ thì dòng đứng sau thắng. Dòng không có status không tham gia và không được đếm.
 * Chỉ `done` và `in progress` (không phân biệt hoa thường) được đếm.
 */
export function countLatest(lines: WeeklyLine[]): { done: number; inProgress: number } {
  const ordered = lines
    .map((l, index) => ({ l, index }))
    .filter(({ l }) => l.line.status.trim() !== '')
    .sort((a, b) => {
      if (a.l.date !== b.l.date) return a.l.date < b.l.date ? -1 : 1;
      if (a.l.line.time !== b.l.line.time) return a.l.line.time < b.l.line.time ? -1 : 1;
      return a.index - b.index;
    });

  const latest = new Map<string, string>();
  for (const { l } of ordered) {
    const key = JSON.stringify([l.taskId, squash(l.line.category), squash(l.line.content)]);
    latest.set(key, squash(l.line.status).toLowerCase());
  }

  let done = 0;
  let inProgress = 0;
  for (const status of latest.values()) {
    if (status === 'done') done += 1;
    else if (status === 'in progress') inProgress += 1;
  }
  return { done, inProgress };
}
