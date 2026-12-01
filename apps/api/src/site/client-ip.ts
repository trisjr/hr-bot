import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * IP của người gọi. Sau Caddy (kết nối từ loopback) thì lấy phần tử cuối của `X-Forwarded-For`: Caddy thêm IP client
 * vào cuối, phần đầu do client tự đặt được. Kết nối từ ngoài thì không tin header. Không có thông tin kết nối thì `'unknown'`.
 */
export function clientIp(c: Context): string {
  let address: string | undefined;
  try {
    address = getConnInfo(c).remote.address;
  } catch {
    return 'unknown';
  }
  if (address === undefined || address === '') return 'unknown';
  const forwarded = c.req.header('X-Forwarded-For');
  if (LOOPBACK.has(address) && forwarded !== undefined) {
    const last = forwarded.split(',').at(-1)!.trim();
    if (last !== '') return last;
  }
  return address;
}
