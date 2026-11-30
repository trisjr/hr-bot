import type { AttendanceRules, ShiftConfig } from '../shared/ports/attendance-rules.js';
import type { WeeklyTaskCounts } from '../shared/ports/logwork.js';
import type {
  ReportAudience,
  ReportBuilder,
  ReportContext,
  ReportDataset,
  ReportDocument,
} from '../shared/ports/reports.js';
import type { IsoWeek, LocalDate } from '../shared/time.js';
import { adminDailyData, renderAdminDaily } from './daily/admin.js';
import { ceoDailyData, renderCeoDaily } from './daily/ceo.js';
import { headDailyData, renderHeadDaily } from './daily/head.js';
import type { ReportInput, WeeklyInput } from './input.js';
import { adminWeeklyData, renderAdminWeekly } from './weekly/admin.js';
import { ceoWeeklyData, renderCeoWeekly } from './weekly/ceo.js';
import { headWeeklyData, renderHeadWeekly } from './weekly/head.js';

export interface ReportBuilderDeps {
  rules: AttendanceRules;
  shifts: ShiftConfig;
}

/** Chọn bộ dựng báo cáo theo `audience.role`; mọi báo cáo là hàm thuần trên `ReportDataset`. */
export function createReportBuilder(deps: ReportBuilderDeps): ReportBuilder {
  const { rules, shifts } = deps;
  return {
    daily(
      audience: ReportAudience,
      dataset: ReportDataset,
      date: LocalDate,
      ctx: ReportContext,
    ): ReportDocument {
      const input: ReportInput = { audience, dataset, ctx, rules, shifts };
      switch (audience.role) {
        case 'Admin':
          return renderAdminDaily(adminDailyData(input, date));
        case 'Head':
          return renderHeadDaily(headDailyData(input, date));
        case 'CEO':
          return renderCeoDaily(ceoDailyData(input, date));
      }
    },
    weekly(
      audience: ReportAudience,
      dataset: ReportDataset,
      week: IsoWeek,
      ctx: ReportContext,
      taskCounts: WeeklyTaskCounts | null,
    ): ReportDocument {
      const input: WeeklyInput = { audience, dataset, ctx, rules, shifts, week, taskCounts };
      switch (audience.role) {
        case 'Admin':
          return renderAdminWeekly(adminWeeklyData(input));
        case 'Head':
          return renderHeadWeekly(headWeeklyData(input));
        case 'CEO':
          return renderCeoWeekly(ceoWeeklyData(input));
      }
    },
  };
}
