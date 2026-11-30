import type { ActionResultDto, ViewDto } from '@hr-bot/contract';
import { describe, expect, test } from 'vitest';
import { FIXTURE_EMPLOYEES, OWNER_EMAIL, vn } from '../bot/testing/fixtures.js';
import { createHarness } from '../jobs/testing/harness.js';
import { recordIdOf } from '../shared/model/attendance.js';
import { parseLocalDate } from '../shared/time.js';
import type { SiteDeps } from '../site/deps.js';
import { sessionCookie, testAuth, TEST_ORIGIN } from '../site/testing.js';
import { createApi } from './app.js';

const DAY = '2026-12-07';
const D = parseLocalDate(DAY);
const MEMBER = 'tnm001@tenomad.test';
const ADMIN = 'tnm020@tenomad.test';
const STRANGER = 'la@tenomad.test';

const PUNCH = { verb: 'punch', personnelId: 'TNM001', workDate: DAY, card: 'CHECK_IN', shift: 'Sáng', choice: 'confirm' };

function setup(at = '08:05') {
  const h = createHarness({ now: vn(DAY, at), employees: FIXTURE_EMPLOYEES, ownerEmail: OWNER_EMAIL });
  const deps = h.siteDeps;
  const appFor = (d: SiteDeps) => createApi(d, testAuth(MEMBER));
  const postTo = async (
    path: string,
    body: unknown,
    { upn = MEMBER, app = appFor(deps), headers = {} }: { upn?: string; app?: ReturnType<typeof appFor>; headers?: Record<string, string> } = {},
  ) =>
    app.request(path, {
      method: 'POST',
      headers: {
        Origin: TEST_ORIGIN,
        'Content-Type': 'application/json',
        Cookie: await sessionCookie(deps, upn),
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const post = (body: unknown, opts?: Parameters<typeof postTo>[2]) => postTo('/api/actions', body, opts);
  const recordOf = (id: string) => h.repos.attendance.get(recordIdOf(D, id));
  return { h, deps, appFor, post, postTo, recordOf };
}

const viewOf = (dto: ActionResultDto): ViewDto => {
  if (dto.kind !== 'view') throw new Error(`mong đợi view, nhận message: ${dto.text}`);
  return dto.view;
};

describe('POST /api/actions', () => {
  test('punch hợp lệ: trả view và ghi bản ghi', async () => {
    const { post, recordOf } = setup();
    const res = await post(PUNCH);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    const dto = (await res.json()) as ActionResultDto;
    expect(viewOf(dto).kind).toBe('checkIn');
    expect(viewOf(dto)).toMatchObject({ kind: 'checkIn', view: { personnelId: 'TNM001', state: { kind: 'done' } } });
    expect((await recordOf('TNM001'))?.inMorning).toEqual(vn(DAY, '08:05'));
  });

  test('punch của người khác: message, không ghi', async () => {
    const { post, recordOf } = setup();
    const dto = (await (await post({ ...PUNCH, personnelId: 'TNM002' })).json()) as ActionResultDto;
    expect(dto).toEqual({ kind: 'message', text: 'Thẻ này không phải của bạn.' });
    expect(await recordOf('TNM002')).toBeNull();
  });

  test('cùng một punch hai lần (tuần tự): cả hai 200 view, một bản ghi, mốc không đổi', async () => {
    const { h, post, recordOf } = setup();
    const first = await post(PUNCH);
    h.clock.set(vn(DAY, '08:07'));
    const second = await post(PUNCH);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(viewOf((await second.json()) as ActionResultDto).kind).toBe('checkIn');
    expect(await h.repos.attendance.listInRange(D, D)).toHaveLength(1);
    expect((await recordOf('TNM001'))?.inMorning).toEqual(vn(DAY, '08:05'));
  });

  test('hai punch song song: một bản ghi, cả hai 200', async () => {
    const { h, post, recordOf } = setup();
    const [a, b] = await Promise.all([post(PUNCH), post(PUNCH)]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await h.repos.attendance.listInRange(D, D)).toHaveLength(1);
    expect((await recordOf('TNM001'))?.inMorning).toEqual(vn(DAY, '08:05'));
  });

  test('body có trường không phải chuỗi (số, object, mảng, null, boolean): bỏ qua, không lỗi', async () => {
    const { post, recordOf } = setup();
    const res = await post({ ...PUNCH, n: 5, nested: { a: 1 }, list: [1, 'x'], nothing: null, flag: true });
    expect(res.status).toBe(200);
    expect(viewOf((await res.json()) as ActionResultDto).kind).toBe('checkIn');
    expect((await recordOf('TNM001'))?.inMorning).toEqual(vn(DAY, '08:05'));
  });

  test('trường không phải chuỗi không thay được trường chuỗi: personnelId là số bị bỏ, thẻ không hợp lệ', async () => {
    const { post, recordOf } = setup();
    const res = await post({ ...PUNCH, personnelId: 1 });
    expect(res.status).toBe(200);
    expect((await res.json()) as ActionResultDto).toMatchObject({ kind: 'message' });
    expect(await recordOf('TNM001')).toBeNull();
  });

  test('verb lạ hoặc ngoài giai đoạn 1: 400, không tạo đơn', async () => {
    const { h, post } = setup();
    const bodies: unknown[] = [
      { verb: 'nope' },
      { verb: 'lateNotice', workDate: DAY, shift: 'Sáng', reason: 'Kẹt xe' },
      { verb: 'otRequest', workDate: DAY, start: '18:00', end: '20:00', reason: 'Làm thêm' },
      { verb: 5 },
      { personnelId: 'TNM001' },
    ];
    for (const body of bodies) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'Thẻ không hợp lệ hoặc không còn dùng được.' });
    }
    expect(await h.repos.requests.listInRange(D, D)).toEqual([]);
  });

  test('body không phải JSON object: 400 {error}', async () => {
    const { post } = setup();
    for (const body of ['{không phải json', '', '[]', 'null', '"punch"', '42']) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: expect.any(String) as string });
    }
  });

  test('Origin sai hoặc thiếu: 403 JSON, không ghi', async () => {
    const { h, post } = setup();
    const evil = await post(PUNCH, { headers: { Origin: 'https://evil.example.com' } });
    expect(evil.status).toBe(403);
    expect(await evil.json()).toEqual({ error: expect.any(String) as string });
    const { deps } = setup();
    const missing = await createApi(deps, testAuth(MEMBER)).request('/api/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: await sessionCookie(deps, MEMBER) },
      body: JSON.stringify(PUNCH),
    });
    expect(missing.status).toBe(403);
    expect(await h.repos.attendance.listInRange(D, D)).toEqual([]);
  });

  test('không có phiên: 401', async () => {
    const { deps } = setup();
    const res = await createApi(deps, testAuth(MEMBER)).request('/api/actions', {
      method: 'POST',
      headers: { Origin: TEST_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify(PUNCH),
    });
    expect(res.status).toBe(401);
  });

  test('viewer không nhận ra (kể cả owner): 403, handler không chạy', async () => {
    const { h, post } = setup();
    for (const upn of [STRANGER, OWNER_EMAIL]) {
      const res = await post(PUNCH, { upn });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'Chưa nhận ra bạn, liên hệ HR.' });
    }
    expect(await h.repos.attendance.listInRange(D, D)).toEqual([]);
  });

  test('handler ném lỗi: 500 JSON chung, ghi log, không lộ message hay stack', async () => {
    const { h, deps, appFor, post } = setup();
    const attendance = new Proxy(deps.attendance, {
      get: (target, prop): unknown =>
        prop === 'mutate' ? () => Promise.reject(new Error('graph down')) : Reflect.get(target, prop),
    });
    const res = await post(PUNCH, { app: appFor({ ...deps, attendance }) });
    expect(res.status).toBe(500);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    const raw = await res.text();
    expect(JSON.parse(raw)).toEqual({ error: 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.' });
    expect(raw).not.toContain('graph down');
    expect(raw).not.toContain('at ');
    expect(h.logger.lines.some((l) => l.includes('Lỗi xử lý lượt bấm') && l.includes('TNM001') && l.includes('graph down'))).toBe(true);
  });
});

