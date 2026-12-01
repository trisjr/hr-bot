import type { BotDeps } from '../bot/deps.js';
import type { ExportReader } from '../shared/ports/export-store.js';
import type { ReportBuilder, ReportDatasetLoader } from '../shared/ports/reports.js';

/** Mọi thứ trang site cần: handler của `src/bot/`, bộ dựng báo cáo và bộ đọc file xuất công. */
export type SiteDeps = BotDeps & { reports: ReportBuilder; loader: ReportDatasetLoader; exportReader: ExportReader };
