import { describe, expect, test } from 'vitest';
import { EXPIRED_TEXT } from '../../bot/labels.js';
import { emptyRecord } from '../../bot/punches.js';
import { FIXTURE_EMPLOYEES, vn } from '../../bot/testing/fixtures.js';
import { createHarness } from '../../jobs/testing/harness.js';
import { createSite } from '../app.js';
import type { SiteDeps } from '../deps.js';
import { postForm, sessionCookie, testAuth } from '../testing.js';
import { recordIdOf, type AttendanceRecord } from '../../shared/model/attendance.js';
import { parseLocalDate } from '../../shared/time.js';
import { pendingForViewer } from '../pending.js';
import { todayPage } from './today.js';

const DAY = '2026-12-07';
const D = parseLocalDate(DAY);
const UPN = 'tnm001@tenomad.test';

function setup(at: string, date = DAY, employees = FIXTURE_EMPLOYEES) {
  const h = createHarness({ now: vn(date, at), employees });
  const deps: SiteDeps = { ...h.botDeps, reports: h.reportBuilder, loader: h.loader };
  const app = createSite(deps, testAuth(UPN));
  const get = async (path = '/', upn = UPN) =>
    app.request(path, { headers: { Cookie: await sessionCookie(deps, upn) } });
  const post = async (fields: Record<string, string>, upn = UPN) =>
    postForm(app, '/action', fields, await sessionCookie(deps, upn));
  const employee = (id: string) => h.people.find((p) => p.personnelId === id)!;
  const seed = (id: string, date: string, patch: Partial<AttendanceRecord>) => {
    const base = emptyRecord(employee(id), parseLocalDate(date));
    return h.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
  };
  const recordOf = (id: string, date = DAY) => h.repos.attendance.get(recordIdOf(parseLocalDate(date), id));
  return { h, deps, app, get, post, employee, seed, recordOf };
}

/** Khối `<section>` có tiêu đề `title`. */
function section(text: string, title: string): string {
  const start = text.indexOf(`<h2>${title}</h2>`);
  if (start < 0) throw new Error(`Không có khối ${title}`);
  return text.slice(start, text.indexOf('</section>', start));
}

const punch = (card: 'CHECK_IN' | 'CHECK_OUT', shift: 'Sáng' | 'Chiều', choice: string, date = DAY) => ({
  verb: 'punch',
  personnelId: 'TNM001',
  workDate: date,
  card,
  shift,
  choice,
  returnTo: '/',
});

describe('GET /', () => {
  test('08:05 chỉ Check-in sáng có nút; khung chưa mở chỉ hiện giờ mở; GET không ghi dữ liệu', async () => {
    const { get, recordOf } = setup('08:05');
    const text = await (await get()).text();
    const checkIn = section(text, 'Check-in sáng');
    expect(checkIn).toContain('name="choice" value="confirm"');
    expect(checkIn).toContain('name="verb" value="punch"');
    expect(checkIn).toContain('name="returnTo" value="/"');
    expect(text.match(/name="choice" value="confirm"/g)).toHaveLength(1);
    const checkOut = section(text, 'Check-out sáng');
    expect(checkOut).toContain('Mở lúc 12:00');
    expect(checkOut).not.toContain('<form');
    expect(section(text, 'Check-in chiều')).toContain('Mở lúc 13:30');
    expect(section(text, 'Check-out chiều')).toContain('Mở lúc 17:30');
    expect(section(text, 'Check-out chiều')).not.toContain('<form');
    expect(await recordOf('TNM001')).toBeNull();
  });

  test('Check-out chiều đang mở, chưa có logwork: có nút Kiểm tra logwork', async () => {
    const { get } = setup('17:35');
    const text = await (await get()).text();
    expect(text).toContain('Kiểm tra logwork');
    expect(text).toContain('value="recheckLogwork"');
  });

  test('nghỉ phép ca Sáng: chỉ có khối ca chiều', async () => {
    const { h, get } = setup('08:05');
    h.repos.leaves.seed([{ personnelId: 'TNM001', date: D, type: 'P', half: 'Sáng' }]);
    await h.cache.refresh();
    const text = await (await get()).text();
    expect(text).not.toContain('Check-in sáng');
    expect(text).not.toContain('Check-out sáng');
    expect(text).toContain('Check-in chiều');
  });

  test('nghỉ cả ngày hoặc cuối tuần: báo không có ca', async () => {
    const { h, get } = setup('08:05');
    h.repos.leaves.seed([{ personnelId: 'TNM001', date: D, type: 'P', half: 'Cả ngày' }]);
    await h.cache.refresh();
    expect(await (await get()).text()).toContain('Hôm nay bạn không có ca chấm công.');
    const weekend = setup('09:00', '2026-12-06');
    expect(await (await weekend.get()).text()).toContain('Hôm nay bạn không có ca chấm công.');
  });

  test('FullName chứa <script> được escape', async () => {
    const employees = FIXTURE_EMPLOYEES.map((e) => (e.personnelId === 'TNM001' ? { ...e, fullName: '<script>x</script>' } : e));
    const { get } = setup('08:05', DAY, employees);
    const text = await (await get()).text();
    expect(text).toContain('&lt;script&gt;');
    expect(text).not.toContain('<script>x');
  });

  test('Admin thấy link Duyệt đơn (n) khi có đơn chờ duyệt', async () => {
    const { h, get } = setup('09:00');
    await h.repos.requests.create({
      type: 'LATE_GRACE', personnelId: 'TNM001', workDate: D, shift: 'Sáng', reason: 'x', note: null, preNotified: false,
      status: 'Chờ duyệt', approver: 'TNM020', decidedBy: null, decidedAt: null, submitDeadline: null, otStart: null, otEnd: null,
    });
    expect(await (await get('/', 'tnm020@tenomad.test')).text()).toContain('Duyệt đơn (1)');
    expect(await (await get()).text()).not.toContain('Duyệt đơn (');
  });
});

