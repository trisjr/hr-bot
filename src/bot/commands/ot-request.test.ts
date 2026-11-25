import { describe, expect, test } from 'vitest';
import type { ActionData } from '../../cards/action-data.js';
import { findAction, inputIds } from '../../cards/testing.js';
import { renderOtRequestForm } from '../../cards/forms.js';
import { requestIdOf } from '../../shared/model/request.js';
import { parseLocalDate, parseLocalTime } from '../../shared/time.js';
import { makeTestDeps, vn, type TestDeps } from '../testing/fixtures.js';
import { submitOtRequest } from './ot-request.js';

type OtRequest = Extract<ActionData, { verb: 'otRequest' }>;
const SAT = parseLocalDate('2026-12-12');
const ot = (patch: Partial<OtRequest> = {}): OtRequest => ({
  verb: 'otRequest',
  workDate: SAT,
  start: parseLocalTime('09:00'),
  end: parseLocalTime('12:00'),
  reason: 'release',
  ...patch,
});
const submit = (t: TestDeps, a: OtRequest, who = 'TNM001') => submitOtRequest(t.deps, t.employee(who), a);

describe('/dangkyot', () => {
  test('/dangkyot: tạo OT Chờ duyệt, approver Head TNM010, gửi thẻ duyệt', async () => {
    const t = makeTestDeps(vn('2026-12-07', '10:00'));
    const result = await submit(t, ot());
    expect(result.kind).toBe('card');
    const id = requestIdOf('OT', SAT, 'TNM001', null);
    expect(await t.repos.requests.get(id)).toMatchObject({
      status: 'Chờ duyệt',
      approver: 'TNM010',
      shift: null,
      otStart: vn('2026-12-12', '09:00'),
      otEnd: vn('2026-12-12', '12:00'),
    });
    expect(t.cards.sent.map((s) => [s.target, s.intent])).toEqual([
      [{ kind: 'person', personnelId: 'TNM010' }, { kind: 'APPROVAL', workDate: SAT, requestId: id }],
    ]);
  });

  test('/dangkyot giờ kết thúc trước giờ bắt đầu: từ chối', async () => {
    const t = makeTestDeps(vn('2026-12-07', '10:00'));
    const result = await submit(t, ot({ end: parseLocalTime('08:00') }));
    expect(result.kind).toBe('message');
    expect(await t.repos.requests.listInRange(SAT, SAT)).toEqual([]);
  });

  test('/dangkyot ngày đã qua, thiếu lý do, CEO: từ chối', async () => {
    const t = makeTestDeps(vn('2026-12-13', '10:00'));
    expect((await submit(t, ot())).kind).toBe('message');
    expect((await submit(t, ot({ workDate: parseLocalDate('2026-12-13'), reason: '' }))).kind).toBe('message');
    expect((await submit(t, ot({ workDate: parseLocalDate('2026-12-13') }), 'TNM030')).kind).toBe('message');
    expect(t.cards.sent).toEqual([]);
  });

  test('/dangkyot của Head về Admin', async () => {
    const t = makeTestDeps(vn('2026-12-07', '10:00'));
    await submit(t, ot(), 'TNM010');
    expect((await t.repos.requests.get(requestIdOf('OT', SAT, 'TNM010', null)))?.approver).toBe('TNM020');
  });

  test('form /dangkyot có đủ ô workDate, start, end, reason', () => {
    const c = renderOtRequestForm({ workDate: SAT });
    expect(inputIds(c)).toEqual(['workDate', 'start', 'end', 'reason']);
    expect(findAction(c, 'otRequest')).toBeDefined();
  });
});
