import { describe, expect, it } from 'vitest';
import type { DayInput } from '../shared/ports/attendance-rules.js';
import type { RequestStatus } from '../shared/model/request.js';
import type { LocalDate } from '../shared/time.js';
import { computeDay } from './evaluate-day.js';
import { D, at, d, dayInput, employee, fullDay, record, request } from './fixtures.js';

const run = (overrides: Partial<DayInput> = {}) => computeDay(dayInput(overrides));

function ot(from: string, to: string, status: RequestStatus = 'Đã duyệt', date: LocalDate = D) {
  return request('OT', status, { workDate: date, otStart: at(date, from), otEnd: at(date, to) });
}

const SAT = d('2026-12-12');

describe('computeDay: OT', () => {
  it('R34 đơn chờ → 0', () => {
    expect(run({ record: fullDay({ out2: '19:00' }), requests: [ot('18:00', '20:00', 'Chờ duyệt')] }).otMinutes).toBe(0);
    expect(run({ record: fullDay({ out2: '19:00' }), requests: [ot('18:00', '20:00', 'Từ chối')] }).otMinutes).toBe(0);
  });

  it('R34 duyệt sau khi làm vẫn tính', () => {
    const approvedLater = {
      ...ot('18:00', '20:00'),
      decidedAt: at('2026-12-10', '09:00'),
    };
    const r = run({ record: fullDay({ out2: '19:00' }), requests: [approvedLater], now: at('2026-12-10', '09:05') });
    expect(r.otMinutes).toBe(60);
  });

  it('R35 giao khung', () => {
    const cases: Array<[string, string, string, number]> = [
      ['18:00', '20:00', '19:00', 60],
      ['17:30', '20:00', '17:45', 15],
      ['17:30', '20:00', '21:00', 150],
      ['17:30', '20:00', '17:30', 0],
      ['18:00', '20:00', '17:30', 0],
      ['18:00', '20:00', '17:40', 0],
    ];
    for (const [from, to, out2, expected] of cases) {
      const r = run({ record: fullDay({ out2 }), requests: [ot(from, to)] });
      expect(r.otMinutes, `${from}–${to}, Out ${out2}`).toBe(expected);
      expect(r.dailyCode).toBe('X');
    }
  });

  it('R35 bù trước OT', () => {
    const r = run({
      record: fullDay({ in1: '08:20', out2: '18:30' }),
      requests: [request('LATE_GRACE', 'Đã duyệt', { shift: 'Sáng' }), ot('17:30', '19:00')],
    });
    expect(r).toMatchObject({ otMinutes: 40, shortfallMinutes: 0, isCompensated: true });
  });

  it('R35 ca chiều không hợp lệ thì OT ngày thường = 0', () => {
    const r = run({
      record: record({ in1: '08:00', out1: '12:00', out2: '19:00' }),
      requests: [ot('18:00', '20:00')],
    });
    expect(r.otMinutes).toBe(0);
  });

  it('R36 cuối tuần', () => {
    const r = run({
      workDate: SAT,
      record: record({ in1: '08:10', out2: '17:30', date: SAT }),
      requests: [ot('08:00', '17:00', 'Đã duyệt', SAT)],
    });
    expect(r).toEqual({
      shift1Status: null,
      shift2Status: null,
      dailyCode: null,
      lateMinutes: 0,
      earlyMinutes: 0,
      shortfallMinutes: 0,
      otMinutes: 530,
      isCompensated: false,
    });
  });

  it('R36 In sau khung OT thì 0', () => {
    const r = run({
      workDate: SAT,
      record: record({ in1: '18:00', out2: '19:00', date: SAT }),
      requests: [ot('08:00', '17:00', 'Đã duyệt', SAT)],
    });
    expect(r.otMinutes).toBe(0);
  });

  it('R36 thiếu mốc', () => {
    const r = run({
      workDate: SAT,
      record: record({ in1: '08:10', date: SAT }),
      requests: [ot('08:00', '17:00', 'Đã duyệt', SAT)],
      now: at('2026-12-20', '09:00'),
    });
    expect(r).toMatchObject({ otMinutes: 0, shift1Status: null, shift2Status: null, dailyCode: null });
  });

  it('R36 ngày lễ giữ L', () => {
    const r = run({
      holidays: [D],
      record: record({ in1: '09:00', out2: '11:30' }),
      requests: [ot('09:00', '11:00')],
    });
    expect(r).toMatchObject({ otMinutes: 120, dailyCode: 'L', shortfallMinutes: 0 });
  });

  it('R36 ngoài phạm vi thì OT = 0', () => {
    const r = run({
      workDate: SAT,
      employee: employee({ attendanceRequired: false }),
      record: record({ in1: '08:10', out2: '17:30', date: SAT }),
      requests: [ot('08:00', '17:00', 'Đã duyệt', SAT)],
    });
    expect(r.otMinutes).toBe(0);
  });
});
