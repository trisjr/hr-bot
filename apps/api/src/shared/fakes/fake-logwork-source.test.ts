import { expect, test } from 'vitest';
import { parseLocalDate, parseLocalTime } from '../time.js';
import { FakeLogworkSource } from './fake-logwork-source.js';

const date = parseLocalDate('2026-12-07');

test('trả kết quả đã đặt, ngày chưa đặt thì trả Không, và ghi lại lượt gọi', async () => {
  const source = new FakeLogworkSource();
  const result = {
    status: 'Có' as const,
    lines: [{ time: parseLocalTime('09:00'), category: 'Dev', content: 'API chấm công', status: 'Done' }],
    error: null,
  };
  source.setDaily('TNM001', date, result);

  expect(await source.getDailyLogwork({ personnelId: 'TNM001' }, date)).toEqual(result);
  expect(await source.getDailyLogwork({ personnelId: 'TNM002' }, date)).toEqual({ status: 'Không', lines: [], error: null });
  expect(source.calls).toEqual([
    { method: 'getDailyLogwork', args: ['TNM001', date] },
    { method: 'getDailyLogwork', args: ['TNM002', date] },
  ]);
});

test('đếm task tuần, người chưa đặt thì 0', async () => {
  const source = new FakeLogworkSource();
  source.setWeekly({ year: 2026, week: 50 }, { TNM001: { done: 3, inProgress: 1 } });
  expect(await source.getWeeklyTaskCounts([{ personnelId: 'TNM001' }, { personnelId: 'TNM002' }], { year: 2026, week: 50 })).toEqual({
    TNM001: { done: 3, inProgress: 1 },
    TNM002: { done: 0, inProgress: 0 },
  });
});
