import { Hono } from 'hono';
import { expect, test } from 'vitest';
import { clientIp } from './client-ip.js';

const app = new Hono().get('/', (c) => c.text(clientIp(c)));
const from = (remoteAddress: string) => ({ incoming: { socket: { remoteAddress } } });
const ipOf = async (headers: Record<string, string>, env?: unknown) => (await app.request('/', { headers }, env)).text();

test('(a) sau proxy loopback: lấy phần tử cuối của X-Forwarded-For', async () => {
  expect(await ipOf({ 'X-Forwarded-For': '1.2.3.4, 203.0.113.9' }, from('127.0.0.1'))).toBe('203.0.113.9');
  expect(await ipOf({ 'X-Forwarded-For': '1.2.3.4 ,  2001:db8::1 ' }, from('::1'))).toBe('2001:db8::1');
  expect(await ipOf({}, from('127.0.0.1'))).toBe('127.0.0.1');
});

test('(b) kết nối từ ngoài: không tin X-Forwarded-For', async () => {
  expect(await ipOf({ 'X-Forwarded-For': '1.2.3.4' }, from('198.51.100.4'))).toBe('198.51.100.4');
});

test('(c) không có thông tin kết nối: unknown', async () => {
  expect(await ipOf({ 'X-Forwarded-For': '1.2.3.4' })).toBe('unknown');
});
