import { describe, expect, test } from 'vitest';
import { allText } from '../cards/testing.js';
import { requestIdOf } from '../shared/model/request.js';
import { parseLocalDate } from '../shared/time.js';
import type { Reply } from './deps.js';
import { ACTION_FAILED, MESSAGE_FAILED, respondToAction, routeAction, routeMessage } from './router.js';
import {
  aadOf,
  D,
  messageOf,
  FakeTransport,
  makeTestDeps,
  newRequest,
  recordOf,
  recordReplies,
  recordsOn,
  seedRecord,
  vn,
  type TestDeps,
} from './testing/fixtures.js';

const at = (t: string) => vn('2026-12-07', t);
const SAT = parseLocalDate('2026-12-12');

const route = (t: TestDeps, who: string, verb: string, data: Record<string, unknown>) =>
  routeAction(t.deps, { aadObjectId: aadOf(who), verb, data });

const checkIn = { personnelId: 'TNM001', workDate: '2026-12-07', card: 'CHECK_IN', shift: 'Sáng', choice: 'confirm' };

describe('routeAction', () => {
  test('routeAction: data của người khác thì từ chối, không ghi', async () => {
    const t = makeTestDeps(at('08:05'));
    expect(messageOf(await route(t, 'TNM002', 'punch', checkIn))).toContain('không phải của bạn');
    expect(await recordsOn(t)).toEqual([]);
    expect(await t.repos.attendance.listInRange(parseLocalDate('2026-12-01'), parseLocalDate('2026-12-31'))).toEqual([]);
  });

  test('routeAction: người chưa cài app hoặc không khớp email bị từ chối', async () => {
    const t = makeTestDeps(at('08:05'));
    const unknown = await routeAction(t.deps, { aadObjectId: 'aad-nobody', verb: 'punch', data: checkIn });
    expect(messageOf(unknown)).toContain('Chưa nhận ra bạn');
    t.repos.employees.update(t.employee('TNM001').id, { email: 'doi@tenomad.test' });
    expect(messageOf(await route(t, 'TNM001', 'punch', checkIn))).toContain('Chưa nhận ra bạn');
    expect(await recordsOn(t)).toEqual([]);
  });

  test('routeAction: data sai schema trả Thẻ không hợp lệ', async () => {
    const t = makeTestDeps(at('08:05'));
    expect(messageOf(await route(t, 'TNM001', 'punch', { ...checkIn, workDate: '07/12/2026' }))).toContain('Thẻ không hợp lệ');
    expect(await recordsOn(t)).toEqual([]);
  });

  describe('routeAction chuyển đúng handler cho mỗi verb', () => {
    test('punch', async () => {
      const t = makeTestDeps(at('08:05'));
      await route(t, 'TNM001', 'punch', checkIn);
      expect((await recordOf(t, 'TNM001'))?.inMorning).toEqual(at('08:05'));
    });

    test('otPunch', async () => {
      const t = makeTestDeps(vn('2026-12-12', '09:05'));
      const req = await t.repos.requests.create(
        newRequest({ type: 'OT', personnelId: 'TNM001', workDate: SAT, status: 'Đã duyệt', otStart: vn('2026-12-12', '09:00'), otEnd: vn('2026-12-12', '12:00') }),
      );
      await route(t, 'TNM001', 'otPunch', { personnelId: 'TNM001', requestId: req.requestId, punch: 'In' });
      expect((await recordOf(t, 'TNM001', SAT))?.inMorning).toEqual(vn('2026-12-12', '09:05'));
    });

    test('lateReason', async () => {
      const t = makeTestDeps(at('08:25'));
      t.rules.lateMinutes = () => 20;
      await seedRecord(t, 'TNM001', { inMorning: at('08:20') });
      await route(t, 'TNM001', 'lateReason', { personnelId: 'TNM001', workDate: '2026-12-07', shift: 'Sáng', reason: 'kẹt xe' });
      expect(await t.repos.requests.get(requestIdOf('LATE_GRACE', D, 'TNM001', 'Sáng'))).not.toBeNull();
    });

    test('recheckLogwork', async () => {
      const t = makeTestDeps(at('17:40'));
      await route(t, 'TNM001', 'recheckLogwork', { personnelId: 'TNM001', workDate: '2026-12-07' });
      expect(t.logwork.calls).toHaveLength(1);
    });

    test('explain', async () => {
      const t = makeTestDeps(at('18:30'));
      await route(t, 'TNM001', 'explain', {
        personnelId: 'TNM001',
        workDate: '2026-12-07',
        requestType: 'MISSING_PUNCH',
        shift: 'Chiều',
        reasonChoice: 'Quên bấm',
      });
      expect(await t.repos.requests.get(requestIdOf('MISSING_PUNCH', D, 'TNM001', 'Chiều'))).not.toBeNull();
    });

    test('decide', async () => {
      const t = makeTestDeps(at('19:00'));
      const req = await t.repos.requests.create(newRequest({ type: 'NO_LOGWORK', personnelId: 'TNM001', approver: 'TNM010' }));
      await route(t, 'TNM010', 'decide', { requestId: req.requestId, decision: 'reject', from: 'approval' });
      expect((await t.repos.requests.get(req.requestId))?.status).toBe('Từ chối');
    });

    test('lateNotice', async () => {
      const t = makeTestDeps(at('07:00'));
      await route(t, 'TNM001', 'lateNotice', { workDate: '2026-12-07', shift: 'Sáng', reason: 'đi khám' });
      expect(await t.repos.requests.get(requestIdOf('LATE_NOTICE', D, 'TNM001', 'Sáng'))).not.toBeNull();
    });

    test('otRequest', async () => {
      const t = makeTestDeps(at('10:00'));
      await route(t, 'TNM001', 'otRequest', { workDate: '2026-12-12', start: '09:00', end: '12:00', reason: 'release' });
      expect(await t.repos.requests.get(requestIdOf('OT', SAT, 'TNM001', null))).not.toBeNull();
    });

    test('proxy: personnelId là người được chấm hộ, không phải người bấm', async () => {
      const t = makeTestDeps(at('15:00'));
      await route(t, 'TNM020', 'proxy', {
        mode: 'one',
        personnelId: 'TNM001',
        slot: 'inMorning',
        workDate: '2026-12-07',
        time: '08:00',
        reason: 'lỗi mạng',
      });
      expect((await recordOf(t, 'TNM001'))?.inMorning).toEqual(at('08:00'));
    });
  });
});

