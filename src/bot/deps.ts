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
  config: Pick<Config, 'shifts' | 'goLiveDate' | 'reports'>;
}

/** Kết quả một lượt bấm: thẻ mới thay thẻ cũ, hoặc một dòng thông báo. */
export type CardResult = { kind: 'card'; card: Card } | { kind: 'message'; text: string };

export type Reply = (content: { text: string } | { card: Card }) => Promise<void>;

export const cardResult = (card: Card): CardResult => ({ kind: 'card', card });
