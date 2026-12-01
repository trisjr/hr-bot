import type { ExportStore } from './export-store.js';
import type {
  AdjustmentLogRepo,
  AttendanceRepo,
  BotStateRepo,
  EmployeeRepo,
  HolidayRepo,
  LeaveRepo,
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
  botState: BotStateRepo;
  notifications: NotificationRepo;
  exportStore: ExportStore;
}
