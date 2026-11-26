import { describe, expect, test } from 'vitest';
import type { ActionData } from '../../cards/action-data.js';
import { allActions, allText, findAction } from '../../cards/testing.js';
import type { LogworkStatusInput } from '../../shared/ports/attendance-rules.js';
import type { DailyLogwork } from '../../shared/ports/logwork.js';
import { parseLocalDate, parseLocalTime } from '../../shared/time.js';
import { cardOf, D, makeTestDeps, messageOf, recordOf, recordsOn, seedRecord, vn, type TestDeps } from '../testing/fixtures.js';
import { handlePunch } from './punch.js';

type Punch = Extract<ActionData, { verb: 'punch' }>;
const at = (t: string) => vn('2026-12-07', t);

const action = (card: Punch['card'], shift: Punch['shift'], choice: Punch['choice'] = 'confirm', workDate = D): Punch => ({
  verb: 'punch',
  personnelId: 'TNM001',
  workDate,
  card,
  shift,
  choice,
});

async function press(t: TestDeps, time: Date, a: Punch) {
  t.clock.set(time);
  return cardOf(await handlePunch(t.deps, t.employee('TNM001'), a));
}

const LOGWORK: DailyLogwork = {
  status: 'Có',
  lines: [{ time: parseLocalTime('09:00'), category: 'Dev', content: 'Làm API', status: 'Done' }],
  error: null,
};

