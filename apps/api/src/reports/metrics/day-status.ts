import type { ShiftName, ShiftStatus } from '../../shared/model/attendance.js';
import type { LeaveHalf, LeaveType } from '../../shared/model/leave.js';
import { isFullDayAbsence, isOpenRequest } from '../../shared/model/request.js';
import type { LocalDate } from '../../shared/time.js';
import type { DayFact, PersonRef, ShiftFact } from '../facts.js';
import { LABELS } from '../labels.js';
import { isOpenShift } from './rates.js';

const LEAVE_STATUS: Partial<Record<ShiftStatus, LeaveType>> = {
  'Nghỉ phép (P)': 'P',
  'Nghỉ ốm (Ô)': 'Ô',
  'Nghỉ không lương (KL)': 'KL',
};

export const personOf = (f: DayFact): PersonRef => ({
  personnelId: f.personnelId,
  fullName: f.fullName,
  unit: f.unit,
});

/** Ca người đó phải làm: trong phạm vi tính công và không nghỉ (P, Ô, KL, L). */
export function requiredShifts(f: DayFact): ShiftFact[] {
  return f.shifts.filter(
    (s) => s.cell !== '—' && (s.status === null || !(s.status in LEAVE_STATUS || s.status === 'Nghỉ lễ (L)')),
  );
}

/**
 * Check-in đếm theo người (giả định 6): đã check-in là có ít nhất một mốc In ở ca phải làm.
 * Người nghỉ cả ngày không nằm trong mẫu số.
 */
export function checkInStatus(facts: DayFact[]): { done: number; notYet: PersonRef[] } {
  let done = 0;
  const notYet: PersonRef[] = [];
  for (const f of facts) {
    if (!f.eligible) continue;
    const required = requiredShifts(f);
    if (required.length === 0) continue;
    if (required.some((s) => s.hasIn)) done += 1;
    else notYet.push(personOf(f));
  }
  return { done, notYet };
}

/**
 * Check-out đếm theo người. Chưa check-out là có ca đang mở đã có In mà chưa có Out (người đó
 * vẫn có thể đang làm bù, nên không phải "thiếu dữ liệu"). Đã check-out là có mặt và mọi
 * ca có In đều có Out. Ca đã đóng mà thiếu Out thuộc mục "thiếu dữ liệu", không nằm ở đây.
 */
export function checkOutStatus(facts: DayFact[]): { done: number; notYet: PersonRef[] } {
  let done = 0;
  const notYet: PersonRef[] = [];
  for (const f of facts) {
    if (!f.eligible) continue;
    const required = requiredShifts(f);
    if (!required.some((s) => s.hasIn)) continue;
    const withIn = required.filter((s) => s.hasIn);
    if (withIn.some((s) => !s.hasOut && isOpenShift(s))) notYet.push(personOf(f));
    else if (withIn.every((s) => s.hasOut)) done += 1;
  }
  return { done, notYet };
}

export interface LeaveEntry {
  person: PersonRef;
  type: LeaveType;
  half: LeaveHalf;
}

/** Người nghỉ phép: lấy từ `status` của từng ca, không cần có bản ghi chấm công. */
export function leaveEntries(facts: DayFact[]): LeaveEntry[] {
  const entries: LeaveEntry[] = [];
  for (const f of facts) {
    if (!f.eligible) continue;
    for (const type of ['P', 'Ô', 'KL'] as const) {
      const shifts = f.shifts.filter((s) => s.status !== null && LEAVE_STATUS[s.status] === type);
      if (shifts.length === 0) continue;
      const half: LeaveHalf = shifts.length === 2 ? 'Cả ngày' : shifts[0]!.shift;
      entries.push({ person: personOf(f), type, half });
    }
  }
  return entries;
}

export interface MissingEntry {
  person: PersonRef;
  date: LocalDate;
  missingPunches: string[];
}

const punchLabel = (kind: 'In' | 'Out', shift: ShiftName) =>
  LABELS.common.punch(kind, shift === 'Sáng' ? LABELS.common.morning : LABELS.common.afternoon);

/** Ca chưa In có ca vắng chưa hủy (cùng cách domain chọn): ô của nó theo ca vắng, không phải thiếu mốc. */
function coveredByAbsence(f: DayFact, shift: ShiftName): boolean {
  return f.requests.some(
    (r) =>
      r.type === 'ABSENT_SHIFT' &&
      (isOpenRequest(r.status) || r.status === 'Đã duyệt') &&
      (r.shift === shift || (shift === 'Chiều' && isFullDayAbsence(r))),
  );
}

/**
 * Ca `Ro` vì thiếu mốc khi khung bấm đã đóng: các mốc còn thiếu của từng ca. Ca vắng (chưa quyết, Pending, hay đã quyết
 * Vắng không phép) không thuộc đây.
 */
export function missingEntries(facts: DayFact[], include: (s: ShiftFact) => boolean = () => true): MissingEntry[] {
  const entries: MissingEntry[] = [];
  for (const f of facts) {
    if (!f.eligible) continue;
    const missingPunches: string[] = [];
    for (const s of f.shifts) {
      if (!include(s) || s.status !== 'Vắng (Ro)') continue;
      if (!s.hasIn && coveredByAbsence(f, s.shift)) continue;
      if (!s.hasIn) missingPunches.push(punchLabel('In', s.shift));
      if (!s.hasOut) missingPunches.push(punchLabel('Out', s.shift));
    }
    if (missingPunches.length > 0) entries.push({ person: personOf(f), date: f.date, missingPunches });
  }
  return entries;
}
