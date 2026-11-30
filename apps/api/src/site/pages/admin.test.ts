import { describe, expect, test } from 'vitest';
import { emptyRecord } from '../../bot/punches.js';
import { FIXTURE_EMPLOYEES, vn } from '../../bot/testing/fixtures.js';
import { createHarness } from '../../jobs/testing/harness.js';
import type { AttendanceRecord } from '../../shared/model/attendance.js';
import { parseLocalDate } from '../../shared/time.js';
import { createSite } from '../app.js';
import type { SiteDeps } from '../deps.js';
import { postForm, sessionCookie, testAuth } from '../testing.js';

const DAY = '2026-12-07';
const D = parseLocalDate(DAY);
const MEMBER = 'tnm001@tenomad.test';
const HEAD = 'tnm010@tenomad.test';
const ADMIN = 'tnm020@tenomad.test';

function setup() {
  const h = createHarness({ now: vn(DAY, '15:00'), employees: FIXTURE_EMPLOYEES });
  const deps: SiteDeps = { ...h.botDeps, reports: h.reportBuilder, loader: h.loader };
  const app = createSite(deps, testAuth(ADMIN));
  const get = async (path: string, upn = ADMIN) => app.request(path, { headers: { Cookie: await sessionCookie(deps, upn) } });
  const post = async (path: string, fields: Record<string, string>, upn = ADMIN) =>
    postForm(app, path, fields, await sessionCookie(deps, upn));
  const employee = (id: string) => h.people.find((p) => p.personnelId === id)!;
  const seed = (id: string, patch: Partial<AttendanceRecord>) => {
    const base = emptyRecord(employee(id), D);
    return h.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
  };
  const record = async (id: string) => (await h.repos.attendance.listInRange(D, D)).find((r) => r.personnelId === id);
  const proxy = (patch: Record<string, string> = {}) => ({
    verb: 'proxy',
    mode: 'one',
    personnelId: 'TNM001',
    slot: 'inMorning',
    workDate: DAY,
    time: '08:00',
    reason: 'lỗi mạng sáng nay',
    returnTo: '/admin/cham-ho',
    ...patch,
  });
  return { h, deps, get, post, seed, record, proxy };
}

describe('POST /action: tiêu đề trang theo verb', () => {
  test('chấm hộ có tiêu đề Chấm hộ', async () => {
    const { post, proxy } = setup();
    const text = await (await post('/action', proxy())).text();
    expect(text).toContain('<title>Chấm hộ - HR</title>');
    expect(text).toContain('<h1>Chấm hộ</h1>');
  });

  test('lượt chấm công và verb khác giữ tiêu đề Hôm nay', async () => {
    const { post } = setup();
    const text = await (await post('/action', { verb: 'punch', returnTo: '/' })).text();
    expect(text).toContain('<title>Hôm nay - HR</title>');
  });
});

describe('/admin/*: quyền', () => {
  test('Member và Head nhận 403 cho cả GET và POST, không ghi gì', async () => {
    const { h, get, post } = setup();
    for (const upn of [MEMBER, HEAD]) {
      for (const path of ['/admin/cham-ho', '/admin/xuat-cong']) {
        const res = await get(path, upn);
        expect(res.status, `${upn} GET ${path}`).toBe(403);
        const text = await res.text();
        expect(text).toContain('Chỉ Admin dùng được trang này.');
        expect(text).toContain('<nav>');
      }
      const res = await post('/admin/xuat-cong', { month: '12/2026' }, upn);
      expect(res.status).toBe(403);
    }
    expect([...h.exportStore.files.keys()]).toEqual([]);
  });

  test('UPN lạ nhận 403', async () => {
    const { get } = setup();
    expect((await get('/admin/cham-ho', 'la@tenomad.test')).status).toBe(403);
  });
});

describe('GET /admin/cham-ho', () => {
  test('form đủ trường, người chấm công theo mã tăng dần, mặc định hôm nay và giờ hiện tại', async () => {
    const { get } = setup();
    const res = await get('/admin/cham-ho');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('action="/action"');
    expect(text).toContain('name="verb" value="proxy"');
    expect(text).toContain('name="mode" value="one" checked');
    expect(text).toContain('name="mode" value="all"');
    for (const [value, title] of [['inMorning', 'In sáng'], ['outMorning', 'Out sáng'], ['inAfternoon', 'In chiều'], ['outAfternoon', 'Out chiều']]) {
      expect(text).toContain(`<option value="${value}">${title}</option>`);
    }
    expect(text).toContain(`type="date" name="workDate" value="${DAY}"`);
    expect(text).toContain('type="time" name="time" value="15:00"');
    expect(text).toContain('name="reason" required');
    expect(text.indexOf('value="TNM001"')).toBeLessThan(text.indexOf('value="TNM003"'));
    expect(text.indexOf('value="TNM003"')).toBeLessThan(text.indexOf('value="TNM020"'));
    expect(text).not.toContain('value="TNM030"'); // CEO không phải chấm công
  });

  test('GET không ghi dữ liệu', async () => {
    const { get, record } = setup();
    await get('/admin/cham-ho');
    expect(await record('TNM001')).toBeUndefined();
  });
});

