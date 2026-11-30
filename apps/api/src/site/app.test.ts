import { html } from 'hono/html';
import { expect, test } from 'vitest';
import { D, fixtureEmployees, makeTestDeps, OWNER_EMAIL, recordsOn, vn } from '../bot/testing/fixtures.js';
import { createReportBuilder, createReportDatasetLoader } from '../reports/index.js';
import { createSite } from './app.js';
import { upnFromClaims, type AuthProvider } from './auth.js';
import { layout, safeReturnTo } from './layout.js';
import type { SiteDeps } from './deps.js';
import { cookieOptions } from './session.js';
import { postForm, sessionCookie, testAuth, TEST_ORIGIN } from './testing.js';

const NOW = vn('2026-12-07', '09:00');

function setup(auth: AuthProvider = testAuth('tnm001@tenomad.test')) {
  const t = makeTestDeps(NOW);
  const { deps, repos } = t;
  const siteDeps: SiteDeps = {
    ...deps,
    reports: createReportBuilder({ rules: deps.rules, shifts: deps.config.shifts }),
    loader: createReportDatasetLoader(repos),
  };
  const app = createSite(siteDeps, auth);
  return { t, deps: siteDeps, app };
}

/** Lượt bấm Check-in ca sáng hợp lệ của TNM001: nếu handler chạy thì sinh ra một bản ghi. */
const PUNCH = {
  verb: 'punch',
  personnelId: 'TNM001',
  workDate: D,
  card: 'CHECK_IN',
  shift: 'Sáng',
  choice: 'confirm',
};
const punchInit = (headers: Record<string, string>) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
  body: new URLSearchParams(PUNCH).toString(),
});

const cookiesOf = (res: Response) => res.headers.getSetCookie();
const cookieNamed = (res: Response, name: string) => cookiesOf(res).find((c) => c.startsWith(`${name}=`));
const pairOf = (setCookie: string) => setCookie.split(';')[0]!;

test('GET / không có phiên: 302 sang login kèm returnTo', async () => {
  const { app } = setup();
  const res = await app.request('/');
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe('/auth/login?returnTo=%2F');
});

test('GET trang sâu giữ path và query trong returnTo', async () => {
  const { app } = setup();
  const res = await app.request('/duyet?x=1');
  expect(res.headers.get('Location')).toBe('/auth/login?returnTo=%2Fduyet%3Fx%3D1');
});

