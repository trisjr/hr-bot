import { describe, expect, test } from 'vitest';
import {
  addDays,
  dayOfWeek,
  instantAt,
  isoWeekOf,
  localDateOf,
  parseLocalDate,
  parseLocalTime,
} from './time.js';

const d = parseLocalDate;
const t = parseLocalTime;

describe('localDateOf', () => {
  test('16:59Z còn là ngày cũ, 17:00Z đã sang ngày mới theo giờ VN', () => {
    expect(localDateOf(new Date('2026-12-07T16:59:00Z'))).toBe('2026-12-07');
    expect(localDateOf(new Date('2026-12-07T17:00:00Z'))).toBe('2026-12-08');
  });
});

describe('instantAt', () => {
  test('08:00 giờ VN là 01:00 UTC', () => {
    expect(instantAt(d('2026-12-07'), t('08:00')).toISOString()).toBe('2026-12-07T01:00:00.000Z');
  });

  test('00:30 giờ VN rơi vào ngày hôm trước theo UTC', () => {
    expect(instantAt(d('2026-12-07'), t('00:30')).toISOString()).toBe('2026-12-06T17:30:00.000Z');
  });
});

describe('addDays', () => {
  test('qua năm mới', () => {
    expect(addDays(d('2026-12-31'), 1)).toBe('2027-01-01');
  });

  test('lùi ngày', () => {
    expect(addDays(d('2026-03-01'), -1)).toBe('2026-02-28');
  });
});

describe('dayOfWeek', () => {
  test('Thứ 2 là 1, CN là 7', () => {
    expect(dayOfWeek(d('2026-12-07'))).toBe(1);
    expect(dayOfWeek(d('2026-12-06'))).toBe(7);
  });
});

describe('isoWeekOf', () => {
  test('các tuần giáp năm', () => {
    expect(isoWeekOf(d('2026-12-31'))).toEqual({ year: 2026, week: 53 });
    expect(isoWeekOf(d('2027-01-04'))).toEqual({ year: 2027, week: 1 });
    expect(isoWeekOf(d('2021-01-03'))).toEqual({ year: 2020, week: 53 });
  });
});

describe('parse', () => {
  test('từ chối ngày không tồn tại và sai định dạng', () => {
    expect(() => parseLocalDate('2026-02-30')).toThrow();
    expect(() => parseLocalDate('07/12/2026')).toThrow();
  });

  test('từ chối giờ sai định dạng', () => {
    expect(() => parseLocalTime('8:00')).toThrow();
    expect(() => parseLocalTime('24:00')).toThrow();
    expect(parseLocalTime('23:59')).toBe('23:59');
  });
});
