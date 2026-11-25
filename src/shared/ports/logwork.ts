import type { IsoWeek, LocalDate, LocalTime } from '../time.js';

export interface LogworkLine {
  time: LocalTime;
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

export interface LogworkSource {
  getDailyLogwork(clickUpUserId: string, date: LocalDate): Promise<DailyLogwork>;
  /** Khóa của kết quả là `clickUpUserId`. Gọi ClickUp lỗi thì reject, không trả số 0. */
  getWeeklyTaskCounts(clickUpUserIds: string[], week: IsoWeek): Promise<WeeklyTaskCounts>;
}
