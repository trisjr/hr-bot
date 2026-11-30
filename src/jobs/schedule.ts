// Lịch slot trong ngày (plan P2 mục 3, Q3, Q14, Q15, Q16, Q20). Toàn hàm thuần.
import type { HrRequest } from '../shared/model/request.js';
import type { AttendanceRules, ShiftConfig } from '../shared/ports/attendance-rules.js';
import { addDays, dayOfWeek, instantAt, localDateOf, parseLocalDate, parseLocalTime, type LocalDate } from '../shared/time.js';
import type { MonthRef, Slot, SlotKind } from './types.js';

export type CalendarRules = Pick<AttendanceRules, 'isWorkingDay' | 'explanationDeadline'>;

/** Hằng số giờ của design mục 8, 11, 12. Giờ ca lấy từ `config.shifts`. */
export const CHAIN_1800_AT = parseLocalTime('18:00');
const CHAIN_1815_AT = parseLocalTime('18:15');
/** Domain đóng Out chiều lúc này (`src/domain/shift.ts`). */
export const END_OF_DAY_AT = parseLocalTime('23:59');
const DEADLINE_AT = parseLocalTime('10:00');
const MONTH_CLOSE_AT = parseLocalTime('10:30');
const MIDNIGHT = parseLocalTime('00:00');
const DAY_MS = 86_400_000;
const MONTH_CLOSE_WINDOW_MS = 7 * DAY_MS;

/**
 * Số ngày nhìn lùi khi tìm slot còn mở: `END_OF_DAY` mở tới hạn giải trình, có thể sau một kỳ nghỉ dài.
 * Tết dài nhất vài ngày cộng cuối tuần, 14 ngày là dư.
 */
export const LOOKBACK_DAYS = 14;

const pad = (n: number) => String(n).padStart(2, '0');

export const endOfDay = (date: LocalDate): Date => instantAt(addDays(date, 1), MIDNIGHT);

export const firstOfMonth = (date: LocalDate): LocalDate => parseLocalDate(`${date.slice(0, 7)}-01`);

export const firstDayOf = (m: MonthRef): LocalDate => parseLocalDate(`${m.year}-${pad(m.month)}-01`);

export function lastDayOf(m: MonthRef): LocalDate {
  const next = m.month === 12 ? { year: m.year + 1, month: 1 } : { year: m.year, month: m.month + 1 };
  return addDays(firstDayOf(next), -1);
}

