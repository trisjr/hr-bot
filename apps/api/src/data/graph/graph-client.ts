import type { Clock } from '../../shared/ports/clock.js';
import type { TokenProvider } from './token.js';

export const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

/** `idempotent` thử lại 429 và 503; `throttleOnly` chỉ thử lại 429. Không request nào thử lại timeout hay 5xx khác. */
export type RetryPolicy = 'idempotent' | 'throttleOnly';

export interface GraphRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** Đường dẫn sau `/v1.0/`, hoặc URL tuyệt đối (ví dụ `@odata.nextLink`). */
  path: string;
  body?: unknown;
  bytes?: Uint8Array;
  headers?: Record<string, string>;
  /** Mặc định `idempotent`. */
  retry?: RetryPolicy;
}

export interface GraphResponse {
  status: number;
  headers: Headers;
  body: unknown;
}

export class GraphError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    readonly body: unknown,
    message: string,
  ) {
    super(message);
    this.name = 'GraphError';
  }
}

export interface GraphClientOptions {
  fetch: typeof fetch;
  token: TokenProvider;
  clock: Clock;
  sleep: (ms: number) => Promise<void>;
  maxConcurrent?: number;
  maxAttempts?: number;
  timeoutMs?: number;
}

/** `Retry-After` là số giây hoặc HTTP-date. Thiếu header thì chờ 1, 2, 4, 8 giây theo lần thử. */
export function retryDelayMs(headers: Headers, attempt: number, now: Date): number {
  const header = headers.get('Retry-After');
  if (header !== null) {
    const trimmed = header.trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
    const at = Date.parse(trimmed);
    if (!Number.isNaN(at)) return Math.max(0, at - now.getTime());
  }
  return 1000 * 2 ** Math.max(0, attempt - 1);
}

class Semaphore {
  private active = 0;
  private readonly waiters: (() => void)[] = [];

  constructor(private readonly max: number) {}

  async acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active++;
      return;
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve));
  }

  /** Nhường chỗ thẳng cho người đang chờ, nên `active` không đổi khi có người chờ. */
  release(): void {
    const next = this.waiters.shift();
    if (next) next();
    else this.active--;
  }
}

function errorCode(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const error = (body as { error?: { code?: unknown } }).error;
  return typeof error?.code === 'string' ? error.code : null;
}

function errorMessage(body: unknown): string {
  if (typeof body === 'object' && body !== null) {
    const message = (body as { error?: { message?: unknown } }).error?.message;
    if (typeof message === 'string') return message;
  }
  return typeof body === 'string' ? body : '';
}

/** Lớp mỏng bọc `fetch`: token, giới hạn request song song, thử lại theo `Retry-After`. */
export class GraphClient {
  private readonly semaphore: Semaphore;
  private readonly maxAttempts: number;
  private readonly timeoutMs: number;

  constructor(private readonly o: GraphClientOptions) {
    this.semaphore = new Semaphore(o.maxConcurrent ?? 6);
    this.maxAttempts = o.maxAttempts ?? 5;
    this.timeoutMs = o.timeoutMs ?? 30_000;
  }

  /** Ném `GraphError` khi status ≥ 400 sau khi đã thử lại theo policy. */
  async send(r: GraphRequest): Promise<GraphResponse> {
    const policy = r.retry ?? 'idempotent';
    for (let attempt = 1; ; attempt++) {
      const res = await this.once(r);
      const retryable = res.status === 429 || (res.status === 503 && policy === 'idempotent');
      if (retryable && attempt < this.maxAttempts) {
        await this.o.sleep(retryDelayMs(res.headers, attempt, this.o.clock.now()));
        continue;
      }
      if (res.status >= 400) {
        const message = `${r.method} ${r.path} → ${res.status} ${errorMessage(res.body)}`.trim();
        throw new GraphError(res.status, errorCode(res.body), res.body, message);
      }
      return res;
    }
  }

  /** Đi theo `@odata.nextLink` tới hết, trả mọi phần tử của `value`. */
  async listAll(path: string): Promise<unknown[]> {
    const items: unknown[] = [];
    let next: string | null = path;
    while (next !== null) {
      const res = await this.send({ method: 'GET', path: next });
      const body = res.body as { value?: unknown[]; '@odata.nextLink'?: string };
      items.push(...(body.value ?? []));
      next = body['@odata.nextLink'] ?? null;
    }
    return items;
  }

  private async once(r: GraphRequest): Promise<GraphResponse> {
    const url = /^https?:\/\//.test(r.path) ? r.path : `${GRAPH_BASE}/${r.path.replace(/^\//, '')}`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...r.headers,
    };
    let body: Uint8Array | string | undefined;
    if (r.bytes !== undefined) {
      headers['Content-Type'] = 'application/octet-stream';
      body = r.bytes;
    } else if (r.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(r.body);
    }

    await this.semaphore.acquire();
    try {
      headers.Authorization = `Bearer ${await this.o.token.getToken()}`;
      let res: Response;
      try {
        res = await this.o.fetch(url, {
          method: r.method,
          headers,
          body,
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
        const code = timeout ? 'timeout' : 'network';
        throw new GraphError(0, code, null, `${r.method} ${r.path} → ${code}: ${String(e)}`);
      }
      const text = await res.text();
      let parsed: unknown = null;
      if (text !== '') {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }
      return { status: res.status, headers: res.headers, body: parsed };
    } finally {
      this.semaphore.release();
    }
  }
}
