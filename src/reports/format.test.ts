import { expect, test } from 'vitest';
import { parseLocalDate } from '../shared/time.js';
import { formatDate, formatDateTime, formatNumber, formatPercent } from './format.js';

test('format: 0.6 thành "60.0%", null thành "—", 2026-12-07 thành "07/12/2026"', () => {
  expect(formatPercent(0.6)).toBe('60.0%');
  expect(formatPercent(null)).toBe('—');
  expect(formatPercent(0)).toBe('0.0%');
  expect(formatDate(parseLocalDate('2026-12-07'))).toBe('07/12/2026');
});

test('format: formatDateTime dùng giờ VN, không dùng UTC', () => {
  expect(formatDateTime(new Date('2026-12-07T17:00:00Z'))).toBe('08/12/2026 00:00');
  expect(formatDateTime(new Date('2027-01-04T03:30:00Z'))).toBe('04/01/2027 10:30');
});

test('format: formatNumber bỏ phần thập phân thừa', () => {
  expect(formatNumber(1.5)).toBe('1.5');
  expect(formatNumber(2)).toBe('2');
});
