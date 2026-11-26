import { describe, expect, test } from 'vitest';
import { allActions, allText, findAction, inputIds } from '../../cards/testing.js';
import { requestIdOf } from '../../shared/model/request.js';
import type { GraceCheckInput } from '../../shared/ports/attendance-rules.js';
import { addDays, parseLocalDate } from '../../shared/time.js';
import { cardOf, D, makeTestDeps, messageOf, newRequest, recordsOn, seedRecord, vn, type TestDeps } from '../testing/fixtures.js';
import { decideLatePrompt, handleLateReason } from './late.js';

const at = (t: string) => vn('2026-12-07', t);
const GRACE_ID = requestIdOf('LATE_GRACE', D, 'TNM001', 'Sáng');

function prompt(t: TestDeps, createFromNotice = true) {
  return decideLatePrompt(t.deps, {
    employee: t.employee('TNM001'),
    workDate: D,
    shift: 'Sáng',
    inAt: at('08:35'),
    now: at('08:35'),
    createFromNotice,
  });
}

function late(t: TestDeps, minutes: number) {
  t.rules.lateMinutes = () => minutes;
}

const reasonAction = (reason: string | undefined) => ({
  verb: 'lateReason' as const,
  personnelId: 'TNM001',
  workDate: D,
  shift: 'Sáng' as const,
  reason: reason ?? '',
});

describe('decideLatePrompt', () => {
  test('đúng giờ: không hỏi gì', async () => {
    const t = makeTestDeps(at('08:10'));
    expect(await prompt(t)).toEqual({ kind: 'none' });
    expect(t.rules.callsOf('shiftLateMinutes')[0]).toMatchObject({ workDate: D, shift: 'Sáng', punchIn: at('08:35') });
  });

  test('decideLatePrompt: muộn còn ân hạn trả askReason', async () => {
    const t = makeTestDeps(at('08:35'));
    late(t, 20);
    expect(await prompt(t)).toEqual({ kind: 'askReason', lateMinutes: 20 });
  });

  test('decideLatePrompt: quá 30 phút trả ineligible TOO_LATE', async () => {
    const t = makeTestDeps(at('08:35'));
    late(t, 35);
    expect(await prompt(t)).toEqual({ kind: 'ineligible', lateMinutes: 35, why: 'TOO_LATE' });
  });

  test('decideLatePrompt: tuần đã dùng ân hạn trả ineligible WEEK_USED', async () => {
    const t = makeTestDeps(at('08:35'));
    late(t, 20);
    t.rules.graceEligible = () => false;
    expect(await prompt(t)).toEqual({ kind: 'ineligible', lateMinutes: 20, why: 'WEEK_USED' });
  });

  test('có LATE_NOTICE: tạo LATE_GRACE PreNotified, gửi thẻ duyệt cho Admin', async () => {
    const t = makeTestDeps(at('08:35'));
    late(t, 20);
    await t.repos.requests.create(
      newRequest({ type: 'LATE_NOTICE', personnelId: 'TNM001', shift: 'Sáng', reason: 'đi khám', status: 'Đã ghi nhận' }),
    );
    await t.repos.requests.create(newRequest({ type: 'LATE_GRACE', personnelId: 'TNM001', workDate: addDays(D, -6), shift: 'Sáng' }));
    await t.repos.requests.create(newRequest({ type: 'LATE_GRACE', personnelId: 'TNM001', workDate: addDays(D, -7), shift: 'Sáng' }));
    await t.repos.requests.create(newRequest({ type: 'LATE_GRACE', personnelId: 'TNM002', workDate: D, shift: 'Sáng' }));

    expect(await prompt(t)).toEqual({ kind: 'graceRequested', lateMinutes: 20, preNotified: true });

    const grace = await t.repos.requests.get(GRACE_ID);
    expect(grace).toMatchObject({ preNotified: true, reason: 'đi khám', approver: 'TNM020', status: 'Chờ duyệt', shift: 'Sáng' });
    expect(t.cards.sent.map((s) => s.target)).toEqual([{ kind: 'person', personnelId: 'TNM020' }]);

    const input = t.rules.callsOf('isGraceEligible')[0] as GraceCheckInput;
    expect(input).toMatchObject({ workDate: D, lateMinutes: 20, hasReason: true, excludeRequestId: null });
    const seen = input.weekRequests.map((r) => [r.personnelId, r.workDate, r.type]);
    expect(seen).toContainEqual(['TNM001', addDays(D, -6), 'LATE_GRACE']);
    expect(seen).toContainEqual(['TNM001', D, 'LATE_NOTICE']);
    expect(seen.every(([pid]) => pid === 'TNM001')).toBe(true);
    expect(seen).not.toContainEqual(['TNM001', addDays(D, -7), 'LATE_GRACE']);
  });

  test('có LATE_NOTICE nhưng không tạo đơn khi chỉ dựng lại thẻ', async () => {
    const t = makeTestDeps(at('08:35'));
    late(t, 20);
    await t.repos.requests.create(newRequest({ type: 'LATE_NOTICE', personnelId: 'TNM001', shift: 'Sáng', status: 'Đã ghi nhận' }));
    expect((await prompt(t, false)).kind).toBe('askReason');
    expect(await t.repos.requests.get(GRACE_ID)).toBeNull();
  });

  test('đã có LATE_GRACE của ca: graceRequested, không hỏi domain về ân hạn', async () => {
    const t = makeTestDeps(at('08:35'));
    late(t, 20);
    await t.repos.requests.create(newRequest({ type: 'LATE_GRACE', personnelId: 'TNM001', shift: 'Sáng' }));
    expect(await prompt(t)).toEqual({ kind: 'graceRequested', lateMinutes: 20, preNotified: false });
    expect(t.rules.callsOf('isGraceEligible')).toEqual([]);
  });
});