describe('Check-in', () => {
  test('Check-in sáng đúng giờ: ghi In, thẻ đã check-in có nút Tan ca sớm', async () => {
    const t = makeTestDeps(at('08:05'));
    const c = await press(t, at('08:05'), action('CHECK_IN', 'Sáng'));
    const r = await recordOf(t, 'TNM001');
    expect(r?.inMorning).toEqual(at('08:05'));
    expect(r?.sourceAudit).toEqual(['Tự bấm Teams']);
    expect(findAction(c, 'punch', { choice: 'early', card: 'CHECK_IN', shift: 'Sáng' })).toBeDefined();
    expect(allText(c)).toContain('Đã check-in lúc 08:05');
  });

  test('Tan ca sớm sáng: ghi Out sáng bằng giờ bấm', async () => {
    const t = makeTestDeps(at('08:05'));
    await press(t, at('08:05'), action('CHECK_IN', 'Sáng'));
    const c = await press(t, at('10:30'), action('CHECK_IN', 'Sáng', 'early'));
    expect((await recordOf(t, 'TNM001'))?.outMorning).toEqual(at('10:30'));
    expect(allText(c)).toContain('Đã tan ca sớm lúc 10:30');
    expect(t.logwork.calls).toEqual([]);
  });

  test('Tan ca sớm khi chưa check-in: không ghi', async () => {
    const t = makeTestDeps(at('10:30'));
    const result = await handlePunch(t.deps, t.employee('TNM001'), action('CHECK_IN', 'Sáng', 'early'));
    expect(messageOf(result)).toContain('check-in trước');
    expect(await recordsOn(t)).toEqual([]);
  });

  test('Check-in sáng lúc 12:00: thẻ Đã hết hạn, không ghi', async () => {
    const t = makeTestDeps(at('12:00'));
    const c = await press(t, at('12:00'), action('CHECK_IN', 'Sáng'));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allActions(c)).toHaveLength(0);
    expect(await recordOf(t, 'TNM001')).toBeNull();
  });

  test('check-in 08:05 rồi 12:10 bấm Tan ca sớm: thẻ hết hạn vẫn hiện giờ In 08:05, không ghi Out', async () => {
    const t = makeTestDeps(at('08:05'));
    await press(t, at('08:05'), action('CHECK_IN', 'Sáng'));
    const c = await press(t, at('12:10'), action('CHECK_IN', 'Sáng', 'early'));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allText(c)).toContain('Đã check-in lúc 08:05');
    expect(allActions(c)).toHaveLength(0);
    expect((await recordOf(t, 'TNM001'))?.outMorning).toBeNull();
  });

  test('thẻ Check-in hết hạn giữ Out tan ca sớm, không hiện Out của thẻ Check-out', async () => {
    const t = makeTestDeps(at('12:30'));
    await seedRecord(t, 'TNM001', { inMorning: at('08:05'), outMorning: at('10:30') });
    const early = await press(t, at('12:30'), action('CHECK_IN', 'Sáng', 'early'));
    expect(allText(early)).toContain('Đã tan ca sớm lúc 10:30');

    await seedRecord(t, 'TNM001', { inMorning: at('08:05'), outMorning: at('12:05') });
    const normal = await press(t, at('12:30'), action('CHECK_IN', 'Sáng', 'early'));
    expect(allText(normal)).toContain('Đã check-in lúc 08:05');
    expect(allText(normal)).not.toContain('12:05');
  });

  test('bấm lại Check-in: không đổi mốc, không thêm log', async () => {
    const t = makeTestDeps(at('08:05'));
    await press(t, at('08:05'), action('CHECK_IN', 'Sáng'));
    const c = await press(t, at('08:20'), action('CHECK_IN', 'Sáng'));
    expect((await recordOf(t, 'TNM001'))?.inMorning).toEqual(at('08:05'));
    expect(allText(c)).toContain('08:05');
    expect(await t.repos.logs.listInRange(D, D)).toEqual([]);
  });

  test('muộn: ghi In trước rồi mới hỏi lý do', async () => {
    const t = makeTestDeps(at('08:25'));
    t.rules.lateMinutes = () => 25;
    const c = await press(t, at('08:25'), action('CHECK_IN', 'Sáng'));
    expect((await recordOf(t, 'TNM001'))?.inMorning).toEqual(at('08:25'));
    expect(findAction(c, 'lateReason')).toBeDefined();
  });

  test('Check-in chiều gọi shiftLateMinutes với ca Chiều', async () => {
    const t = makeTestDeps(at('13:40'));
    await press(t, at('13:40'), action('CHECK_IN', 'Chiều'));
    expect(t.rules.callsOf('shiftLateMinutes')).toEqual([
      { workDate: D, shift: 'Chiều', punchIn: at('13:40'), shifts: t.deps.config.shifts },
    ]);
  });

  test('AUTO_OUT_MORNING: có In sáng, thiếu Out sáng thì điền 12:00, cờ, Tự điền, 1 dòng log BOT', async () => {
    const t = makeTestDeps(at('08:05'));
    await press(t, at('08:05'), action('CHECK_IN', 'Sáng'));
    await press(t, at('13:35'), action('CHECK_IN', 'Chiều'));
    const r = await recordOf(t, 'TNM001');
    expect(r).toMatchObject({ outMorning: at('12:00'), inAfternoon: at('13:35'), flags: ['AUTO_OUT_MORNING'] });
    expect(r?.sourceAudit).toContain('Tự điền');
    const logs = await t.repos.logs.listInRange(D, D);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      actor: 'BOT',
      subject: 'TNM001',
      field: 'OutMorning',
      oldValue: null,
      newValue: at('12:00').toISOString(),
      source: 'Tự điền',
    });
  });

  test('không có In sáng thì không tự điền', async () => {
    const t = makeTestDeps(at('13:35'));
    await press(t, at('13:35'), action('CHECK_IN', 'Chiều'));
    expect((await recordOf(t, 'TNM001'))?.outMorning).toBeNull();
    expect(await t.repos.logs.listInRange(D, D)).toEqual([]);
  });

  test('Tan ca sớm chiều: ghi Out chiều, đọc logwork, đặt LogworkStatus', async () => {
    const t = makeTestDeps(at('13:35'));
    t.logwork.setDaily('cu1', D, LOGWORK);
    t.rules.logworkStatus = 'Có';
    await press(t, at('13:35'), action('CHECK_IN', 'Chiều'));
    await press(t, at('16:00'), action('CHECK_IN', 'Chiều', 'early'));
    const r = await recordOf(t, 'TNM001');
    expect(r?.outAfternoon).toEqual(at('16:00'));
    expect(r?.logworkStatus).toBe('Có');
    expect(t.logwork.calls).toEqual([{ method: 'getDailyLogwork', args: ['cu1', D] }]);
  });

  test('UAT #2: lượt bấm đầu tạo bản ghi, lượt sau cập nhật đúng bản ghi đó', async () => {
    const t = makeTestDeps(at('08:05'));
    await press(t, at('08:05'), action('CHECK_IN', 'Sáng'));
    const first = await recordsOn(t);
    expect(first.map((r) => r.recordId)).toEqual(['ATT-20261207-TNM001']);
    await press(t, at('12:01'), action('CHECK_OUT', 'Sáng'));
    const all = await recordsOn(t);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ recordId: 'ATT-20261207-TNM001', inMorning: at('08:05'), outMorning: at('12:01') });
    expect(t.rules.callsOf('computeDay')).toHaveLength(2);
  });

  test('2 lượt bấm Check-in song song: 1 mốc In, 0 dòng log, cả 2 trả thẻ đã check-in', async () => {
    const t = makeTestDeps(at('08:05'));
    const emp = t.employee('TNM001');
    const p1 = handlePunch(t.deps, emp, action('CHECK_IN', 'Sáng'));
    t.clock.set(new Date(at('08:05').getTime() + 30_000));
    const p2 = handlePunch(t.deps, emp, action('CHECK_IN', 'Sáng'));
    const [c1, c2] = (await Promise.all([p1, p2])).map(cardOf);
    expect((await recordOf(t, 'TNM001'))?.inMorning).toEqual(at('08:05'));
    expect(await t.repos.logs.listInRange(D, D)).toEqual([]);
    for (const c of [c1!, c2!]) expect(allText(c)).toContain('Đã check-in lúc 08:05');
  });
});

