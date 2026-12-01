// Chỉ dùng để dev. Không import từ `src/` production và không được nối vào `src/main.ts`.
//
// Dựng một server giả dữ liệu cho FE chạy thử khi chưa có `.env` thật (Entra, SharePoint, ClickUp): repo trong bộ nhớ
// của `makeTestDeps`, đăng nhập giả bằng `/dev-login`. Từ chối chạy khi `APP_ENV` khác `development`.
import { Hono } from 'hono';
import { makeTestDeps, vn } from '../src/bot/testing/fixtures.js';
import { createReportBuilder, createReportDatasetLoader } from '../src/reports/index.js';
import { createServer, webDistDir } from '../src/server.js';
import type { AuthProvider } from '../src/site/auth.js';
import type { SiteDeps } from '../src/site/deps.js';
import { startSession } from '../src/site/session.js';

/** Origin của Vite dev server: API đòi `Origin` của mọi POST khớp `SITE_BASE_URL`, mà proxy của Vite giữ nguyên `Origin`. */
export const DEFAULT_SITE_BASE_URL = 'http://localhost:5173';
export const DEFAULT_PORT = 3978;
/** Thứ Hai 08:05 giờ VN, trong khung check-in sáng; đồng hồ đứng yên ở đó. */
const DEFAULT_NOW = vn('2026-12-07', '08:05');

export const DEV_ONLY = 'dev-fake chỉ chạy khi APP_ENV=development.';

/** Fail-closed: cần `APP_ENV=development` và không được có `NODE_ENV=production` (máy chủ thật thường đặt một trong hai). */
export function assertDevelopment(env: Record<string, string | undefined>): void {
  if (env.APP_ENV !== 'development') {
    throw new Error(`${DEV_ONLY} Hiện APP_ENV=${env.APP_ENV ?? '(chưa đặt)'}. Dữ liệu giả và /dev-login không được dùng ngoài dev.`);
  }
  if (env.NODE_ENV === 'production') {
    throw new Error(`${DEV_ONLY} NODE_ENV=production: đây là môi trường chạy thật, từ chối mở /dev-login.`);
  }
}

/** Vai trong `/dev-login?as=<vai>`, ứng với người trong fixture của `makeTestDeps`. */
export const DEV_ROLES = ['member', 'head', 'admin', 'ceo', 'owner', 'unknown'] as const;
export type DevRole = (typeof DEV_ROLES)[number];

const isDevRole = (value: string): value is DevRole => (DEV_ROLES as readonly string[]).includes(value);

/** Entra giả: đăng nhập lại là vào thẳng `/dev-login` (vai Member). */
const devAuth: AuthProvider = {
  begin: () => Promise.resolve({ url: '/dev-login', pending: 'dev' }),
  complete: () => Promise.reject(new Error('Đăng nhập Entra không có ở dev-fake')),
};

export function createDevFakeApp(env: Record<string, string | undefined>): { app: Hono; deps: SiteDeps; baseUrl: string } {
  assertDevelopment(env);
  const baseUrl = new URL(env.SITE_BASE_URL || DEFAULT_SITE_BASE_URL).origin;
  const startRaw = env.DEV_CLOCK_START;
  const start = startRaw ? new Date(startRaw) : DEFAULT_NOW;
  if (Number.isNaN(start.getTime())) throw new Error(`DEV_CLOCK_START không hợp lệ: ${startRaw}`);

  const t = makeTestDeps(start);
  const { deps } = t;
  const siteDeps: SiteDeps = {
    ...deps,
    config: { ...deps.config, site: { ...deps.config.site, baseUrl } },
    reports: createReportBuilder({ rules: deps.rules, shifts: deps.config.shifts }),
    loader: createReportDatasetLoader(t.repos),
  };

  const upns: Record<DevRole, string> = {
    member: t.employee('TNM001').email,
    head: t.employee('TNM010').email,
    admin: t.employee('TNM020').email,
    ceo: t.employee('TNM030').email,
    owner: deps.config.ownerEmail,
    unknown: 'khong.quen@example.com',
  };

  const app = new Hono();
  // Phải khớp trước `createServer`: route SPA của nó nuốt mọi GET còn lại.
  app.get('/dev-login', async (c) => {
    const role = (c.req.query('as') ?? 'member').toLowerCase();
    if (!isDevRole(role)) return c.text(`Vai không hợp lệ. Chọn một trong: ${DEV_ROLES.join(', ')}.`, 400);
    await startSession(c, siteDeps.config.site, siteDeps.clock, upns[role]);
    return c.redirect('/', 302);
  });
  app.route('/', createServer(siteDeps, devAuth, { distDir: webDistDir(env) }));
  return { app, deps: siteDeps, baseUrl };
}
