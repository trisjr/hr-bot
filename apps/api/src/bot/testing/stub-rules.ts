// Chỉ test dùng: domain giả để test việc điều phối của bot, không test quy tắc.
import type { LogworkStatus, ShiftName } from '../../shared/model/attendance.js';
import type {
  AttendanceRules,
  DayDetail,
  DayInput,
  DayResult,
  GraceCheckInput,
  LogworkStatusInput,
  OtDayType,
  ShiftConfig,
} from '../../shared/ports/attendance-rules.js';
import { addDays, dayOfWeek, instantAt, parseLocalTime, type LocalDate } from '../../shared/time.js';

export class StubRules implements AttendanceRules {
  readonly calls: { method: string; input: unknown }[] = [];

  dayResult: DayResult = {
    shift1Status: null,
    shift2Status: null,
    dailyCode: null,
    lateMinutes: 0,
    earlyMinutes: 0,
    shortfallMinutes: 0,
    otMinutes: 0,
    isCompensated: false,
  };
  lateMinutes: (shift: ShiftName, punchIn: Date) => number = () => 0;
  graceEligible: (i: GraceCheckInput) => boolean = (i) => i.lateMinutes < 30;
  logworkStatus: LogworkStatus = 'Có';
  /** `null`: 10:00 ngày hôm sau. */
  deadline: Date | null = null;
  workingDay: (d: LocalDate, holidays: LocalDate[]) => boolean = (d, holidays) =>
    dayOfWeek(d) <= 5 && !holidays.includes(d);
  /** `null`: suy từ ngày lễ và cuối tuần. */
  otDay: OtDayType | null = null;

  private record(method: string, input: unknown): void {
    this.calls.push({ method, input: structuredClone(input) });
  }

  callsOf(method: string): unknown[] {
    return this.calls.filter((c) => c.method === method).map((c) => c.input);
  }

  computeDay(input: DayInput): DayResult {
    this.record('computeDay', input);
    return { ...this.dayResult };
  }

  describeDay(): DayDetail {
    throw new Error('not used by bot');
  }

  shiftLateMinutes(workDate: LocalDate, shift: ShiftName, punchIn: Date, shifts: ShiftConfig): number {
    this.record('shiftLateMinutes', { workDate, shift, punchIn, shifts });
    return this.lateMinutes(shift, punchIn);
  }

  logworkStatusOf(input: LogworkStatusInput): LogworkStatus {
    this.record('logworkStatusOf', input);
    return this.logworkStatus;
  }

  monthlyDeduction(): number {
    throw new Error('not used by bot');
  }

  explanationDeadline(workDate: LocalDate, holidays: LocalDate[]): Date {
    this.record('explanationDeadline', { workDate, holidays });
    return this.deadline ?? instantAt(addDays(workDate, 1), parseLocalTime('10:00'));
  }

  isGraceEligible(input: GraceCheckInput): boolean {
    this.record('isGraceEligible', input);
    return this.graceEligible(input);
  }

  isWorkingDay(date: LocalDate, holidays: LocalDate[]): boolean {
    this.record('isWorkingDay', { date, holidays });
    return this.workingDay(date, holidays);
  }

  classifyOtDay(date: LocalDate, holidays: LocalDate[]): OtDayType {
    this.record('classifyOtDay', { date, holidays });
    if (this.otDay !== null) return this.otDay;
    if (holidays.includes(date)) return 'Ngày lễ';
    return dayOfWeek(date) >= 6 ? 'Cuối tuần' : 'Ngày thường';
  }
}
