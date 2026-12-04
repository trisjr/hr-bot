import type { LogworkLine } from '../../shared/ports/logwork.js';
import { dayOfWeek, parseLocalDate, parseLocalTime } from '../../shared/time.js';
import type { LocalDate, LocalTime } from '../../shared/time.js';

/** Dòng logwork đọc từ ClickUp: luôn có giờ. */
export type ClickUpLine = LogworkLine & { time: LocalTime };

export interface ParsedDay {
  date: LocalDate;
  /** Thứ ghi ở tiêu đề không khớp với thứ thật của ngày. */
  weekdayMismatch: boolean;
  /** Thứ (1 = Thứ 2 ... 7 = Chủ nhật) mà các tiêu đề của ngày này ghi, theo `dayOfWeek`. */
  claimedWeekdays: number[];
  lines: ClickUpLine[];
  /** Dòng cấp cao nhất không đọc được (nguyên văn, đã gỡ escape). */
  unrecognized: string[];
}

export interface ParsedDescription {
  days: ParsedDay[];
  /** Tiêu đề trông như tiêu đề ngày nhưng ngày không hợp lệ. */
  invalidHeadings: string[];
}

const HEADING_LIKE_RE = /^(?:Thứ\s*\d+|Chủ\s*nhật|CN)\s*\(.*\)\s*:?$/i;
// Tiêu đề viết lạ ("Thứ Tư (2026-11-25)", "Thứ 4 - 2026-11-25:"): bắt đầu bằng tên thứ rồi có một ngày.
// "Thứ" phải đi với số hoặc tên thứ để dòng như "Thứ tự ưu tiên ..." không bị coi là tiêu đề.
const WEEKDAY_START_RE = /^(?:Thứ\s*(?:\d+|hai|ba|tư|bốn|năm|sáu|bảy)|Chủ\s*nhật|CN)(?![\p{L}\d])/iu;
const DATE_IN_TEXT_RE = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4}/;

function looksLikeStrictHeading(text: string): boolean {
  return HEADING_LIKE_RE.test(text);
}
function looksLikeLooseHeading(text: string): boolean {
  return WEEKDAY_START_RE.test(text) && DATE_IN_TEXT_RE.test(text);
}
const HEADING_RE = /^(?:Thứ\s*(\d+)|(Chủ\s*nhật|CN))\s*\(\s*(\d{4}-\d{2}-\d{2})\s*\)\s*:?$/i;
const LINE_RE = /^\[(\d{1,2}:\d{2})\]\s*(.*)$/;
const STATUS_RE = /\(\s*Status\s*:\s*([^)]*?)\s*\)\s*$/i;
const SEPARATOR_RE = /\s[—–]\s/;
const RULE_RE = /^([-*_])(\s*\1){2,}$/;

function unescapeMarkdown(s: string): string {
  return s.replace(/\\([[\]()\-*#_.!`~>|{}+])/g, '$1');
}

function indentOf(raw: string): number {
  let width = 0;
  for (const ch of raw) {
    if (ch === ' ') width += 1;
    else if (ch === '\t') width += 4;
    else break;
  }
  return width;
}

function expectedWeekday(label: RegExpExecArray): number | null {
  if (label[2]) return 7;
  const n = Number(label[1]);
  if (n < 2 || n > 8) return null;
  // Thứ 2 là Thứ Hai (dayOfWeek 1), ..., Thứ 7 là Thứ Bảy (6); "Thứ 8" là Chủ nhật (7).
  return n - 1;
}

function parseMainLine(text: string): ClickUpLine | null {
  const m = LINE_RE.exec(text);
  if (!m) return null;
  let time;
  try {
    time = parseLocalTime(m[1]!.padStart(5, '0'));
  } catch {
    return null;
  }
  let rest = m[2]!.trim();
  let status = '';
  const s = STATUS_RE.exec(rest);
  if (s) {
    status = s[1]!.trim();
    rest = rest.slice(0, s.index).trim();
  }
  const sep = SEPARATOR_RE.exec(rest);
  if (!sep) return null;
  const category = rest.slice(0, sep.index).trim();
  const content = rest.slice(sep.index + sep[0].length).trim();
  if (category === '' || content === '') return null;
  return { time, category, content, status };
}

/**
 * Đọc phần mô tả markdown của task logwork. Dòng con (thụt sâu hơn dòng cha) bị bỏ qua.
 * Tiêu đề viết lạ ở mức thụt lề của tiêu đề hoặc dòng chính thì kết thúc ngày; ở dòng con thì không xét.
 * Dòng cấp cao nhất không nhận ra được gom vào `unrecognized` của ngày hiện tại;
 * trước tiêu đề đầu tiên thì bỏ.
 */
export function parseDescription(markdown: string): ParsedDescription {
  const days = new Map<LocalDate, ParsedDay>();
  const invalidHeadings: string[] = [];
  let current: ParsedDay | null = null;
  let topIndent: number | null = null;

  for (const raw of markdown.normalize('NFC').split(/\r?\n/)) {
    if (raw.trim() === '') continue;
    const indent = indentOf(raw);
    const text = unescapeMarkdown(raw.trim());

    const headingText = text
      .replace(/^[-*+]\s+/, '')
      .replace(/^#{1,6}\s*/, '')
      .replace(/^\*\*(.*)\*\*$/, '$1')
      .trim();
    // Dòng thụt sâu hơn dòng chính của ngày đang đọc là ghi chú con: chỉ dạng tiêu đề viết lạ
    // ("Thứ 2 tuần sau 2026-12-01 họp review") mới được miễn. Dạng `Thứ N (...)` vẫn là tiêu đề ở mọi mức thụt lề.
    const isSubNote = current !== null && topIndent !== null && indent > topIndent;
    if (looksLikeStrictHeading(headingText) || (looksLikeLooseHeading(headingText) && !isSubNote)) {
      current = null;
      topIndent = null;
      const m = HEADING_RE.exec(headingText);
      const weekday = m ? expectedWeekday(m) : null;
      let date: LocalDate | null = null;
      if (m && weekday !== null) {
        try {
          date = parseLocalDate(m[3]!);
        } catch {
          date = null;
        }
      }
      if (!m || weekday === null || date === null) {
        invalidHeadings.push(headingText);
        continue;
      }
      const mismatch = dayOfWeek(date) !== weekday;
      const existing = days.get(date);
      if (existing) {
        existing.weekdayMismatch ||= mismatch;
        if (!existing.claimedWeekdays.includes(weekday)) existing.claimedWeekdays.push(weekday);
        current = existing;
      } else {
        current = { date, weekdayMismatch: mismatch, claimedWeekdays: [weekday], lines: [], unrecognized: [] };
        days.set(date, current);
      }
      continue;
    }

    if (current === null) continue;
    if (topIndent !== null && indent > topIndent) continue;
    topIndent = indent;
    if (RULE_RE.test(text)) continue;

    const body = text.replace(/^[-*+]\s+/, '');
    const line = parseMainLine(body);
    if (line) current.lines.push(line);
    else current.unrecognized.push(body);
  }

  return { days: [...days.values()], invalidHeadings };
}
