import type { LocalDate } from '../time.js';
import type { Unit } from './unit.js';

export type ShiftName = 'Sáng' | 'Chiều';

export type ShiftStatus =
  | 'Đúng giờ'
  | 'Muộn'
  | 'Nghỉ phép (P)'
  | 'Nghỉ ốm (Ô)'
  | 'Nghỉ không lương (KL)'
  | 'Nghỉ lễ (L)'
  | 'Vắng (Ro)';

export type SourceAudit = 'Tự bấm Teams' | 'ADMIN_PROXY';

export type LogworkStatus = 'Có' | 'Không' | 'Đã giải trình' | 'Lỗi đọc' | 'Không áp dụng';

export type AttendanceFlag = 'AUTO_OUT_MORNING';

/** Một item của `HR_Attendance_Records`: mỗi người mỗi ngày 1 item, khóa là `recordId`. */
export interface AttendanceRecord {
  /** Cột `Title`, dạng `ATT-YYYYMMDD-<PersonnelID>`. */
  recordId: string;
  workDate: LocalDate;
  personnelId: string;
  fullName: string;
  /** Unit của người đó tại ngày này. */
  unit: Unit | null;
  inMorning: Date | null;
  outMorning: Date | null;
  inAfternoon: Date | null;
  outAfternoon: Date | null;
  /** `null` khi ca đang mở. */
  shift1Status: ShiftStatus | null;
  shift2Status: ShiftStatus | null;
  /** Định dạng (`X`, `0.5X+0.5P`, ...) do `attendance-rules` quyết theo design mục 6. */
  dailyCode: string | null;
  lateMinutes: number;
  earlyMinutes: number;
  /** Phút thiếu hụt của riêng ngày này. Lũy kế tháng là tổng của trường này. */
  shortfallMinutes: number;
  isCompensated: boolean;
  logworkStatus: LogworkStatus | null;
  clickUpTasks: string | null;
  sourceAudit: SourceAudit[];
  flags: AttendanceFlag[];
}

export function recordIdOf(date: LocalDate, personnelId: string): string {
  return `ATT-${date.replaceAll('-', '')}-${personnelId}`;
}
