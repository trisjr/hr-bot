import type { BotDeps } from '../bot/deps.js';
import type { ExportReader } from '../shared/ports/export-store.js';
import type { HrDataWriter } from '../shared/ports/hr-writer.js';
import type { UnitRepo } from '../shared/ports/repos.js';
import type { ReportBuilder, ReportDatasetLoader } from '../shared/ports/reports.js';

/**
 * Mọi thứ trang site cần: handler của `src/bot/`, bộ dựng báo cáo, bộ đọc file xuất công, và chỗ ghi nhân viên
 * của trang Nhân viên (`refreshCache` để bot thấy ngay người vừa thêm), danh mục Unit.
 */
export type SiteDeps = BotDeps & {
  reports: ReportBuilder;
  loader: ReportDatasetLoader;
  exportReader: ExportReader;
  hrWriter: Pick<HrDataWriter, 'upsertEmployee'>;
  units: UnitRepo;
  refreshCache: () => Promise<void>;
};
