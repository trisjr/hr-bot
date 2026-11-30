import type { ShiftName } from '../shared/model/attendance.js';
import type { HrRequest } from '../shared/model/request.js';
import type { ShiftConfig } from '../shared/ports/attendance-rules.js';
import { addDays, instantAt, parseLocalTime, type LocalDate, type LocalTime } from '../shared/time.js';

/** Khung bấm nửa mở `[start, end)`. */
export interface Window {
  start: Date;
  end: Date;
}

/** Sau mốc này, thẻ Check-out chiều chỉ còn 2 lựa chọn (design mục 8). */
export const CHECKOUT_CHOICE_TIME: LocalTime = parseLocalTime('18:00');

/** Giải trình của ngày `workDate` chỉ mở từ 18:00 ngày đó (spec mục 5.4). */
export const explanationOpensAt = (workDate: LocalDate): Date => instantAt(workDate, CHECKOUT_CHOICE_TIME);

/**
 * Thẻ Check-out chiều đóng lúc 23:59 của `workDate` (design mục 8: khung 17:30–23:59, nửa mở).
 * Cùng mốc với `AFTERNOON_OUT_CLOSES_AT` / `punchClosesAt` trong `src/domain/shift.ts` và job 23:59.
 */
const AFTERNOON_CHECKOUT_CLOSES_AT: LocalTime = parseLocalTime('23:59');

/** Thẻ Out OT bấm được tới 24:00 của `workDate` (design mục 7). */
const endOfDay = (workDate: LocalDate) => instantAt(addDays(workDate, 1), parseLocalTime('00:00'));

/** Khung tính theo `workDate` của thẻ, không theo ngày hôm nay. */
export function punchWindow(
  workDate: LocalDate,
  card: 'CHECK_IN' | 'CHECK_OUT',
  shift: ShiftName,
  shifts: ShiftConfig,
): Window {
  const at = (t: LocalTime) => instantAt(workDate, t);
  if (card === 'CHECK_IN') {
    const s = shift === 'Sáng' ? shifts.morning : shifts.afternoon;
    return { start: at(s.start), end: at(s.end) };
  }
  if (shift === 'Sáng') return { start: at(shifts.morning.end), end: at(shifts.afternoon.start) };
  return { start: at(shifts.afternoon.end), end: at(AFTERNOON_CHECKOUT_CLOSES_AT) };
}

/** In: `[otStart, otEnd)`. Out: `[otEnd, 24:00 của workDate)`. */
export function otWindow(request: HrRequest, punch: 'In' | 'Out'): Window {
  if (request.otStart === null || request.otEnd === null) {
    throw new Error(`Đơn ${request.requestId} không có OTStart/OTEnd`);
  }
  return punch === 'In'
    ? { start: request.otStart, end: request.otEnd }
    : { start: request.otEnd, end: endOfDay(request.workDate) };
}

export function isOpen(w: Window, now: Date): boolean {
  return now.getTime() >= w.start.getTime() && now.getTime() < w.end.getTime();
}
