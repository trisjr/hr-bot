import { describe, expect, test } from 'vitest';
import type { HrRequest } from '../shared/model/request.js';
import type { ShiftConfig } from '../shared/ports/attendance-rules.js';
import { parseLocalDate, parseLocalTime } from '../shared/time.js';
import { vn } from './testing/fixtures.js';
import { isOpen, otWindow, punchWindow } from './windows.js';

const D = parseLocalDate('2026-12-07');
const SHIFTS: ShiftConfig = {
  morning: { start: parseLocalTime('08:00'), end: parseLocalTime('12:00') },
  afternoon: { start: parseLocalTime('13:30'), end: parseLocalTime('17:30') },
  onTimeWindowMinutes: 15,
};
const at = (t: string) => vn('2026-12-07', t);

describe('khung bấm', () => {
  test('Check-in sáng: 07:59 đóng, 08:00 mở, 11:59 mở, 12:00 đóng', () => {
    const w = punchWindow(D, 'CHECK_IN', 'Sáng', SHIFTS);
    expect(isOpen(w, at('07:59'))).toBe(false);
    expect(isOpen(w, at('08:00'))).toBe(true);
    expect(isOpen(w, at('11:59'))).toBe(true);
    expect(isOpen(w, at('12:00'))).toBe(false);
  });

  test('Check-out sáng: 12:00 mở, 13:29 mở, 13:30 đóng', () => {
    const w = punchWindow(D, 'CHECK_OUT', 'Sáng', SHIFTS);
    expect(isOpen(w, at('11:59'))).toBe(false);
    expect(isOpen(w, at('12:00'))).toBe(true);
    expect(isOpen(w, at('13:29'))).toBe(true);
    expect(isOpen(w, at('13:30'))).toBe(false);
  });

  test('Check-in chiều: 13:30 mở, 17:30 đóng', () => {
    const w = punchWindow(D, 'CHECK_IN', 'Chiều', SHIFTS);
    expect(isOpen(w, at('13:29'))).toBe(false);
    expect(isOpen(w, at('13:30'))).toBe(true);
    expect(isOpen(w, at('17:30'))).toBe(false);
  });

  test('Check-out chiều: 23:58:59 mở; 23:59:00 đóng (cùng mốc Out chiều 23:59 của domain)', () => {
    const w = punchWindow(D, 'CHECK_OUT', 'Chiều', SHIFTS);
    expect(isOpen(w, at('17:29'))).toBe(false);
    expect(isOpen(w, at('17:30'))).toBe(true);
    expect(isOpen(w, new Date(at('23:58').getTime() + 59_000))).toBe(true);
    expect(isOpen(w, at('23:59'))).toBe(false);
    expect(isOpen(w, new Date(at('23:59').getTime() + 30_000))).toBe(false);
    expect(w.end).toEqual(at('23:59'));
  });

  test('thẻ hôm qua bấm lúc 00:10 hôm nay là hết hạn', () => {
    const w = punchWindow(parseLocalDate('2026-12-06'), 'CHECK_OUT', 'Chiều', SHIFTS);
    expect(isOpen(w, vn('2026-12-07', '00:10'))).toBe(false);
  });

  test('khung lấy theo ShiftConfig', () => {
    const shifts = { ...SHIFTS, morning: { ...SHIFTS.morning, start: parseLocalTime('08:30') } };
    const w = punchWindow(D, 'CHECK_IN', 'Sáng', shifts);
    expect(isOpen(w, at('08:15'))).toBe(false);
    expect(isOpen(w, at('08:30'))).toBe(true);
  });

  test('OT: In mở trong [otStart, otEnd), Out mở từ otEnd tới 24:00', () => {
    const req = {
      requestId: 'REQ-OT',
      workDate: parseLocalDate('2026-12-12'),
      otStart: vn('2026-12-12', '09:00'),
      otEnd: vn('2026-12-12', '12:00'),
    } as HrRequest;
    const inW = otWindow(req, 'In');
    expect(isOpen(inW, vn('2026-12-12', '08:59'))).toBe(false);
    expect(isOpen(inW, vn('2026-12-12', '09:00'))).toBe(true);
    expect(isOpen(inW, vn('2026-12-12', '12:00'))).toBe(false);
    const outW = otWindow(req, 'Out');
    expect(isOpen(outW, vn('2026-12-12', '11:59'))).toBe(false);
    expect(isOpen(outW, vn('2026-12-12', '12:00'))).toBe(true);
    expect(isOpen(outW, vn('2026-12-12', '23:59'))).toBe(true);
    expect(isOpen(outW, vn('2026-12-13', '00:00'))).toBe(false);
  });
});
