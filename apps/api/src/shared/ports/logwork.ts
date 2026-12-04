import type { Employee } from '../model/employee.js';
import type { LocalDate, LocalTime } from '../time.js';

export interface LogworkLine {
  /** `null`: dòng nhập trên site, không có giờ (ADR 0003). */
  time: LocalTime | null;
  category: string;
  content: string;
  status: string;
}

/** `Có`: ngày đó có ít nhất một dòng logwork. `Không`: không có dòng nào. */
export interface DailyLogwork {
  status: 'Có' | 'Không';
  lines: LogworkLine[];
}

/** Logwork một người một ngày, đọc từ các dòng nhập trên site (ADR 0003). */
export interface LogworkSource {
  getDailyLogwork(employee: Employee, date: LocalDate): Promise<DailyLogwork>;
}
