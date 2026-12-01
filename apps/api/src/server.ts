import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { createApi } from './api/app.js';
import { createAuthApp } from './site/app.js';
import type { AuthProvider } from './site/auth.js';
import type { SiteDeps } from './site/deps.js';
import { createWeb } from './site/web.js';

/** Thư mục build của web: `WEB_DIST_DIR` nếu đặt (tương đối thì tính từ thư mục chạy), mặc định `apps/web/dist`. */
export function webDistDir(env: Record<string, string | undefined>): string {
  const configured = env.WEB_DIST_DIR;
  if (configured !== undefined && configured !== '') return path.resolve(configured);
  return fileURLToPath(new URL('../../web/dist', import.meta.url));
}

/**
 * Một origin cho cả ba phần: `/api/*` (JSON), `/auth/*` (đăng nhập) và phần còn lại là SPA đã build.
 * Thứ tự quan trọng: `/api` và `/auth` được khớp trước nên fallback SPA không nuốt chúng.
 */
export function createServer(deps: SiteDeps, auth: AuthProvider, opts: { distDir: string }): Hono {
  const app = new Hono();
  app.route('/', createApi(deps, auth));
  app.route('/', createAuthApp(deps, auth));
  app.route('/', createWeb(deps, opts));
  return app;
}