describe('handleLateReason', () => {
  async function checkedIn(now: string) {
    const t = makeTestDeps(at(now));
    late(t, 20);
    await seedRecord(t, 'TNM001', { inMorning: at('08:20'), sourceAudit: ['Tự bấm Teams'] });
    return t;
  }

  test('gửi lý do: tạo LATE_GRACE, gửi thẻ duyệt cho Admin', async () => {
    const t = await checkedIn('08:25');
    const c = cardOf(await handleLateReason(t.deps, t.employee('TNM001'), reasonAction('kẹt xe')));
    expect(await t.repos.requests.get(GRACE_ID)).toMatchObject({
      reason: 'kẹt xe',
      preNotified: false,
      approver: 'TNM020',
      shift: 'Sáng',
    });
    expect(t.cards.sent.map((s) => [s.target, s.intent.kind])).toEqual([
      [{ kind: 'person', personnelId: 'TNM020' }, 'APPROVAL'],
    ]);
    expect(allText(c)).toContain('Đã gửi lý do');
    expect(inputIds(c)).toEqual([]);
    expect(findAction(c, 'punch', { choice: 'early' })).toBeDefined();
  });

  test('lý do để trống: không tạo đơn', async () => {
    const t = await checkedIn('08:25');
    const c = cardOf(await handleLateReason(t.deps, t.employee('TNM001'), reasonAction('   ')));
    expect(await t.repos.requests.get(GRACE_ID)).toBeNull();
    expect(t.cards.sent).toEqual([]);
    expect(allText(c)).toContain('Không có lý do');
  });

  test('gửi lý do sau 12:00: hết hạn, vẫn giữ giờ In đã ghi, không còn ô nhập và nút', async () => {
    const t = await checkedIn('12:00');
    const c = cardOf(await handleLateReason(t.deps, t.employee('TNM001'), reasonAction('kẹt xe')));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allText(c)).toContain('Đã check-in lúc 08:20');
    expect(allActions(c)).toHaveLength(0);
    expect(inputIds(c)).toEqual([]);
    expect(await t.repos.requests.get(GRACE_ID)).toBeNull();
  });

  test('chưa có In: báo check-in trước, không tạo đơn', async () => {
    const t = makeTestDeps(at('08:25'));
    late(t, 20);
    expect(messageOf(await handleLateReason(t.deps, t.employee('TNM001'), reasonAction('kẹt xe')))).toContain('check-in trước');
    expect(await recordsOn(t)).toEqual([]);
    expect(await t.repos.requests.listInRange(D, parseLocalDate('2026-12-07'))).toEqual([]);
  });
});