describe('POST /api/admin/export', () => {
  test('Admin, 2026-12: view exportReady với url của file đã tạo', async () => {
    const { h, postTo } = setup();
    const res = await postTo('/api/admin/export', { month: '2026-12' }, { upn: ADMIN });
    expect(res.status).toBe(200);
    const view = viewOf((await res.json()) as ActionResultDto);
    const [name] = [...h.exportStore.files.keys()];
    expect(name).toMatch(/^BangCong_2026-12_/);
    expect(view).toEqual({ kind: 'exportReady', month: '12/2026', url: `memory://HR_Exports/${name}` });
  });

  test('Member: 403, không xuất file', async () => {
    const { h, postTo } = setup();
    const res = await postTo('/api/admin/export', { month: '2026-12' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: expect.any(String) as string });
    expect([...h.exportStore.files.keys()]).toEqual([]);
  });

  test('viewer không nhận ra: 403', async () => {
    const { postTo } = setup();
    expect((await postTo('/api/admin/export', { month: '2026-12' }, { upn: STRANGER })).status).toBe(403);
  });

  test('Origin sai: 403', async () => {
    const { h, postTo } = setup();
    const res = await postTo('/api/admin/export', { month: '2026-12' }, { upn: ADMIN, headers: { Origin: 'https://evil.example.com' } });
    expect(res.status).toBe(403);
    expect([...h.exportStore.files.keys()]).toEqual([]);
  });

  test('month sai định dạng hoặc thiếu, body không phải object: 400, không xuất file', async () => {
    const { h, postTo } = setup();
    const bodies: unknown[] = [{ month: '12/2026' }, { month: '2026-13' }, { month: '2026-00' }, { month: '' }, { month: 202612 }, {}, '[]', 'không phải json'];
    for (const body of bodies) {
      const res = await postTo('/api/admin/export', body, { upn: ADMIN });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: expect.any(String) as string });
    }
    expect([...h.exportStore.files.keys()]).toEqual([]);
  });
});
