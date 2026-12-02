import { describe, expect, test } from 'vitest';
import { requestIdOf } from '../../shared/model/request.js';
import { addDays, parseLocalDate } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import { D, makeTestDeps, seedRecord, vn, type TestDeps } from '../testing/fixtures.js';
import { expectView } from '../testing/views.js';
import { submitLateNotice } from './late-notice.js';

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
    expect(result.kind).toBe('view');
    const req = await t.repos.requests.get(requestIdOf('LATE_NOTICE', TOMORROW, 'TNM001', 'Sáng'));
    expect(req).toMatchObject({ status: 'Đã ghi nhận', approver: null, shift: 'Sáng', reason: 'đi khám' });
    expect(t.cards.sent).toEqual([]);
  });

  test('/baomuon gửi lại cho cùng ca: giữ đơn cũ, trả lời nói đã báo trước và hiện lý do đã lưu', async () => {
    const t = makeTestDeps(vn('2026-12-07', '20:00'));
    const first = await submit(t, notice({ reason: 'đi khám' }));
    expect(expectView(first, 'notice').lines).toContain('Reason: đi khám');

    const again = expectView(await submit(t, notice({ reason: 'kẹt xe' })), 'notice');
    const text = [again.title, ...again.lines].join('\n');
    expect(text).toContain('You already submitted a late notice for morning shift on 08/12/2026');
    expect(text).toContain('Saved reason: đi khám');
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
    expect(result).toMatchObject({ kind: 'message', text: expect.stringContaining('not required to track attendance') as unknown });
    expect(await t.repos.requests.listInRange(TOMORROW, TOMORROW)).toEqual([]);
  });

  test('/baomuon thiếu lý do hoặc ngày đã qua: từ chối', async () => {
    const t = makeTestDeps(vn('2026-12-07', '20:00'));
    expect((await submit(t, notice({ reason: '  ' }))).kind).toBe('message');
    expect((await submit(t, notice({ workDate: parseLocalDate('2026-12-06') }))).kind).toBe('message');
    expect(await t.repos.requests.listInRange(parseLocalDate('2026-12-01'), parseLocalDate('2026-12-31'))).toEqual([]);
  });
});
