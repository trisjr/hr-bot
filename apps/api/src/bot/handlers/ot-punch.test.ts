import { describe, expect, test } from 'vitest';
import type { RequestStatus } from '../../shared/model/request.js';
import { parseLocalDate } from '../../shared/time.js';
import { makeTestDeps, messageOf, newRequest, recordOf, vn, type TestDeps } from '../testing/fixtures.js';
import { expectView } from '../testing/views.js';
import { handleOtPunch } from './ot-punch.js';

const SAT = parseLocalDate('2026-12-12');
const at = (t: string) => vn('2026-12-12', t);

async function setup(now: string, status: RequestStatus = 'Đã duyệt', personnelId = 'TNM001') {
  const t = makeTestDeps(at(now));
  const req = await t.repos.requests.create(
    newRequest({
      type: 'OT',
      personnelId,
      workDate: SAT,
      status,
      approver: 'TNM010',
      otStart: at('09:00'),
      otEnd: at('12:00'),
    }),
  );
  return { t, requestId: req.requestId };
}

const press = (t: TestDeps, requestId: string, punch: 'In' | 'Out') =>
  handleOtPunch(t.deps, t.employee('TNM001'), { verb: 'otPunch', personnelId: 'TNM001', requestId, punch });

describe('handleOtPunch', () => {
  test('OT In trong khung: ghi inMorning', async () => {
    const { t, requestId } = await setup('09:05');
    const v = expectView(await press(t, requestId, 'In'), 'otPunch').view;
    expect((await recordOf(t, 'TNM001', SAT))?.inMorning).toEqual(at('09:05'));
    expect(v.state).toEqual({ kind: 'done', at: at('09:05') });
  });

  test('OT Out: ghi outAfternoon', async () => {
    const { t, requestId } = await setup('12:10');
    await press(t, requestId, 'Out');
    const r = await recordOf(t, 'TNM001', SAT);
    expect(r?.outAfternoon).toEqual(at('12:10'));
    expect(r?.inMorning).toBeNull();
  });

  test('OT ngoài khung: hết hạn', async () => {
    const { t, requestId } = await setup('12:00');
    const v = expectView(await press(t, requestId, 'In'), 'otPunch').view;
    expect(v.state).toEqual({ kind: 'expired', at: null });
    expect(await recordOf(t, 'TNM001', SAT)).toBeNull();
  });

  test('OT In bấm lại ngoài khung khi đã ghi: hết hạn, vẫn hiện giờ đã ghi', async () => {
    const { t, requestId } = await setup('09:05');
    await press(t, requestId, 'In');
    t.clock.set(at('12:00'));
    const v = expectView(await press(t, requestId, 'In'), 'otPunch').view;
    expect(v.state).toEqual({ kind: 'expired', at: at('09:05') });
  });

  test('OT đơn chưa duyệt: từ chối', async () => {
    const { t, requestId } = await setup('09:05', 'Chờ duyệt');
    expect(messageOf(await press(t, requestId, 'In'))).toContain('cannot record punches yet');
    expect(await recordOf(t, 'TNM001', SAT)).toBeNull();
  });

  test('OT đơn của người khác: từ chối', async () => {
    const { t, requestId } = await setup('09:05', 'Đã duyệt', 'TNM003');
    expect(messageOf(await press(t, requestId, 'In'))).toContain('OT request was not found');
    expect(await recordOf(t, 'TNM001', SAT)).toBeNull();
    expect(await recordOf(t, 'TNM003', SAT)).toBeNull();
  });
});
