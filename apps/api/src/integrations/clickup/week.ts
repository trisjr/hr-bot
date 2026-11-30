import { addDays, dayOfWeek, instantAt, parseLocalTime } from '../../shared/time.js';
import type { IsoWeek, LocalDate } from '../../shared/time.js';

/** Thứ 2 của tuần ISO: Thứ 2 của tuần chứa ngày 4/1 của năm đó, cộng `7 × (week − 1)` ngày. */
export function mondayOfIsoWeek(week: IsoWeek): LocalDate {
  const jan4 = `${String(week.year).padStart(4, '0')}-01-04` as LocalDate;
  const mondayOfW01 = addDays(jan4, -(dayOfWeek(jan4) - 1));
  return addDays(mondayOfW01, 7 * (week.week - 1));
}

/** 00:00 giờ VN của ngày trước Thứ 2 của tuần, dùng làm `date_updated_gt`. */
export function updatedAfterOf(week: IsoWeek): Date {
  return instantAt(addDays(mondayOfIsoWeek(week), -1), parseLocalTime('00:00'));
}
