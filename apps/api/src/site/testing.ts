// Chỉ test dùng.
import type { Hono } from 'hono';
import { serializeSigned } from 'hono/utils/cookie';
import type { AuthProvider } from './auth.js';
import type { SiteDeps } from './deps.js';
import { SESSION_COOKIE, sessionValue } from './session.js';

/** Origin của `SITE_BASE_URL` trong `makeTestDeps`. */
export const TEST_ORIGIN = 'https://hr.example.com';

/** Entra giả: `begin` trả URL cố định; `complete` trả `upn` khi callback có `code` và `pending` đúng. */
export function testAuth(upn: string): AuthProvider {
  return {
    begin: () => Promise.resolve({ url: 'https://login.test/authorize?state=s', pending: 'pending-token' }),
    complete: (callbackUrl, pending) => {
      if (pending !== 'pending-token' || !callbackUrl.searchParams.get('code')) {
        return Promise.reject(new Error('callback không hợp lệ'));
      }
      return Promise.resolve(upn);
    },
  };
}

/** Giá trị cho header `Cookie` của một phiên mới lập tại `now`; hết hạn theo `deps.clock`. */
export async function sessionCookie(deps: SiteDeps, upn: string, now: Date = deps.clock.now()): Promise<string> {
  const clock = { now: () => now };
  const header = await serializeSigned(SESSION_COOKIE, sessionValue(upn, clock), deps.config.site.sessionSecret);
  return header.split(';')[0]!;
}

/** POST form kèm `Origin` đúng; `cookie` bỏ trống là không có phiên. */
export function postForm(app: Pick<Hono, 'request'>, path: string, fields: Record<string, string>, cookie?: string) {
  const headers: Record<string, string> = { Origin: TEST_ORIGIN, 'Content-Type': 'application/x-www-form-urlencoded' };
  if (cookie) headers.Cookie = cookie;
  return app.request(path, { method: 'POST', headers, body: new URLSearchParams(fields).toString() });
}
