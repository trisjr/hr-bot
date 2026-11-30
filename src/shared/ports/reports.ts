import type { AdjustmentLog } from '../model/adjustment-log.js';
import type { AttendanceRecord } from '../model/attendance.js';
import type { Employee } from '../model/employee.js';
import type { Holiday, Leave } from '../model/leave.js';
import type { NotificationEntry } from '../model/notification.js';
import type { HrRequest } from '../model/request.js';
import type { IsoWeek, LocalDate } from '../time.js';
import type { WeeklyTaskCounts } from './logwork.js';

/** Cấu trúc chung của mọi báo cáo; trang báo cáo trên site dựng từ cấu trúc này. */
export interface ReportDocument {
  title: string;
  sections: ReportSection[];
}

export type ReportSection =
  | { kind: 'metrics'; heading: string; items: { label: string; value: string }[] }
  | {
      kind: 'list';
      heading: string;
      emptyText: string;
      /** `approvalRequestId` khác null thì thẻ có nút duyệt 1 chạm cho đơn đó. */
      items: { text: string; approvalRequestId: string | null }[];
    }
  | { kind: 'table'; heading: string; columns: string[]; rows: string[][] };

export type ReportAudience = { role: 'Admin' } | { role: 'Head'; unit: string } | { role: 'CEO' };

export interface ReportDataset {
  from: LocalDate;
  to: LocalDate;
  employees: Employee[];
  records: AttendanceRecord[];
  leaves: Leave[];
  holidays: Holiday[];
  requests: HrRequest[];
  logs: AdjustmentLog[];
  notifications: NotificationEntry[];
}

export interface ReportContext {
  now: Date;
  goLiveDate: LocalDate;
}

/** Hàm thuần, cài bởi `reports-export`. */
export interface ReportBuilder {
  daily(
    audience: ReportAudience,
    dataset: ReportDataset,
    date: LocalDate,
    ctx: ReportContext,
  ): ReportDocument;
  /**
   * `dataset` phải phủ tuần đang báo cáo và 2 tuần liền trước. Phần trước `goLiveDate`
   * coi là chưa có dữ liệu. `taskCounts = null` khi đọc ClickUp lỗi: báo cáo hiện
   * "không đọc được ClickUp", không hiện 0.
   */
  weekly(
    audience: ReportAudience,
    dataset: ReportDataset,
    week: IsoWeek,
    ctx: ReportContext,
    taskCounts: WeeklyTaskCounts | null,
  ): ReportDocument;
}

/** Cài bởi `reports-export`, đọc qua các repo. */
export interface ReportDatasetLoader {
  load(from: LocalDate, to: LocalDate): Promise<ReportDataset>;
}

/** Cài bởi `reports-export`: đọc dữ liệu, sinh Excel, lưu qua `ExportStore`. */
export interface MonthlyExporter {
  export(month: { year: number; month: number }, now: Date): Promise<{ fileName: string; url: string }>;
}
