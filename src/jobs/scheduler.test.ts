// Q2, Q6, Q7: thử lại tối đa 5 lần, hạn mỗi slot, không chạy chồng, hàng đợi chung với `rescanLeaves`.
import { describe, expect, test } from 'vitest';
import { vn } from '../bot/testing/fixtures.js';
import { recordIdOf } from '../shared/model/attendance.js';
import { parseLocalDate } from '../shared/time.js';
import { createScheduler, DEFAULT_SCHEDULER_OPTIONS } from './scheduler.js';
import { runClock } from './testing/day.js';
import { createHarness, type Harness } from './testing/harness.js';

const D = parseLocalDate('2026-12-08');

const slotErrors = (h: Harness, slotId: string) => h.logger.lines.filter((l) => l.startsWith('ERROR Slot lỗi') && l.includes(slotId));
const alerts = (h: Harness) => h.recorder.sent.flatMap((s) => (s.intent.kind === 'ADMIN_ALERT' ? [s.intent.message] : []));
const checkIns = (h: Harness) => h.recorder.sent.filter((s) => s.intent.kind === 'CHECK_IN').length;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

const settle = () => new Promise((r) => setTimeout(r, 5));

describe('scheduler', () => {
  test('lỗi hạ tầng: slot thử lại ở tick sau, tối đa 5 lần rồi dừng và báo Admin một lần', async () => {
    const h = createHarness({ now: vn(D, '12:00'), goLiveDate: D });
    h.repos.attendance.listInRange = () => Promise.reject(new Error('Graph 503'));
    await runClock(h, vn(D, '12:05'));

    expect(slotErrors(h, 'CHECK_OUT_AM:2026-12-08')).toHaveLength(5);
    const failed = alerts(h).filter((m) => m.includes('CHECK_OUT_AM:2026-12-08'));
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatch(/đã thử 5 lần.*Graph 503/);
    expect(h.recorder.sent.filter((s) => s.intent.kind === 'CHECK_OUT')).toEqual([]);
  });

  test('lỗi hạ tầng hết trước lần thứ 5: slot chạy xong, không báo Admin', async () => {
    const h = createHarness({ now: vn(D, '12:00'), goLiveDate: D });
    const original = h.repos.attendance.listInRange.bind(h.repos.attendance);
    let failures = 2;
    h.repos.attendance.listInRange = (from, to) =>
      failures-- > 0 ? Promise.reject(new Error('Graph 503')) : original(from, to);
    await runClock(h, vn(D, '12:05'));

    expect(slotErrors(h, 'CHECK_OUT_AM:2026-12-08').length).toBeGreaterThan(0);
    expect(slotErrors(h, 'CHECK_OUT_AM:2026-12-08').length).toBeLessThan(5);
    expect(h.recorder.sent.filter((s) => s.intent.kind === 'CHECK_OUT')).toHaveLength(8);
    expect(alerts(h)).toEqual([]);
  });

  test('slot quá hạn tính là lỗi và không chặn slot sau; hết treo thì gửi tiếp, người dính lượt treo nhận thẻ sau 2 phút', async () => {
    const prev = parseLocalDate('2026-12-07');
    const h = createHarness({ now: vn(D, '10:00'), goLiveDate: prev });
    const jobs = createScheduler(h.jobDeps, { ...DEFAULT_SCHEDULER_OPTIONS, slotTimeoutMs: 20 });
    h.faults.hang = true;
    await jobs.tick();

    expect(slotErrors(h, 'CHECK_IN_AM:2026-12-08')[0]).toContain('quá hạn 20 ms');
    // DEADLINE_1000 chạy sau slot bị treo: bản ghi của Thứ 2 đã được tạo.
    expect(await h.repos.attendance.get(recordIdOf(prev, 'TNM001'))).not.toBeNull();

    h.faults.hang = false;
    for (let i = 0; i < 5; i++) {
      h.clock.advance(30_000);
      await jobs.tick();
    }
    expect(checkIns(h)).toBe(8);
  });

  test('không chạy chồng: gọi tick khi tick trước chưa xong thì nhận lại đúng lượt đó, thẻ không trùng', async () => {
    const h = createHarness({ now: vn(D, '08:00'), goLiveDate: D });
    const first = h.jobs.tick();
    const second = h.jobs.tick();
    expect(second).toBe(first);
    await first;
    await h.jobs.tick();
    expect(checkIns(h)).toBe(8);
  });

  test('tick và rescanLeaves dùng chung một hàng đợi: rescanLeaves chờ tick đang chạy xong (Q7)', async () => {
    const h = createHarness({ now: vn(D, '08:00'), goLiveDate: D });
    const events: string[] = [];
    const gate = deferred();
    let calls = 0;
    const jobs = createScheduler({
      ...h.jobDeps,
      refreshCache: async () => {
        if (calls++ === 0) {
          events.push('tick: bắt đầu');
          await gate.promise;
          events.push('tick: làm mới xong');
        }
        await h.cache.refresh();
      },
    });

    const tick = jobs.tick();
    const rescan = jobs.rescanLeaves().then(() => events.push('rescan: xong'));
    await settle();
    expect(events).toEqual(['tick: bắt đầu']);

    gate.resolve();
    await Promise.all([tick, rescan]);
    expect(events).toEqual(['tick: bắt đầu', 'tick: làm mới xong', 'rescan: xong']);
    expect(checkIns(h)).toBe(8);
  });

  test('start chạy tick theo nhịp, stop dừng nhịp và chờ lượt đang chạy', async () => {
    const h = createHarness({ now: vn(D, '08:00'), goLiveDate: D });
    const jobs = createScheduler(h.jobDeps, { ...DEFAULT_SCHEDULER_OPTIONS, tickIntervalMs: 5 });
    jobs.start();
    for (let i = 0; i < 50 && checkIns(h) < 8; i++) await settle();
    await jobs.stop();
    expect(checkIns(h)).toBe(8);

    h.clock.set(vn(D, '12:00'));
    await new Promise((r) => setTimeout(r, 30));
    expect(h.recorder.sent.filter((s) => s.intent.kind === 'CHECK_OUT')).toEqual([]);
  });
});
