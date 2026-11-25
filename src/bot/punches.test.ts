import { describe, expect, test } from 'vitest';
import type { AttendanceRecord } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { ShiftConfig } from '../shared/ports/attendance-rules.js';
import { parseLocalDate, parseLocalTime } from '../shared/time.js';
import { applyPunch, emptyRecord, missingSlots, type ApplyPunchInput } from './punches.js';
import { vn } from './testing/fixtures.js';

const D = parseLocalDate('2026-12-07');
const SHIFTS: ShiftConfig = {
  morning: { start: parseLocalTime('08:00'), end: parseLocalTime('12:00') },
  afternoon: { start: parseLocalTime('13:30'), end: parseLocalTime('17:30') },
  onTimeWindowMinutes: 15,
};
const EMP: Employee = {
  id: 'EMP-1',
  personnelId: 'TNM001',
  fullName: 'Nguyễn Văn A',
  email: 'a@tenomad.com',
  unit: 'Ocean',
  role: 'Member',
  clickUpUserId: 'cu1',
  attendanceRequired: true,
  logworkRequired: true,
  active: true,
  startDate: parseLocalDate('2026-01-01'),
  endDate: null,
  unitHistory: null,
};
const at = (t: string) => vn('2026-12-07', t);

function deepFreeze<T>(o: T): T {
  if (typeof o === 'object' && o !== null && !(o instanceof Date)) {
    for (const v of Object.values(o)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

function existing(patch: Partial<AttendanceRecord>): AttendanceRecord {
  return deepFreeze({ ...emptyRecord(EMP, D), ...patch });
}

function punch(patch: Partial<ApplyPunchInput>) {
  return applyPunch({
    current: null,
    employee: EMP,
    workDate: D,
    slot: 'inMorning',
    at: at('08:05'),
    trigger: 'self',
    overwrite: false,
    shifts: SHIFTS,
    ...patch,
  });
}

describe('applyPunch', () => {
  test('lượt đầu tạo bản ghi đúng recordId, fullName, unit', () => {
    const { record } = punch({});
    expect(record).toMatchObject({
      recordId: 'ATT-20261207-TNM001',
      fullName: 'Nguyễn Văn A',
      unit: 'Ocean',
      inMorning: at('08:05'),
    });
  });

  test('self: SourceAudit có Tự bấm Teams, change source null', () => {
    const { record, changes } = punch({});
    expect(record.sourceAudit).toEqual(['Tự bấm Teams']);
    expect(changes).toEqual([{ slot: 'inMorning', oldValue: null, newValue: at('08:05'), source: null }]);
  });

  test('self không ghi đè mốc đã có: changes rỗng', () => {
    const current = existing({ inMorning: at('08:05'), sourceAudit: ['Tự bấm Teams'] });
    const { record, changes } = punch({ current, at: at('08:20') });
    expect(changes).toEqual([]);
    expect(record.inMorning).toEqual(at('08:05'));
  });

  test('proxy overwrite: ghi đè, change có oldValue cũ, source ADMIN_PROXY', () => {
    const current = existing({ inMorning: at('08:40') });
    const { record, changes } = punch({ current, at: at('08:00'), trigger: 'proxy', overwrite: true });
    expect(record.inMorning).toEqual(at('08:00'));
    expect(record.sourceAudit).toContain('ADMIN_PROXY');
    expect(changes).toEqual([{ slot: 'inMorning', oldValue: at('08:40'), newValue: at('08:00'), source: 'ADMIN_PROXY' }]);
  });

  test('proxy không overwrite: mốc đã có giữ nguyên', () => {
    const current = existing({ inMorning: at('08:40') });
    const { record, changes } = punch({ current, at: at('08:00'), trigger: 'proxy', overwrite: false });
    expect(record.inMorning).toEqual(at('08:40'));
    expect(record.sourceAudit).toEqual([]);
    expect(changes).toEqual([]);
  });

  test('ghi đè bằng đúng giá trị cũ: không có change', () => {
    const current = existing({ inMorning: at('08:00') });
    const { changes } = punch({ current, at: at('08:00'), trigger: 'proxy', overwrite: true });
    expect(changes).toEqual([]);
  });

  test('explanation: source Giải trình duyệt', () => {
    const { record, changes } = punch({ slot: 'outAfternoon', at: at('17:30'), trigger: 'explanation' });
    expect(record.sourceAudit).toEqual(['Giải trình duyệt']);
    expect(changes[0]!.source).toBe('Giải trình duyệt');
  });

  test('AUTO_OUT_MORNING: self In chiều, có In sáng, thiếu Out sáng → outMorning 12:00, cờ, Tự điền, 2 change', () => {
    const current = existing({ inMorning: at('08:05'), sourceAudit: ['Tự bấm Teams'] });
    const { record, changes } = punch({ current, slot: 'inAfternoon', at: at('13:35') });
    expect(record.outMorning).toEqual(at('12:00'));
    expect(record.inAfternoon).toEqual(at('13:35'));
    expect(record.flags).toEqual(['AUTO_OUT_MORNING']);
    expect(record.sourceAudit).toEqual(['Tự bấm Teams', 'Tự điền']);
    expect(changes).toEqual([
      { slot: 'inAfternoon', oldValue: null, newValue: at('13:35'), source: null },
      { slot: 'outMorning', oldValue: null, newValue: at('12:00'), source: 'Tự điền' },
    ]);
  });

  test('AUTO_OUT_MORNING không áp khi trigger proxy hoặc explanation', () => {
    const current = existing({ inMorning: at('08:05') });
    for (const trigger of ['proxy', 'explanation'] as const) {
      const { record, changes } = punch({ current, slot: 'inAfternoon', at: at('13:30'), trigger });
      expect(record.outMorning).toBeNull();
      expect(record.flags).toEqual([]);
      expect(changes).toHaveLength(1);
    }
  });

  test('AUTO_OUT_MORNING không áp khi không có In sáng', () => {
    const { record, changes } = punch({ slot: 'inAfternoon', at: at('13:35') });
    expect(record.outMorning).toBeNull();
    expect(changes).toHaveLength(1);
  });

  test('AUTO_OUT_MORNING không áp khi đã có Out sáng', () => {
    const current = existing({ inMorning: at('08:05'), outMorning: at('11:50') });
    const { record, changes } = punch({ current, slot: 'inAfternoon', at: at('13:35') });
    expect(record.outMorning).toEqual(at('11:50'));
    expect(record.flags).toEqual([]);
    expect(changes).toHaveLength(1);
  });

  test('SourceAudit không trùng khi bấm 2 nguồn giống nhau', () => {
    const current = existing({ inMorning: at('08:05'), sourceAudit: ['Tự bấm Teams'] });
    const { record } = punch({ current, slot: 'outMorning', at: at('12:01') });
    expect(record.sourceAudit).toEqual(['Tự bấm Teams']);
  });
});

describe('missingSlots', () => {
  test('Sáng có In, không có Out → outMorning; null → cả 2 slot của ca', () => {
    expect(missingSlots(existing({ inMorning: at('08:05') }), 'Sáng')).toEqual(['outMorning']);
    expect(missingSlots(null, 'Chiều')).toEqual(['inAfternoon', 'outAfternoon']);
  });
});
