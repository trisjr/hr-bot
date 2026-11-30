import { expect, test } from 'vitest';
import { formatNumber, formatPercent } from './format.js';

test('format: 0.6 thành "60.0%", null thành "—"', () => {
  expect(formatPercent(0.6)).toBe('60.0%');
  expect(formatPercent(null)).toBe('—');
  expect(formatPercent(0)).toBe('0.0%');
});

test('format: formatNumber bỏ phần thập phân thừa', () => {
  expect(formatNumber(1.5)).toBe('1.5');
  expect(formatNumber(2)).toBe('2');
});