describe('POST /action', () => {
  test('08:05 punch confirm ghi inMorning và hiện Đã check-in', async () => {
    const { post, recordOf } = setup('08:05');
    const res = await post(punch('CHECK_IN', 'Sáng', 'confirm'));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('Đã check-in lúc 08:05');
    expect(text).toContain('← Quay lại');
    expect((await recordOf('TNM001'))?.inMorning).toEqual(vn(DAY, '08:05'));
  });

  test('08:20 muộn: có textarea reason; gửi lý do tạo đơn LATE_GRACE chờ duyệt', async () => {
    const { h, post } = setup('08:20');
    const text = await (await post(punch('CHECK_IN', 'Sáng', 'confirm'))).text();
    expect(text).toContain('<textarea name="reason"');
    const sent = await post({ verb: 'lateReason', personnelId: 'TNM001', workDate: DAY, shift: 'Sáng', reason: 'Kẹt xe', returnTo: '/' });
    expect(sent.status).toBe(200);
    const requests = await h.repos.requests.listInRange(D, D);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ type: 'LATE_GRACE', status: 'Chờ duyệt', personnelId: 'TNM001' });
  });

  test('mở trang 11:59, bấm 12:01: hết hạn và không ghi mốc In', async () => {
    const { h, get, post, recordOf } = setup('11:59');
    expect(section(await (await get()).text(), 'Check-in sáng')).toContain('name="choice" value="confirm"');
    h.clock.set(vn(DAY, '12:01'));
    const text = await (await post(punch('CHECK_IN', 'Sáng', 'confirm'))).text();
    expect(text).toContain(EXPIRED_TEXT);
    expect(await recordOf('TNM001')).toBeNull();
  });

  test('hai POST song song lúc 08:05: một bản ghi, cả hai 200 và có Đã check-in', async () => {
    const { h, post, recordOf } = setup('08:05');
    const [a, b] = await Promise.all([post(punch('CHECK_IN', 'Sáng', 'confirm')), post(punch('CHECK_IN', 'Sáng', 'confirm'))]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await a.text()).toContain('Đã check-in');
    expect(await b.text()).toContain('Đã check-in');
    expect(await h.repos.attendance.listInRange(D, D)).toHaveLength(1);
    expect((await recordOf('TNM001'))?.inMorning).toEqual(vn(DAY, '08:05'));
  });

  test('thẻ của người khác bị từ chối', async () => {
    const { post, recordOf } = setup('08:05');
    const text = await (await post({ ...punch('CHECK_IN', 'Sáng', 'confirm'), personnelId: 'TNM002' })).text();
    expect(text).toContain('Thẻ này không phải của bạn.');
    expect(await recordOf('TNM002')).toBeNull();
  });

  test('UPN lạ: Chưa nhận ra bạn, và không gọi handler', async () => {
    const { post, h } = setup('08:05');
    const text = await (await post(punch('CHECK_IN', 'Sáng', 'confirm'), 'la@tenomad.test')).text();
    expect(text).toContain('Chưa nhận ra bạn, liên hệ HR.');
    expect(await h.repos.attendance.listInRange(D, D)).toEqual([]);
  });

  test('handler ném lỗi: ghi log và trả thông báo lỗi', async () => {
    const { h, deps } = setup('08:05');
    const attendance = new Proxy(deps.attendance, {
      get: (target, prop): unknown =>
        prop === 'mutate' ? () => Promise.reject(new Error('graph down')) : Reflect.get(target, prop),
    });
    const broken: SiteDeps = { ...deps, attendance };
    const res = await postForm(createSite(broken, testAuth(UPN)), '/action', punch('CHECK_IN', 'Sáng', 'confirm'), await sessionCookie(deps, UPN));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.');
    expect(h.logger.lines.some((l) => l.includes('Lỗi xử lý lượt bấm') && l.includes('graph down'))).toBe(true);
  });

  test('returnTo ngoài site bị đổi thành /', async () => {
    const { post } = setup('08:05');
    const text = await (await post({ ...punch('CHECK_IN', 'Sáng', 'confirm'), returnTo: '//evil.com' })).text();
    expect(text).toContain('<a href="/">← Quay lại</a>');
  });
});

