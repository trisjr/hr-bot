import { expect, test } from 'vitest';
import { makeTestDeps, vn } from '../bot/testing/fixtures.js';
import { createReportBuilder, createReportDatasetLoader } from '../reports/index.js';
import { createAuthApp } from './app.js';
import { upnFromClaims, type AuthProvider } from './auth.js';
import type { SiteDeps } from './deps.js';
import { pathOf, safeReturnTo } from './return-to.js';
import { cookieOptions } from './session.js';
import { postForm, sessionCookie, testAuth } from './testing.js';

const NOW = vn('2026-12-07', '09:00');

function setup(auth: AuthProvider = testAuth('tnm001@tenomad.test')) {
  const { deps, repos } = makeTestDeps(NOW);
  const siteDeps: SiteDeps = {
    ...deps,
    reports: createReportBuilder({ rules: deps.rules, shifts: deps.config.shifts }),
    loader: createReportDatasetLoader(repos),
  };
  return { deps: siteDeps, app: createAuthApp(siteDeps, auth) };
}

const cookiesOf = (res: Response) => res.headers.getSetCookie();
const cookieNamed = (res: Response, name: string) => cookiesOf(res).find((c) => c.startsWith(`${name}=`));
const pairOf = (setCookie: string) => setCookie.split(';')[0]!;

async function login(app: ReturnType<typeof setup>['app'], returnTo: string) {
  const start = await app.request(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  expect(start.status).toBe(302);
  expect(start.headers.get('Location')).toContain('https://login.test/authorize');
  const oidc = cookieNamed(start, 'hr_oidc')!;
  expect(oidc).toContain('HttpOnly');
  expect(oidc).toContain('Max-Age=600');
  return app.request('/auth/callback?code=abc&state=s', { headers: { Cookie: pairOf(oidc) } });
}

test('luồng login: callback đặt hr_session, xóa hr_oidc, về returnTo', async () => {
  const { app } = setup();
  const res = await login(app, '/duyet');
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe('/duyet');
  const session = cookieNamed(res, 'hr_session')!;
  expect(session).toContain('HttpOnly');
  expect(session).toContain('SameSite=Lax');
  expect(session).toContain('Path=/');
  expect(session).toContain('Secure');
  expect(session).toContain('Max-Age=43200');
  expect(cookieNamed(res, 'hr_oidc')).toContain('Max-Age=0');
});

test('returnTo=//evil.com bị đổi thành /', async () => {
  const { app } = setup();
  const res = await login(app, '//evil.com');
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe('/');
});

test.each(['/\t/evil.com', '/\t\\evil.com', '/\\evil.com', 'https://evil.com', '/a\nb', '/a\rb'])(
  'returnTo %j bị đổi thành / và callback vẫn thành công',
  async (returnTo) => {
    expect(safeReturnTo(returnTo)).toBe('/');
    const { app } = setup();
    const res = await login(app, returnTo);
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/');
    expect(cookieNamed(res, 'hr_session')).toBeDefined();
  },
);

test('safeReturnTo giữ path nội bộ có query', () => {
  expect(safeReturnTo('/duyet/R-1?a=b')).toBe('/duyet/R-1?a=b');
});

test('pathOf lấy path và query của URL tuyệt đối, đã qua safeReturnTo', () => {
  expect(pathOf('https://hr.example.com/duyet?a=1')).toBe('/duyet?a=1');
  expect(pathOf('https://hr.example.com//evil.com')).toBe('/');
  expect(pathOf(undefined)).toBe('/');
});

test('auth.complete ném lỗi: 400 và không đặt hr_session', async () => {
  const { app } = setup({ ...testAuth('x'), complete: () => Promise.reject(new Error('state sai')) });
  const res = await login(app, '/');
  expect(res.status).toBe(400);
  expect(await res.text()).toBe('Đăng nhập không thành công, thử lại.');
  expect(cookieNamed(res, 'hr_session')).toBeUndefined();
});

test('callback không có cookie hr_oidc: 400', async () => {
  const { app } = setup();
  const res = await app.request('/auth/callback?code=abc&state=s');
  expect(res.status).toBe(400);
  expect(cookieNamed(res, 'hr_session')).toBeUndefined();
});

test('logout xóa hr_session và về /auth/login; Origin lạ hoặc thiếu thì 403', async () => {
  const { deps, app } = setup();
  const cookie = await sessionCookie(deps, 'tnm001@tenomad.test');
  const res = await postForm(app, '/auth/logout', {}, cookie);
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe('/auth/login');
  expect(cookieNamed(res, 'hr_session')).toContain('Max-Age=0');
  const evil = await app.request('/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: 'https://evil.com' } });
  expect(evil.status).toBe(403);
  expect((await app.request('/auth/logout', { method: 'POST', headers: { Cookie: cookie } })).status).toBe(403);
});

test('upnFromClaims chỉ tin preferred_username, bỏ qua email; thiếu thì dùng sub', () => {
  expect(upnFromClaims({ preferred_username: 'a@tenomad.test', email: 'b@tenomad.test' })).toBe('a@tenomad.test');
  expect(upnFromClaims({ email: 'tnm001@tenomad.test', sub: 'abc-123' })).toBe('abc-123');
  expect(() => upnFromClaims({ email: 'x@y.z' })).toThrow();
});

test('cookie Secure theo scheme không phân biệt hoa thường', () => {
  expect(cookieOptions({ baseUrl: 'HTTPS://Hr.Example.com', sessionSecret: 's' }, 1).secure).toBe(true);
  expect(cookieOptions({ baseUrl: 'http://localhost:3978', sessionSecret: 's' }, 1).secure).toBe(false);
});
