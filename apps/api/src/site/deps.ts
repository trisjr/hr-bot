import type { BotDeps } from '../bot/deps.js';
import type { ReportBuilder, ReportDatasetLoader } from '../shared/ports/reports.js';

/** Mọi thứ trang site cần: handler của `src/bot/` cùng bộ dựng báo cáo. */
export type SiteDeps = BotDeps & { reports: ReportBuilder; loader: ReportDatasetLoader };
