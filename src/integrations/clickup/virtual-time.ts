import type { Clock } from '../../shared/ports/clock.js';

export interface VirtualTime {
  clock: Clock;
  /** Đăng ký một mốc giờ ảo; resolve khi `run` tua tới mốc đó. */
  sleep: (ms: number) => Promise<void>;
  /** Chạy `p` tới khi xong: xả microtask, tua giờ ảo tới mốc sớm nhất, lặp lại. */
  run: <T>(p: Promise<T>) => Promise<T>;
}

interface Timer {
  at: number;
  seq: number;
  resolve: () => void;
}

/** Helper cho test: giờ và `sleep` chạy theo giờ ảo, không chờ thật. */
export function createVirtualTime(start: Date): VirtualTime {
  let nowMs = start.getTime();
  let seq = 0;
  let timers: Timer[] = [];

  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

  return {
    clock: { now: () => new Date(nowMs) },
    sleep(ms) {
      return new Promise<void>((resolve) => {
        timers.push({ at: nowMs + Math.max(0, ms), seq: seq++, resolve });
      });
    },
    async run(p) {
      let settled = false;
      const markSettled = () => {
        settled = true;
      };
      p.then(markSettled, markSettled);
      for (;;) {
        await flush();
        if (settled) return p;
        if (timers.length === 0) {
          throw new Error('virtual-time: không còn mốc giờ nào mà promise vẫn chưa xong');
        }
        nowMs = Math.max(nowMs, Math.min(...timers.map((t) => t.at)));
        const due = timers.filter((t) => t.at <= nowMs).sort((a, b) => a.seq - b.seq);
        timers = timers.filter((t) => t.at > nowMs);
        for (const t of due) t.resolve();
      }
    },
  };
}
