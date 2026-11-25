import type { ShiftName, ShiftStatus } from '../shared/model/attendance.js';
import type { LeaveType } from '../shared/model/leave.js';
import type { DayInput, DayResult } from '../shared/ports/attendance-rules.js';
import { dayOfWeek } from '../shared/time.js';
import { explanationDeadline } from './calendar.js';
import { formatDailyCode, type HalfCode } from './daily-code.js';
import { isShiftClosed, shiftEarlyMinutes, shiftLateMinutes } from './shift.js';

export interface ShiftEval {
  kind: 'out-of-scope' | 'none' | 'holiday' | 'leave' | 'work';
  status: ShiftStatus | null;
  /** Mã của ca để ghép `DailyCode`. */
  half: HalfCode | null;
  /** Có đủ In, Out và Out ≥ In. */
  valid: boolean;
  lateMinutes: number;
  earlyMinutes: number;
  grace: 'none' | 'pending' | 'approved';
}

export interface DayEval {
  morning: ShiftEval;
  afternoon: ShiftEval;
  result: DayResult;
}

/** Hai dòng nghỉ trùng một ca: KL > Ô > P (design mục 7). */
const LEAVE_PRIORITY: LeaveType[] = ['KL', 'Ô', 'P'];

const LEAVE_STATUS: Record<LeaveType, ShiftStatus> = {
  P: 'Nghỉ phép (P)',
  Ô: 'Nghỉ ốm (Ô)',
  KL: 'Nghỉ không lương (KL)',
};

function shiftEval(kind: ShiftEval['kind'], fields: Partial<ShiftEval> = {}): ShiftEval {
  return {
    kind,
    status: null,
    half: null,
    valid: false,
    lateMinutes: 0,
    earlyMinutes: 0,
    grace: 'none',
    ...fields,
  };
}

export function isInScope(input: DayInput): boolean {
  const { workDate, goLiveDate, employee } = input;
  return (
    workDate >= goLiveDate &&
    workDate >= employee.startDate &&
    (employee.endDate === null || workDate <= employee.endDate) &&
    employee.attendanceRequired
  );
}

function leaveTypeFor(input: DayInput, shift: ShiftName): LeaveType | null {
  const types = new Set(
    input.leaves.filter((l) => l.half === 'Cả ngày' || l.half === shift).map((l) => l.type),
  );
  return LEAVE_PRIORITY.find((t) => types.has(t)) ?? null;
}

export function punchesOf(input: DayInput, shift: ShiftName): { punchIn: Date | null; punchOut: Date | null } {
  const r = input.record;
  if (r === null) return { punchIn: null, punchOut: null };
  return shift === 'Sáng'
    ? { punchIn: r.inMorning, punchOut: r.outMorning }
    : { punchIn: r.inAfternoon, punchOut: r.outAfternoon };
}

function evalWorkShift(input: DayInput, shift: ShiftName): ShiftEval {
  const { workDate, shifts, now, requests, holidays } = input;
  const { punchIn, punchOut } = punchesOf(input, shift);
  const lateMinutes = punchIn === null ? 0 : shiftLateMinutes(workDate, shift, punchIn, shifts);
  const earlyMinutes = punchOut === null ? 0 : shiftEarlyMinutes(workDate, shift, punchOut, shifts);
  const base = { lateMinutes, earlyMinutes };

  const reversed = punchIn !== null && punchOut !== null && punchOut.getTime() < punchIn.getTime();
  if (punchIn !== null && punchOut !== null && !reversed) {
    return shiftEval('work', { ...base, valid: true, status: lateMinutes > 0 ? 'Muộn' : 'Đúng giờ', half: 'X' });
  }
  if (!reversed && !isShiftClosed(workDate, shift, punchIn, punchOut, now, shifts)) {
    return shiftEval('work', base);
  }

  // Ca hỏng: thiếu mốc mà đã đóng, hoặc Out sớm hơn In.
  const explanation = requests.find((r) => r.type === 'MISSING_PUNCH' && r.shift === shift);
  const ro =
    explanation !== undefined
      ? explanation.status === 'Từ chối'
      : now.getTime() >= explanationDeadline(workDate, holidays).getTime();
  return ro
    ? shiftEval('work', { ...base, status: 'Vắng (Ro)', half: 'Ro' })
    : shiftEval('work', { ...base, status: 'Chờ giải trình' });
}

function evalShift(input: DayInput, shift: ShiftName): ShiftEval {
  if (!isInScope(input)) return shiftEval('out-of-scope');
  if (input.holidays.includes(input.workDate)) return shiftEval('holiday', { status: 'Nghỉ lễ (L)', half: 'L' });
  if (dayOfWeek(input.workDate) >= 6) return shiftEval('none');
  const leave = leaveTypeFor(input, shift);
  if (leave !== null) return shiftEval('leave', { status: LEAVE_STATUS[leave], half: leave });
  return evalWorkShift(input, shift);
}

function shortfallOf(morning: ShiftEval, afternoon: ShiftEval): number {
  return [morning, afternoon]
    .filter((s) => s.valid)
    .reduce((sum, s) => sum + s.lateMinutes + s.earlyMinutes, 0);
}

export function evaluateDay(input: DayInput): DayEval {
  const morning = evalShift(input, 'Sáng');
  const afternoon = evalShift(input, 'Chiều');
  return {
    morning,
    afternoon,
    result: {
      shift1Status: morning.status,
      shift2Status: afternoon.status,
      dailyCode: formatDailyCode(morning.half, afternoon.half),
      lateMinutes: morning.lateMinutes + afternoon.lateMinutes,
      earlyMinutes: morning.earlyMinutes + afternoon.earlyMinutes,
      shortfallMinutes: shortfallOf(morning, afternoon),
      otMinutes: 0,
      isCompensated: false,
    },
  };
}

export function computeDay(input: DayInput): DayResult {
  return evaluateDay(input).result;
}
