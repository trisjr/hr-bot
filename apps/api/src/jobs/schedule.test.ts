import { describe, expect, test } from 'vitest';
import { SHIFTS, newRequest, vn } from '../bot/testing/fixtures.js';
import { attendanceRules } from '../domain/index.js';
import type { HrRequest } from '../shared/model/request.js';
import { parseLocalDate, parseLocalTime, type LocalDate } from '../shared/time.js';
import {
  candidateSlots,
  daySlots,
  daysDueAt,
  isDue,
  isLastWorkingDayOfWeek,
  monthCloseSlot,
  openRange,
} from './schedule.js';

const d = parseLocalDate;
const rules = attendanceRules;
const GO_LIVE = d('2026-12-01');

const slotsOf = (date: LocalDate, holidays: LocalDate[] = [], requests: HrRequest[] = [], shifts = SHIFTS) =>
  daySlots({ date, holidays, shifts, goLiveDate: GO_LIVE, requests, rules });

const fmt = (date: Date) => new Date(date.getTime() + 7 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
const table = (list: ReturnType<typeof slotsOf>) => list.map((s) => [s.kind, fmt(s.at), fmt(s.until)]);

function otRequest(personnelId: string, date: LocalDate, start: string, end: string, decidedAt: Date | null): HrRequest {
  return {
    ...newRequest({ type: 'OT', personnelId, workDate: date, status: decidedAt ? 'Đã duyệt' : 'Chờ duyệt' }),
    requestId: `REQ-OT-${personnelId}`,
    createdAt: vn('2026-12-10', '09:00'),
    otStart: vn(date, start),
    otEnd: vn(date, end),
    decidedAt,
  };
}

describe('daySlots', () => {
  test('ngày làm việc: giờ ca lấy từ config, các mốc 18:00, 18:15, 23:59, 10:00 cố định, `until` theo design mục 8', () => {
    expect(table(slotsOf(d('2026-12-08')))).toEqual([
      ['CHECK_IN_AM', '2026-12-08 08:00', '2026-12-08 12:00'],
      ['DEADLINE_1000', '2026-12-08 10:00', '2026-12-09 00:00'],
      ['CHECK_OUT_AM', '2026-12-08 12:00', '2026-12-08 13:30'],
      ['CHECK_IN_PM', '2026-12-08 13:30', '2026-12-08 17:30'],
      ['CHECK_OUT_PM', '2026-12-08 17:30', '2026-12-08 23:59'],
      ['CHAIN_1800', '2026-12-08 18:00', '2026-12-08 23:59'],
      ['CHAIN_1815', '2026-12-08 18:15', '2026-12-08 23:59'],
      ['END_OF_DAY', '2026-12-08 23:59', '2026-12-09 10:00'],
    ]);
  });

  test('bộ ca khác: thẻ chấm công đổi giờ theo ca', () => {
    const shifts = {
      morning: { start: parseLocalTime('07:30'), end: parseLocalTime('11:30') },
      afternoon: { start: parseLocalTime('13:00'), end: parseLocalTime('17:00') },
      onTimeWindowMinutes: 10,
    };
    const byKind = new Map(slotsOf(d('2026-12-08'), [], [], shifts).map((s) => [s.kind, [fmt(s.at), fmt(s.until)]]));
    expect(byKind.get('CHECK_IN_AM')).toEqual(['2026-12-08 07:30', '2026-12-08 11:30']);
    expect(byKind.get('CHECK_OUT_AM')).toEqual(['2026-12-08 11:30', '2026-12-08 13:00']);
    expect(byKind.get('CHECK_IN_PM')).toEqual(['2026-12-08 13:00', '2026-12-08 17:00']);
    expect(byKind.get('CHECK_OUT_PM')).toEqual(['2026-12-08 17:00', '2026-12-08 23:59']);
    expect(byKind.get('CHAIN_1800')).toEqual(['2026-12-08 18:00', '2026-12-08 23:59']);
  });

  test('Thứ 6: việc 23:59 mở tới hạn giải trình 10:00 Thứ 2; trước kỳ nghỉ lễ thì tới sau kỳ nghỉ', () => {
    const eod = (date: LocalDate, holidays: LocalDate[] = []) => slotsOf(date, holidays).find((s) => s.kind === 'END_OF_DAY')!;
    expect(fmt(eod(d('2026-12-11')).until)).toBe('2026-12-14 10:00');
    expect(fmt(eod(d('2026-12-31'), [d('2027-01-01')]).until)).toBe('2027-01-04 10:00');
  });

  test('Thứ 7, CN, ngày lễ, ngày trước GoLiveDate: không có slot nào khi không có OT', () => {
    expect(slotsOf(d('2026-12-12'))).toEqual([]);
    expect(slotsOf(d('2026-12-13'))).toEqual([]);
    expect(slotsOf(d('2026-12-09'), [d('2026-12-09')])).toEqual([]);
    expect(slotsOf(d('2026-11-30'))).toEqual([]);
  });

  test('OT ngày không làm việc: duyệt trước OTStart có In và Out; duyệt trong khung chỉ Out; duyệt sau OTEnd hoặc chưa duyệt thì không có', () => {
    const sat = d('2026-12-12');
    const requests = [
      otRequest('TNM001', sat, '09:00', '12:00', vn('2026-12-11', '15:00')),
      otRequest('TNM002', sat, '09:00', '12:00', vn(sat, '10:00')),
      otRequest('TNM003', sat, '09:00', '12:00', vn(sat, '12:30')),
      otRequest('TNM010', sat, '09:00', '12:00', null),
    ];
    expect(slotsOf(sat, [], requests).map((s) => [s.id, fmt(s.at), fmt(s.until)])).toEqual([
      ['OT_IN:2026-12-12:REQ-OT-TNM001', '2026-12-12 09:00', '2026-12-12 12:00'],
      ['OT_OUT:2026-12-12:REQ-OT-TNM001', '2026-12-12 12:00', '2026-12-13 00:00'],
      ['OT_OUT:2026-12-12:REQ-OT-TNM002', '2026-12-12 12:00', '2026-12-13 00:00'],
    ]);
  });

  test('OT ngày làm việc không có thẻ (chỉ cuối tuần, ngày lễ có thẻ OT)', () => {
    const tue = d('2026-12-08');
    const kinds = slotsOf(tue, [], [otRequest('TNM001', tue, '18:00', '20:00', vn('2026-12-07', '09:00'))]).map((s) => s.kind);
    expect(kinds).not.toContain('OT_IN');
    expect(kinds).not.toContain('OT_OUT');
  });
});

describe('monthCloseSlot', () => {
  test('ngày làm việc cuối tháng là Thứ 5: chốt 10:30 ngày 1 (Thứ 6), mở 7 ngày, workDate là ngày chốt', () => {
    const s = monthCloseSlot({ year: 2026, month: 12 }, [], GO_LIVE, rules)!;
    expect([s.id, fmt(s.at), fmt(s.until), s.workDate]).toEqual([
      'MONTH_CLOSE:2026-12',
      '2027-01-01 10:30',
      '2027-01-08 10:30',
      '2027-01-01',
    ]);
  });

  test('ngày làm việc cuối tháng là Thứ 6: chốt Thứ 2 kế tiếp (03/05/2027)', () => {
    expect(fmt(monthCloseSlot({ year: 2027, month: 4 }, [], GO_LIVE, rules)!.at)).toBe('2027-05-03 10:30');
  });

  test('sau ngày lễ dài: Tết 01/02–09/02/2027 thì chốt tháng 1 lúc 10:30 ngày 10/02', () => {
    const tet = ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09'].map(d);
    expect(fmt(monthCloseSlot({ year: 2027, month: 1 }, tet, GO_LIVE, rules)!.at)).toBe('2027-02-10 10:30');
  });

  test('tháng nằm trọn trước GoLiveDate không chốt', () => {
    expect(monthCloseSlot({ year: 2026, month: 11 }, [], d('2026-12-07'), rules)).toBeNull();
    expect(monthCloseSlot({ year: 2026, month: 12 }, [], d('2026-12-07'), rules)).not.toBeNull();
  });
});

describe('candidateSlots, isDue', () => {
  test('Thứ 2 lúc 07:00: việc 23:59 của Thứ 6 tuần trước còn mở (gửi bù được), thẻ của Thứ 6 thì không', () => {
    const now = vn('2026-12-14', '07:00');
    const due = candidateSlots({ now, holidays: [], shifts: SHIFTS, goLiveDate: GO_LIVE, requestsToday: [], rules })
      .filter((s) => isDue(s, now))
      .map((s) => s.id);
    expect(due).toEqual(['END_OF_DAY:2026-12-11']);
  });

  test('`at ≤ now < until`: đúng `at` là đến hạn, đúng `until` là hết', () => {
    const s = slotsOf(d('2026-12-08')).find((x) => x.kind === 'CHECK_IN_AM')!;
    expect(isDue(s, vn('2026-12-08', '07:59'))).toBe(false);
    expect(isDue(s, vn('2026-12-08', '08:00'))).toBe(true);
    expect(isDue(s, vn('2026-12-08', '12:00'))).toBe(false);
  });
});

describe('daysDueAt, isLastWorkingDayOfWeek, openRange', () => {
  test('10:00 Thứ 2 là hạn của Thứ 6, Thứ 7, CN; 10:00 Thứ 3 là hạn của Thứ 2; không trước GoLiveDate', () => {
    expect(daysDueAt(d('2026-12-14'), [], GO_LIVE, rules)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
    expect(daysDueAt(d('2026-12-15'), [], GO_LIVE, rules)).toEqual(['2026-12-14']);
    expect(daysDueAt(d('2026-12-01'), [], GO_LIVE, rules)).toEqual([]);
  });

  test('ngày làm việc cuối tuần ISO: Thứ 6 thường; Thứ 6 là ngày lễ thì Thứ 5 (Q20)', () => {
    expect(isLastWorkingDayOfWeek(d('2026-12-11'), [], rules)).toBe(true);
    expect(isLastWorkingDayOfWeek(d('2026-12-10'), [], rules)).toBe(false);
    expect(isLastWorkingDayOfWeek(d('2026-12-10'), [d('2026-12-11')], rules)).toBe(true);
    expect(isLastWorkingDayOfWeek(d('2026-12-11'), [d('2026-12-11')], rules)).toBe(false);
  });

  test('khoảng ngày còn mở: gồm tháng trước tới giờ chốt công của nó, sau đó chỉ còn tháng này', () => {
    expect(openRange(vn('2027-01-01', '10:29'), [], GO_LIVE, rules)).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(openRange(vn('2027-01-01', '10:30'), [], GO_LIVE, rules)).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    expect(openRange(vn('2026-12-03', '09:00'), [], d('2026-12-02'), rules)).toEqual({ from: '2026-12-02', to: '2026-12-03' });
  });
});
