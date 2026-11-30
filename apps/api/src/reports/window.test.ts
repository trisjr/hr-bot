import { expect, test } from 'vitest';
import { parseLocalDate as d } from '../shared/time.js';
import { dailyWindow, monthlyWindow, weeklyWindow } from './window.js';

test('dailyWindow: 2026-12-07 phủ từ đầu tháng trước tới date + 31', () => {
  expect(dailyWindow(d('2026-12-07'))).toEqual({ from: d('2026-11-01'), to: d('2027-01-07') });
});

test('dailyWindow: tháng 1 lùi về tháng 12 năm trước', () => {
  expect(dailyWindow(d('2027-01-05')).from).toBe(d('2026-12-01'));
});

test('weeklyWindow: W50 2026 phủ 2 tuần trước và ngày lễ tới chủ nhật + 31', () => {
  expect(weeklyWindow({ year: 2026, week: 50 })).toEqual({
    from: d('2026-11-01'),
    to: d('2027-01-13'),
  });
});

test('weeklyWindow: W04 2027 (25/01 đến 29/01) lấy từ đầu tháng trước của thứ 6', () => {
  const w = weeklyWindow({ year: 2027, week: 4 });
  expect(w.from).toBe(d('2026-12-01'));
  expect(w.to).toBe(d('2027-03-03'));
});

test('monthlyWindow: 12/2026 xuất ngày 2027-01-04 phủ tới 2027-01-31', () => {
  expect(monthlyWindow({ year: 2026, month: 12 }, new Date('2027-01-04T03:30:00Z'))).toEqual({
    from: d('2026-12-01'),
    to: d('2027-01-31'),
  });
});

test('monthlyWindow: xuất rất muộn thì kéo tới hôm nay', () => {
  expect(monthlyWindow({ year: 2026, month: 12 }, new Date('2027-03-10T03:30:00Z')).to).toBe(
    d('2027-03-10'),
  );
});
