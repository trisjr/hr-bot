import { describe, expect, test } from 'vitest';
import { emptyRecord } from '../../bot/punches.js';
import { FIXTURE_EMPLOYEES, vn } from '../../bot/testing/fixtures.js';
import { createHarness } from '../../jobs/testing/harness.js';
import { recordIdOf, type AttendanceRecord } from '../../shared/model/attendance.js';
import { parseLocalDate } from '../../shared/time.js';
import { createSite } from '../app.js';
import type { SiteDeps } from '../deps.js';
import { postForm, sessionCookie, testAuth } from '../testing.js';

const DAY = '2026-12-07';
const D = parseLocalDate(DAY);
const UPN = 'tnm001@tenomad.test';
const HEAD = 'tnm010@tenomad.test';
const ADMIN = 'tnm020@tenomad.test';
const LINK = `/giai-trinh/${DAY}/MISSING_PUNCH/S%C3%A1ng`;

function setup(at = '18:05') {
  const h = createHarness({ now: vn(DAY, at), employees: FIXTURE_EMPLOYEES });
  const deps: SiteDeps = { ...h.botDeps, reports: h.reportBuilder, loader: h.loader };
  const app = createSite(deps, testAuth(UPN));
  const get = async (path: string, upn = UPN) => app.request(path, { headers: { Cookie: await sessionCookie(deps, upn) } });
  const post = async (fields: Record<string, string>, upn = UPN) =>
    postForm(app, '/action', fields, await sessionCookie(deps, upn));
  const employee = (id: string) => h.people.find((p) => p.personnelId === id)!;
  const seed = (id: string, patch: Partial<AttendanceRecord>) => {
    const base = emptyRecord(employee(id), D);
    return h.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
  };
  /** TNM001 thiếu Out sáng, ca chiều đủ. */
  const seedMissingOut = (id = 'TNM001') =>
    seed(id, { inMorning: vn(DAY, '08:00'), inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
  const explain = (id = 'TNM001') => ({
    verb: 'explain',
    personnelId: id,
    workDate: DAY,
    requestType: 'MISSING_PUNCH',
    shift: 'Sáng',
    reasonChoice: 'Quên bấm',
    note: 'Ra ngoài gặp khách',
    returnTo: LINK,
  });
  const requests = () => h.repos.requests.listInRange(D, D);
  return { h, deps, get, post, seed, seedMissingOut, explain, requests };
}

describe('GET /giai-trinh', () => {
  test('thiếu Out sáng: có form giải trình đủ trường; GET không ghi dữ liệu', async () => {
    const { get, seedMissingOut, requests } = setup();
    await seedMissingOut();
    const res = await get(LINK);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Thiếu Check-out sáng');
    expect(text).toContain('Hạn chót: 08/12/2026 10:00');
    expect(text).toContain('name="verb" value="explain"');
    expect(text).toContain('name="shift" value="Sáng"');
    expect(text).toContain('name="reasonChoice"');
    expect(text).toContain('<option value="Quên bấm">');
    expect(text).toContain('<textarea name="note"');
    expect(text).toContain('Gửi giải trình');
    expect(text).toContain(`name="returnTo" value="${LINK}"`);
    expect(await requests()).toEqual([]);
  });

  test('NO_LOGWORK không cần ca; tham số sai thì 404', async () => {
    const { get } = setup();
    expect((await get(`/giai-trinh/${DAY}/NO_LOGWORK`)).status).toBe(200);
    const bad = [
      `/giai-trinh/${DAY}/NO_LOGWORK/S%C3%A1ng`,
      `/giai-trinh/${DAY}/MISSING_PUNCH`,
      `/giai-trinh/${DAY}/MISSING_PUNCH/Toi`,
      `/giai-trinh/${DAY}/OT/S%C3%A1ng`,
      `/giai-trinh/2026-13-40/NO_LOGWORK`,
    ];
    for (const path of bad) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(await res.text()).toContain('Không tìm thấy trang.');
    }
  });

  test('POST explain: tạo đơn giao cho Head của Unit và gửi thẻ APPROVAL cho Head', async () => {
    const { h, post, explain, seedMissingOut, requests } = setup();
    await seedMissingOut();
    const res = await post(explain());
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Đã gửi giải trình. Trạng thái: Chờ duyệt.');
    const [request] = await requests();
    expect(request).toMatchObject({ type: 'MISSING_PUNCH', personnelId: 'TNM001', approver: 'TNM010', status: 'Chờ duyệt' });
    const approvals = h.recorder.sent.filter((s) => s.intent.kind === 'APPROVAL');
    expect(approvals).toHaveLength(1);
    expect(approvals[0]!.target).toEqual({ kind: 'person', personnelId: 'TNM010' });
  });

  test('TNM002 mở link của TNM001: chỉ thấy view của chính mình', async () => {
    const { get, seedMissingOut, seed } = setup();
    await seedMissingOut('TNM001');
    await seed('TNM002', { inMorning: vn(DAY, '08:00'), outMorning: vn(DAY, '12:00'), inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
    const text = await (await get(LINK, 'tnm002@tenomad.test')).text();
    expect(text).not.toContain('Thiếu Check-out sáng');
    expect(text).toContain('Mốc giờ đã được bổ sung');
    expect(text).not.toContain('TNM001');
  });

  test('ngày tương lai: chỉ có thông báo mở lúc 18:00, không form; POST bị từ chối và không tạo đơn', async () => {
    const { h, get, post, explain } = setup();
    const future = '2026-12-14';
    const text = await (await get(`/giai-trinh/${future}/NO_LOGWORK`)).text();
    expect(text).toContain('Giải trình mở lúc 18:00 ngày 14/12/2026.');
    expect(text).not.toContain('<form method="post" action="/action"');
    const res = await post({ ...explain(), workDate: future });
    expect(await res.text()).toContain('Giải trình mở lúc 18:00 ngày 14/12/2026.');
    const created = await h.repos.requests.listInRange(parseLocalDate(future), parseLocalDate(future));
    expect(created).toEqual([]);
  });

  test('cùng ngày: 17:59 chỉ có thông báo, 18:00 có form', async () => {
    const { h, get, seedMissingOut } = setup('17:59');
    await seedMissingOut();
    const early = await (await get(LINK)).text();
    expect(early).toContain('Giải trình mở lúc 18:00 ngày 07/12/2026.');
    expect(early).not.toContain('name="verb" value="explain"');
    h.clock.set(vn(DAY, '18:00'));
    expect(await (await get(LINK)).text()).toContain('name="verb" value="explain"');
  });

  test('UPN lạ: nhắc liên hệ HR', async () => {
    const { get } = setup();
    expect(await (await get(LINK, 'la@tenomad.test')).text()).toContain('Chưa nhận ra bạn, liên hệ HR.');
  });
});

describe('/duyet', () => {
  const submit = async (ctx: ReturnType<typeof setup>) => {
    await ctx.seedMissingOut();
    await ctx.post(ctx.explain());
    return (await ctx.requests())[0]!;
  };

  test('Head chỉ thấy đơn của Unit mình; Admin thấy cả đơn giao cho Head; Member rỗng', async () => {
    const ctx = setup();
    const request = await submit(ctx);
    await ctx.seed('TNM003', { inMorning: vn(DAY, '08:00'), inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
    await ctx.post({ ...ctx.explain('TNM003'), personnelId: 'TNM003' }, 'tnm003@tenomad.test');
    const head = await (await ctx.get('/duyet', HEAD)).text();
    expect(head).toContain('Nguyễn Văn A');
    expect(head).toContain('Giải trình thiếu mốc chấm công');
    expect(head).toContain('07/12/2026');
    expect(head).toContain(`href="/duyet/${encodeURIComponent(request.requestId)}"`);
    expect(head).not.toContain('Lê Văn C');
    const admin = await (await ctx.get('/duyet', ADMIN)).text();
    expect(admin).toContain('Nguyễn Văn A');
    expect(admin).toContain('Lê Văn C');
    expect(await (await ctx.get('/duyet')).text()).toContain('Không có đơn chờ bạn duyệt.');
  });

  test('Admin không thấy đơn giao cho CEO hay đơn của chính mình trong danh sách', async () => {
    const ctx = setup();
    await ctx.seed('TNM021', { inMorning: vn(DAY, '08:00'), inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
    await ctx.post({ ...ctx.explain('TNM021'), personnelId: 'TNM021' }, 'tnm021@tenomad.test');
    const [ceoRequest] = await ctx.requests();
    expect(ceoRequest).toMatchObject({ personnelId: 'TNM021', approver: 'TNM030' });
    await ctx.h.repos.requests.create({
      type: 'LATE_GRACE', personnelId: 'TNM020', workDate: D, shift: 'Sáng', reason: 'x', note: null, preNotified: false,
      status: 'Chờ duyệt', approver: 'TNM020', decidedBy: null, decidedAt: null, submitDeadline: null, otStart: null, otEnd: null,
    });
    const text = await (await ctx.get('/duyet', ADMIN)).text();
    expect(text).toContain('Không có đơn chờ bạn duyệt.');
    expect(text).not.toContain('Bùi Admin 2');
  });

  test('GET /duyet/<id đã encode> trả 200 đúng đơn; người ngoài cuộc 404; người nộp chỉ xem', async () => {
    const ctx = setup();
    const request = await submit(ctx);
    const path = `/duyet/${encodeURIComponent(request.requestId)}`;
    expect(path).toContain('%');
    const res = await ctx.get(path, HEAD);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Nguyễn Văn A (TNM001)');
    expect(text).toContain('name="decision" value="approve"');
    expect(text).toContain('name="decision" value="reject"');
    expect(text).toContain('name="from" value="approval"');
    expect(await (await ctx.get(path, 'tnm003@tenomad.test')).text()).toContain('Không tìm thấy trang.');
    expect((await ctx.get(path, 'tnm003@tenomad.test')).status).toBe(404);
    expect((await ctx.get(path, 'tnm011@tenomad.test')).status).toBe(404);
    expect((await ctx.get('/duyet/khong-co', HEAD)).status).toBe(404);
    const own = await ctx.get(path);
    expect(own.status).toBe(200);
    const ownText = await own.text();
    expect(ownText).not.toContain('name="decision"');
    expect(ownText).toContain('Bạn không có quyền quyết đơn này.');
  });

  test('Head duyệt: Đã duyệt, mốc điền giờ chuẩn, có log Giải trình duyệt; GET không ghi', async () => {
    const ctx = setup();
    const request = await submit(ctx);
    const path = `/duyet/${encodeURIComponent(request.requestId)}`;
    await ctx.get(path, HEAD);
    expect((await ctx.h.repos.requests.get(request.requestId))?.status).toBe('Chờ duyệt');
    const res = await ctx.post(
      { verb: 'decide', requestId: request.requestId, decision: 'approve', from: 'approval', note: '', returnTo: '/duyet' },
      HEAD,
    );
    const text = await res.text();
    expect(text).toContain('Đã duyệt bởi Phạm Head Ocean');
    expect((await ctx.h.repos.requests.get(request.requestId))?.status).toBe('Đã duyệt');
    const record = await ctx.h.repos.attendance.get(recordIdOf(D, 'TNM001'));
    expect(record?.outMorning).toEqual(vn(DAY, '12:00'));
    const logs = await ctx.h.repos.logs.listInRange(D, D);
    expect(logs.some((l) => l.source === 'Giải trình duyệt')).toBe(true);
  });

  test('Member POST decide đơn đã quyết của đồng nghiệp: chỉ nhận thông báo từ chối, không lộ chi tiết đơn', async () => {
    const { h, post } = setup('09:00');
    const decided = await h.repos.requests.create({
      type: 'LATE_GRACE', personnelId: 'TNM001', workDate: D, shift: 'Sáng', reason: 'Lý do riêng tư XYZ', note: 'Ghi chú kín ABC',
      preNotified: false, status: 'Đã duyệt', approver: 'TNM020', decidedBy: 'TNM020', decidedAt: vn(DAY, '09:00'),
      submitDeadline: null, otStart: null, otEnd: null,
    });
    const res = await post(
      { verb: 'decide', requestId: decided.requestId, decision: 'approve', from: 'approval', note: '', returnTo: '/duyet' },
      'tnm003@tenomad.test',
    );
    const text = await res.text();
    expect(text).toContain('Bạn không có quyền quyết đơn này.');
    expect(text).not.toContain('Lý do riêng tư XYZ');
    expect(text).not.toContain('Ghi chú kín ABC');
    expect(text).not.toContain('Nguyễn Văn A');
  });

  test('tuần đã dùng ân hạn: nút Duyệt disabled, POST approve bị từ chối, đơn vẫn Chờ duyệt', async () => {
    const { h, get, post } = setup('09:00');
    const make = (workDate: string, status: 'Đã duyệt' | 'Chờ duyệt') =>
      h.repos.requests.create({
        type: 'LATE_GRACE', personnelId: 'TNM001', workDate: parseLocalDate(workDate), shift: 'Sáng', reason: 'x', note: null,
        preNotified: false, status, approver: 'TNM020', decidedBy: status === 'Đã duyệt' ? 'TNM020' : null,
        decidedAt: status === 'Đã duyệt' ? vn(workDate, '09:00') : null, submitDeadline: null, otStart: null, otEnd: null,
      });
    await make('2026-12-08', 'Đã duyệt');
    const pending = await make(DAY, 'Chờ duyệt');
    const path = `/duyet/${encodeURIComponent(pending.requestId)}`;
    const text = await (await get(path, ADMIN)).text();
    expect(text).toMatch(/<button type="submit" name="decision" value="approve" disabled>/);
    expect(text).toContain('Tuần này người nộp đã dùng ân hạn');
    expect(text).toContain('name="decision" value="reject"');
    const res = await post({ verb: 'decide', requestId: pending.requestId, decision: 'approve', from: 'approval', note: '', returnTo: '/duyet' }, ADMIN);
    expect(await res.text()).toContain('Tuần này người nộp đã dùng ân hạn');
    expect((await h.repos.requests.get(pending.requestId))?.status).toBe('Chờ duyệt');
  });
});
