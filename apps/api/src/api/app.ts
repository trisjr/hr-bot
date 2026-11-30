import type { ApiError, MeDto } from '@hr-bot/contract';
import { Hono } from 'hono';
import type { AuthProvider } from '../site/auth.js';
import type { SiteDeps } from '../site/deps.js';
import { readSession } from '../site/session.js';
import { resolveViewer, type Viewer } from '../site/viewer.js';

const UNAUTHENTICATED = 'Chưa đăng nhập.';
const BAD_ORIGIN = 'Yêu cầu không hợp lệ.';

export type ApiEnv = { Variables: { viewer: Viewer } };

/**
 * Tầng JSON `/api/*`, cùng phiên `hr_session` với site. Khác site: không phiên → 401 JSON
 * (không redirect), POST sai `Origin` → 403 JSON. Đăng nhập vẫn qua `/auth/*` của site.
 */
export function createApi(deps: SiteDeps, auth: AuthProvider): Hono<ApiEnv> {
  void auth; // chưa dùng: đăng nhập còn ở `/auth/*` của site; giữ chữ ký để main.ts nối dây một lần.
  const { site } = deps.config;
  const origin = new URL(site.baseUrl).origin;
  const app = new Hono<ApiEnv>();

  app.use('/api/*', async (c, next) => {
    if (c.req.method === 'POST' && c.req.header('Origin') !== origin) {
      return c.json({ error: BAD_ORIGIN } satisfies ApiError, 403);
    }
    const upn = await readSession(c, site, deps.clock);
    if (upn === null) return c.json({ error: UNAUTHENTICATED } satisfies ApiError, 401);
    c.set('viewer', await resolveViewer(deps, upn));
    await next();
  });

  app.get('/api/me', (c) => {
    const { upn, employee, isOwner } = c.get('viewer');
    const me: MeDto = {
      upn,
      isOwner,
      employee: employee && {
        personnelId: employee.personnelId,
        fullName: employee.fullName,
        role: employee.role,
        unit: employee.unit,
      },
    };
    return c.json(me);
  });

  return app;
}
