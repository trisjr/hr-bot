import { describe, expect, test } from 'vitest';
import { parseLocalDate } from '../shared/time.js';
import { D, makeTestDeps, newRequest, seedRecord, vn } from './testing/fixtures.js';
import { expectView } from './testing/views.js';
import { viewOfIntent, type ViewIntent } from './views.js';

const at = (t: string) => vn('2026-12-07', t);

describe('viewOfIntent', () => {
  test('viewOfIntent dựng được cả 5 loại intent có view', async () => {
    const t = makeTestDeps(at('08:00'));
    const sat = parseLocalDate('2026-12-12');
    const ot = await t.repos.requests.create(
      newRequest({ type: 'OT', personnelId: 'TNM001', workDate: sat, status: 'Đã duyệt', otStart: vn('2026-12-12', '09:00'), otEnd: vn('2026-12-12', '12:00') }),
    );
    const mp = await t.repos.requests.create(newRequest({ type: 'MISSING_PUNCH', personnelId: 'TNM001', shift: 'Chiều', approver: 'TNM010' }));
    const cases: [ViewIntent, string, Date, object][] = [
      [
        { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' },
        'TNM001',
        at('08:00'),
        { kind: 'checkIn', view: { personnelId: 'TNM001', workDate: D, shift: 'Sáng', state: { kind: 'open' } } },
      ],
      [
        { kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork: { status: 'Không', lines: [], error: null } },
        'TNM001',
        at('17:30'),
        { kind: 'checkOut', view: { shift: 'Chiều', logwork: { status: 'Không' }, state: { kind: 'open' } } },
      ],
      [
        { kind: 'OT_PUNCH', workDate: sat, punch: 'In', requestId: ot.requestId },
        'TNM001',
        vn('2026-12-12', '09:00'),
        {
          kind: 'otPunch',
          view: { punch: 'In', otStart: vn('2026-12-12', '09:00'), otEnd: vn('2026-12-12', '12:00'), state: { kind: 'open' } },
        },
      ],
      [
        { kind: 'EXPLANATION', workDate: D, requestType: 'NO_LOGWORK', shift: null, deadline: vn('2026-12-08', '10:00') },
        'TNM002',
        at('18:00'),
        {
          kind: 'explanation',
          view: { requestType: 'NO_LOGWORK', issue: 'Missing ClickUp logwork', state: { kind: 'open' } },
        },
      ],
      [
        { kind: 'APPROVAL', workDate: D, requestId: mp.requestId },
        'TNM010',
        at('18:30'),
        {
          kind: 'approval',
          view: { request: { type: 'MISSING_PUNCH', shift: 'Chiều' }, requester: { personnelId: 'TNM001' }, state: { kind: 'pending' } },
        },
      ],
    ];
    for (const [intent, pid, now, expected] of cases) {
      expect(await viewOfIntent(t.deps, pid, intent, now), intent.kind).toMatchObject(expected);
    }
  });

  test('viewOfIntent CHECK_IN sau 12:00 chưa bấm: hết hạn', async () => {
    const t = makeTestDeps(at('12:05'));
    const v = await viewOfIntent(t.deps, 'TNM001', { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' }, at('12:05'));
    expect(expectView(v, 'checkIn').view.state).toEqual({ kind: 'expired', inAt: null, outAt: null });
  });

  test('viewOfIntent CHECK_OUT chiều chưa bấm: 23:58:59 còn 2 lựa chọn, 23:59:00 hết hạn', async () => {
    const t = makeTestDeps(at('23:59'));
    const intent: ViewIntent = { kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork: null };
    const before = await viewOfIntent(t.deps, 'TNM001', intent, new Date(at('23:58').getTime() + 59_000));
    expect(expectView(before, 'checkOut').view.state).toEqual({ kind: 'choices' });
    const after = await viewOfIntent(t.deps, 'TNM001', intent, at('23:59'));
    expect(expectView(after, 'checkOut').view.state).toEqual({ kind: 'expired', outAt: null });
  });

  test('viewOfIntent CHECK_IN đã bấm: view đã check-in, không tạo đơn từ lời báo trước', async () => {
    const t = makeTestDeps(at('08:30'));
    t.rules.lateMinutes = () => 20;
    await seedRecord(t, 'TNM001', { inMorning: at('08:20') });
    await t.repos.requests.create(newRequest({ type: 'LATE_NOTICE', personnelId: 'TNM001', shift: 'Sáng', status: 'Đã ghi nhận' }));
    const v = await viewOfIntent(t.deps, 'TNM001', { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' }, at('08:30'));
    expect(expectView(v, 'checkIn').view.state).toMatchObject({
      kind: 'done',
      inAt: at('08:20'),
      late: { kind: 'askReason', lateMinutes: 20 },
    });
    expect(await t.repos.requests.listInRange(D, D)).toHaveLength(1);
  });

  test('viewOfIntent CHECK_OUT chiều sau 18:00 chưa bấm: 2 lựa chọn', async () => {
    const t = makeTestDeps(at('18:05'));
    const v = await viewOfIntent(t.deps, 'TNM001', { kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork: null }, at('18:05'));
    expect(expectView(v, 'checkOut').view.state).toEqual({ kind: 'choices' });
  });

  test('viewOfIntent CHECK_OUT chiều: logwork chỉ hiện khi thẻ còn mở trước 18:00', async () => {
    const t = makeTestDeps(at('17:30'));
    const logwork = { status: 'Không' as const, lines: [], error: null };
    const intent: ViewIntent = { kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork };
    const open = expectView(await viewOfIntent(t.deps, 'TNM001', intent, at('17:30')), 'checkOut').view;
    expect(open.state).toEqual({ kind: 'open' });
    expect(open.logwork).toEqual(logwork);
    const choices = expectView(await viewOfIntent(t.deps, 'TNM001', intent, at('18:05')), 'checkOut').view;
    expect(choices.state).toEqual({ kind: 'choices' });
    expect(choices.logwork).toBeNull();
    await seedRecord(t, 'TNM001', { outAfternoon: at('17:40') });
    const done = expectView(await viewOfIntent(t.deps, 'TNM001', intent, at('17:45')), 'checkOut').view;
    expect(done.state).toEqual({ kind: 'done', outAt: at('17:40') });
    expect(done.logwork).toBeNull();
  });

  test('viewOfIntent APPROVAL đã quyết: hiện người quyết', async () => {
    const t = makeTestDeps(at('19:00'));
    const req = await t.repos.requests.create(
      newRequest({ type: 'OT', personnelId: 'TNM001', status: 'Đã duyệt', approver: 'TNM010', decidedBy: 'TNM021', decidedAt: at('18:50') }),
    );
    const v = await viewOfIntent(t.deps, 'TNM010', { kind: 'APPROVAL', workDate: D, requestId: req.requestId }, at('19:00'));
    expect(expectView(v, 'approval').view.state).toMatchObject({
      kind: 'decided',
      status: 'Đã duyệt',
      decidedByName: 'Bùi Admin 2',
      decidedAt: at('18:50'),
    });
  });

  test('viewOfIntent EXPLANATION ca Out sớm hơn In: view vẫn mở để gửi giải trình', async () => {
    const t = makeTestDeps(at('18:05'));
    await seedRecord(t, 'TNM001', { inAfternoon: at('14:30'), outAfternoon: at('14:00') });
    const v = await viewOfIntent(
      t.deps,
      'TNM001',
      { kind: 'EXPLANATION', workDate: D, requestType: 'MISSING_PUNCH', shift: 'Chiều', deadline: vn('2026-12-08', '10:00') },
      at('18:05'),
    );
    const { view } = expectView(v, 'explanation');
    expect(view.issue).toBe('Check-out time is earlier than check-in time for the afternoon shift');
    expect(view.state.kind).toBe('open');
  });
});
