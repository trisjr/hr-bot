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

/** Logwork ngày `workDate` là các dòng nhập trên site, không đọc ClickUp: từ ngày cutover (ADR 0003). */
export function logworkEnteredOnSite(cutoverDate: LocalDate | null, workDate: LocalDate): boolean {
  return cutoverDate !== null && workDate >= cutoverDate;
}
