import { Hono } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { AuthProvider } from './auth.js';
import type { SiteDeps } from './deps.js';
import { safeReturnTo } from './return-to.js';
import { cookieOptions, endSession, OIDC_COOKIE, OIDC_SECONDS, startSession } from './session.js';

const LOGIN_FAILED = 'Đăng nhập không thành công, thử lại.';
const BAD_REQUEST = 'Yêu cầu không hợp lệ.';

/** Đăng nhập Entra và phiên cookie: `/auth/login`, `/auth/callback`, `/auth/logout`. Trang và dữ liệu nằm ở `createWeb` và `createApi`. */
export function createAuthApp(deps: SiteDeps, auth: AuthProvider): Hono {
  const { site } = deps.config;
  const origin = new URL(site.baseUrl).origin;
  const redirectUri = `${site.baseUrl}/auth/callback`;
  const app = new Hono();

  app.get('/auth/login', async (c) => {
    const returnTo = safeReturnTo(c.req.query('returnTo'));
    const { url, pending } = await auth.begin(redirectUri);
    await setSignedCookie(c, OIDC_COOKIE, JSON.stringify({ pending, returnTo }), site.sessionSecret, cookieOptions(site, OIDC_SECONDS));
    return c.redirect(url, 302);
  });

  app.get('/auth/callback', async (c) => {
    try {
      const raw = await getSignedCookie(c, site.sessionSecret, OIDC_COOKIE);
      if (!raw) throw new Error('thiếu cookie hr_oidc');
      const { pending, returnTo } = JSON.parse(raw) as { pending: string; returnTo: string };
      // Dựng lại từ baseUrl: sau reverse proxy, `c.req.url` có thể mang host nội bộ.
      const incoming = new URL(c.req.url);
      const callbackUrl = new URL(incoming.pathname + incoming.search, site.baseUrl);
      const upn = await auth.complete(callbackUrl, pending, redirectUri);
      const target = safeReturnTo(returnTo);
      await startSession(c, site, deps.clock, upn);
      deleteCookie(c, OIDC_COOKIE, { path: '/' });
      return c.redirect(target, 302);
    } catch (e) {
      deps.logger.error('Đăng nhập thất bại', { message: e instanceof Error ? e.message : String(e) });
      return c.text(LOGIN_FAILED, 400);
    }
  });

  app.post('/auth/logout', (c) => {
    if (c.req.header('Origin') !== origin) return c.text(BAD_REQUEST, 403);
    endSession(c);
    return c.redirect('/auth/login', 302);
  });

  return app;
}
