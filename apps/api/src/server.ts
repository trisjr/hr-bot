import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { createApi } from './api/app.js';
import type { ExportReader } from './shared/ports/export-store.js';
import type { LoginService } from './shared/ports/login.js';
import type { SiteDeps } from './site/deps.js';
import { createExportsApp, createLoginApp } from './site/login-app.js';
import { createWeb } from './site/web.js';

/** Thư mục build của web: `WEB_DIST_DIR` nếu đặt (tương đối thì tính từ thư mục chạy), mặc định `apps/web/dist`. */
export function webDistDir(env: Record<string, string | undefined>): string {
  const configured = env.WEB_DIST_DIR;
  if (configured !== undefined && configured !== '') return path.resolve(configured);
  return fileURLToPath(new URL('../../web/dist', import.meta.url));
}

/**
 * Một origin cho mọi phần: `/api/*` (JSON), `/dang-nhap` và `/auth/*` (đăng nhập), `/exports/*` (tải file xuất công)
 * và phần còn lại là SPA đã build. Thứ tự quan trọng: các router riêng được khớp trước nên fallback SPA không nuốt chúng.
 */
export function createServer(
  deps: SiteDeps & { exportReader: ExportReader },
  login: LoginService,
  opts: { distDir: string },
): Hono {
  const app = new Hono();
  app.route('/', createApi(deps));
  app.route('/', createLoginApp(deps, login));
  app.route('/', createExportsApp(deps));
  app.route('/', createWeb(deps, opts));
  return app;
}
