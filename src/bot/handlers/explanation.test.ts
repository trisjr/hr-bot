import { describe, expect, test } from 'vitest';
import type { ActionData } from '../../cards/action-data.js';
import { allText } from '../../cards/testing.js';
import { requestIdOf } from '../../shared/model/request.js';
import { parseLocalDate } from '../../shared/time.js';
import { cardOf, D, makeTestDeps, messageOf, seedRecord, vn, type TestDeps } from '../testing/fixtures.js';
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

const submit = async (t: TestDeps, a: Explain) => cardOf(await handleSubmitExplanation(t.deps, t.employee('TNM001'), a));

describe('handleSubmitExplanation', () => {
  test('gửi giải trình trước hạn: tạo MISSING_PUNCH Chờ duyệt, approver TNM010, gửi thẻ duyệt cho TNM010', async () => {
    const t = await setup();
    const c = await submit(t, explain());
    const req = await t.repos.requests.get(MP_ID);
    expect(req).toMatchObject({
      type: 'MISSING_PUNCH',
      shift: 'Chiều',
      status: 'Chờ duyệt',
      approver: 'TNM010',
      reason: 'Quên bấm',
      note: 'về vội',
      submitDeadline: vn('2026-12-08', '10:00'),
    });
    expect(t.cards.sent.map((s) => [s.target, s.intent])).toEqual([
      [{ kind: 'person', personnelId: 'TNM010' }, { kind: 'APPROVAL', workDate: D, requestId: MP_ID }],
    ]);
    expect(allText(c)).toContain('Chờ duyệt');
    expect(allText(c)).toContain('Thiếu Check-out chiều');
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
    expect(allText(c)).toContain('quá hạn');
    expect(await t.repos.requests.get(MP_ID)).toBeNull();
  });

  test('không chọn lý do: không tạo đơn', async () => {
    const t = await setup();
    const c = await submit(t, explain({ reasonChoice: '' }));
    expect(allText(c)).toContain('Chọn lý do');
    expect(await t.repos.requests.get(MP_ID)).toBeNull();
  });

  test('mốc đã được chấm hộ trước khi gửi: thẻ resolved', async () => {
    const t = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: vn('2026-12-07', '13:30'), outAfternoon: vn('2026-12-07', '17:30') });
    const c = await submit(t, explain());
    expect(allText(c)).toContain('không cần giải trình');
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
    expect(req).toMatchObject({ type: 'NO_LOGWORK', shift: null, approver: 'TNM010' });
  });

  test('MISSING_PUNCH không có ca: từ chối, không tạo đơn (domain bỏ qua đơn thiếu ca)', async () => {
    const t = await setup();
    const result = await handleSubmitExplanation(t.deps, t.employee('TNM001'), explain({ shift: null }));
    expect(messageOf(result)).toContain('phải có ca');
    expect(await t.repos.requests.listInRange(D, D)).toEqual([]);
  });

  test('ca Out sớm hơn In: nộp được giải trình và không báo đã xử lý', async () => {
    const t = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: vn('2026-12-07', '14:30'), outAfternoon: vn('2026-12-07', '14:00') });
    const c = await submit(t, explain());
    const req = await t.repos.requests.get(MP_ID);
    expect(req).toMatchObject({ type: 'MISSING_PUNCH', shift: 'Chiều', status: 'Chờ duyệt' });
    expect(allText(c)).toContain('Giờ check-out sớm hơn giờ check-in ca chiều');
    expect(allText(c)).toContain('Chờ duyệt');
  });
});
