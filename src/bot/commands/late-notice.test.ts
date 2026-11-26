import { describe, expect, test } from 'vitest';
import type { ActionData } from '../../cards/action-data.js';
import { allText, findAction, inputIds } from '../../cards/testing.js';
import { renderLateNoticeForm } from '../../cards/forms.js';
import { requestIdOf } from '../../shared/model/request.js';
import { addDays, parseLocalDate } from '../../shared/time.js';
import type { Reply } from '../deps.js';
import { D, makeTestDeps, seedRecord, vn, type TestDeps } from '../testing/fixtures.js';
import { showLateNoticeForm, submitLateNotice } from './late-notice.js';

type LateNotice = Extract<ActionData, { verb: 'lateNotice' }>;
const TOMORROW = addDays(D, 1);
const notice = (patch: Partial<LateNotice> = {}): LateNotice => ({
  verb: 'lateNotice',
  workDate: TOMORROW,
  shift: 'Sáng',
  reason: 'đi khám',
  ...patch,
});

const submit = (t: TestDeps, a: LateNotice, who = 'TNM001') => submitLateNotice(t.deps, t.employee(who), a);

describe('/baomuon', () => {
  test('/baomuon: lưu LATE_NOTICE Đã ghi nhận, Approver trống, không gửi thẻ duyệt', async () => {
    const t = makeTestDeps(vn('2026-12-07', '20:00'));
    const result = await submit(t, notice());
    expect(result.kind).toBe('card');
    const req = await t.repos.requests.get(requestIdOf('LATE_NOTICE', TOMORROW, 'TNM001', 'Sáng'));
    expect(req).toMatchObject({ status: 'Đã ghi nhận', approver: null, shift: 'Sáng', reason: 'đi khám' });
    expect(t.cards.sent).toEqual([]);
  });

  test('/baomuon gửi lại cho cùng ca: giữ đơn cũ, trả lời nói đã báo trước và hiện lý do đã lưu', async () => {
    const t = makeTestDeps(vn('2026-12-07', '20:00'));
    const first = await submit(t, notice({ reason: 'đi khám' }));
    expect(first.kind === 'card' && allText(first.card)).toContain('Lý do: đi khám');

    const again = await submit(t, notice({ reason: 'kẹt xe' }));
    expect(again.kind).toBe('card');
    const text = again.kind === 'card' ? allText(again.card) : '';
    expect(text).toContain('Bạn đã báo trước cho ca sáng ngày 08/12/2026 rồi');
    expect(text).toContain('Lý do đã lưu: đi khám');
    expect(text).not.toContain('kẹt xe');
    const stored = await t.repos.requests.listInRange(TOMORROW, TOMORROW);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ type: 'LATE_NOTICE', reason: 'đi khám', status: 'Đã ghi nhận' });
  });

  test('/baomuon trong ngày, trước khi check-in ca đó: nhận', async () => {
    const t = makeTestDeps(vn('2026-12-07', '07:50'));
    await submit(t, notice({ workDate: D, shift: 'Chiều' }));
    expect(await t.repos.requests.get(requestIdOf('LATE_NOTICE', D, 'TNM001', 'Chiều'))).toMatchObject({ shift: 'Chiều' });
  });

  test('/baomuon sau khi đã check-in ca đó: từ chối', async () => {
    const t = makeTestDeps(vn('2026-12-07', '08:10'));
    await seedRecord(t, 'TNM001', { inMorning: vn('2026-12-07', '08:05') });
    const result = await submit(t, notice({ workDate: D }));
    expect(result).toMatchObject({ kind: 'message' });
    expect(await t.repos.requests.listInRange(D, D)).toEqual([]);
  });

  test('/baomuon của CEO (AttendanceRequired = Không): từ chối', async () => {
    const t = makeTestDeps(vn('2026-12-07', '20:00'));
    const result = await submit(t, notice(), 'TNM030');
    expect(result.kind).toBe('message');
    expect(await t.repos.requests.listInRange(TOMORROW, TOMORROW)).toEqual([]);
    const replies: unknown[] = [];
    const reply: Reply = (c) => {
      replies.push(c);
      return Promise.resolve();
    };
    await showLateNoticeForm(t.deps, t.employee('TNM030'), reply);
    expect(replies).toEqual([{ text: expect.stringContaining('không thuộc diện chấm công') as unknown }]);
  });

  test('/baomuon thiếu lý do hoặc ngày đã qua: từ chối', async () => {
    const t = makeTestDeps(vn('2026-12-07', '20:00'));
    expect((await submit(t, notice({ reason: '  ' }))).kind).toBe('message');
    expect((await submit(t, notice({ workDate: parseLocalDate('2026-12-06') }))).kind).toBe('message');
    expect(await t.repos.requests.listInRange(parseLocalDate('2026-12-01'), parseLocalDate('2026-12-31'))).toEqual([]);
  });

  test('form /baomuon có đủ ô workDate, shift, reason', async () => {
    const c = renderLateNoticeForm({ workDate: D, shift: 'Sáng' });
    expect(inputIds(c)).toEqual(['workDate', 'shift', 'reason']);
    expect(findAction(c, 'lateNotice')).toBeDefined();
    const t = makeTestDeps(vn('2026-12-07', '07:00'));
    const replies: Parameters<Reply>[0][] = [];
    await showLateNoticeForm(t.deps, t.employee('TNM001'), (c2) => {
      replies.push(c2);
      return Promise.resolve();
    });
    const first = replies[0]!;
    expect('card' in first && allText(first.card)).toContain('Báo trước đi muộn');
  });
});