describe('todayPage: việc cần làm', () => {
  const TUE = '2026-12-08';

  test('hôm qua ca sáng Chờ giải trình: có mục; qua hạn thì mất', async () => {
    const { h, deps, employee, seed } = setup('09:00', TUE);
    await seed('TNM001', DAY, { shift1Status: 'Chờ giải trình', inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
    const open = await todayPage(deps, employee('TNM001'), h.clock.now());
    expect(open.todo).toHaveLength(1);
    expect(open.todo[0]!.href).toBe(`/giai-trinh/${DAY}/MISSING_PUNCH/S%C3%A1ng`);
    expect(open.todo[0]!.text).toMatch(/^Giải trình thiếu mốc ca sáng 07\/12, hạn 10:00 08\/12$/);
    h.clock.set(vn(TUE, '10:01'));
    expect((await todayPage(deps, employee('TNM001'), h.clock.now())).todo).toEqual([]);
  });

  test('LogworkStatus Không hôm nay: chỉ có mục từ 18:00', async () => {
    const { h, deps, employee, seed } = setup('17:50');
    await seed('TNM001', DAY, { logworkStatus: 'Không' });
    expect((await todayPage(deps, employee('TNM001'), h.clock.now())).todo).toEqual([]);
    h.clock.set(vn(DAY, '18:01'));
    const { todo } = await todayPage(deps, employee('TNM001'), h.clock.now());
    expect(todo).toHaveLength(1);
    expect(todo[0]!.href).toBe(`/giai-trinh/${DAY}/NO_LOGWORK`);
    expect(todo[0]!.text).toMatch(/^Giải trình thiếu logwork ngày 07\/12, hạn 10:00 08\/12$/);
  });

  test('trang hiện mục Việc cần làm', async () => {
    const { get, seed } = setup('09:00', TUE);
    await seed('TNM001', DAY, { shift1Status: 'Chờ giải trình' });
    const text = await (await get()).text();
    expect(text).toContain('Việc cần làm');
    expect(text).toContain('href="/giai-trinh/2026-12-07/MISSING_PUNCH/S%C3%A1ng"');
  });
});

describe('pendingForViewer', () => {
  test('Admin thấy mọi đơn, Head chỉ đơn giao cho mình, Member không thấy gì', async () => {
    const { h, deps, employee } = setup('09:00');
    const make = (approver: string, personnelId: string) =>
      h.repos.requests.create({
        type: 'LATE_GRACE', personnelId, workDate: D, shift: 'Sáng', reason: 'x', note: null, preNotified: false,
        status: 'Chờ duyệt', approver, decidedBy: null, decidedAt: null, submitDeadline: null, otStart: null, otEnd: null,
      });
    await make('TNM010', 'TNM001');
    await make('TNM020', 'TNM002');
    expect(await pendingForViewer(deps, employee('TNM020'), D)).toHaveLength(2);
    expect(await pendingForViewer(deps, employee('TNM010'), D)).toHaveLength(1);
    expect(await pendingForViewer(deps, employee('TNM001'), D)).toEqual([]);
  });
});