describe('respondToAction', () => {
  const invoke = (t: TestDeps, transport: FakeTransport, who: string, verb: string, data: Record<string, unknown>, replyToId: string | null = 'act-9') =>
    respondToAction(t.deps, transport, { aadObjectId: aadOf(who), verb, data, conversationId: `conv-${who}`, replyToId });

  test('respondToAction: kết quả thẻ thì update message gốc', async () => {
    const t = makeTestDeps(at('08:05'));
    const transport = new FakeTransport();
    const res = await invoke(t, transport, 'TNM001', 'punch', checkIn);
    expect(res.type).toBe('application/vnd.microsoft.card.adaptive');
    expect(transport.updated).toHaveLength(1);
    expect(transport.updated[0]).toMatchObject({ conversationId: 'conv-TNM001', activityId: 'act-9' });
    expect(transport.updated[0]!.card).toEqual(res.value);
  });

  test('respondToAction: update lỗi vẫn trả thẻ', async () => {
    const t = makeTestDeps(at('08:05'));
    const transport = new FakeTransport();
    transport.failUpdate = true;
    const res = await invoke(t, transport, 'TNM001', 'punch', checkIn);
    expect(res.type).toBe('application/vnd.microsoft.card.adaptive');
    expect(t.logger.lines.some((l) => l.includes('Không update được message gốc'))).toBe(true);
  });

  test('respondToAction: kết quả message thì không update', async () => {
    const t = makeTestDeps(at('15:00'));
    const transport = new FakeTransport();
    const res = await invoke(t, transport, 'TNM001', 'proxy', {
      mode: 'one',
      personnelId: 'TNM001',
      slot: 'inMorning',
      workDate: '2026-12-07',
      time: '08:00',
      reason: 'x',
    });
    expect(res).toEqual({ statusCode: 200, type: 'application/vnd.microsoft.activity.message', value: 'Chỉ Admin dùng được /chamcongho.' });
    expect(transport.updated).toEqual([]);
  });

  test('respondToAction: người lạ bấm Duyệt trên thẻ báo cáo trong group: không đổi thẻ của mọi người', async () => {
    const t = makeTestDeps(at('18:30'));
    const req = await t.repos.requests.create(newRequest({ type: 'MISSING_PUNCH', personnelId: 'TNM001', shift: 'Chiều', approver: 'TNM010' }));
    const transport = new FakeTransport();
    const data = { requestId: req.requestId, decision: 'approve', from: 'report' };
    const stranger = await respondToAction(t.deps, transport, {
      aadObjectId: 'aad-nobody',
      verb: 'decide',
      data,
      conversationId: '19:admins',
      replyToId: 'act-report',
    });
    const member = await invoke(t, transport, 'TNM002', 'decide', { ...data, from: 'approval' });
    expect(stranger.type).toBe('application/vnd.microsoft.activity.message');
    expect(member).toEqual({ statusCode: 200, type: 'application/vnd.microsoft.activity.message', value: 'Bạn không có quyền quyết đơn này.' });
    expect(transport.updated).toEqual([]);
    expect((await t.repos.requests.get(req.requestId))?.status).toBe('Chờ duyệt');
  });

  test('respondToAction: handler ném lỗi (ghi SharePoint lỗi): log, chỉ báo người bấm, không update thẻ', async () => {
    const t = makeTestDeps(at('08:05'));
    const inner = t.repos.attendance;
    t.deps.attendance = {
      get: (id) => inner.get(id),
      listInRange: (from, to) => inner.listInRange(from, to),
      mutate: () => Promise.reject(new Error('SharePoint 503 sau khi đã thử lại')),
    };
    const transport = new FakeTransport();
    const res = await invoke(t, transport, 'TNM001', 'punch', checkIn);
    expect(res).toEqual({ statusCode: 200, type: 'application/vnd.microsoft.activity.message', value: ACTION_FAILED });
    expect(transport.updated).toEqual([]);
    expect(t.logger.lines.some((l) => l.startsWith('ERROR Lỗi khi xử lý lượt bấm') && l.includes('SharePoint 503'))).toBe(true);
    expect(await recordsOn(t)).toEqual([]);
  });

  test('respondToAction: không có replyToId thì không update', async () => {
    const t = makeTestDeps(at('08:05'));
    const transport = new FakeTransport();
    await invoke(t, transport, 'TNM001', 'punch', checkIn, null);
    expect(transport.updated).toEqual([]);
  });
});

