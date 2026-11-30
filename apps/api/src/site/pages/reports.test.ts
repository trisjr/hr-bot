import { describe, expect, test } from 'vitest';
import { emptyRecord } from '../../bot/punches.js';
import { FIXTURE_EMPLOYEES, OWNER_EMAIL, vn } from '../../bot/testing/fixtures.js';
import { createHarness } from '../../jobs/testing/harness.js';
import { LABELS } from '../../reports/labels.js';
import type { AttendanceRecord } from '../../shared/model/attendance.js';
import { parseLocalDate } from '../../shared/time.js';
import { createSite } from '../app.js';
import { audienceFor } from '../reports.js';
import { postForm, sessionCookie, testAuth } from '../testing.js';

const DAY = '2026-12-07';
const D = parseLocalDate(DAY);
const MEMBER = 'tnm001@tenomad.test';
const HEAD_OCEAN = 'tnm010@tenomad.test';
const ADMIN = 'tnm020@tenomad.test';
const CEO = 'tnm030@tenomad.test';

function setup() {
  const h = createHarness({ now: vn(DAY, '18:05'), employees: FIXTURE_EMPLOYEES, ownerEmail: OWNER_EMAIL });
  const deps = h.siteDeps;
  const app = createSite(deps, testAuth(ADMIN));
  const get = async (path: string, upn = ADMIN) => app.request(path, { headers: { Cookie: await sessionCookie(deps, upn) } });
  const seedMissingOut = (id: string) => {
    const person = h.people.find((p) => p.personnelId === id)!;
    const base = emptyRecord(person, D);
    const patch: Partial<AttendanceRecord> = {
      inMorning: vn(DAY, '08:00'),
      inAfternoon: vn(DAY, '13:30'),
      outAfternoon: vn(DAY, '17:30'),
    };
    return h.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
  };
  return { h, deps, app, get, seedMissingOut };
}

describe('GET /bao-cao', () => {
  test('chuyển tới báo cáo ngày hôm nay theo giờ VN', async () => {
    const { h, get } = setup();
    h.clock.set(new Date('2026-12-07T18:30:00Z'));
    const res = await get('/bao-cao');
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/bao-cao/ngay/2026-12-08');
  });
});

