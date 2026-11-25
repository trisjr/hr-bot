import { describe, expect, it } from 'vitest';
import type { DayInput, DayResult } from '../shared/ports/attendance-rules.js';
import { computeDay } from './evaluate-day.js';
import { D, SHIFTS, at, d, dayInput, employee, fullDay, leave, record, request } from './fixtures.js';
import { shiftLateMinutes } from './shift.js';

const run = (overrides: Partial<DayInput> = {}) => computeDay(dayInput(overrides));

const EMPTY: DayResult = {
  shift1Status: null,
  shift2Status: null,
  dailyCode: null,
  lateMinutes: 0,
  earlyMinutes: 0,
  shortfallMinutes: 0,
  otMinutes: 0,
  isCompensated: false,
};

describe('computeDay: trạng thái ca, DailyCode, phút thiếu hụt', () => {
  it('R6 muộn và sớm cộng vào shortfall', () => {
    const r = run({ record: fullDay({ in1: '08:20', out2: '17:00' }) });
    expect(r).toMatchObject({
      lateMinutes: 20,
      earlyMinutes: 30,
      shortfallMinutes: 50,
      dailyCode: 'X',
      shift1Status: 'Muộn',
      shift2Status: 'Đúng giờ',
    });
  });

  it('R6 idempotent', () => {
    const punches = { in1: '08:20', out2: '17:00' };
    const clean = run({ record: fullDay(punches) });
    const stale = run({
      record: fullDay(punches, {
        shortfallMinutes: 999,
        dailyCode: 'Ro',
        isCompensated: true,
        shift1Status: 'Vắng (Ro)',
        flags: ['AUTO_OUT_MORNING'],
      }),
    });
    expect(stale).toEqual(clean);

    let rec = fullDay(punches);
    for (let i = 0; i < 3; i++) {
      rec = { ...rec, ...run({ record: rec }) };
      expect(run({ record: rec })).toEqual(clean);
    }
  });

  it.each(['08:00', '08:15:59', '08:16', '08:45'])('R5 lateMinutes bằng shiftLateMinutes (In %s)', (in1) => {
    const r = run({ record: fullDay({ in1 }) });
    expect(r.lateMinutes).toBe(shiftLateMinutes(D, 'Sáng', at(D, in1), SHIFTS));
  });

  it('R7 muộn rồi Ro', () => {
    const r = run({
      record: record({ in1: '08:20', in2: '13:30', out2: '17:30' }),
      now: at('2026-12-09', '10:00'),
    });
    expect(r).toMatchObject({
      shift1Status: 'Vắng (Ro)',
      shift2Status: 'Đúng giờ',
      lateMinutes: 20,
      shortfallMinutes: 0,
      dailyCode: '0.5X+0.5Ro',
    });
  });

  it('R19 thiếu Out sáng', () => {
    const r = run({ record: record({ in1: '08:00', in2: '13:30', out2: '17:30' }) });
    expect(r).toMatchObject({ shift1Status: 'Chờ giải trình', shift2Status: 'Đúng giờ', dailyCode: '0.5X' });
  });

  it('R19 thiếu cả hai mốc', () => {
    const r = run({ record: null });
    expect(r).toMatchObject({ shift1Status: 'Chờ giải trình', shift2Status: 'Chờ giải trình', dailyCode: null });
  });

  it('R20 qua hạn không có đơn', () => {
    expect(run({ now: at('2026-12-09', '10:00') })).toMatchObject({
      shift1Status: 'Vắng (Ro)',
      shift2Status: 'Vắng (Ro)',
      dailyCode: 'Ro',
    });
    expect(run({ now: at('2026-12-09', '09:59:59') })).toMatchObject({
      shift1Status: 'Chờ giải trình',
      shift2Status: 'Chờ giải trình',
      dailyCode: null,
    });
  });

  it('R22 từ chối trước hạn vẫn Ro', () => {
    const r = run({
      record: record({ in1: '08:00', out1: '12:00', in2: '13:30' }),
      requests: [request('MISSING_PUNCH', 'Từ chối', { shift: 'Chiều' })],
    });
    expect(r).toMatchObject({ shift2Status: 'Vắng (Ro)', dailyCode: '0.5X+0.5Ro' });
  });

  it('R25 đơn chờ qua hạn', () => {
    const r = run({
      record: record({ in1: '08:00', out1: '12:00', in2: '13:30' }),
      requests: [request('MISSING_PUNCH', 'Chờ duyệt', { shift: 'Chiều' })],
      now: at('2026-12-15', '09:00'),
    });
    expect(r).toMatchObject({ shift2Status: 'Chờ giải trình', dailyCode: '0.5X' });
  });

  it('R21 mốc điền 12:00 → hợp lệ', () => {
    const r = run({
      record: fullDay({}, { sourceAudit: ['Tự bấm Teams', 'Giải trình duyệt'] }),
      requests: [request('MISSING_PUNCH', 'Đã duyệt', { shift: 'Sáng' })],
    });
    expect(r).toMatchObject({ shift1Status: 'Đúng giờ', dailyCode: 'X' });
  });

  it('R27 bỏ qua sourceAudit', () => {
    const base = run({ record: fullDay({}, { sourceAudit: ['Giải trình duyệt'] }) });
    expect(run({ record: fullDay({}, { sourceAudit: ['ADMIN_PROXY'] }) })).toEqual(base);
    expect(run({ record: fullDay({}, { sourceAudit: [] }) })).toEqual(base);
  });

  it('R23 Out sớm hơn In', () => {
    const rec = fullDay({ in2: '14:00', out2: '13:40' });
    expect(run({ record: rec, now: at(D, '15:00') })).toMatchObject({
      shift1Status: 'Đúng giờ',
      shift2Status: 'Chờ giải trình',
      shortfallMinutes: 0,
    });
    expect(run({ record: rec, now: at('2026-12-09', '10:00') })).toMatchObject({
      shift2Status: 'Vắng (Ro)',
      shortfallMinutes: 0,
    });
  });

  it('R23 ca đang mở', () => {
    const r = run({ record: record({ in1: '08:05' }), now: at(D, '10:00') });
    expect(r).toMatchObject({ shift1Status: null, shift2Status: null, dailyCode: null });
  });

  it('R28 nghỉ chiều P', () => {
    const r = run({ record: record({ in1: '08:00', out1: '12:00' }), leaves: [leave('Chiều', 'P')] });
    expect(r).toMatchObject({
      shift1Status: 'Đúng giờ',
      shift2Status: 'Nghỉ phép (P)',
      dailyCode: '0.5X+0.5P',
    });
  });

  it('R28 nghỉ cả ngày', () => {
    const r = run({ leaves: [leave('Cả ngày', 'Ô')] });
    expect(r).toMatchObject({ shift1Status: 'Nghỉ ốm (Ô)', shift2Status: 'Nghỉ ốm (Ô)', dailyCode: 'Ô' });
  });

  it('R31 lễ thắng nghỉ', () => {
    const r = run({ holidays: [D], leaves: [leave('Cả ngày', 'P')] });
    expect(r).toMatchObject({ shift1Status: 'Nghỉ lễ (L)', shift2Status: 'Nghỉ lễ (L)', dailyCode: 'L' });
  });

  it('R31 nghỉ thắng mốc', () => {
    const r = run({
      record: record({ in1: '08:40', in2: '13:30', out2: '17:30' }),
      leaves: [leave('Sáng', 'P')],
      requests: [request('LATE_GRACE', 'Đã duyệt', { shift: 'Sáng' })],
    });
    expect(r).toMatchObject({
      shift1Status: 'Nghỉ phép (P)',
      lateMinutes: 0,
      shortfallMinutes: 0,
      isCompensated: false,
      dailyCode: '0.5X+0.5P',
    });
  });

  it('R31 hai dòng nghỉ', () => {
    const r = run({ leaves: [leave('Sáng', 'P'), leave('Cả ngày', 'KL')] });
    expect(r).toMatchObject({ shift1Status: 'Nghỉ không lương (KL)', shift2Status: 'Nghỉ không lương (KL)' });
    expect(r.dailyCode).toBe('KL');
  });

  it('R32 trước GoLive', () => {
    expect(run({ workDate: d('2026-12-04'), record: null, now: at('2027-01-31', '09:00') })).toEqual(EMPTY);
  });

  it('R32 trước StartDate, sau EndDate', () => {
    const now = at('2027-01-31', '09:00');
    expect(run({ employee: employee({ startDate: d('2026-12-09') }), now })).toEqual(EMPTY);
    expect(run({ employee: employee({ endDate: d('2026-12-07') }), now })).toEqual(EMPTY);
    // StartDate và EndDate đều trong phạm vi.
    expect(run({ employee: employee({ startDate: D, endDate: D }), now }).dailyCode).toBe('Ro');
  });

  it('R32 AttendanceRequired = Không', () => {
    expect(
      run({ employee: employee({ attendanceRequired: false }), record: fullDay({ in1: '08:40' }) }),
    ).toEqual(EMPTY);
  });

  it('R26 xóa nghỉ sau hạn', () => {
    expect(run({ leaves: [leave('Cả ngày', 'P')] }).dailyCode).toBe('P');
    expect(run({ leaves: [], now: at('2026-12-20', '09:00') }).dailyCode).toBe('Ro');
  });

  it('R18 shortfall không đổi DailyCode', () => {
    const r = run({ record: fullDay({ in1: '11:20' }) });
    expect(r).toMatchObject({ dailyCode: 'X', lateMinutes: 200, shortfallMinutes: 200 });
  });
});