export function monthOf(date: LocalDate): MonthRef {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export const previousMonthOf = (date: LocalDate): MonthRef => monthOf(addDays(firstOfMonth(date), -1));

/** Nhãn tháng dạng `MM/YYYY`, giống trang xuất công. */
export const monthLabel = (m: MonthRef): string => `${pad(m.month)}/${m.year}`;

export interface DayScheduleInput {
  date: LocalDate;
  /** Ngày lễ phủ [`date`, `date + 31`] (hạn giải trình). */
  holidays: LocalDate[];
  shifts: ShiftConfig;
  goLiveDate: LocalDate;
  /** Đơn của ngày `date`; hàm tự lọc đơn OT đã duyệt. */
  requests: HrRequest[];
  rules: CalendarRules;
}

function slotOf(kind: SlotKind, date: LocalDate, at: Date, until: Date, requestId: string | null = null): Slot {
  const id = requestId === null ? `${kind}:${date}` : `${kind}:${date}:${requestId}`;
  return { id, kind, workDate: date, at, until, requestId, month: null };
}

/**
 * Thẻ OT ngày không làm việc (Q16, design mục 7): chỉ đơn `Đã duyệt` có mốc giờ.
 * - `OT_IN` khi duyệt trước `OTStart`. Duyệt trong [`OTStart`, `OTEnd`) thì handler duyệt gửi thẻ In ngay,
 *   job không gửi (p1-decisions J), để không gửi trùng khi tick chen vào lượt duyệt.
 * - `OT_OUT` khi duyệt không sau `OTEnd`; duyệt sau `OTEnd` thì không có mốc, OT = 0.
 */
function otSlots(i: DayScheduleInput): Slot[] {
  const out: Slot[] = [];
  for (const r of i.requests) {
    if (r.type !== 'OT' || r.status !== 'Đã duyệt' || r.workDate !== i.date) continue;
    if (r.otStart === null || r.otEnd === null || r.decidedAt === null) continue;
    if (r.decidedAt < r.otStart) out.push(slotOf('OT_IN', i.date, r.otStart, r.otEnd, r.requestId));
    if (r.decidedAt <= r.otEnd) out.push(slotOf('OT_OUT', i.date, r.otEnd, endOfDay(i.date), r.requestId));
  }
  return out;
}

/** Slot có `at` rơi vào ngày `date`. Ngày trước `GoLiveDate` không có slot; ngày không làm việc chỉ có OT (Q20). */
export function daySlots(i: DayScheduleInput): Slot[] {
  if (i.date < i.goLiveDate) return [];
  if (!i.rules.isWorkingDay(i.date, i.holidays)) return otSlots(i);
  const at = (t: typeof MIDNIGHT) => instantAt(i.date, t);
  const { morning, afternoon } = i.shifts;
  const eod = at(END_OF_DAY_AT);
  const d = i.date;
  return [
    slotOf('DEADLINE_1000', d, at(DEADLINE_AT), endOfDay(d)),
    slotOf('CHECK_IN_AM', d, at(morning.start), at(morning.end)),
    slotOf('CHECK_OUT_AM', d, at(morning.end), at(afternoon.start)),
    slotOf('CHECK_IN_PM', d, at(afternoon.start), at(afternoon.end)),
    slotOf('CHECK_OUT_PM', d, at(afternoon.end), eod),
    slotOf('CHAIN_1800', d, at(CHAIN_1800_AT), eod),
    slotOf('CHAIN_1815', d, at(CHAIN_1815_AT), eod),
    slotOf('END_OF_DAY', d, eod, i.rules.explanationDeadline(d, i.holidays)),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * Chốt công tháng `month` (design mục 12, Q15): 10:30 của ngày hết hạn giải trình cho ngày làm việc cuối
 * tháng, mở 7 ngày. `null` khi cả tháng nằm trước `GoLiveDate`. `holidays` phủ cuối tháng tới hạn đó.
 */
export function monthCloseSlot(
  month: MonthRef,
  holidays: LocalDate[],
  goLiveDate: LocalDate,
  rules: CalendarRules,
): Slot | null {
  const last = lastDayOf(month);
  if (last < goLiveDate) return null;
  let lastWorking = last;
  while (!rules.isWorkingDay(lastWorking, holidays)) lastWorking = addDays(lastWorking, -1);
  const closeDate = localDateOf(rules.explanationDeadline(lastWorking, holidays));
  const at = instantAt(closeDate, MONTH_CLOSE_AT);
  return {
    id: `MONTH_CLOSE:${month.year}-${pad(month.month)}`,
    kind: 'MONTH_CLOSE',
    workDate: closeDate,
    at,
    until: new Date(at.getTime() + MONTH_CLOSE_WINDOW_MS),
    requestId: null,
    month,
  };
}

export interface ScheduleInput {
  now: Date;
  /** Ngày lễ phủ [đầu tháng trước, hôm nay + 32]. */
  holidays: LocalDate[];
  shifts: ShiftConfig;
  goLiveDate: LocalDate;
  /** Đơn của hôm nay (chỉ cần khi hôm nay không phải ngày làm việc). */
  requestsToday: HrRequest[];
  rules: CalendarRules;
}

/** Mọi slot có thể còn mở lúc `now`: slot của `LOOKBACK_DAYS` ngày qua và hôm nay, cộng chốt công tháng trước. */
export function candidateSlots(i: ScheduleInput): Slot[] {
  const today = localDateOf(i.now);
  const out: Slot[] = [];
  for (let back = LOOKBACK_DAYS; back >= 0; back--) {
    const date = addDays(today, -back);
    // OT chỉ mở trong chính ngày đó nên chỉ cần đơn của hôm nay.
    out.push(...daySlots({ ...i, date, requests: back === 0 ? i.requestsToday : [] }));
  }
  const close = monthCloseSlot(previousMonthOf(today), i.holidays, i.goLiveDate, i.rules);
  if (close !== null) out.push(close);
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Slot đến hạn: `at ≤ now < until`. */
export const isDue = (s: Slot, now: Date): boolean => s.at.getTime() <= now.getTime() && now.getTime() < s.until.getTime();

/**
 * Các ngày có hạn giải trình là 10:00 của ngày làm việc `date`: ngày làm việc liền trước và các ngày không
 * làm việc xen giữa (không trước `GoLiveDate`).
 */
export function daysDueAt(date: LocalDate, holidays: LocalDate[], goLiveDate: LocalDate, rules: CalendarRules): LocalDate[] {
  const out: LocalDate[] = [];
  for (let d = addDays(date, -1); d >= goLiveDate && out.length <= LOOKBACK_DAYS; d = addDays(d, -1)) {
    out.unshift(d);
    if (rules.isWorkingDay(d, holidays)) break;
  }
  return out;
}

/** Ngày làm việc cuối của tuần ISO chứa `date` (Q20). */
export function isLastWorkingDayOfWeek(date: LocalDate, holidays: LocalDate[], rules: CalendarRules): boolean {
  if (!rules.isWorkingDay(date, holidays)) return false;
  const sunday = addDays(date, 7 - dayOfWeek(date));
  for (let d = addDays(date, 1); d <= sunday; d = addDays(d, 1)) {
    if (rules.isWorkingDay(d, holidays)) return false;
  }
  return true;
}

/**
 * Khoảng ngày còn mở (design mục 5): tháng hiện tại, cộng tháng trước khi chưa tới giờ chốt công của nó;
 * không trước `GoLiveDate`. `holidays` như `ScheduleInput`.
 */
export function openRange(now: Date, holidays: LocalDate[], goLiveDate: LocalDate, rules: CalendarRules) {
  const today = localDateOf(now);
  const prev = previousMonthOf(today);
  const close = monthCloseSlot(prev, holidays, goLiveDate, rules);
  const from = close !== null && now < close.at ? firstDayOf(prev) : firstOfMonth(today);
  return { from: from < goLiveDate ? goLiveDate : from, to: today };
}

/** Khoảng ngày lễ mà `candidateSlots` và `openRange` cần. */
export function holidayWindow(now: Date): { from: LocalDate; to: LocalDate } {
  const today = localDateOf(now);
  return { from: firstDayOf(previousMonthOf(today)), to: addDays(today, 32) };
}
