import type { LocalDate } from '../time.js';

/** Trạng thái một dòng logwork nhập trên site (ADR 0003). */
export const LOGWORK_ENTRY_STATUSES = ['Done', 'In Progress'] as const;
export type LogworkEntryStatus = (typeof LOGWORK_ENTRY_STATUSES)[number];

/** Một dòng logwork nhân viên nhập trên site (ADR 0003). Không có giờ; thứ tự trong ngày là thứ tự thêm. */
export interface LogworkEntry {
  lineId: string;
  personnelId: string;
  workDate: LocalDate;
  /**
   * Tên hạng mục lúc ghi dòng (`LogworkCategory.name`). Lưu chữ, không lưu id: đổi tên hay ngừng dùng hạng mục
   * không đổi các dòng đã có.
   */
  category: string;
  content: string;
  status: LogworkEntryStatus;
}

/** Các trường người nhập sửa được. */
export type LogworkEntryFields = Pick<LogworkEntry, 'category' | 'content' | 'status'>;

/** Khóa một dòng: chỉ khớp dòng của đúng người, đúng ngày. */
export type LogworkEntryKey = Pick<LogworkEntry, 'lineId' | 'personnelId' | 'workDate'>;

/** Hạng mục logwork, Admin quản lý trên site (issue #67). Ngừng dùng thì `active = false`, không bao giờ xóa. */
export interface LogworkCategory {
  id: string;
  name: string;
  active: boolean;
}

/** Tên các hạng mục đang dùng, giữ thứ tự: danh sách form thêm dòng hiện và danh sách lượt ghi chấp nhận. */
export const activeCategoryNames = (categories: LogworkCategory[]): string[] =>
  categories.filter((c) => c.active).map((c) => c.name);

/** Gợi ý của form thêm dòng logwork một ngày (#59). Bấm một dòng thì form điền sẵn hạng mục và nội dung. */
export interface LogworkSuggestion {
  /** Ngày có logwork gần nhất trước ngày của form. */
  from: LocalDate;
  /** Theo thứ tự thêm. */
  lines: Pick<LogworkEntry, 'category' | 'content'>[];
}

/**
 * Gợi ý cho ngày đang có các dòng `entries`, từ các dòng `previous` của ngày có logwork gần nhất trước nó (#59): các dòng
 * In Progress có hạng mục đang dùng (`active`), bỏ dòng ngày đó đã có (cùng hạng mục và nội dung). Không còn dòng nào
 * thì `null`.
 */
export function suggestionOf(previous: LogworkEntry[], active: string[], entries: LogworkEntry[]): LogworkSuggestion | null {
  const lines = previous
    .filter((p) => p.status === 'In Progress' && active.includes(p.category))
    .filter((p) => !entries.some((e) => e.category === p.category && e.content === p.content))
    .map(({ category, content }) => ({ category, content }));
  return lines.length === 0 ? null : { from: previous[0]!.workDate, lines };
}

/** Ngày `workDate` nhập logwork trên site: từ ngày cutover (ADR 0003). Ngày trước đó giữ `LogworkStatus` đã lưu. */
export function logworkEnteredOnSite(cutoverDate: LocalDate | null, workDate: LocalDate): boolean {
  return cutoverDate !== null && workDate >= cutoverDate;
}
