import type { Employee } from '../model/employee.js';
import type { IsoWeek, LocalDate, LocalTime } from '../time.js';

export interface LogworkLine {
  /** `null`: dòng nhập trên site, không có giờ (ADR 0003). */
  time: LocalTime | null;
  category: string;
  content: string;
  status: string;
}

/**
 * `Có`: có dòng logwork cho ngày đó. `Không`: có task nhưng ngày đó không có dòng nào
 * (hoặc không có task). `Lỗi đọc`: không đọc được định dạng hoặc gọi API lỗi, `error` ghi lý do.
 */
export interface DailyLogwork {
  status: 'Có' | 'Không' | 'Lỗi đọc';
  lines: LogworkLine[];
  error: string | null;
}

export type WeeklyTaskCounts = Record<string, { done: number; inProgress: number }>;

/** Nhận người là `Employee`. Nguồn logwork tự lấy mã riêng của nó (ClickUp user id...) từ đó. */
export interface LogworkSource {
  getDailyLogwork(employee: Employee, date: LocalDate): Promise<DailyLogwork>;
  /** Khóa của kết quả là `personnelId`. Đọc nguồn lỗi thì reject, không trả số 0. */
  getWeeklyTaskCounts(employees: Employee[], week: IsoWeek): Promise<WeeklyTaskCounts>;
}
