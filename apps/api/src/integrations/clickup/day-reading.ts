import type { DailyLogwork } from '../../shared/ports/logwork.js';
import { dayOfWeek } from '../../shared/time.js';
import type { LocalDate } from '../../shared/time.js';
import type { LogworkReadError } from './errors.js';
import { parseDescription, type ClickUpLine } from './parser.js';

export type TaskReading = { kind: 'lines'; lines: ClickUpLine[] } | { kind: 'none' } | { kind: 'unreadable'; reason: string };

/**
 * Đọc phần mô tả của một task cho một ngày.
 * `undefined` là trường vắng mặt (đọc không được), khác `null` và `''` (mô tả rỗng, không có dòng).
 * Chỗ nào phân vân thì trả `unreadable`.
 */
export function readTaskForDate(markdown: string | null | undefined, date: LocalDate): TaskReading {
  if (markdown === undefined) return { kind: 'unreadable', reason: 'phản hồi không có trường markdown_description' };
  if (markdown === null || markdown.trim() === '') return { kind: 'none' };

  const parsed = parseDescription(markdown);
  if (parsed.days.length === 0) {
    return { kind: 'unreadable', reason: 'mô tả không có tiêu đề ngày đọc được' };
  }

  const weekday = dayOfWeek(date);
  const suspicious = parsed.days.find((d) => d.weekdayMismatch && (d.date === date || d.claimedWeekdays.includes(weekday)));
  if (suspicious) {
    return { kind: 'unreadable', reason: `tiêu đề ngày ${suspicious.date} lệch thứ` };
  }

  const day = parsed.days.find((d) => d.date === date);
  if (day && day.lines.length > 0) return { kind: 'lines', lines: day.lines };
  if (day && day.unrecognized.length > 0) {
    return { kind: 'unreadable', reason: `ngày ${date} có dòng không đọc được` };
  }
  if (parsed.invalidHeadings.length > 0) {
    return { kind: 'unreadable', reason: `có tiêu đề ngày không hợp lệ: ${parsed.invalidHeadings.join(', ')}` };
  }
  return { kind: 'none' };
}

/**
 * Gộp kết quả của mọi task của một người. Thứ tự ưu tiên `Có` > `Lỗi đọc` > `Không`.
 * Không có task nào và không có lỗi API thì là `Không`.
 */
export function mergeReadings(
  readings: { taskId: string; reading: TaskReading }[],
  failure: LogworkReadError | null,
): DailyLogwork {
  const lines = readings.flatMap((r) => (r.reading.kind === 'lines' ? r.reading.lines : []));
  if (lines.length > 0) {
    // sort ổn định: cùng giờ thì giữ thứ tự đầu vào
    lines.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    return { status: 'Có', lines, error: null };
  }

  const problems: string[] = [];
  for (const r of readings) {
    if (r.reading.kind === 'unreadable') problems.push(`task ${r.taskId}: ${r.reading.reason}`);
  }
  if (failure) problems.push(failure.message);
  if (problems.length > 0) return { status: 'Lỗi đọc', lines: [], error: problems.join('; ') };

  return { status: 'Không', lines: [], error: null };
}
