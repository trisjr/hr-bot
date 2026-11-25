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
  source.setDaily('123', date, result);

  expect(await source.getDailyLogwork('123', date)).toEqual(result);
  expect(await source.getDailyLogwork('456', date)).toEqual({ status: 'Không', lines: [], error: null });
  expect(source.calls).toEqual([
    { method: 'getDailyLogwork', args: ['123', date] },
    { method: 'getDailyLogwork', args: ['456', date] },
  ]);
});

test('đếm task tuần, người chưa đặt thì 0', async () => {
  const source = new FakeLogworkSource();
  source.setWeekly({ year: 2026, week: 50 }, { '123': { done: 3, inProgress: 1 } });
  expect(await source.getWeeklyTaskCounts(['123', '456'], { year: 2026, week: 50 })).toEqual({
    '123': { done: 3, inProgress: 1 },
    '456': { done: 0, inProgress: 0 },
  });
});
