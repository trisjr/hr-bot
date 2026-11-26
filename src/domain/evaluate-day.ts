import type { ShiftName, ShiftStatus } from '../shared/model/attendance.js';
import type { LeaveType } from '../shared/model/leave.js';
import type {
  DayDetail,
  DayInput,
  DayResult,
  ShiftCell,
  ShiftDetail,
  Violation,
} from '../shared/ports/attendance-rules.js';
import { dayOfWeek } from '../shared/time.js';
import { classifyOtDay, explanationDeadline } from './calendar.js';
import { formatDailyCode, type HalfCode } from './daily-code.js';
import { isLogworkViolation } from './logwork.js';
import { otMinutes } from './ot.js';
import { isShiftClosed, shiftEarlyMinutes, shiftEnd, shiftLateMinutes, wholeMinutes } from './shift.js';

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
  /** Out sớm hơn In: số phút muộn và sớm đo từ hai mốc mâu thuẫn. */
  reversed: boolean;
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
    reversed: false,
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

/** Tin đơn `LATE_GRACE` đã duyệt, không xét lại ngưỡng 30 phút (design mục 7). */
function graceOf(input: DayInput, shift: ShiftName): ShiftEval['grace'] {
  const r = input.requests.find((q) => q.type === 'LATE_GRACE' && q.shift === shift);
  if (r?.status === 'Đã duyệt') return 'approved';
  if (r?.status === 'Chờ duyệt') return 'pending';
  return 'none';
}

function evalWorkShift(input: DayInput, shift: ShiftName): ShiftEval {
  const { workDate, shifts, now, requests, holidays } = input;
  const { punchIn, punchOut } = punchesOf(input, shift);
  const lateMinutes = punchIn === null ? 0 : shiftLateMinutes(workDate, shift, punchIn, shifts);
  const earlyMinutes = punchOut === null ? 0 : shiftEarlyMinutes(workDate, shift, punchOut, shifts);
  const reversed = punchIn !== null && punchOut !== null && punchOut.getTime() < punchIn.getTime();
  const base = { lateMinutes, earlyMinutes, grace: graceOf(input, shift), reversed };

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

/**
 * Phút làm sau giờ kết thúc ca cuối có làm (ca chiều, hoặc ca sáng nếu ca chiều không phải ca làm).
 * 0 khi ca cuối không hợp lệ.
 */
function compensationOf(input: DayInput, morning: ShiftEval, afternoon: ShiftEval): number {
  const shift: ShiftName | null = afternoon.kind === 'work' ? 'Chiều' : morning.kind === 'work' ? 'Sáng' : null;
  if (shift === null) return 0;
  const last = shift === 'Chiều' ? afternoon : morning;
  const { punchOut } = punchesOf(input, shift);
  if (!last.valid || punchOut === null) return 0;
  return Math.max(0, wholeMinutes(shiftEnd(input.workDate, shift, input.shifts), punchOut));
}

/**
 * Mỗi phút muộn hoặc về sớm vào lũy kế đúng một lần (design mục 7):
 * - Phút về sớm luôn cộng.
 * - Phút muộn cộng, trừ ca `Ro` (ca đó đã mất 0.5 công). Ca `Chờ giải trình` và ca đang mở tạm cộng
 *   như ca thường; ca thành `Ro` thì lần tính lại bỏ phút muộn ra.
 * - Phút muộn được ân hạn chỉ vào lũy kế phần chưa được làm bù.
 * - Ca có Out sớm hơn In không góp phút nào, vì số phút đo từ hai mốc mâu thuẫn (chờ lead chốt).
 */
function shortfallOf(
  morning: ShiftEval,
  afternoon: ShiftEval,
  compensation: number,
): { shortfall: number; gracedLate: number } {
  const counted = [morning, afternoon].filter((s) => !s.reversed);
  const late = (s: ShiftEval) => (s.status === 'Vắng (Ro)' ? 0 : s.lateMinutes);
  const gracedLate = counted.filter((s) => s.grace === 'approved').reduce((sum, s) => sum + late(s), 0);
  const plain = counted.reduce((sum, s) => sum + (s.grace === 'approved' ? 0 : late(s)) + s.earlyMinutes, 0);
  return { shortfall: plain + Math.max(0, gracedLate - compensation), gracedLate };
}

export function evaluateDay(input: DayInput): DayEval {
  const morning = evalShift(input, 'Sáng');
  const afternoon = evalShift(input, 'Chiều');
  const compensation = compensationOf(input, morning, afternoon);
  const { shortfall, gracedLate } = shortfallOf(morning, afternoon, compensation);
  return {
    morning,
    afternoon,
    result: {
      shift1Status: morning.status,
      shift2Status: afternoon.status,
      dailyCode: formatDailyCode(morning.half, afternoon.half),
      lateMinutes: morning.lateMinutes + afternoon.lateMinutes,
      earlyMinutes: morning.earlyMinutes + afternoon.earlyMinutes,
      shortfallMinutes: shortfall,
      otMinutes: isInScope(input)
        ? otMinutes(input, {
            afternoonValid: afternoon.valid,
            compensationUsed: Math.min(compensation, gracedLate),
          })
        : 0,
      isCompensated: gracedLate > 0 && compensation >= gracedLate,
    },
  };
}

export function computeDay(input: DayInput): DayResult {
  return evaluateDay(input).result;
}

function cellOf(s: ShiftEval): ShiftCell {
  switch (s.kind) {
    case 'out-of-scope':
      return '—';
    case 'none':
      return null;
    case 'holiday':
    case 'leave':
      return s.half;
    case 'work':
      if (s.valid) return s.grace === 'pending' ? 'Chờ' : 'X';
      if (s.status === 'Chờ giải trình') return 'Chờ';
      if (s.status === 'Vắng (Ro)') return 'Ro';
      return null;
  }
}

function shiftViolations(s: ShiftEval): Violation[] {
  const violations: Violation[] = [];
  if (s.valid && s.lateMinutes > 0 && s.grace === 'none') violations.push('LATE_NOT_GRACED');
  if (s.valid && s.earlyMinutes > 0) violations.push('EARLY_LEAVE');
  if (s.status === 'Chờ giải trình' || s.status === 'Vắng (Ro)') violations.push('MISSING_DATA');
  return violations;
}

function shiftDetail(s: ShiftEval): ShiftDetail {
  return {
    cell: cellOf(s),
    lateMinutes: s.lateMinutes,
    earlyMinutes: s.earlyMinutes,
    graced: s.grace === 'approved',
    violations: shiftViolations(s),
  };
}

/** Ô từng ca và vi phạm, dựng từ cùng một lần đánh giá với `computeDay`. */
export function describeDay(input: DayInput): DayDetail {
  const { morning, afternoon, result } = evaluateDay(input);
  return {
    morning: shiftDetail(morning),
    afternoon: shiftDetail(afternoon),
    dayViolations: isInScope(input) && isLogworkViolation(input) ? ['NO_LOGWORK'] : [],
    otDayType: result.otMinutes > 0 ? classifyOtDay(input.workDate, input.holidays) : null,
  };
}
