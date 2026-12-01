import type { AttendanceRules, ShiftConfig } from '../shared/ports/attendance-rules.js';
import type { ExportStore } from '../shared/ports/export-store.js';
import type { MonthlyExporter, ReportDatasetLoader } from '../shared/ports/reports.js';
import type { LocalDate } from '../shared/time.js';
import { monthlyWindow } from '../reports/window.js';
import { exportFileName } from './file-name.js';
import { buildMonthRows } from './month-rows.js';
import { writeWorkbook } from './workbook.js';

export interface MonthlyExporterDeps {
  loader: ReportDatasetLoader;
  rules: AttendanceRules;
  shifts: ShiftConfig;
  goLiveDate: LocalDate;
  store: ExportStore;
}

/**
 * Đọc dữ liệu hiện tại, dựng bảng công, ghi Excel rồi lưu qua `ExportStore` (design 12). Job chốt
 * công tháng và `/xuatcong` cùng gọi hàm này. Luôn tính lại từ dữ liệu hiện tại, mỗi lần một file
 * mới. Lỗi của `store` (kể cả trùng tên) được ném lại, không nuốt.
 */
export function createMonthlyExporter(deps: MonthlyExporterDeps): MonthlyExporter {
  const { loader, rules, shifts, goLiveDate, store } = deps;
  return {
    async export(month, now) {
      const { from, to } = monthlyWindow(month, now);
      const dataset = await loader.load(from, to);
      const rows = buildMonthRows({ dataset, month, now, rules, shifts, goLiveDate });
      const bytes = await writeWorkbook(rows, month);
      const fileName = exportFileName(month, now);
      const { url } = await store.save(fileName, bytes);
      return { fileName, url };
    },
  };
}
