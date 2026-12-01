import { expect, test, vi } from 'vitest';
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { GraphClient, GraphError, retryDelayMs, type GraphClientOptions } from './graph-client.js';

type Step = { status: number; body?: unknown; headers?: Record<string, string> } | 'timeout';

function scripted(steps: Step[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: url as string, init: init ?? {} });
    const step = steps.shift() ?? { status: 200, body: {} };
    if (step === 'timeout') {
      const err = new Error('timed out');
      err.name = 'TimeoutError';
      return Promise.reject(err);
    }
    const body = step.body === undefined ? null : JSON.stringify(step.body);
    return Promise.resolve(new Response(body, { status: step.status, headers: step.headers }));
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}

function client(fetch: typeof globalThis.fetch, extra: Partial<GraphClientOptions> = {}) {
  const sleep = vi.fn<(ms: number) => Promise<void>>(() => Promise.resolve());
  const graph = new GraphClient({
    fetch,
    token: { getToken: () => Promise.resolve('tok') },
    clock: new FakeClock(new Date('2026-12-07T01:00:00Z')),
    sleep,
    ...extra,
  });
  return { graph, sleep };
}

test('chờ đúng số giây của Retry-After rồi thành công', async () => {
  const { fetch, calls } = scripted([{ status: 429, headers: { 'Retry-After': '2' } }, { status: 200, body: { ok: 1 } }]);
  const { graph, sleep } = client(fetch);
  const res = await graph.send({ method: 'GET', path: 'sites/s' });
  expect(res.body).toEqual({ ok: 1 });
  expect(sleep).toHaveBeenCalledWith(2000);
  expect(calls).toHaveLength(2);
});

test('Retry-After dạng HTTP-date tính theo clock', () => {
  const headers = new Headers({ 'Retry-After': 'Mon, 07 Dec 2026 01:00:05 GMT' });
  expect(retryDelayMs(headers, 1, new Date('2026-12-07T01:00:00Z'))).toBe(5000);
  const now = new Date('2026-12-07T01:00:00Z');
  expect(retryDelayMs(new Headers(), 1, now)).toBe(1000);
  expect(retryDelayMs(new Headers(), 3, now)).toBe(4000);
});

test('503 được thử lại với idempotent, không thử lại với throttleOnly', async () => {
  const a = scripted([{ status: 503 }, { status: 200, body: {} }]);
  await client(a.fetch).graph.send({ method: 'GET', path: 'x' });
  expect(a.calls).toHaveLength(2);

  const b = scripted([{ status: 503, body: { error: { code: 'serviceNotAvailable', message: 'busy' } } }]);
  const err = await client(b.fetch)
    .graph.send({ method: 'POST', path: 'x', body: {}, retry: 'throttleOnly' })
    .catch((e: unknown) => e);
  expect(err).toBeInstanceOf(GraphError);
  expect((err as GraphError).status).toBe(503);
  expect((err as GraphError).code).toBe('serviceNotAvailable');
  expect(b.calls).toHaveLength(1);
});

test('hết maxAttempts thì ném GraphError(429)', async () => {
  const { fetch, calls } = scripted(Array.from({ length: 5 }, () => ({ status: 429 })));
  const err = await client(fetch, { maxAttempts: 3 })
    .graph.send({ method: 'GET', path: 'x' })
    .catch((e: unknown) => e);
  expect((err as GraphError).status).toBe(429);
  expect(calls).toHaveLength(3);
});

test('500 và timeout không được thử lại', async () => {
  const a = scripted([{ status: 500 }]);
  await expect(client(a.fetch).graph.send({ method: 'GET', path: 'x' })).rejects.toMatchObject({ status: 500 });
  expect(a.calls).toHaveLength(1);

  const b = scripted(['timeout']);
  await expect(client(b.fetch).graph.send({ method: 'GET', path: 'x' })).rejects.toMatchObject({
    status: 0,
    code: 'timeout',
  });
  expect(b.calls).toHaveLength(1);
});

test('không bao giờ quá maxConcurrent request cùng lúc', async () => {
  let inFlight = 0;
  let peak = 0;
  const fetch = (() => {
    inFlight++;
    peak = Math.max(peak, inFlight);
    return new Promise<Response>((resolve) =>
      setTimeout(() => {
        inFlight--;
        resolve(new Response('{}', { status: 200 }));
      }, 2),
    );
  }) as unknown as typeof globalThis.fetch;
  const { graph } = client(fetch, { maxConcurrent: 6 });
  await Promise.all(Array.from({ length: 20 }, () => graph.send({ method: 'GET', path: 'x' })));
  expect(peak).toBe(6);
});

test('gửi bearer token và body JSON', async () => {
  const { fetch, calls } = scripted([{ status: 201, body: {} }]);
  await client(fetch).graph.send({ method: 'POST', path: '/sites/s/lists', body: { a: 1 }, headers: { 'If-Match': 'e' } });
  const { url, init } = calls[0]!;
  expect(url).toBe('https://graph.microsoft.com/v1.0/sites/s/lists');
  const headers = init.headers as Record<string, string>;
  expect(headers.Authorization).toBe('Bearer tok');
  expect(headers['Content-Type']).toBe('application/json');
  expect(headers['If-Match']).toBe('e');
  expect(init.body).toBe('{"a":1}');
});

test('đi theo nextLink tới hết', async () => {
  const next = (n: number) => `https://graph.microsoft.com/v1.0/x?$skiptoken=${n}`;
  const { fetch, calls } = scripted([
    { status: 200, body: { value: [1, 2], '@odata.nextLink': next(2) } },
    { status: 200, body: { value: [3, 4], '@odata.nextLink': next(4) } },
    { status: 200, body: { value: [5] } },
  ]);
  expect(await client(fetch).graph.listAll('x')).toEqual([1, 2, 3, 4, 5]);
  expect(calls.map((c) => c.url)).toEqual(['https://graph.microsoft.com/v1.0/x', next(2), next(4)]);
});
