// Gọi một bản flow Power Automate (trigger HTTP) để gửi một thông báo vào Teams (spec mục 6).
import { systemClock } from '../shared/clock.js';
import type { Clock } from '../shared/ports/clock.js';

/** `throttled` chỉ `true` khi flow trả 429: dispatcher cho bản đó nghỉ, không tính lần thử. */
export type FlowResult =
  | { ok: true }
  | { ok: false; retryable: boolean; throttled: boolean; retryAfterMs: number | null; error: string };

export interface FlowClient {
  post(n: { key: string; recipient: string; kind: string; card: unknown }): Promise<FlowResult>;
}

const ERROR_BODY_CHARS = 200;

/** Thay mọi lần xuất hiện của URL và secret bằng `***` để chúng không lọt vào cột `error` hay log. */
function masker(secrets: string[]): (text: string) => string {
  const words = secrets.filter((s) => s !== '');
  return (text) => words.reduce((t, w) => t.split(w).join('***'), text);
}

/** `Retry-After` là số giây hoặc HTTP-date; không đọc được thì `null`. */
function retryAfterMs(header: string | null, now: Date): number | null {
  if (header === null || header.trim() === '') return null;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - now.getTime());
}

export function createFlowClient(o: {
  url: string;
  secret: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Chỉ dùng để đổi `Retry-After` dạng HTTP-date ra số mili giây. */
  clock?: Clock;
}): FlowClient {
  const clock = o.clock ?? systemClock;
  const doFetch = o.fetch ?? fetch;
  const timeoutMs = o.timeoutMs ?? 30_000;
  const mask = masker([o.url, o.secret]);
  const failure = (error: string): FlowResult => ({
    ok: false,
    retryable: true,
    throttled: false,
    retryAfterMs: null,
    error: mask(error),
  });

  return {
    async post(n) {
      let res: Response;
      try {
        res = await doFetch(o.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-HR-Secret': o.secret },
          body: JSON.stringify({ key: n.key, recipient: n.recipient, kind: n.kind, card: n.card }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'TimeoutError') return failure(`Flow không trả lời sau ${timeoutMs} ms`);
        return failure(`Lỗi gọi flow: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (res.status === 200) return { ok: true };
      if (res.status === 202) {
        return {
          ok: false,
          retryable: false,
          throttled: false,
          retryAfterMs: null,
          error: 'Flow trả 202: thiếu bước Response, không biết thẻ đã gửi chưa',
        };
      }
      const body = await res.text().catch(() => '');
      const error = `${res.status} ${mask(body).slice(0, ERROR_BODY_CHARS)}`.trim();
      if (res.status === 429) {
        return {
          ok: false,
          retryable: true,
          throttled: true,
          retryAfterMs: retryAfterMs(res.headers.get('Retry-After'), clock.now()),
          error: mask(error),
        };
      }
      return failure(error);
    },
  };
}

/** Development khi không có URL flow: chỉ ghi log, coi như đã gửi. */
export function createLogOnlyFlowClient(log: (message: string, meta?: object) => void): FlowClient {
  return {
    post(n) {
      log('Thông báo (chưa cấu hình flow, chỉ ghi log)', { key: n.key, recipient: n.recipient, kind: n.kind });
      return Promise.resolve({ ok: true });
    },
  };
}
