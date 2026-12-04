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

/** Nhận người theo `personnelId`. Nguồn logwork tự đổi sang mã riêng của nó (ClickUp user id...). */
export interface LogworkSource {
  getDailyLogwork(personnelId: string, date: LocalDate): Promise<DailyLogwork>;
  /** Khóa của kết quả là `personnelId`. Đọc nguồn lỗi thì reject, không trả số 0. */
  getWeeklyTaskCounts(personnelIds: string[], week: IsoWeek): Promise<WeeklyTaskCounts>;
}
