import { describe, expect, test } from 'vitest';
import { FakeClock } from '../shared/fakes/fake-clock.js';
import { createFlowClient } from './flow-client.js';

const URL_ = 'https://prod.example.com/workflows/abc/triggers/manual/run?sig=SIGSECRET';
const SECRET = 's3cr3t-value';
const N = { key: 'K1', recipient: 'a@x.com', kind: 'CHECK_IN', card: { type: 'AdaptiveCard' } };

function fakeFetch(res: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return res();
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

const client = (res: () => Response | Promise<Response>) => {
  const f = fakeFetch(res);
  return { c: createFlowClient({ url: URL_, secret: SECRET, fetch: f.fetch }), calls: f.calls };
};

describe('createFlowClient', () => {
  test('POST JSON có X-HR-Secret, body đúng bốn trường; 200 là ok', async () => {
    const { c, calls } = client(() => new Response('{}', { status: 200 }));
    expect(await c.post(N)).toEqual({ ok: true });
    const [call] = calls;
    expect(call!.url).toBe(URL_);
    expect(call!.init.method).toBe('POST');
    const headers = new Headers(call!.init.headers);
    expect(headers.get('X-HR-Secret')).toBe(SECRET);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(call!.init.body as string)).toEqual(N);
  });

  test('429 có Retry-After giây', async () => {
    const { c } = client(() => new Response('', { status: 429, headers: { 'Retry-After': '7' } }));
    expect(await c.post(N)).toMatchObject({ ok: false, retryable: true, throttled: true, retryAfterMs: 7000 });
  });

  test('429 có Retry-After dạng HTTP-date', async () => {
    const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
    const at = new Date('2026-12-07T01:00:20Z').toUTCString();
    const f = fakeFetch(() => new Response('', { status: 429, headers: { 'Retry-After': at } }));
    const c = createFlowClient({ url: URL_, secret: SECRET, fetch: f.fetch, clock });
    expect(await c.post(N)).toMatchObject({ ok: false, throttled: true, retryAfterMs: 20_000 });
  });

  test('429 không có Retry-After thì retryAfterMs null', async () => {
    const { c } = client(() => new Response('', { status: 429 }));
    expect(await c.post(N)).toMatchObject({ ok: false, retryable: true, throttled: true, retryAfterMs: null });
  });

  test('502 kèm body: error có mã và nội dung, thử lại được', async () => {
    const { c } = client(() => new Response('{"error":"Teams"}', { status: 502 }));
    const r = await c.post(N);
    expect(r).toMatchObject({ ok: false, retryable: true, throttled: false, retryAfterMs: null });
    if (r.ok) throw new Error('phải lỗi');
    expect(r.error).toContain('502');
    expect(r.error).toContain('Teams');
  });

  test('401 thử lại được', async () => {
    const { c } = client(() => new Response('', { status: 401 }));
    expect(await c.post(N)).toMatchObject({ ok: false, retryable: true });
  });

  test('202 không thử lại, nhắc thiếu bước Response', async () => {
    const { c } = client(() => new Response('', { status: 202 }));
    const r = await c.post(N);
    expect(r).toMatchObject({ ok: false, retryable: false, throttled: false, retryAfterMs: null });
    if (r.ok) throw new Error('phải lỗi');
    expect(r.error).toContain('thiếu bước Response');
  });

  test('body dài chỉ giữ 200 ký tự đầu', async () => {
    const { c } = client(() => new Response('x'.repeat(1000), { status: 500 }));
    const r = await c.post(N);
    if (r.ok) throw new Error('phải lỗi');
    expect(r.error.length).toBeLessThan(220);
  });

  test('fetch ném TimeoutError: lỗi thử lại được', async () => {
    const { c } = client(() => {
      throw new DOMException('The operation timed out', 'TimeoutError');
    });
    expect(await c.post(N)).toMatchObject({ ok: false, retryable: true, retryAfterMs: null });
  });

  test('error không chứa secret và URL kể cả khi body echo lại', async () => {
    const { c } = client(() => new Response(`bad ${SECRET} at ${URL_} again ${SECRET}`, { status: 400 }));
    const r = await c.post(N);
    if (r.ok) throw new Error('phải lỗi');
    expect(r.error).not.toContain(SECRET);
    expect(r.error).not.toContain(URL_);
    expect(r.error).toContain('***');
  });

  test('lỗi mạng có URL trong message cũng bị che', async () => {
    const { c } = client(() => {
      throw new TypeError(`fetch failed: ${URL_} secret=${SECRET}`);
    });
    const r = await c.post(N);
    if (r.ok) throw new Error('phải lỗi');
    expect(r).toMatchObject({ retryable: true });
    expect(r.error).not.toContain(SECRET);
    expect(r.error).not.toContain(URL_);
  });
});
