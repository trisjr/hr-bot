import type { AttendanceRules, ShiftConfig } from '../shared/ports/attendance-rules.js';
import type { WeeklyTaskCounts } from '../shared/ports/logwork.js';
import type { ReportAudience, ReportContext, ReportDataset } from '../shared/ports/reports.js';
import type { IsoWeek } from '../shared/time.js';

/** Mọi thứ một báo cáo cần; builder là hàm thuần trên dữ liệu này. */
export interface ReportInput {
  audience: ReportAudience;
  dataset: ReportDataset;
  ctx: ReportContext;
  rules: AttendanceRules;
  shifts: ShiftConfig;
}

export interface WeeklyInput extends ReportInput {
  week: IsoWeek;
  /** `null` khi đọc ClickUp lỗi: báo cáo hiện "không đọc được ClickUp", không hiện 0. */
  taskCounts: WeeklyTaskCounts | null;
}
