import { describe, expect, it } from 'vitest';
import { LogworkReadError } from './errors.js';
import { createRequestScheduler } from './scheduler.js';
import { createVirtualTime } from './virtual-time.js';

const START = new Date('2026-11-25T10:30:00Z'); // 17:30 giờ VN

function setup(opts: { maxConcurrent?: number; rateLimitPerMinute?: number } = {}) {
  const vt = createVirtualTime(START);
  const scheduler = createRequestScheduler({ clock: vt.clock, sleep: vt.sleep, ...opts });
  const now = () => vt.clock.now().getTime();
  return { vt, scheduler, now };
}

describe('createRequestScheduler', () => {
  it('không quá 4 request đồng thời', async () => {
    const { vt, scheduler } = setup();
    let active = 0;
    let maxActive = 0;
    const job = async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await vt.sleep(100);
      active -= 1;
    };
    const all = Promise.all(Array.from({ length: 30 }, () => scheduler.run(job)));
    await vt.run(all);
    expect(maxActive).toBe(4);
    expect(active).toBe(0);
  });

  it('không cửa sổ 60 giây nào quá 90 lượt', async () => {
    const { vt, scheduler, now } = setup({ rateLimitPerMinute: 100 });
    const starts: number[] = [];
    const t0 = now();
    const all = Promise.all(
      Array.from({ length: 250 }, () =>
        scheduler.run(() => {
          starts.push(now());
          return Promise.resolve();
        }),
      ),
    );
    await vt.run(all);
    expect(starts).toHaveLength(250);
    for (const t of starts) {
      const inWindow = starts.filter((s) => s >= t && s < t + 60_000).length;
      expect(inWindow).toBeLessThanOrEqual(90);
    }
    expect(Math.max(...starts) - t0).toBeGreaterThanOrEqual(120_000);
  });

  it('ưu tiên theo thứ tự vào hàng', async () => {
    const { vt, scheduler } = setup({ maxConcurrent: 1 });
    const order: number[] = [];
    const all = Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        scheduler.run(async () => {
          order.push(i);
          await vt.sleep(10);
        }),
      ),
    );
    await vt.run(all);
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('pauseUntil dừng mọi request', async () => {
    const { vt, scheduler, now } = setup();
    const resumeAt = now() + 30_000;
    const starts: number[] = [];
    let active = 0;
    let maxActive = 0;
    const jobs = Array.from({ length: 10 }, () =>
      scheduler.run(async () => {
        starts.push(now());
        active += 1;
        maxActive = Math.max(maxActive, active);
        await vt.sleep(50);
        active -= 1;
      }),
    );
    scheduler.pauseUntil(resumeAt); // các job vừa vào hàng, chưa bắt đầu
    await vt.run(Promise.all(jobs));
    expect(starts).toHaveLength(10);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(resumeAt);
    expect(maxActive).toBeLessThanOrEqual(4);
  });

  it('job lỗi trả chỗ đồng thời', async () => {
    const { vt, scheduler } = setup({ maxConcurrent: 1 });
    const first = scheduler.run(() => Promise.reject(new Error('hỏng')));
    const rest = Array.from({ length: 5 }, (_, i) => scheduler.run(() => Promise.resolve(i)));
    const settled = Promise.allSettled([first, ...rest]);
    const results = await vt.run(settled);
    expect(results[0].status).toBe('rejected');
    expect(results.slice(1).map((r) => (r.status === 'fulfilled' ? r.value : null))).toEqual([0, 1, 2, 3, 4]);
  });

  it('job ném lỗi đồng bộ cũng trả chỗ', async () => {
    const { vt, scheduler } = setup({ maxConcurrent: 1 });
    const bad = scheduler.run((): Promise<number> => {
      throw new Error('ném đồng bộ');
    });
    const good = scheduler.run(() => Promise.resolve(7));
    const results = await vt.run(Promise.allSettled([bad, good]));
    expect(results[0].status).toBe('rejected');
    expect(results[1]).toEqual({ status: 'fulfilled', value: 7 });
  });

  it('hạn chót tính cả thời gian xếp hàng', async () => {
    const { vt, scheduler, now } = setup();
    scheduler.pauseUntil(now() + 30_000);
    let called = 0;
    const p = scheduler.run(
      () => {
        called += 1;
        return Promise.resolve();
      },
      { deadlineAt: now() + 20_000 },
    );
    const settled = Promise.allSettled([p]);
    const [r] = await vt.run(settled);
    expect(r.status).toBe('rejected');
    if (r.status === 'rejected') {
      expect(r.reason).toBeInstanceOf(LogworkReadError);
      expect((r.reason as LogworkReadError).kind).toBe('timeout');
    }
    expect(called).toBe(0);
  });

  // Ghi lại mốc giờ ảo lúc job được xử lý xong (chạy xong hoặc bị từ chối).
  const outcome = <T>(p: Promise<T>, now: () => number) =>
    p.then(
      (value) => ({ ok: true as const, value, at: now() }),
      (reason: unknown) => ({ ok: false as const, reason, at: now() }),
    );

  it('job xếp hàng sau job đang chạy bị từ chối đúng lúc hết hạn, không đợi tới lượt', async () => {
    const { vt, scheduler, now } = setup({ maxConcurrent: 1 });
    const t0 = now();
    const slow = outcome(scheduler.run(() => vt.sleep(30_000)), now);
    const waiting = outcome(scheduler.run(() => Promise.resolve(), { deadlineAt: t0 + 20_000 }), now);
    const [, r] = await vt.run(Promise.all([slow, waiting]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r.reason as LogworkReadError).kind).toBe('timeout');
    expect(r.at - t0).toBe(20_000);
  });

  it('job hết hạn ở giữa hàng bị từ chối đúng lúc hết hạn, job trước và sau vẫn chạy', async () => {
    const { vt, scheduler, now } = setup({ maxConcurrent: 1 });
    const t0 = now();
    scheduler.pauseUntil(t0 + 30_000); // job đầu hàng (không hạn chót) phải chờ tới 30 giây
    const calls: string[] = [];
    const job = (name: string) => () => {
      calls.push(name);
      return Promise.resolve(name);
    };
    const head = outcome(scheduler.run(job('head')), now);
    const expired = outcome(scheduler.run(job('expired'), { deadlineAt: t0 + 20_000 }), now);
    const late = outcome(scheduler.run(job('late'), { deadlineAt: t0 + 50_000 }), now);
    const [h, e, l] = await vt.run(Promise.all([head, expired, late]));

    expect(e.ok).toBe(false);
    if (!e.ok) {
      expect(e.reason).toBeInstanceOf(LogworkReadError);
      expect((e.reason as LogworkReadError).kind).toBe('timeout');
    }
    expect(e.at - t0).toBe(20_000);
    expect(h.ok && l.ok).toBe(true);
    expect(h.at - t0).toBe(30_000);
    expect(calls).toEqual(['head', 'late']);
  });
});