describe('báo cáo ngày', () => {
  test('Admin: có mục Thông báo gửi lỗi, nhãn tiếng Việt, và link ngày trước và sau', async () => {
    const { get } = setup();
    const res = await get(`/bao-cao/ngay/${DAY}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain(LABELS.adminDaily.headings.notifications);
    expect(text).toContain(`href="/bao-cao/ngay/2026-12-06"`);
    expect(text).toContain(`href="/bao-cao/ngay/2026-12-08"`);
  });

  test('Head chỉ thấy số liệu Unit mình', async () => {
    const { get, seedMissingOut } = setup();
    await seedMissingOut('TNM001');
    await seedMissingOut('TNM003');
    const text = await (await get(`/bao-cao/ngay/${DAY}`, HEAD_OCEAN)).text();
    expect(text).toContain('Unit Ocean');
    expect(text).toContain('Nguyễn Văn A');
    expect(text).not.toContain('Lê Văn C');
    expect(text).not.toContain('Unit Pixel');
  });

  test('CEO xem được', async () => {
    const { get } = setup();
    expect((await get(`/bao-cao/ngay/${DAY}`, CEO)).status).toBe(200);
  });

  test('Member bị 403; UPN lạ bị 403', async () => {
    const { get } = setup();
    for (const upn of [MEMBER, 'la@tenomad.test']) {
      const res = await get(`/bao-cao/ngay/${DAY}`, upn);
      expect(res.status).toBe(403);
      expect(await res.text()).toContain('Bạn không có quyền xem báo cáo.');
    }
  });

  test('owner không có trong employees: xem vai Admin', async () => {
    const { get } = setup();
    const res = await get(`/bao-cao/ngay/${DAY}`, OWNER_EMAIL);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(LABELS.adminDaily.headings.notifications);
  });

  test('owner (không có trong HR_Employees) không thấy link /duyet/<id> chết; Admin vẫn thấy', async () => {
    const { h, get } = setup();
    const pending = await h.repos.requests.create({
      type: 'LATE_GRACE', personnelId: 'TNM001', workDate: D, shift: 'Sáng', reason: 'x', note: null, preNotified: false,
      status: 'Chờ duyệt', approver: 'TNM010', decidedBy: null, decidedAt: null, submitDeadline: null, otStart: null, otEnd: null,
    });
    const link = `href="/duyet/${encodeURIComponent(pending.requestId)}"`;
    expect(await (await get(`/bao-cao/ngay/${DAY}`, ADMIN)).text()).toContain(link);
    const owner = await (await get(`/bao-cao/ngay/${DAY}`, OWNER_EMAIL)).text();
    expect(owner).not.toContain('/duyet/');
  });

  test('ngày sai định dạng hoặc không tồn tại thì 404', async () => {
    const { get } = setup();
    for (const path of ['/bao-cao/ngay/hom-nay', '/bao-cao/ngay/2026-13-40', '/bao-cao/tuan/2026-12-7']) {
      expect((await get(path)).status, path).toBe(404);
    }
  });

  test('đơn chờ trong báo cáo Head có link /duyet/<id đã encode>; GET không ghi dữ liệu', async () => {
    const { h, deps, app, get, seedMissingOut } = setup();
    await seedMissingOut('TNM001');
    const explain = {
      verb: 'explain',
      personnelId: 'TNM001',
      workDate: DAY,
      requestType: 'MISSING_PUNCH',
      shift: 'Sáng',
      reasonChoice: 'Quên bấm',
      note: 'Ra ngoài gặp khách',
      returnTo: '/',
    };
    await postForm(app, '/action', explain, await sessionCookie(deps, MEMBER));
    const [request] = await h.repos.requests.listInRange(D, D);
    expect(request).toBeDefined();
    const before = await h.repos.requests.listInRange(D, D);
    const text = await (await get(`/bao-cao/ngay/${DAY}`, HEAD_OCEAN)).text();
    expect(text).toContain(`href="/duyet/${encodeURIComponent(request!.requestId)}"`);
    expect(await h.repos.requests.listInRange(D, D)).toEqual(before);
  });
});

describe('báo cáo tuần', () => {
  test('Admin xem được; link tuần trước và sau cách 7 ngày', async () => {
    const { get } = setup();
    const res = await get(`/bao-cao/tuan/${DAY}`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('href="/bao-cao/tuan/2026-11-30"');
    expect(text).toContain('href="/bao-cao/tuan/2026-12-14"');
  });

  test('Admin và owner: không gọi ClickUp, không có thông báo lỗi ClickUp', async () => {
    const { h, get } = setup();
    h.logwork.getWeeklyTaskCounts = () => Promise.reject(new Error('ClickUp 500'));
    for (const upn of [ADMIN, OWNER_EMAIL]) {
      const res = await get(`/bao-cao/tuan/${DAY}`, upn);
      expect(res.status).toBe(200);
      expect(await res.text()).not.toContain('không đọc được ClickUp');
    }
    expect(h.logger.lines.some((l) => l.includes('Không đếm được task ClickUp'))).toBe(false);
    const { h: h2, get: get2 } = setup();
    await get2(`/bao-cao/tuan/${DAY}`);
    expect(h2.logwork.calls).toEqual([]);
  });

  test('FakeLogworkSource ném lỗi: báo cáo CEO ghi không đọc được ClickUp và ghi log', async () => {
    const { h, get } = setup();
    h.logwork.getWeeklyTaskCounts = () => Promise.reject(new Error('ClickUp 500'));
    const res = await get(`/bao-cao/tuan/${DAY}`, CEO);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('không đọc được ClickUp');
    expect(h.logger.lines.some((l) => l.startsWith('ERROR Không đếm được task ClickUp'))).toBe(true);
  });
});

describe('audienceFor', () => {
  const base = FIXTURE_EMPLOYEES.map((e, i) => ({ ...e, id: `E${i}` }));
  const viewer = (id: string, isOwner = false) => ({
    upn: id,
    employee: base.find((e) => e.personnelId === id) ?? null,
    isOwner,
  });
  test('theo vai', () => {
    expect(audienceFor(viewer('TNM020'))).toEqual({ role: 'Admin' });
    expect(audienceFor(viewer('TNM010'))).toEqual({ role: 'Head', unit: 'Ocean' });
    expect(audienceFor(viewer('TNM030'))).toEqual({ role: 'CEO' });
    expect(audienceFor(viewer('TNM001'))).toBeNull();
    expect(audienceFor({ upn: 'x', employee: null, isOwner: false })).toBeNull();
    expect(audienceFor({ ...viewer('TNM001'), isOwner: true })).toEqual({ role: 'Admin' });
    expect(audienceFor({ ...viewer('TNM010'), employee: { ...base[3]!, unit: null } })).toBeNull();
  });
});
