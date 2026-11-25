// Chỉ test dùng.
import { instantAt, parseLocalDate, parseLocalTime } from '../../shared/time.js';

/** Thời điểm theo giờ VN: `vn('2026-12-07', '08:05')`. */
export function vn(date: string, time: string): Date {
  return instantAt(parseLocalDate(date), parseLocalTime(time));
}
