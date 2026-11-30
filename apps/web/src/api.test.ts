import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { api } from './api';

const assign = vi.fn();
const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('location', { pathname: '/duyet/abc', search: '?x=1&y=a b', assign });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test('get: thành công trả JSON đã parse, gửi credentials same-origin', async () => {
  fetchMock.mockResolvedValue(json({ ok: 1 }));
  await expect(api.get<{ ok: number }>('/api/today')).resolves.toEqual({ ok: 1 });
  expect(fetchMock).toHaveBeenCalledWith('/api/today', expect.objectContaining({ credentials: 'same-origin' }));
});

test('post: gửi JSON kèm Content-Type và credentials same-origin', async () => {
  fetchMock.mockResolvedValue(json({ done: true }));
  await expect(api.post('/api/action', { a: 1 })).resolves.toEqual({ done: true });
  expect(fetchMock).toHaveBeenCalledWith('/api/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ a: 1 }),
  });
});

test('401: chuyển sang /auth/login kèm returnTo đã encode, promise không resolve', async () => {
  fetchMock.mockResolvedValue(json({ error: 'unauthenticated' }, 401));
  const settled = vi.fn();
  void api.get('/api/me').then(settled, settled);
  await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
  expect(assign).toHaveBeenCalledWith('/auth/login?returnTo=' + encodeURIComponent('/duyet/abc?x=1&y=a b'));
  await new Promise((r) => setTimeout(r, 20));
  expect(settled).not.toHaveBeenCalled();
});

test.each([403, 500])('%i: throw Error mang `error` từ body JSON', async (status) => {
  fetchMock.mockResolvedValue(json({ error: 'Không có quyền' }, status));
  await expect(api.get('/api/admin/x')).rejects.toThrow('Không có quyền');
  expect(assign).not.toHaveBeenCalled();
});

test('lỗi không có body JSON: throw Error có mã trạng thái', async () => {
  fetchMock.mockResolvedValue(new Response('boom', { status: 502 }));
  await expect(api.get('/api/x')).rejects.toThrow('502');
});
