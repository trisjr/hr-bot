import type { Card } from '../cards/common.js';
import type { Config } from '../shared/config.js';
import type { AttendanceRules } from '../shared/ports/attendance-rules.js';
import type { CardSender } from '../shared/ports/card-sender.js';
import type { Clock } from '../shared/ports/clock.js';
import type { LogworkSource } from '../shared/ports/logwork.js';
import type { MonthlyExporter } from '../shared/ports/reports.js';
import type {
  AdjustmentLogRepo,
  AttendanceRepo,
  BotStateRepo,
  EmployeeRepo,
  HolidayRepo,
  LeaveRepo,
  RequestRepo,
} from '../shared/ports/repos.js';
import type { RescanLeaves } from '../shared/ports/rescan.js';

export interface BotLogger {
  info(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
}

export interface BotDeps {
  clock: Clock;
  rules: AttendanceRules;
  logwork: LogworkSource;
  cards: CardSender;
  exporter: MonthlyExporter;
  rescanLeaves: RescanLeaves;
  logger: BotLogger;
  employees: EmployeeRepo;
  leaves: LeaveRepo;
  holidays: HolidayRepo;
  attendance: AttendanceRepo;
  requests: RequestRepo;
  logs: AdjustmentLogRepo;
  botState: BotStateRepo;
  config: Pick<Config, 'shifts' | 'goLiveDate' | 'site' | 'ownerEmail'>;
}

/**
 * Kết quả một lượt bấm. `card`: trạng thái mới của thẻ, thay thẻ cũ cho mọi người (B16).
 * `message`: thông báo chỉ cho người bấm, thẻ gốc giữ nguyên.
 */
export type CardResult = { kind: 'card'; card: Card } | { kind: 'message'; text: string };

export type Reply = (content: { text: string } | { card: Card }) => Promise<void>;

export const cardResult = (card: Card): CardResult => ({ kind: 'card', card });

/** Lỗi, từ chối, thẻ không hợp lệ: chỉ báo người bấm, không đổi thẻ của người khác. */
export const notice = (text: string): CardResult => ({ kind: 'message', text });
