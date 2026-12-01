import { describe, expect, test } from 'vitest';
import { formatDate, formatDateTime, formatTime } from './format.js';
import { parseLocalDate } from './time.js';

describe('định dạng ngày giờ', () => {
  test('formatTime và formatDate theo giờ VN', () => {
    expect(formatTime(new Date('2026-12-07T01:05:00Z'))).toBe('08:05');
    expect(formatDate(parseLocalDate('2026-12-07'))).toBe('07/12/2026');
    expect(formatDateTime(new Date('2026-12-07T17:30:00Z'))).toBe('08/12/2026 00:30');
  });

  test('formatDateTime dùng giờ VN, không dùng UTC', () => {
    expect(formatDateTime(new Date('2026-12-07T17:00:00Z'))).toBe('08/12/2026 00:00');
    expect(formatDateTime(new Date('2027-01-04T03:30:00Z'))).toBe('04/01/2027 10:30');
  });
});