describe('Check-out', () => {
  test('Check-out sáng: ghi Out sáng', async () => {
    const t = makeTestDeps(at('12:01'));
    const c = await press(t, at('12:01'), action('CHECK_OUT', 'Sáng'));
    expect((await recordOf(t, 'TNM001'))?.outMorning).toEqual(at('12:01'));
    expect(allText(c)).toContain('Đã check-out lúc 12:01');
    expect(t.logwork.calls).toEqual([]);
  });

  test('Check-out sáng lúc 13:30: hết hạn', async () => {
    const t = makeTestDeps(at('13:30'));
    const c = await press(t, at('13:30'), action('CHECK_OUT', 'Sáng'));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(await recordOf(t, 'TNM001')).toBeNull();
  });

  test('bấm lại Check-out sáng lúc 13:40 khi đã có Out: hết hạn, vẫn hiện giờ Out', async () => {
    const t = makeTestDeps(at('13:40'));
    await seedRecord(t, 'TNM001', { inMorning: at('08:05'), outMorning: at('12:05') });
    const c = await press(t, at('13:40'), action('CHECK_OUT', 'Sáng'));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allText(c)).toContain('Đã check-out lúc 12:05');
    expect(allActions(c)).toHaveLength(0);
  });

  test('Check-out chiều 17:45: Out 17:45, LogworkStatus từ logworkStatusOf, ClickUpTasks', async () => {
    const t = makeTestDeps(at('17:45'));
    t.logwork.setDaily('cu1', D, LOGWORK);
    t.rules.logworkStatus = 'Có';
    const c = await press(t, at('17:45'), action('CHECK_OUT', 'Chiều'));
    const r = await recordOf(t, 'TNM001');
    expect(r?.outAfternoon).toEqual(at('17:45'));
    expect(r?.logworkStatus).toBe('Có');
    expect(r?.clickUpTasks).toBe('[09:00] Dev — Làm API (Status: Done)');
    const input = t.rules.callsOf('logworkStatusOf')[0] as LogworkStatusInput;
    expect(input.daily).toEqual(LOGWORK);
    expect(input.employee.personnelId).toBe('TNM001');
    expect(allText(c)).toContain('[09:00] Dev — Làm API');
  });

  test('LogworkStatus Không: ClickUpTasks giữ trống', async () => {
    const t = makeTestDeps(at('17:45'));
    t.rules.logworkStatus = 'Không';
    await press(t, at('17:45'), action('CHECK_OUT', 'Chiều'));
    expect(await recordOf(t, 'TNM001')).toMatchObject({ logworkStatus: 'Không', clickUpTasks: null });
  });

  test('sau 18:00 bấm Xác nhận: không ghi, trả thẻ 2 nút', async () => {
    const t = makeTestDeps(at('18:10'));
    const c = await press(t, at('18:10'), action('CHECK_OUT', 'Chiều'));
    expect(await recordOf(t, 'TNM001')).toBeNull();
    expect(findAction(c, 'punch', { choice: 'forgot' })).toBeDefined();
    expect(findAction(c, 'punch', { choice: 'actual' })).toBeDefined();
  });

  test('Quên bấm: Out 17:30', async () => {
    const t = makeTestDeps(at('19:00'));
    await press(t, at('19:00'), action('CHECK_OUT', 'Chiều', 'forgot'));
    expect((await recordOf(t, 'TNM001'))?.outAfternoon).toEqual(at('17:30'));
  });

  for (const choice of ['forgot', 'actual'] as const) {
    test(`ghi Out sau 18:00 (${choice}): vẫn đọc lại logwork và đặt LogworkStatus, thẻ không hiện danh sách logwork`, async () => {
      const t = makeTestDeps(at('19:00'));
      t.logwork.setDaily('cu1', D, LOGWORK);
      t.rules.logworkStatus = 'Có';
      const c = await press(t, at('19:00'), action('CHECK_OUT', 'Chiều', choice));
      expect(await recordOf(t, 'TNM001')).toMatchObject({ logworkStatus: 'Có', clickUpTasks: '[09:00] Dev — Làm API (Status: Done)' });
      expect(t.logwork.calls).toHaveLength(1);
      expect(allText(c)).toContain('Đã check-out lúc');
      expect(allText(c)).not.toContain('Làm API');
      expect(findAction(c, 'recheckLogwork')).toBeUndefined();
    });
  }

  test('thẻ 2 nút sau 18:00 không hiện logwork', async () => {
    const t = makeTestDeps(at('18:10'));
    t.logwork.setDaily('cu1', D, { status: 'Không', lines: [], error: null });
    const c = await press(t, at('18:10'), action('CHECK_OUT', 'Chiều'));
    expect(allText(c)).not.toContain('CẢNH BÁO');
    expect(findAction(c, 'recheckLogwork')).toBeUndefined();
  });

  test('Ghi giờ ra thực tế: Out bằng giờ bấm', async () => {
    const t = makeTestDeps(at('19:00'));
    await press(t, at('19:00'), action('CHECK_OUT', 'Chiều', 'actual'));
    expect((await recordOf(t, 'TNM001'))?.outAfternoon).toEqual(at('19:00'));
  });

  test('thẻ Check-out chiều hôm qua bấm lúc 00:10: hết hạn', async () => {
    const t = makeTestDeps(at('00:10'));
    const yesterday = parseLocalDate('2026-12-06');
    const c = await press(t, vn('2026-12-07', '00:10'), action('CHECK_OUT', 'Chiều', 'actual', yesterday));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(await recordOf(t, 'TNM001', yesterday)).toBeNull();
  });

  test('bấm lại Check-out khi đã có Out: không ghi, không đọc lại logwork', async () => {
    const t = makeTestDeps(at('17:45'));
    await seedRecord(t, 'TNM001', { outAfternoon: at('17:40') });
    const c = await press(t, at('17:50'), action('CHECK_OUT', 'Chiều'));
    expect((await recordOf(t, 'TNM001'))?.outAfternoon).toEqual(at('17:40'));
    expect(t.logwork.calls).toEqual([]);
    expect(allText(c)).toContain('17:40');
    expect(allText(c)).not.toContain('Logwork hôm nay');
    expect(allText(c)).not.toContain('CẢNH BÁO');
  });

  test('tự bấm không ghi log điều chỉnh', async () => {
    const t = makeTestDeps(at('08:05'));
    await press(t, at('08:05'), action('CHECK_IN', 'Sáng'));
    await press(t, at('12:05'), action('CHECK_OUT', 'Sáng'));
    await press(t, at('13:35'), action('CHECK_IN', 'Chiều'));
    await press(t, at('17:35'), action('CHECK_OUT', 'Chiều'));
    expect(await t.repos.logs.listInRange(D, D)).toEqual([]);
  });

  test('ClickUp lỗi khi Check-out: vẫn ghi Out, daily truyền cho domain là Lỗi đọc, không gửi ADMIN_ALERT', async () => {
    const t = makeTestDeps(at('17:45'));
    t.deps.logwork = {
      getDailyLogwork: () => Promise.reject(new Error('429')),
      getWeeklyTaskCounts: () => Promise.reject(new Error('không dùng')),
    };
    t.rules.logworkStatus = 'Lỗi đọc';
    const c = await press(t, at('17:45'), action('CHECK_OUT', 'Chiều'));
    expect((await recordOf(t, 'TNM001'))?.outAfternoon).toEqual(at('17:45'));
    const input = t.rules.callsOf('logworkStatusOf')[0] as LogworkStatusInput;
    expect(input.daily?.status).toBe('Lỗi đọc');
    expect(t.cards.sent).toEqual([]);
    expect(allText(c)).toContain('chưa đọc được logwork');
  });
});
