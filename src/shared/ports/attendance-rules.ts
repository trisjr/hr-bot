import type { AttendanceRecord, LogworkStatus, ShiftName } from '../model/attendance.js';
import type { Employee } from '../model/employee.js';
import type { Leave } from '../model/leave.js';
import type { HrRequest } from '../model/request.js';
import type { LocalDate, LocalTime } from '../time.js';
import type { DailyLogwork } from './logwork.js';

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
  /** Mọi ngày lễ trong [`workDate`, `workDate + 31`], để tính hạn giải trình. */
  holidays: LocalDate[];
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
  /** Ngày của lượt muộn; domain tự lọc `weekRequests` theo tuần Thứ 2 đến CN chứa ngày này. */
  workDate: LocalDate;
  lateMinutes: number;
  /** Có báo trước (`/baomuon`) hoặc nhập lý do lúc bấm thẻ muộn. */
  hasReason: boolean;
  /** Các đơn của người đó quanh `workDate` (ít nhất [`workDate − 6`, `workDate + 6`]), mọi loại. */
  weekRequests: HrRequest[];
  /** Bỏ qua đơn này khi đếm, dùng lúc kiểm tra lại khi duyệt. */
  excludeRequestId: string | null;
}

export type OtDayType = 'Ngày thường' | 'Cuối tuần' | 'Ngày lễ';

/** Mã của một ca trong bảng công. `null`: ca đang mở, chưa tới, hoặc Thứ 7/CN không phải ngày lễ. */
export type ShiftCell = 'X' | 'P' | 'Ô' | 'KL' | 'L' | 'Ro' | 'Chờ' | '—' | null;

export type Violation = 'LATE_NOT_GRACED' | 'EARLY_LEAVE' | 'MISSING_DATA' | 'NO_LOGWORK';

export interface ShiftDetail {
  cell: ShiftCell;
  lateMinutes: number;
  earlyMinutes: number;
  graced: boolean;
  /** Chỉ `LATE_NOT_GRACED`, `EARLY_LEAVE`, `MISSING_DATA`. */
  violations: Violation[];
}

export interface DayDetail {
  morning: ShiftDetail;
  afternoon: ShiftDetail;
  /** Chỉ `NO_LOGWORK`. */
  dayViolations: Violation[];
  otDayType: OtDayType | null;
}

export interface LogworkStatusInput {
  employee: Employee;
  /** `null` khi không có kết quả đọc ClickUp. */
  daily: DailyLogwork | null;
  /** Chỉ của người đó, ngày đó. */
  leaves: Leave[];
  /** Chỉ của người đó, ngày đó. */
  requests: HrRequest[];
}

/** Hàm thuần, cài bởi `attendance-rules`. */
export interface AttendanceRules {
  computeDay(input: DayInput): DayResult;
  /** Ô từng ca và vi phạm, cùng nguồn tính với `computeDay`. */
  describeDay(input: DayInput): DayDetail;
  /** Số phút muộn của một mốc In (làm tròn xuống theo phút); 0 là đúng giờ. */
  shiftLateMinutes(workDate: LocalDate, shift: ShiftName, punchIn: Date, shifts: ShiftConfig): number;
  logworkStatusOf(input: LogworkStatusInput): LogworkStatus;
  /** Số công bị trừ (bội số của 0.25) từ tổng phút thiếu hụt lũy kế của tháng. */
  monthlyDeduction(totalShortfallMinutes: number): number;
  /** 10:00 của ngày làm việc kế tiếp. */
  explanationDeadline(workDate: LocalDate, holidays: LocalDate[]): Date;
  isGraceEligible(input: GraceCheckInput): boolean;
  isWorkingDay(date: LocalDate, holidays: LocalDate[]): boolean;
  classifyOtDay(date: LocalDate, holidays: LocalDate[]): OtDayType;
}
