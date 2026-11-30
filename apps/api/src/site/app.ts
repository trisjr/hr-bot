import { Hono, type Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { AuthProvider } from './auth.js';
import type { SiteDeps } from './deps.js';
import { layout, safeReturnTo } from './layout.js';
import { html } from 'hono/html';
import { actionPage, actionTitle } from './pages/action.js';
import { REPORT_FORBIDDEN, reportPage, type ReportPeriodPath } from './pages/reports.js';
import { localDateOf, parseLocalDate, type LocalDate } from '../shared/time.js';
import { ADMIN_ONLY, exportFormHtml, exportResultHtml, proxyFormHtml } from './pages/admin.js';
import { approvalDetailHtml, approvalListHtml } from './pages/approvals.js';
import { explanationHtml } from './pages/explanation.js';
import { todayHtml } from './pages/today.js';
import { cookieOptions, endSession, OIDC_COOKIE, OIDC_SECONDS, readSession, startSession } from './session.js';
import { resolveViewer, type Viewer } from './viewer.js';

export type { SiteDeps } from './deps.js';
export type { AuthProvider } from './auth.js';
export type { Viewer } from './viewer.js';

const LOGIN_FAILED = 'Đăng nhập không thành công, thử lại.';
const BAD_REQUEST = 'Yêu cầu không hợp lệ.';
const NOT_FOUND = 'Không tìm thấy trang.';

const loginUrl = (returnTo: string) => `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

/** Path + query của một URL tuyệt đối hoặc tương đối; không phân tích được thì "/". */
function pathOf(raw: string | undefined): string {
  if (!raw) return '/';
  try {
    const url = new URL(raw, 'http://placeholder.invalid');
    return safeReturnTo(url.pathname + url.search);
  } catch {
    return '/';
  }
}

export function createSite(deps: SiteDeps, auth: AuthProvider): Hono<{ Variables: { viewer: Viewer } }> {
  const { site } = deps.config;
  const origin = new URL(site.baseUrl).origin;
  const redirectUri = `${site.baseUrl}/auth/callback`;
  const app = new Hono<{ Variables: { viewer: Viewer } }>();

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

  app.use('*', async (c, next) => {
    if (c.req.method === 'POST' && c.req.header('Origin') !== origin) return c.text(BAD_REQUEST, 403);
    const upn = await readSession(c, site, deps.clock);
    if (upn === null) {
      const returnTo = c.req.method === 'POST' ? pathOf(c.req.header('Referer')) : pathOf(c.req.url);
      return c.redirect(loginUrl(returnTo), 302);
    }
    c.set('viewer', await resolveViewer(deps, upn));
    await next();
  });

  app.use('/admin/*', async (c, next) => {
    const viewer = c.get('viewer');
    if (viewer.employee?.role !== 'Admin') {
      return c.html(await layout(viewer, 'Không có quyền', html`<p>${ADMIN_ONLY}</p>`), 403);
    }
    await next();
  });

  app.get('/admin/cham-ho', async (c) => c.html(await layout(c.get('viewer'), 'Chấm hộ', proxyFormHtml(deps))));

  app.get('/admin/xuat-cong', async (c) => c.html(await layout(c.get('viewer'), 'Xuất công', exportFormHtml(deps))));

  app.post('/admin/xuat-cong', async (c) => {
    const viewer = c.get('viewer');
    const body = await c.req.parseBody();
    const month = typeof body.month === 'string' ? body.month : '';
    return c.html(await layout(viewer, 'Xuất công', exportResultHtml(deps, viewer.employee!, month)));
  });

  app.get('/', async (c) => {
    const viewer = c.get('viewer');
    return c.html(await layout(viewer, 'Hôm nay', todayHtml(deps, viewer)));
  });

  const notFound = async (viewer: Viewer) => layout(viewer, 'Không tìm thấy', html`<p>${NOT_FOUND}</p>`);

  app.get('/giai-trinh/:date/:type/:shift?', async (c) => {
    const viewer = c.get('viewer');
    const { date, type, shift } = c.req.param();
    const returnTo = safeReturnTo(pathOf(c.req.url));
    const body = await explanationHtml(deps, viewer, { date, type, shift }, returnTo);
    if (body === null) return c.html(await notFound(viewer), 404);
    return c.html(await layout(viewer, 'Giải trình', body));
  });

  app.get('/duyet', async (c) => {
    const viewer = c.get('viewer');
    return c.html(await layout(viewer, 'Duyệt đơn', approvalListHtml(deps, viewer)));
  });

  app.get('/duyet/:id', async (c) => {
    const viewer = c.get('viewer');
    const body = await approvalDetailHtml(deps, viewer, c.req.param('id'), '/duyet');
    if (body === null) return c.html(await notFound(viewer), 404);
    return c.html(await layout(viewer, 'Duyệt đơn', body));
  });

  app.post('/action', async (c) => {
    const viewer = c.get('viewer');
    const body = await c.req.parseBody();
    return c.html(await layout(viewer, actionTitle(body), actionPage(deps, viewer, body)));
  });

  app.get('/bao-cao', (c) => c.redirect(`/bao-cao/ngay/${localDateOf(deps.clock.now())}`, 302));

  const reportRoute = (path: ReportPeriodPath) => async (c: Context<{ Variables: { viewer: Viewer } }>) => {
    const viewer = c.get('viewer');
    let date: LocalDate;
    try {
      date = parseLocalDate(c.req.param('date') ?? '');
    } catch {
      return c.html(await notFound(viewer), 404);
    }
    const page = await reportPage(deps, viewer, path, date);
    if (page === null) return c.html(await layout(viewer, 'Không có quyền', html`<p>${REPORT_FORBIDDEN}</p>`), 403);
    return c.html(await layout(viewer, page.title, page.body));
  };
  app.get('/bao-cao/ngay/:date', reportRoute('ngay'));
  app.get('/bao-cao/tuan/:date', reportRoute('tuan'));

  return app;
}
