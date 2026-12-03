import { describe, expect, test } from 'vitest';
import { requestIdOf } from '../../shared/model/request.js';
import { parseLocalDate } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import { D, makeTestDeps, messageOf, seedRecord, vn, type TestDeps } from '../testing/fixtures.js';
import { expectView } from '../testing/views.js';
import { handleSubmitExplanation } from './explanation.js';

type Explain = Extract<ActionData, { verb: 'explain' }>;
const MP_ID = requestIdOf('MISSING_PUNCH', D, 'TNM001', 'Chiều');

const explain = (patch: Partial<Explain> = {}): Explain => ({
  verb: 'explain',
  personnelId: 'TNM001',
  workDate: D,
  requestType: 'MISSING_PUNCH',
  shift: 'Chiều',
  reasonChoice: 'Quên bấm',
  note: 'về vội',
  ...patch,
});

async function setup(now = vn('2026-12-07', '18:30')) {
  const t = makeTestDeps(now);
  await seedRecord(t, 'TNM001', { inAfternoon: vn('2026-12-07', '13:30') });
  return t;
}

const submit = async (t: TestDeps, a: Explain) =>
  expectView(await handleSubmitExplanation(t.deps, t.employee('TNM001'), a), 'explanation').view;

describe('handleSubmitExplanation', () => {
  test('gửi giải trình trước hạn: tạo MISSING_PUNCH Chờ duyệt, approver TNM020, gửi thẻ duyệt cho Admin TNM020', async () => {
    const t = await setup();
    const c = await submit(t, explain());
    const req = await t.repos.requests.get(MP_ID);
    expect(req).toMatchObject({
      type: 'MISSING_PUNCH',
      shift: 'Chiều',
      status: 'Chờ duyệt',
      approver: 'TNM020',
      reason: 'Quên bấm',
      note: 'về vội',
      submitDeadline: vn('2026-12-08', '10:00'),
    });
    expect(t.cards.sent.map((s) => [s.target, s.intent])).toEqual([
      [{ kind: 'person', personnelId: 'TNM020' }, { kind: 'APPROVAL', workDate: D, requestId: MP_ID }],
    ]);
    expect(c.state).toEqual({ kind: 'submitted', status: 'Chờ duyệt' });
    expect(c.issue).toBe('Missing Afternoon Check-out');
  });

  test('hạn nộp lấy từ domain với ngày lễ của ngày đó trở đi', async () => {
    const t = await setup();
    t.repos.holidays.seed([{ date: parseLocalDate('2026-12-08'), name: 'x' }]);
    await submit(t, explain());
    expect(t.rules.callsOf('explanationDeadline')).toEqual([{ workDate: D, holidays: ['2026-12-08'] }]);
  });

  test('gửi sau hạn: thẻ quá hạn, không tạo đơn', async () => {
    const t = await setup(vn('2026-12-08', '10:00'));
    const c = await submit(t, explain());
    expect(c.state).toEqual({ kind: 'expired' });
    expect(await t.repos.requests.get(MP_ID)).toBeNull();
  });

  test('không chọn lý do: không tạo đơn', async () => {
    const t = await setup();
    const c = await submit(t, explain({ reasonChoice: '' }));
    expect(c.state).toEqual({ kind: 'open', hint: 'Select a reason before submitting.' });
    expect(await t.repos.requests.get(MP_ID)).toBeNull();
  });

  test('mốc đã được chấm hộ trước khi gửi: thẻ resolved', async () => {
    const t = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: vn('2026-12-07', '13:30'), outAfternoon: vn('2026-12-07', '17:30') });
    const c = await submit(t, explain());
    expect(c.state).toEqual({ kind: 'resolved' });
    expect(await t.repos.requests.get(MP_ID)).toBeNull();
  });

  test('gửi lại: dùng đơn cũ, không gửi thẻ duyệt lần 2', async () => {
    const t = await setup();
    await submit(t, explain());
    await submit(t, explain({ reasonChoice: 'Khác' }));
    expect((await t.repos.requests.get(MP_ID))?.reason).toBe('Quên bấm');
    expect(t.cards.sent).toHaveLength(1);
  });

  test('NO_LOGWORK không có ca: requestId không có hậu tố ca', async () => {
    const t = await setup();
    await submit(t, explain({ requestType: 'NO_LOGWORK', shift: null, reasonChoice: 'Quên cập nhật ClickUp' }));
    const req = await t.repos.requests.get('REQ-20261207-TNM001-NO_LOGWORK');
    expect(req).toMatchObject({ type: 'NO_LOGWORK', shift: null, approver: 'TNM020' });
  });

  test('MISSING_PUNCH không có ca: từ chối, không tạo đơn (domain bỏ qua đơn thiếu ca)', async () => {
    const t = await setup();
    const result = await handleSubmitExplanation(t.deps, t.employee('TNM001'), explain({ shift: null }));
    expect(messageOf(result)).toContain('must specify a shift');
    expect(await t.repos.requests.listInRange(D, D)).toEqual([]);
  });

  test('ca Out sớm hơn In: nộp được giải trình và không báo đã xử lý', async () => {
    const t = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: vn('2026-12-07', '14:30'), outAfternoon: vn('2026-12-07', '14:00') });
    const c = await submit(t, explain());
    const req = await t.repos.requests.get(MP_ID);
    expect(req).toMatchObject({ type: 'MISSING_PUNCH', shift: 'Chiều', status: 'Chờ duyệt' });
    expect(c.issue).toBe('Check-out time is earlier than check-in time for the afternoon shift');
    expect(c.state).toEqual({ kind: 'submitted', status: 'Chờ duyệt' });
  });
});
