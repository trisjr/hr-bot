import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** 10/8, 172.16/12, 192.168/16 (kể cả dạng `::ffff:`) và IPv6 fc00::/7: mạng nội bộ của Docker, nơi Traefik nối tới. */
function isPrivate(address: string): boolean {
  const v4 = address.startsWith('::ffff:') ? address.slice(7) : address;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(v4);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return /^f[cd][0-9a-f]{2}:/i.test(address);
}

/**
 * IP của người gọi. Sau proxy tin cậy thì lấy phần tử cuối của `X-Forwarded-For`: proxy thêm IP client vào cuối, phần đầu
 * do client tự đặt được. Proxy tin cậy là kết nối từ loopback (Caddy cùng máy), thêm mạng nội bộ khi `trustPrivateProxy`
 * (Traefik của Dokploy trong mạng Docker). Kết nối khác thì không tin header. Không có thông tin kết nối thì `'unknown'`.
 */
export function clientIp(c: Context, trustPrivateProxy = false): string {
  let address: string | undefined;
  try {
    address = getConnInfo(c).remote.address;
  } catch {
    return 'unknown';
  }
  if (address === undefined || address === '') return 'unknown';
  const forwarded = c.req.header('X-Forwarded-For');
  const trusted = LOOPBACK.has(address) || (trustPrivateProxy && isPrivate(address));
  if (trusted && forwarded !== undefined) {
    const last = forwarded.split(',').at(-1)!.trim();
    if (last !== '') return last;
  }
  return address;
}
