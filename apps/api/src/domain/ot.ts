import type { DayInput } from '../shared/ports/attendance-rules.js';
import { classifyOtDay } from './calendar.js';
import { shiftEnd, wholeMinutes } from './shift.js';

const MINUTE_MS = 60_000;

export interface WeekdayOtContext {
  /** OT ngày thường chỉ tính khi ca chiều hợp lệ. */
  afternoonValid: boolean;
  /** Phút sau 17:30 đã dùng để làm bù, không tính là OT. */
  compensationUsed: number;
}

/**
 * Phút OT của đơn `OT` đã duyệt, là phần giao (làm tròn xuống theo phút) của khung duyệt với:
 * - ngày thường: [17:30 + phút làm bù đã dùng, Out chiều];
 * - Thứ 7, CN, ngày lễ: [In sáng, Out chiều], không trừ nghỉ trưa. Thiếu mốc thì 0.
 * Nơi gọi chỉ gọi cho ngày trong phạm vi.
 */
export function otMinutes(input: DayInput, weekday: WeekdayOtContext): number {
  const { record, workDate, holidays, shifts } = input;
  const approved = input.requests.filter((r) => r.type === 'OT' && r.status === 'Đã duyệt');
  if (record === null || approved.length === 0) return 0;

  let from: Date | null;
  if (classifyOtDay(workDate, holidays) === 'Ngày thường') {
    if (!weekday.afternoonValid) return 0;
    from = new Date(shiftEnd(workDate, 'Chiều', shifts).getTime() + weekday.compensationUsed * MINUTE_MS);
  } else {
    from = record.inMorning;
  }
  const to = record.outAfternoon;
  if (from === null || to === null) return 0;

  return approved.reduce((sum, r) => {
    if (r.otStart === null || r.otEnd === null) return sum;
    const start = Math.max(from.getTime(), r.otStart.getTime());
    const end = Math.min(to.getTime(), r.otEnd.getTime());
    return sum + Math.max(0, wholeMinutes(new Date(start), new Date(end)));
  }, 0);
}