describe('routeMessage', () => {
  test('routeMessage: text lạ trả hướng dẫn; /chamcongho của Member bị từ chối', async () => {
    const t = makeTestDeps(at('10:00'));
    const { replies, reply } = recordReplies();
    await routeMessage(t.deps, { aadObjectId: aadOf('TNM001'), text: 'xin chào' }, reply);
    await routeMessage(t.deps, { aadObjectId: aadOf('TNM001'), text: '/chamcongho' }, reply);
    expect(replies[0]).toMatchObject({ text: expect.stringContaining('/xuatcong') as unknown });
    expect(replies[1]).toEqual({ text: 'Chỉ Admin dùng được /chamcongho.' });
  });

  test('routeMessage: người chưa nhận ra thì trả lời liên hệ HR', async () => {
    const t = makeTestDeps(at('10:00'));
    const { replies, reply } = recordReplies();
    await routeMessage(t.deps, { aadObjectId: 'aad-nobody', text: '/baomuon' }, reply);
    expect(replies).toEqual([{ text: 'Chưa nhận ra bạn, liên hệ HR.' }]);
  });

  test('routeMessage: mỗi lệnh mở đúng form', async () => {
    const t = makeTestDeps(at('10:00'));
    const { replies, reply } = recordReplies();
    await routeMessage(t.deps, { aadObjectId: aadOf('TNM001'), text: '/baomuon' }, reply);
    await routeMessage(t.deps, { aadObjectId: aadOf('TNM001'), text: 'dangkyot' }, reply);
    await routeMessage(t.deps, { aadObjectId: aadOf('TNM020'), text: '<at>HR Bot</at> /chamcongho' }, reply);
    await routeMessage(t.deps, { aadObjectId: aadOf('TNM020'), text: '/xuatcong 11/2026' }, reply);
    const titles = replies.map((r) => ('card' in r ? allText(r.card).split('\n')[0] : r.text));
    expect(titles).toEqual([
      'Báo trước đi muộn',
      'Đăng ký OT',
      'Chấm công hộ (Admin)',
      'Đang tạo bảng công tháng 11/2026…',
      'Bảng công tháng 11/2026',
    ]);
  });

  test('routeMessage: lệnh ném lỗi (gửi form lỗi): log, báo người gõ câu lỗi ngắn', async () => {
    const t = makeTestDeps(at('07:00'));
    const replies: Parameters<Reply>[0][] = [];
    let calls = 0;
    const reply: Reply = (c) => {
      calls += 1;
      if (calls === 1) return Promise.reject(new Error('Teams 502'));
      replies.push(c);
      return Promise.resolve();
    };
    await routeMessage(t.deps, { aadObjectId: aadOf('TNM001'), text: '/baomuon' }, reply);
    expect(replies).toEqual([{ text: MESSAGE_FAILED }]);
    expect(t.logger.lines.some((l) => l.startsWith('ERROR Lỗi khi xử lý lệnh') && l.includes('Teams 502'))).toBe(true);
  });

  test('routeMessage: gửi cả câu báo lỗi cũng lỗi: chỉ ghi log, không ném ra ngoài', async () => {
    const t = makeTestDeps(at('07:00'));
    const reply: Reply = () => Promise.reject(new Error('Teams 502'));
    await expect(routeMessage(t.deps, { aadObjectId: aadOf('TNM001'), text: '/baomuon' }, reply)).resolves.toBeUndefined();
    expect(t.logger.lines.filter((l) => l.startsWith('ERROR'))).toHaveLength(2);
    expect(t.logger.lines.some((l) => l.startsWith('ERROR Không gửi được câu báo lỗi lệnh'))).toBe(true);
  });
});
