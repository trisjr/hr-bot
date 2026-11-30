import type { Clock } from '../../shared/ports/clock.js';
import { LogworkReadError } from './errors.js';

export interface SchedulerOptions {
  clock: Clock;
  sleep: (ms: number) => Promise<void>;
  /** Mặc định 4. */
  maxConcurrent?: number;
  /** Mặc định 100. Scheduler chỉ dùng 90% làm biên an toàn. */
  rateLimitPerMinute?: number;
}

export interface RequestScheduler {
  /** `deadlineAt` là mốc tuyệt đối (ms, theo `Clock`), tính cả thời gian xếp hàng. */
  run<T>(job: () => Promise<T>, opts?: { deadlineAt?: number }): Promise<T>;
  /** Không job nào bắt đầu trước mốc này (dùng khi gặp 429). */
  pauseUntil(resumeAtMs: number): void;
}

interface Queued {
  start: () => void;
  reject: (e: unknown) => void;
  deadlineAt: number | undefined;
}

const WINDOW_MS = 60_000;

/**
 * Hàng đợi FIFO. Một job bắt đầu khi: số job đang chạy dưới `maxConcurrent`, đã qua mốc `pauseUntil`,
 * và số lần bắt đầu trong 60 giây gần nhất dưới `floor(0.9 × rateLimitPerMinute)`.
 * Job có `deadlineAt` bị từ chối (`timeout`) mà không chạy khi tới mốc đó, ở bất kỳ vị trí nào trong hàng;
 * job đứng đầu hàng mà biết chắc không kịp bắt đầu trước mốc thì bị từ chối sớm hơn.
 */
export function createRequestScheduler(opts: SchedulerOptions): RequestScheduler {
  const maxConcurrent = opts.maxConcurrent ?? 4;
  const windowLimit = Math.max(1, Math.floor(0.9 * (opts.rateLimitPerMinute ?? 100)));
  const queue: Queued[] = [];
  const startTimes: number[] = [];
  const wakes = new Set<number>();
  let running = 0;
  let pausedUntil = 0;

  function timeout(deadlineAt: number): LogworkReadError {
    return new LogworkReadError('timeout', `Quá hạn chót (${new Date(deadlineAt).toISOString()}) khi chờ tới lượt gọi ClickUp`);
  }

  function wakeAt(at: number, now: number): void {
    if (wakes.has(at)) return;
    wakes.add(at);
    void opts.sleep(at - now).then(() => {
      wakes.delete(at);
      pump();
    });
  }

  function expire(now: number): void {
    for (let i = 0; i < queue.length; ) {
      const q = queue[i]!;
      if (q.deadlineAt !== undefined && now >= q.deadlineAt) {
        queue.splice(i, 1);
        q.reject(timeout(q.deadlineAt));
      } else {
        i += 1;
      }
    }
  }

  function pump(): void {
    const now = opts.clock.now().getTime();
    while (startTimes.length > 0 && startTimes[0]! <= now - WINDOW_MS) startTimes.shift();
    expire(now);
    drain(now);
    // Job còn xếp hàng phải được đánh thức đúng mốc hết hạn, dù đứng sau job khác.
    for (const q of queue) if (q.deadlineAt !== undefined) wakeAt(q.deadlineAt, now);
  }

  function drain(now: number): void {
    for (;;) {
      const head = queue[0];
      if (!head) return;
      if (running >= maxConcurrent) return; // job xong sẽ gọi pump

      let waitUntil = now;
      if (startTimes.length >= windowLimit) {
        waitUntil = Math.max(waitUntil, startTimes[startTimes.length - windowLimit]! + WINDOW_MS);
      }
      waitUntil = Math.max(waitUntil, pausedUntil);

      if (waitUntil > now) {
        if (head.deadlineAt !== undefined && waitUntil >= head.deadlineAt) {
          queue.shift();
          head.reject(timeout(head.deadlineAt));
          continue;
        }
        wakeAt(waitUntil, now);
        return;
      }

      queue.shift();
      startTimes.push(now);
      running += 1;
      head.start();
    }
  }

  return {
    run<T>(job: () => Promise<T>, runOpts?: { deadlineAt?: number }): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        queue.push({
          deadlineAt: runOpts?.deadlineAt,
          reject,
          start: () => {
            let p: Promise<T>;
            try {
              p = job();
            } catch (e) {
              p = Promise.reject(e instanceof Error ? e : new Error(String(e)));
            }
            p.then(resolve, reject).finally(() => {
              running -= 1;
              pump();
            });
          },
        });
        queueMicrotask(pump);
      });
    },
    pauseUntil(resumeAtMs) {
      pausedUntil = Math.max(pausedUntil, resumeAtMs);
    },
  };
}
