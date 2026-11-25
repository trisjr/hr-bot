import type {
  AdjustmentLogRepo,
  AttendanceRepo,
  BotStateRepo,
  EmployeeRepo,
  HolidayRepo,
  LeaveRepo,
  RequestRepo,
} from '../shared/ports/repos.js';
import type { ReportDataset, ReportDatasetLoader } from '../shared/ports/reports.js';
import type { LocalDate } from '../shared/time.js';

export interface LoaderRepos {
  employees: EmployeeRepo;
  leaves: LeaveRepo;
  holidays: HolidayRepo;
  attendance: AttendanceRepo;
  requests: RequestRepo;
  logs: AdjustmentLogRepo;
  botState: BotStateRepo;
}

/**
 * Đọc mọi dữ liệu báo cáo cần, song song. Các list có ngày lấy cả hai đầu của khoảng;
 * `employees` và `conversations` không lọc theo ngày. Một repo lỗi thì `load` reject,
 * không trả dataset thiếu (báo cáo thiếu dữ liệu im lặng sẽ sai công).
 */
export function createReportDatasetLoader(repos: LoaderRepos): ReportDatasetLoader {
  return {
    async load(from: LocalDate, to: LocalDate): Promise<ReportDataset> {
      const [employees, records, leaves, holidays, requests, logs, conversations] = await Promise.all([
        repos.employees.list(),
        repos.attendance.listInRange(from, to),
        repos.leaves.listInRange(from, to),
        repos.holidays.listInRange(from, to),
        repos.requests.listInRange(from, to),
        repos.logs.listInRange(from, to),
        repos.botState.listConversations(),
      ]);
      return { from, to, employees, records, leaves, holidays, requests, logs, conversations };
    },
  };
}