describe('POST /action verb=proxy', () => {
  test('one: ghi đè mốc đã có và tạo log ADMIN_PROXY', async () => {
    const { h, post, seed, record, proxy } = setup();
    await seed('TNM001', { inMorning: vn(DAY, '08:40'), sourceAudit: ['Tự bấm Teams'] });
    const res = await post('/action', proxy());
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Đã ghi In sáng 08:00 ngày 07/12/2026 cho Nguyễn Văn A (TNM001).');
    const r = await record('TNM001');
    expect(r?.inMorning).toEqual(vn(DAY, '08:00'));
    expect(r?.sourceAudit).toEqual(['Tự bấm Teams', 'ADMIN_PROXY']);
    const rows = await h.repos.logs.listInRange(D, D);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor: 'TNM020', subject: 'TNM001', source: 'ADMIN_PROXY', field: 'InMorning' });
  });

  test('all: chỉ điền mốc còn trống', async () => {
    const { h, post, seed, record, proxy } = setup();
    for (const id of ['TNM010', 'TNM011', 'TNM012', 'TNM020', 'TNM021']) {
      h.repos.employees.update(h.people.find((p) => p.personnelId === id)!.id, { attendanceRequired: false });
    }
    await h.cache.refresh();
    await seed('TNM001', { inMorning: vn(DAY, '08:10') });
    const res = await post('/action', proxy({ mode: 'all', personnelId: '' }));
    expect(await res.text()).toContain('Đã ghi: 2 người');
    expect((await record('TNM001'))?.inMorning).toEqual(vn(DAY, '08:10'));
    expect((await record('TNM002'))?.inMorning).toEqual(vn(DAY, '08:00'));
    expect((await h.repos.logs.listInRange(D, D)).map((l) => l.subject).sort()).toEqual(['TNM002', 'TNM003']);
  });

  test('reason rỗng: Lý do là bắt buộc., không ghi', async () => {
    const { post, record, proxy } = setup();
    const res = await post('/action', proxy({ reason: '' }));
    expect(await res.text()).toContain('Lý do là bắt buộc.');
    expect(await record('TNM001')).toBeUndefined();
  });

  test('Member bấm proxy: bị từ chối, không ghi', async () => {
    const { post, record, proxy } = setup();
    const res = await post('/action', proxy(), MEMBER);
    expect(await res.text()).toContain('Chỉ Admin dùng được trang Chấm hộ.');
    expect(await record('TNM001')).toBeUndefined();
  });
});

describe('/admin/xuat-cong', () => {
  test('GET: ô month mặc định là tháng hiện tại; không xuất file', async () => {
    const { h, get } = setup();
    const res = await get('/admin/xuat-cong');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('action="/admin/xuat-cong"');
    expect(text).toContain('name="month" value="12/2026"');
    expect([...h.exportStore.files.keys()]).toEqual([]);
  });

  test('POST 12/2026: link là url của InMemoryExportStore', async () => {
    const { h, post } = setup();
    const res = await post('/admin/xuat-cong', { month: '12/2026' });
    expect(res.status).toBe(200);
    const text = await res.text();
    const [name] = [...h.exportStore.files.keys()];
    expect(name).toMatch(/^BangCong_2026-12_/);
    expect(text).toContain(`<a href="memory://HR_Exports/${name}">Mở file bảng công tháng 12/2026</a>`);
  });

  test('POST 13/2026: message hướng dẫn định dạng, không xuất file', async () => {
    const { h, post } = setup();
    const res = await post('/admin/xuat-cong', { month: '13/2026' });
    expect(await res.text()).toContain('Tháng phải có dạng MM/YYYY, ví dụ 11/2026.');
    expect([...h.exportStore.files.keys()]).toEqual([]);
  });

  test('hai POST song song cùng tháng: 2 file khác tên', async () => {
    const { h, deps, post } = setup();
    // Đồng hồ giả đứng yên; mỗi lượt xuất sang giây mới như đồng hồ thật.
    const rescan = deps.rescanLeaves;
    deps.rescanLeaves = async () => {
      h.clock.set(new Date(h.clock.now().getTime() + 1000));
      await rescan();
    };
    const [a, b] = await Promise.all([
      post('/admin/xuat-cong', { month: '12/2026' }),
      post('/admin/xuat-cong', { month: '12/2026' }),
    ]);
    const links = (await Promise.all([a.text(), b.text()])).map((t) => /href="(memory:\/\/[^"]+)"/.exec(t)?.[1]);
    expect(links[0]).toBeDefined();
    expect(links[1]).toBeDefined();
    expect(links[0]).not.toBe(links[1]);
    expect(h.exportStore.files.size).toBe(2);
  });
});
