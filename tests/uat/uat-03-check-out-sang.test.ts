/**
 * UAT #3. Spec gốc mục III: "Đúng 12:00 gửi thẻ Check-out sáng → Bấm xác nhận → Ghi nhận giờ Out sáng trên SharePoint
 * (0.5 công)."
 * Design: mục 8 (thẻ Check-out sáng 12:00, bấm được 12:00–13:30; quên bấm mà vẫn Check-in chiều thì tự điền Out sáng
 * 12:00, cờ AUTO_OUT_MORNING, log nguồn Tự điền, người thực hiện BOT; bấm ngoài khung thì thẻ hết hạn), mục 7 (ca có đủ In,
 * Out là ca hợp lệ, 0.5 công; ca còn lại đang mở thì DailyCode ghi 0.5X), mục 6 (log điều chỉnh). Plan P2 Q10 (thẻ
 * Check-out gửi cho mọi người nhận ca đó, kể cả người chưa check-in).
 * Spec khác design: không.
 */
import { describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { allText, allActions } from '../../src/cards/testing.js';
import { runClock, vnAt } from '../../src/jobs/testing/day.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { coloredTexts, d, TeamsSim } from './support.js';

const DAY = '2026-12-07';
const REQUIRED = ['TNM001', 'TNM002', 'TNM003', 'TNM010', 'TNM011', 'TNM012', 'TNM020', 'TNM021'];

async function morning() {
  const h = createHarness({ now: vn(DAY, '07:55'), goLiveDate: d(DAY) });
  const sim = new TeamsSim(h);
  await h.jobs.bootstrap();
  await runClock(h, vn(DAY, '08:10'), [{ at: vn(DAY, '08:02'), run: () => sim.pressSent('TNM001', 'CHECK_IN', 'Sáng') }]);
  return { h, sim };
}

describe('UAT #3: 12:00 thẻ Check-out sáng, bấm ghi Out sáng', () => {
  it('đúng 12:00:00 mọi người phải chấm công nhận thẻ Check-out sáng (kể cả người chưa check-in), trước đó thì chưa', async () => {
    const { h } = await morning();
    const outs = () => h.recorder.sent.filter((s) => s.intent.kind === 'CHECK_OUT' && s.intent.shift === 'Sáng');
    await runClock(h, vnAt(DAY, '11:59:30'));
    expect(outs()).toEqual([]);
    await runClock(h, vnAt(DAY, '12:00:30'));
    expect(outs().map((s) => (s.target.kind === 'person' ? s.target.personnelId : '')).sort()).toEqual(REQUIRED);
    expect(outs().every((s) => s.at.getTime() === vn(DAY, '12:00').getTime())).toBe(true);
  });

  it('bấm xác nhận lúc 12:03: ghi Out sáng 12:03, ca sáng Đúng giờ, ngày tạm 0.5X; thẻ hiện đã check-out', async () => {
    const { h, sim } = await morning();
    await runClock(h, vn(DAY, '12:05'), [{ at: vn(DAY, '12:03'), run: () => sim.pressSent('TNM001', 'CHECK_OUT', 'Sáng') }]);
    expect(await sim.record('TNM001', DAY)).toMatchObject({
      inMorning: vn(DAY, '08:02'),
      outMorning: vn(DAY, '12:03'),
      shift1Status: 'Đúng giờ',
      shift2Status: null,
      dailyCode: '0.5X',
    });
    const card = await sim.sentCard('TNM001', (i) => i.kind === 'CHECK_OUT' && i.shift === 'Sáng');
    expect(coloredTexts(card, 'Good')).toEqual(['Đã check-out lúc 12:03']);
    expect(allActions(card)).toEqual([]);
  });

  it('bấm lúc 13:30 (khung 12:00–13:30 đã đóng): thẻ Đã hết hạn, không ghi Out sáng', async () => {
    const { h, sim } = await morning();
    await runClock(h, vn(DAY, '13:29'));
    const card = await sim.sentCard('TNM001', (i) => i.kind === 'CHECK_OUT' && i.shift === 'Sáng');
    sim.at(DAY, '13:30');
    const after = await sim.pressCard('TNM001', card, 'punch', { choice: 'confirm' });
    expect(allText(after)).toContain('Đã hết hạn, vui lòng giải trình');
    expect((await sim.record('TNM001', DAY))?.outMorning).toBeNull();
  });

  it('quên Check-out sáng nhưng tự Check-in chiều 13:35: Out sáng tự điền 12:00, cờ AUTO_OUT_MORNING, 1 dòng log Tự điền do BOT', async () => {
    const { h, sim } = await morning();
    await runClock(h, vn(DAY, '13:40'), [{ at: vn(DAY, '13:35'), run: () => sim.pressSent('TNM001', 'CHECK_IN', 'Chiều') }]);
    expect(await sim.record('TNM001', DAY)).toMatchObject({
      outMorning: vn(DAY, '12:00'),
      inAfternoon: vn(DAY, '13:35'),
      shift1Status: 'Đúng giờ',
      flags: ['AUTO_OUT_MORNING'],
    });
    const logs = await h.repos.logs.listInRange(d(DAY), d(DAY));
    expect(logs).toMatchObject([
      { actor: 'BOT', subject: 'TNM001', source: 'Tự điền', field: 'OutMorning', oldValue: null, newValue: vn(DAY, '12:00').toISOString() },
    ]);
  });
});
