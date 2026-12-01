import { describe, expect, it } from 'vitest';
import { formatDailyCode } from './daily-code.js';

describe('formatDailyCode', () => {
  it('R28 hai ca cùng mã ghi mã đó', () => {
    expect(formatDailyCode('X', 'X')).toBe('X');
    expect(formatDailyCode('P', 'P')).toBe('P');
  });

  it('R28 ghép theo thứ tự cố định', () => {
    expect(formatDailyCode('X', 'P')).toBe('0.5X+0.5P');
    expect(formatDailyCode('P', 'X')).toBe('0.5X+0.5P');
    expect(formatDailyCode('Ro', 'X')).toBe('0.5X+0.5Ro');
    expect(formatDailyCode('KL', 'Ô')).toBe('0.5Ô+0.5KL');
  });

  it('R28 một ca chưa có mã', () => {
    expect(formatDailyCode('X', null)).toBe('0.5X');
    expect(formatDailyCode(null, 'P')).toBe('0.5P');
    expect(formatDailyCode(null, null)).toBeNull();
  });
});
