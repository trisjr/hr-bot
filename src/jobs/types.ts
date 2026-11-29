import type { BotDeps } from '../bot/deps.js';
import type { ReportBuilder, ReportDatasetLoader } from '../shared/ports/reports.js';
import type { RescanLeaves } from '../shared/ports/rescan.js';

/**
 * Phần phụ thuộc của jobs. `cards` phải là `LoggingCardSender` (nhật ký thẻ là nguồn chống gửi trùng,
 * design mục 5). `rescanLeaves` do chính jobs cài nên không nằm ở đây.
 */
export type JobDeps = Omit<BotDeps, 'rescanLeaves'> & {
  reports: ReportBuilder;
  loader: ReportDatasetLoader;
  /** Làm mới cache từ SharePoint; test không cần cache thì truyền hàm rỗng. */
  refreshCache: () => Promise<void>;
};

export interface Jobs {
  /** Chạy tuần tự mọi slot có `at ≤ now < until` mà process này chưa chạy; không chạy chồng với chính nó. */
  tick(): Promise<void>;
  /** Làm mới cache, phát hiện lỡ khung, `tick()`, rồi tính lại toàn bộ khoảng ngày còn mở. */
  bootstrap(): Promise<void>;
  rescanLeaves: RescanLeaves;
  start(): void;
  stop(): Promise<void>;
}
