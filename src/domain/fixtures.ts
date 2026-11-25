/** Dữ liệu mẫu cho test của `src/domain/`. Chỉ file test import. */
import {
  recordIdOf,
  type AttendanceRecord,
  type LogworkStatus,
  type ShiftName,
} from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { Leave, LeaveHalf, LeaveType } from '../shared/model/leave.js';
import { requestIdOf, type HrRequest, type RequestStatus, type RequestType } from '../shared/model/request.js';
import type { DayInput, ShiftConfig } from '../shared/ports/attendance-rules.js';
import { addDays, instantAt, parseLocalDate, parseLocalTime, type LocalDate } from '../shared/time.js';

export const d = parseLocalDate;
export const t = parseLocalTime;

/** Thứ 3. */
export const D = d('2026-12-08');
export const GO_LIVE = d('2026-12-07');
export const PID = 'TNM001';

export const SHIFTS: ShiftConfig = {
  morning: { start: t('08:00'), end: t('12:00') },
  afternoon: { start: t('13:30'), end: t('17:30') },
  onTimeWindowMinutes: 15,
};

/** `HH:MM` hoặc `HH:MM:SS` giờ VN của ngày `date`. */
export function at(date: LocalDate | string, time: string): Date {
  const [hh, mm, ss] = time.split(':');
  const base = instantAt(d(date), t(`${hh}:${mm}`));
  return new Date(base.getTime() + Number(ss ?? 0) * 1000);
}

export function employee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: '1',
    personnelId: PID,
    fullName: 'Nguyễn Văn A',
    email: 'a@tenomad.vn',
    unit: 'Mountain',
    role: 'Member',
    clickUpUserId: 'cu1',
    attendanceRequired: true,
    logworkRequired: true,
    active: true,
    startDate: d('2026-01-01'),
    endDate: null,
    unitHistory: null,
    ...overrides,
  };
}

export interface Punches {
  in1?: string;
  out1?: string;
  in2?: string;
  out2?: string;
  logworkStatus?: LogworkStatus | null;
  date?: LocalDate;
}

/** Bản ghi sạch: mọi trường dẫn xuất ở giá trị mặc định. Mốc giờ là giờ VN của `date` (mặc định `D`). */
export function record(p: Punches = {}, overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  const date = p.date ?? D;
  const punch = (time: string | undefined) => (time === undefined ? null : at(date, time));
  return {
    recordId: recordIdOf(date, PID),
    workDate: date,
    personnelId: PID,
    fullName: 'Nguyễn Văn A',
    unit: 'Mountain',
    inMorning: punch(p.in1),
    outMorning: punch(p.out1),
    inAfternoon: punch(p.in2),
    outAfternoon: punch(p.out2),
    shift1Status: null,
    shift2Status: null,
    dailyCode: null,
    lateMinutes: 0,
    earlyMinutes: 0,
    shortfallMinutes: 0,
    otMinutes: 0,
    isCompensated: false,
    logworkStatus: p.logworkStatus === undefined ? 'Có' : p.logworkStatus,
    clickUpTasks: null,
    sourceAudit: ['Tự bấm Teams'],
    flags: [],
    ...overrides,
  };
}

/** Ngày đủ 4 mốc đúng giờ, có thể đè từng mốc. */
export function fullDay(p: Punches = {}, overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return record({ in1: '08:00', out1: '12:00', in2: '13:30', out2: '17:30', ...p }, overrides);
}

export function leave(half: LeaveHalf, type: LeaveType, date: LocalDate = D): Leave {
  return { id: `L-${date}-${half}-${type}`, personnelId: PID, date, type, half };
}

export interface RequestOptions {
  shift?: ShiftName | null;
  workDate?: LocalDate;
  otStart?: Date | null;
  otEnd?: Date | null;
  createdAt?: Date;
  decidedAt?: Date | null;
  preNotified?: boolean;
  reason?: string;
  requestId?: string;
}

export function request(type: RequestType, status: RequestStatus, o: RequestOptions = {}): HrRequest {
  const workDate = o.workDate ?? D;
  const shift = o.shift === undefined ? (type === 'LATE_GRACE' || type === 'MISSING_PUNCH' ? 'Sáng' : null) : o.shift;
  return {
    requestId: o.requestId ?? requestIdOf(type, workDate, PID, shift),
    type,
    personnelId: PID,
    workDate,
    shift,
    reason: o.reason ?? 'Kẹt xe',
    note: null,
    preNotified: o.preNotified ?? false,
    status,
    approver: 'TNM900',
    decidedBy: status === 'Đã duyệt' || status === 'Từ chối' ? 'TNM900' : null,
    decidedAt: o.decidedAt ?? null,
    submitDeadline: null,
    otStart: o.otStart ?? null,
    otEnd: o.otEnd ?? null,
    createdAt: o.createdAt ?? at(workDate, '08:30'),
  };
}

/** Mặc định: ngày `D`, `now` = 09:00 ngày D+1 (mọi ca đã đóng, chưa tới hạn giải trình). */
export function dayInput(overrides: Partial<DayInput> = {}): DayInput {
  const workDate = overrides.workDate ?? D;
  return {
    now: at(addDays(workDate, 1), '09:00'),
    workDate,
    goLiveDate: GO_LIVE,
    employee: employee(),
    record: null,
    leaves: [],
    holidays: [],
    requests: [],
    shifts: SHIFTS,
    ...overrides,
  };
}
