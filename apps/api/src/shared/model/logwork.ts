import type { LocalDate } from '../time.js';

/** Trạng thái một dòng logwork nhập trên site (ADR 0003). */
export const LOGWORK_ENTRY_STATUSES = ['Done', 'In Progress'] as const;
export type LogworkEntryStatus = (typeof LOGWORK_ENTRY_STATUSES)[number];

/** Một dòng logwork nhân viên nhập trên site (ADR 0003). Không có giờ; thứ tự trong ngày là thứ tự thêm. */
export interface LogworkEntry {
  lineId: string;
  personnelId: string;
  workDate: LocalDate;
  /** Hạng mục, một giá trị của `config.logwork.categories`. */
  category: string;
  content: string;
  status: LogworkEntryStatus;
}

/** Các trường người nhập sửa được. */
export type LogworkEntryFields = Pick<LogworkEntry, 'category' | 'content' | 'status'>;

/** Khóa một dòng: chỉ khớp dòng của đúng người, đúng ngày. */
export type LogworkEntryKey = Pick<LogworkEntry, 'lineId' | 'personnelId' | 'workDate'>;

/** Logwork ngày `workDate` là các dòng nhập trên site, không đọc ClickUp: từ ngày cutover (ADR 0003). */
export function logworkEnteredOnSite(cutoverDate: LocalDate | null, workDate: LocalDate): boolean {
  return cutoverDate !== null && workDate >= cutoverDate;
}
