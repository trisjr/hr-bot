import { describe, expect, test } from 'vitest';
import { formatDate, formatDateTime, formatTime } from './format.js';
import { parseLocalDate } from './time.js';

describe('định dạng ngày giờ', () => {
  test('formatTime và formatDate theo giờ VN', () => {
    expect(formatTime(new Date('2026-12-07T01:05:00Z'))).toBe('08:05');
    expect(formatDate(parseLocalDate('2026-12-07'))).toBe('07/12/2026');
    expect(formatDateTime(new Date('2026-12-07T17:30:00Z'))).toBe('08/12/2026 00:30');
  });
});
