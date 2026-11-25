import type { OtDayType } from '../shared/ports/attendance-rules.js';
import { addDays, dayOfWeek, instantAt, parseLocalTime, type LocalDate } from '../shared/time.js';

/** Hạn nộp giải trình: giờ này của ngày làm việc kế tiếp (design mục 7). */
const EXPLANATION_DEADLINE_TIME = parseLocalTime('10:00');

function isWeekend(date: LocalDate): boolean {
  return dayOfWeek(date) >= 6;
}

export function isWorkingDay(date: LocalDate, holidays: LocalDate[]): boolean {
  return !isWeekend(date) && !holidays.includes(date);
}

/** Ngày lễ > cuối tuần > ngày thường. */
export function classifyOtDay(date: LocalDate, holidays: LocalDate[]): OtDayType {
  if (holidays.includes(date)) return 'Ngày lễ';
  if (isWeekend(date)) return 'Cuối tuần';
  return 'Ngày thường';
}

/** 10:00 giờ VN của ngày làm việc đầu tiên sau `workDate`. */
export function explanationDeadline(workDate: LocalDate, holidays: LocalDate[]): Date {
  let next = addDays(workDate, 1);
  while (!isWorkingDay(next, holidays)) next = addDays(next, 1);
  return instantAt(next, EXPLANATION_DEADLINE_TIME);
}

/** Tuần Thứ 2 đến CN chứa `date`. */
export function weekRangeOf(date: LocalDate): { from: LocalDate; to: LocalDate } {
  const from = addDays(date, 1 - dayOfWeek(date));
  return { from, to: addDays(from, 6) };
}
