import type { ExportStore } from './export-store.js';
import type {
  AdjustmentLogRepo,
  AttendanceRepo,
  BotStateRepo,
  EmployeeRepo,
  HolidayRepo,
  LeaveRepo,
  LogworkEntryRepo,
  NotificationRepo,
  RequestRepo,
} from './repos.js';

/** Mọi repo service dùng, không phụ thuộc nơi lưu. */
export interface AppRepos {
  employees: EmployeeRepo;
  leaves: LeaveRepo;
  holidays: HolidayRepo;
  attendance: AttendanceRepo;
  requests: RequestRepo;
  logs: AdjustmentLogRepo;
  logworkEntries: LogworkEntryRepo;
  botState: BotStateRepo;
  notifications: NotificationRepo;
  exportStore: ExportStore;
}
