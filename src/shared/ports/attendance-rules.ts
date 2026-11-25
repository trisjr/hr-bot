import type { AttendanceRecord } from '../model/attendance.js';
import type { Employee } from '../model/employee.js';
import type { Holiday, Leave } from '../model/leave.js';
import type { HrRequest } from '../model/request.js';
import type { LocalDate, LocalTime } from '../time.js';

export interface ShiftConfig {
  morning: { start: LocalTime; end: LocalTime };
  afternoon: { start: LocalTime; end: LocalTime };
  onTimeWindowMinutes: number;
}

export interface DayInput {
  now: Date;
  workDate: LocalDate;
  goLiveDate: LocalDate;
  employee: Employee;
  record: AttendanceRecord | null;
  /** Chỉ của người đó, ngày đó. */
  leaves: Leave[];
  holiday: Holiday | null;
  /** Chỉ của người đó, ngày đó. */
  requests: HrRequest[];
  shifts: ShiftConfig;
}

export type DayResult = Pick<
  AttendanceRecord,
  | 'shift1Status'
  | 'shift2Status'
  | 'dailyCode'
  | 'lateMinutes'
  | 'earlyMinutes'
  | 'shortfallMinutes'
  | 'otMinutes'
  | 'isCompensated'
>;

export interface GraceCheckInput {
  lateMinutes: number;
  /** Có báo trước (`/baomuon`) hoặc nhập lý do lúc bấm thẻ muộn. */
  hasReason: boolean;
  /** Các đơn `LATE_GRACE` của người đó trong tuần Thứ 2 đến CN. */
  weekRequests: HrRequest[];
  /** Bỏ qua đơn này khi đếm, dùng lúc kiểm tra lại khi duyệt. */
  excludeRequestId: string | null;
}

export type OtDayType = 'Ngày thường' | 'Cuối tuần' | 'Ngày lễ';

/** Hàm thuần, cài bởi `attendance-rules`. */
export interface AttendanceRules {
  computeDay(input: DayInput): DayResult;
  /** Số công bị trừ (bội số của 0.25) từ tổng phút thiếu hụt lũy kế của tháng. */
  monthlyDeduction(totalShortfallMinutes: number): number;
  /** 10:00 của ngày làm việc kế tiếp. */
  explanationDeadline(workDate: LocalDate, holidays: LocalDate[]): Date;
  isGraceEligible(input: GraceCheckInput): boolean;
  isWorkingDay(date: LocalDate, holidays: LocalDate[]): boolean;
  classifyOtDay(date: LocalDate, holidays: LocalDate[]): OtDayType;
}
