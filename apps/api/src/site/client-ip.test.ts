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

test('(d) TRUST_PROXY=private: tin proxy trong mạng nội bộ, không tin IP công khai', async () => {
  const trusting = new Hono().get('/', (c) => c.text(clientIp(c, true)));
  const ip = async (remote: string) =>
    (await trusting.request('/', { headers: { 'X-Forwarded-For': '1.2.3.4, 203.0.113.9' } }, from(remote))).text();
  for (const remote of ['10.0.1.5', '172.18.0.3', '192.168.1.2', '::ffff:10.0.1.5', 'fd00::5', '127.0.0.1']) {
    expect(await ip(remote)).toBe('203.0.113.9');
  }
  for (const remote of ['172.32.0.1', '198.51.100.4', '2001:db8::1']) expect(await ip(remote)).toBe(remote);
  // Mặc định (không bật) thì mạng nội bộ cũng không được tin.
  expect(await ipOf({ 'X-Forwarded-For': '1.2.3.4' }, from('10.0.1.5'))).toBe('10.0.1.5');
});

test('(c) không có thông tin kết nối: unknown', async () => {
  expect(await ipOf({ 'X-Forwarded-For': '1.2.3.4' })).toBe('unknown');
});
