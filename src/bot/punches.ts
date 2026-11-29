import type { AdjustmentSource } from '../shared/model/adjustment-log.js';
import { recordIdOf, type AttendanceRecord, type ShiftName, type SourceAudit } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { ShiftConfig } from '../shared/ports/attendance-rules.js';
import { instantAt, type LocalDate, type LocalTime } from '../shared/time.js';
import type { PunchSlot } from '../cards/action-data.js';

export const PUNCH_COLUMN: Record<PunchSlot, string> = {
  inMorning: 'InMorning',
  outMorning: 'OutMorning',
  inAfternoon: 'InAfternoon',
  outAfternoon: 'OutAfternoon',
};

export type PunchTrigger = 'self' | 'proxy' | 'explanation';

/** `source = null`: nhân viên tự bấm, không ghi log điều chỉnh. */
export interface PunchChange {
  slot: PunchSlot;
  oldValue: Date | null;
  newValue: Date;
  source: AdjustmentSource | null;
}

const AUDIT: Record<PunchTrigger, SourceAudit> = {
  self: 'Tự bấm Teams',
  proxy: 'ADMIN_PROXY',
  explanation: 'Giải trình duyệt',
};

const LOG_SOURCE: Record<PunchTrigger, AdjustmentSource | null> = {
  self: null,
  proxy: 'ADMIN_PROXY',
  explanation: 'Giải trình duyệt',
};

const SHIFT_SLOTS: Record<ShiftName, [PunchSlot, PunchSlot]> = {
  Sáng: ['inMorning', 'outMorning'],
  Chiều: ['inAfternoon', 'outAfternoon'],
};

export function emptyRecord(employee: Employee, workDate: LocalDate): AttendanceRecord {
  return {
    recordId: recordIdOf(workDate, employee.personnelId),
    workDate,
    personnelId: employee.personnelId,
    fullName: employee.fullName,
    unit: employee.unit,
    inMorning: null,
    outMorning: null,
    inAfternoon: null,
    outAfternoon: null,
    shift1Status: null,
    shift2Status: null,
    dailyCode: null,
    lateMinutes: 0,
    earlyMinutes: 0,
    shortfallMinutes: 0,
    otMinutes: 0,
    isCompensated: false,
    logworkStatus: null,
    clickUpTasks: null,
    sourceAudit: [],
    flags: [],
  };
}

export function slotOf(card: 'CHECK_IN' | 'CHECK_OUT', shift: ShiftName): PunchSlot {
  return SHIFT_SLOTS[shift][card === 'CHECK_IN' ? 0 : 1];
}

export function shiftOf(slot: PunchSlot): ShiftName {
  return slot === 'inMorning' || slot === 'outMorning' ? 'Sáng' : 'Chiều';
}

export function standardTime(slot: PunchSlot, shifts: ShiftConfig): LocalTime {
  switch (slot) {
    case 'inMorning':
      return shifts.morning.start;
    case 'outMorning':
      return shifts.morning.end;
    case 'inAfternoon':
      return shifts.afternoon.start;
    case 'outAfternoon':
      return shifts.afternoon.end;
  }
}

export function shiftSlots(shift: ShiftName): [PunchSlot, PunchSlot] {
  return [...SHIFT_SLOTS[shift]];
}

export function missingSlots(record: AttendanceRecord | null, shift: ShiftName): PunchSlot[] {
  return SHIFT_SLOTS[shift].filter((slot) => record === null || record[slot] === null);
}

export function isReversedShift(record: AttendanceRecord | null, shift: ShiftName): boolean {
  if (record === null) return false;
  const [inSlot, outSlot] = SHIFT_SLOTS[shift];
  const punchIn = record[inSlot];
  const punchOut = record[outSlot];
  return punchIn !== null && punchOut !== null && punchOut.getTime() < punchIn.getTime();
}

const withItem = <T>(list: T[], item: T): T[] => (list.includes(item) ? list : [...list, item]);

export interface ApplyPunchInput {
  current: AttendanceRecord | null;
  employee: Employee;
  workDate: LocalDate;
  slot: PunchSlot;
  at: Date;
  trigger: PunchTrigger;
  overwrite: boolean;
  shifts: ShiftConfig;
}

/** Hàm thuần: không sửa `current`. */
export function applyPunch(i: ApplyPunchInput): { record: AttendanceRecord; changes: PunchChange[] } {
  const base = i.current ?? emptyRecord(i.employee, i.workDate);
  const old = base[i.slot];
  if ((old !== null && !i.overwrite) || old?.getTime() === i.at.getTime()) {
    return { record: { ...base }, changes: [] };
  }

  const record: AttendanceRecord = {
    ...base,
    [i.slot]: i.at,
    sourceAudit: withItem(base.sourceAudit, AUDIT[i.trigger]),
  };
  const changes: PunchChange[] = [
    { slot: i.slot, oldValue: old, newValue: i.at, source: LOG_SOURCE[i.trigger] },
  ];

  // B4: chỉ khi In chiều do nhân viên tự bấm, có In sáng, chưa có Out sáng.
  if (i.trigger === 'self' && i.slot === 'inAfternoon' && record.inMorning !== null && record.outMorning === null) {
    const autoOut = instantAt(i.workDate, i.shifts.morning.end);
    record.outMorning = autoOut;
    record.flags = withItem(record.flags, 'AUTO_OUT_MORNING');
    record.sourceAudit = withItem(record.sourceAudit, 'Tự điền');
    changes.push({ slot: 'outMorning', oldValue: null, newValue: autoOut, source: 'Tự điền' });
  }

  return { record, changes };
}
