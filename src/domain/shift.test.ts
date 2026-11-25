import { describe, expect, it } from 'vitest';
import { D, SHIFTS, at, t } from './fixtures.js';
import { isShiftClosed, shiftEarlyMinutes, shiftLateMinutes } from './shift.js';

describe('shiftLateMinutes', () => {
  it('R1 giờ ca lấy từ ShiftConfig', () => {
    const shifts = { ...SHIFTS, morning: { start: t('08:30'), end: t('12:00') } };
    expect(shiftLateMinutes(D, 'Sáng', at(D, '08:50'), shifts)).toBe(20);
    expect(shiftLateMinutes(D, 'Sáng', at(D, '08:50'), SHIFTS)).toBe(50);
  });

  it('R2 khung đúng giờ sáng và chiều', () => {
    expect(shiftLateMinutes(D, 'Sáng', at(D, '08:15'), SHIFTS)).toBe(0);
    expect(shiftLateMinutes(D, 'Chiều', at(D, '13:45'), SHIFTS)).toBe(0);
    expect(shiftLateMinutes(D, 'Sáng', at(D, '07:50'), SHIFTS)).toBe(0);
  });

  it('R3 08:20 → 20, 13:50 → 20', () => {
    expect(shiftLateMinutes(D, 'Sáng', at(D, '08:20'), SHIFTS)).toBe(20);
    expect(shiftLateMinutes(D, 'Chiều', at(D, '13:50'), SHIFTS)).toBe(20);
  });

  it('R4 08:15:59 đúng giờ, 08:16:00 muộn 16', () => {
    expect(shiftLateMinutes(D, 'Sáng', at(D, '08:15:59'), SHIFTS)).toBe(0);
    expect(shiftLateMinutes(D, 'Sáng', at(D, '08:16:00'), SHIFTS)).toBe(16);
    expect(shiftLateMinutes(D, 'Chiều', at(D, '13:46'), SHIFTS)).toBe(16);
  });
});

describe('shiftEarlyMinutes', () => {
  it('R4 Out 17:29:30 sớm 0', () => {
    expect(shiftEarlyMinutes(D, 'Chiều', at(D, '17:29:30'), SHIFTS)).toBe(0);
    expect(shiftEarlyMinutes(D, 'Chiều', at(D, '17:29:00'), SHIFTS)).toBe(1);
    expect(shiftEarlyMinutes(D, 'Chiều', at(D, '16:00'), SHIFTS)).toBe(90);
    expect(shiftEarlyMinutes(D, 'Chiều', at(D, '18:00'), SHIFTS)).toBe(0);
    expect(shiftEarlyMinutes(D, 'Sáng', at(D, '11:30'), SHIFTS)).toBe(30);
  });
});

describe('isShiftClosed', () => {
  it('R23 biên đóng ca', () => {
    // In sáng thiếu
    expect(isShiftClosed(D, 'Sáng', null, at(D, '12:00'), at(D, '11:59:59'), SHIFTS)).toBe(false);
    expect(isShiftClosed(D, 'Sáng', null, at(D, '12:00'), at(D, '12:00'), SHIFTS)).toBe(true);
    // Out sáng thiếu
    expect(isShiftClosed(D, 'Sáng', at(D, '08:00'), null, at(D, '13:29:59'), SHIFTS)).toBe(false);
    expect(isShiftClosed(D, 'Sáng', at(D, '08:00'), null, at(D, '13:30'), SHIFTS)).toBe(true);
    // In chiều thiếu
    expect(isShiftClosed(D, 'Chiều', null, at(D, '17:30'), at(D, '17:29:59'), SHIFTS)).toBe(false);
    expect(isShiftClosed(D, 'Chiều', null, at(D, '17:30'), at(D, '17:30'), SHIFTS)).toBe(true);
    // Out chiều thiếu
    expect(isShiftClosed(D, 'Chiều', at(D, '13:30'), null, at(D, '23:58:59'), SHIFTS)).toBe(false);
    expect(isShiftClosed(D, 'Chiều', at(D, '13:30'), null, at(D, '23:59'), SHIFTS)).toBe(true);
    // Đủ 2 mốc
    expect(isShiftClosed(D, 'Sáng', at(D, '08:00'), at(D, '12:00'), at(D, '23:59'), SHIFTS)).toBe(false);
    // 00:00 ngày D+1 giờ VN
    const midnight = new Date('2026-12-08T17:00:00Z');
    expect(isShiftClosed(D, 'Sáng', null, null, midnight, SHIFTS)).toBe(true);
    expect(isShiftClosed(D, 'Sáng', at(D, '08:00'), null, midnight, SHIFTS)).toBe(true);
    expect(isShiftClosed(D, 'Chiều', null, at(D, '17:30'), midnight, SHIFTS)).toBe(true);
    expect(isShiftClosed(D, 'Chiều', at(D, '13:30'), null, midnight, SHIFTS)).toBe(true);
  });
});