async function login(app: ReturnType<typeof setup>['app'], returnTo: string) {
  const start = await app.request(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
  expect(start.status).toBe(302);
  expect(start.headers.get('Location')).toContain('https://login.test/authorize');
  const oidc = cookieNamed(start, 'hr_oidc')!;
  expect(oidc).toContain('HttpOnly');
  expect(oidc).toContain('Max-Age=600');
  return app.request('/auth/callback?code=abc&state=s', { headers: { Cookie: pairOf(oidc) } });
}

test('luồng login: callback đặt hr_session, xóa hr_oidc, về returnTo, rồi vào được trang chủ', async () => {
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

  const home = await app.request('/', { headers: { Cookie: pairOf(session) } });
  expect(home.status).toBe(200);
  expect(await home.text()).toContain('Check-in sáng');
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

test('POST không có phiên và Origin sai hoặc thiếu: 403, không phải 302', async () => {
  const { app } = setup();
  expect((await app.request('/action', { method: 'POST' })).status).toBe(403);
  expect((await app.request('/action', { method: 'POST', headers: { Origin: 'https://evil.com' } })).status).toBe(403);
});

test('UPN lạ được ghi log, nhân viên và owner thì không', async () => {
  const { t, deps, app } = setup();
  await app.request('/', { headers: { Cookie: await sessionCookie(deps, 'la@tenomad.test') } });
  expect(t.logger.lines.filter((l) => l.includes('UPN không khớp nhân viên'))).toEqual([
    'INFO UPN không khớp nhân viên {"upn":"la@tenomad.test"}',
  ]);
  await app.request('/', { headers: { Cookie: await sessionCookie(deps, 'tnm001@tenomad.test') } });
  await app.request('/', { headers: { Cookie: await sessionCookie(deps, OWNER_EMAIL) } });
  expect(t.logger.lines.filter((l) => l.includes('UPN không khớp'))).toHaveLength(1);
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

test('cookie bị sửa một ký tự bị coi như không có phiên', async () => {
  const { deps, app } = setup();
  const cookie = await sessionCookie(deps, 'tnm001@tenomad.test');
  expect((await app.request('/', { headers: { Cookie: cookie } })).status).toBe(200);
  const tampered = cookie.slice(0, -1) + (cookie.endsWith('A') ? 'B' : 'A');
  const res = await app.request('/', { headers: { Cookie: tampered } });
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe('/auth/login?returnTo=%2F');
});

test('phiên quá 12 giờ theo FakeClock thì phải đăng nhập lại', async () => {
  const { t, deps, app } = setup();
  const cookie = await sessionCookie(deps, 'tnm001@tenomad.test');
  t.clock.advance(12 * 3600 * 1000 - 1000);
  expect((await app.request('/', { headers: { Cookie: cookie } })).status).toBe(200);
  t.clock.advance(2000);
  const res = await app.request('/', { headers: { Cookie: cookie } });
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toContain('/auth/login');
});

test('POST thiếu Origin hoặc Origin lạ: 403 và handler không chạy', async () => {
  const { t, deps, app } = setup();
  const cookie = await sessionCookie(deps, 'tnm001@tenomad.test');
  const missing = await app.request('/action', punchInit({ Cookie: cookie }));
  expect(missing.status).toBe(403);
  const evil = await app.request('/action', punchInit({ Cookie: cookie, Origin: 'https://evil.com' }));
  expect(evil.status).toBe(403);
  expect(await evil.text()).toBe('Yêu cầu không hợp lệ.');
  expect(await recordsOn(t)).toEqual([]);
});

test('POST có Origin đúng và phiên hợp lệ thì chạy handler', async () => {
  const { t, deps, app } = setup();
  const res = await postForm(app, '/action', PUNCH, await sessionCookie(deps, 'tnm001@tenomad.test'));
  expect(res.status).toBe(200);
  expect(await recordsOn(t)).toHaveLength(1);
});

test('POST không có phiên: 302 sang login theo path của Referer, handler không chạy', async () => {
  const { t, app } = setup();
  const res = await app.request('/action', punchInit({ Origin: TEST_ORIGIN, Referer: `${TEST_ORIGIN}/duyet?a=1` }));
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe('/auth/login?returnTo=%2Fduyet%3Fa%3D1');
  expect(await recordsOn(t)).toEqual([]);
  const noReferer = await postForm(app, '/action', PUNCH);
  expect(noReferer.headers.get('Location')).toBe('/auth/login?returnTo=%2F');
});

test('logout xóa hr_session và về /auth/login; Origin lạ thì 403', async () => {
  const { deps, app } = setup();
  const cookie = await sessionCookie(deps, 'tnm001@tenomad.test');
  const res = await postForm(app, '/auth/logout', {}, cookie);
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe('/auth/login');
  expect(cookieNamed(res, 'hr_session')).toContain('Max-Age=0');
  const evil = await app.request('/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: 'https://evil.com' } });
  expect(evil.status).toBe(403);
});

test('UPN lạ: trang báo chưa nhận ra', async () => {
  const { deps, app } = setup();
  const res = await app.request('/', { headers: { Cookie: await sessionCookie(deps, 'la@tenomad.test') } });
  expect(await res.text()).toContain('Chưa nhận ra bạn, liên hệ HR.');
});

test('owner không có trong HR_Employees: trang có link báo cáo hôm nay', async () => {
  const { deps, app } = setup();
  const res = await app.request('/', { headers: { Cookie: await sessionCookie(deps, OWNER_EMAIL.toUpperCase()) } });
  const body = await res.text();
  expect(body).toContain('href="/bao-cao/ngay/2026-12-07"');
  expect(body).not.toContain('Chưa nhận ra bạn');
});

test('nav theo vai và tên người xem được escape', async () => {
  const { t, deps, app } = setup();
  const nav = async (id: string) => {
    const upn = t.employee(id).email;
    return (await app.request('/', { headers: { Cookie: await sessionCookie(deps, upn) } })).text();
  };
  const member = await nav('TNM001');
  expect(member).not.toContain('Duyệt đơn');
  expect(member).not.toContain('Báo cáo');
  expect(await nav('TNM010')).toContain('Duyệt đơn');
  const admin = await nav('TNM020');
  for (const label of ['Duyệt đơn', 'Chấm hộ', 'Xuất công', 'Báo cáo']) expect(admin).toContain(label);

  const xss = await app.request('/', { headers: { Cookie: await sessionCookie(deps, '<script>x</script>@a.b') } });
  const text = await xss.text();
  expect(text).not.toContain('<script>x');
  expect(text).toContain('&lt;script&gt;');
});

test('upnFromClaims chỉ tin preferred_username, bỏ qua email; thiếu thì dùng sub và thành người lạ', async () => {
  expect(upnFromClaims({ preferred_username: 'a@tenomad.test', email: 'b@tenomad.test' })).toBe('a@tenomad.test');
  const upn = upnFromClaims({ email: 'tnm001@tenomad.test', sub: 'abc-123' });
  expect(upn).toBe('abc-123');
  const { deps, app } = setup(testAuth(upn));
  const res = await app.request('/', { headers: { Cookie: await sessionCookie(deps, upn) } });
  expect(await res.text()).toContain('Chưa nhận ra bạn, liên hệ HR.');
  expect(() => upnFromClaims({ email: 'x@y.z' })).toThrow();
});

test('cookie Secure theo scheme không phân biệt hoa thường', () => {
  expect(cookieOptions({ baseUrl: 'HTTPS://Hr.Example.com', sessionSecret: 's' }, 1).secure).toBe(true);
  expect(cookieOptions({ baseUrl: 'http://localhost:3978', sessionSecret: 's' }, 1).secure).toBe(false);
});

test('Head không có Unit: nav không có link Báo cáo (trang báo cáo sẽ 403)', async () => {
  const head = fixtureEmployees().find((e) => e.personnelId === 'TNM010')!;
  const viewer = (unit: string | null) => ({ upn: head.email, employee: { ...head, unit }, isOwner: false });
  expect(String(await layout(viewer(null), 'Hôm nay', html`<p>x</p>`))).not.toContain('/bao-cao');
  expect(String(await layout(viewer('Ocean'), 'Hôm nay', html`<p>x</p>`))).toContain('href="/bao-cao"');
});

test('POST /action với verb ngoài giai đoạn 1 (lateNotice, otRequest) bị từ chối, không tạo đơn', async () => {
  const { t, deps, app } = setup();
  const cookie = await sessionCookie(deps, 'tnm001@tenomad.test');
  const forms: Record<string, string>[] = [
    { verb: 'lateNotice', workDate: D, shift: 'Sáng', reason: 'Kẹt xe' },
    { verb: 'otRequest', workDate: D, start: '18:00', end: '20:00', reason: 'Làm thêm' },
  ];
  for (const form of forms) {
    const res = await postForm(app, '/action', form, cookie);
    expect(await res.text()).toContain('Thẻ không hợp lệ hoặc không còn dùng được.');
  }
  expect(await t.repos.requests.listInRange(D, D)).toEqual([]);
});
