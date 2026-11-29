import { describe, expect, test } from 'vitest';
import { allText, findAction } from '../cards/testing.js';
import type { CardIntent } from '../shared/ports/card-sender.js';
import { parseLocalDate } from '../shared/time.js';
import { D, makeTestDeps, newRequest, seedRecord, vn } from './testing/fixtures.js';
import { renderIntent } from './views.js';

const at = (t: string) => vn('2026-12-07', t);

describe('renderIntent', () => {
  test('renderIntent dựng được cả 8 loại intent', async () => {
    const t = makeTestDeps(at('08:00'));
    const sat = parseLocalDate('2026-12-12');
    const ot = await t.repos.requests.create(
      newRequest({ type: 'OT', personnelId: 'TNM001', workDate: sat, status: 'Đã duyệt', otStart: vn('2026-12-12', '09:00'), otEnd: vn('2026-12-12', '12:00') }),
    );
    const mp = await t.repos.requests.create(newRequest({ type: 'MISSING_PUNCH', personnelId: 'TNM001', shift: 'Chiều', approver: 'TNM010' }));
    const cases: [CardIntent, string | null, Date, string][] = [
      [{ kind: 'CHECK_IN', workDate: D, shift: 'Sáng' }, 'TNM001', at('08:00'), 'Check-in sáng'],
      [{ kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork: { status: 'Không', lines: [], error: null } }, 'TNM001', at('17:30'), 'CẢNH BÁO'],
      [{ kind: 'OT_PUNCH', workDate: sat, punch: 'In', requestId: ot.requestId }, 'TNM001', vn('2026-12-12', '09:00'), '09:00–12:00'],
      [
        { kind: 'EXPLANATION', workDate: D, requestType: 'NO_LOGWORK', shift: null, deadline: vn('2026-12-08', '10:00') },
        'TNM002',
        at('18:00'),
        'Thiếu logwork',
      ],
      [{ kind: 'APPROVAL', workDate: D, requestId: mp.requestId }, 'TNM010', at('18:30'), 'Giải trình thiếu mốc'],
      [
        {
          kind: 'REPORT',
          workDate: D,
          period: 'Ngày',
          audience: { role: 'Admin' },
          document: { title: 'Báo cáo Admin', sections: [] },
        },
        null,
        at('18:00'),
        'Báo cáo Admin',
      ],
      [{ kind: 'EXPORT_READY', workDate: D, month: '11/2026', url: 'https://x' }, null, at('10:00'), 'Bảng công tháng 11/2026'],
      [{ kind: 'ADMIN_ALERT', workDate: D, alertId: 'A1', message: 'Lỗi ghi log' }, null, at('10:00'), 'Lỗi ghi log'],
    ];
    for (const [intent, pid, now, expected] of cases) {
      expect(allText(await renderIntent(t.deps, pid, intent, now)), intent.kind).toContain(expected);
    }
  });

  test('renderIntent CHECK_IN sau 12:00 chưa bấm: hết hạn', async () => {
    const t = makeTestDeps(at('12:05'));
    const c = await renderIntent(t.deps, 'TNM001', { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' }, at('12:05'));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
  });

  test('renderIntent CHECK_OUT chiều chưa bấm: 23:58:59 còn 2 lựa chọn, 23:59:00 hết hạn', async () => {
    const t = makeTestDeps(at('23:59'));
    const intent: CardIntent = { kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork: null };
    const before = await renderIntent(t.deps, 'TNM001', intent, new Date(at('23:58').getTime() + 59_000));
    expect(findAction(before, 'punch', { choice: 'forgot' })).toBeDefined();
    const after = await renderIntent(t.deps, 'TNM001', intent, at('23:59'));
    expect(allText(after)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(findAction(after, 'punch')).toBeUndefined();
  });

  test('renderIntent CHECK_IN đã bấm: thẻ đã check-in, không tạo đơn từ lời báo trước', async () => {
    const t = makeTestDeps(at('08:30'));
    t.rules.lateMinutes = () => 20;
    await seedRecord(t, 'TNM001', { inMorning: at('08:20') });
    await t.repos.requests.create(newRequest({ type: 'LATE_NOTICE', personnelId: 'TNM001', shift: 'Sáng', status: 'Đã ghi nhận' }));
    const c = await renderIntent(t.deps, 'TNM001', { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' }, at('08:30'));
    expect(allText(c)).toContain('Đã check-in lúc 08:20');
    expect(findAction(c, 'lateReason')).toBeDefined();
    expect(await t.repos.requests.listInRange(D, D)).toHaveLength(1);
  });

  test('renderIntent CHECK_OUT chiều sau 18:00 chưa bấm: 2 lựa chọn', async () => {
    const t = makeTestDeps(at('18:05'));
    const c = await renderIntent(t.deps, 'TNM001', { kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork: null }, at('18:05'));
    expect(findAction(c, 'punch', { choice: 'forgot' })).toBeDefined();
  });

  test('renderIntent CHECK_OUT chiều: logwork chỉ hiện khi thẻ còn mở trước 18:00', async () => {
    const t = makeTestDeps(at('17:30'));
    const intent: CardIntent = { kind: 'CHECK_OUT', workDate: D, shift: 'Chiều', logwork: { status: 'Không', lines: [], error: null } };
    expect(allText(await renderIntent(t.deps, 'TNM001', intent, at('17:30')))).toContain('CẢNH BÁO');
    const choices = await renderIntent(t.deps, 'TNM001', intent, at('18:05'));
    expect(findAction(choices, 'punch', { choice: 'forgot' })).toBeDefined();
    expect(allText(choices)).not.toContain('CẢNH BÁO');
    await seedRecord(t, 'TNM001', { outAfternoon: at('17:40') });
    const done = await renderIntent(t.deps, 'TNM001', intent, at('17:45'));
    expect(allText(done)).toContain('Đã check-out lúc 17:40');
    expect(allText(done)).not.toContain('CẢNH BÁO');
  });

  test('renderIntent APPROVAL đã quyết: hiện người quyết', async () => {
    const t = makeTestDeps(at('19:00'));
    const req = await t.repos.requests.create(
      newRequest({ type: 'OT', personnelId: 'TNM001', status: 'Đã duyệt', approver: 'TNM010', decidedBy: 'TNM021', decidedAt: at('18:50') }),
    );
    const c = await renderIntent(t.deps, 'TNM010', { kind: 'APPROVAL', workDate: D, requestId: req.requestId }, at('19:00'));
    expect(allText(c)).toContain('Đã duyệt bởi Bùi Admin 2 lúc 18:50');
  });

  test('renderIntent EXPLANATION ca Out sớm hơn In: thẻ vẫn mở với nút gửi giải trình', async () => {
    const t = makeTestDeps(at('18:05'));
    await seedRecord(t, 'TNM001', { inAfternoon: at('14:30'), outAfternoon: at('14:00') });
    const c = await renderIntent(
      t.deps,
      'TNM001',
      { kind: 'EXPLANATION', workDate: D, requestType: 'MISSING_PUNCH', shift: 'Chiều', deadline: vn('2026-12-08', '10:00') },
      at('18:05'),
    );
    expect(allText(c)).toContain('Giờ check-out sớm hơn giờ check-in ca chiều');
    expect(findAction(c, 'explain')).toBeDefined();
  });
});
