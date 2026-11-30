import { describe, expect, it } from 'vitest';
import { classifyOtDay, explanationDeadline, isWorkingDay, weekRangeOf } from './calendar.js';
import { d } from './fixtures.js';

describe('explanationDeadline', () => {
  it('R24 ngày thường', () => {
    expect(explanationDeadline(d('2026-12-08'), []).toISOString()).toBe('2026-12-09T03:00:00.000Z');
  });

  it('R24 Thứ 6 → Thứ 2', () => {
    expect(explanationDeadline(d('2026-12-11'), []).toISOString()).toBe('2026-12-14T03:00:00.000Z');
  });

  it('R24 qua lễ và cuối tuần', () => {
    expect(explanationDeadline(d('2026-12-31'), [d('2027-01-01')]).toISOString()).toBe(
      '2027-01-04T03:00:00.000Z',
    );
  });

  it('R24 qua lễ giữa tuần', () => {
    expect(explanationDeadline(d('2026-12-08'), [d('2026-12-09')]).toISOString()).toBe(
      '2026-12-10T03:00:00.000Z',
    );
  });

  it('R24 hạn tính từ ngày OT Thứ 7', () => {
    expect(explanationDeadline(d('2026-12-12'), []).toISOString()).toBe('2026-12-14T03:00:00.000Z');
  });
});

describe('isWorkingDay', () => {
  it('R24 Thứ 7 và ngày lễ không phải ngày làm việc', () => {
    expect(isWorkingDay(d('2026-12-12'), [])).toBe(false);
    expect(isWorkingDay(d('2027-01-01'), [d('2027-01-01')])).toBe(false);
    expect(isWorkingDay(d('2026-12-08'), [])).toBe(true);
  });
});

describe('classifyOtDay', () => {
  it('R37 lễ > cuối tuần > thường', () => {
    expect(classifyOtDay(d('2026-12-12'), [])).toBe('Cuối tuần');
    expect(classifyOtDay(d('2026-12-12'), [d('2026-12-12')])).toBe('Ngày lễ');
    expect(classifyOtDay(d('2026-12-08'), [])).toBe('Ngày thường');
  });
});

describe('weekRangeOf', () => {
  it('R14 tuần Thứ 2 đến CN', () => {
    expect(weekRangeOf(d('2026-12-13'))).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(weekRangeOf(d('2026-12-14'))).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    expect(weekRangeOf(d('2026-12-07'))).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });
});
