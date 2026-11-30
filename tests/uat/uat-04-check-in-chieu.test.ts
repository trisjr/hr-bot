/**
 * UAT #4. Spec gốc mục III: "Đúng 13:30 gửi thẻ Check-in chiều → Bấm ghi nhận bắt đầu ca chiều trên SharePoint."
 * Design: mục 8 (thẻ Check-in chiều 13:30, bấm được 13:30–17:30, mốc đúng giờ 13:45; muộn thì thẻ ghi In trước rồi hỏi lý
 * do), mục 7 (muộn tính từ đầu ca, làm tròn xuống theo phút). Plan P2 Q10.
 * Spec khác design: không.
 */
import { describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { allText, inputIds } from '../../src/cards/testing.js';
import { runClock, vnAt } from '../../src/jobs/testing/day.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { coloredTexts, d, TeamsSim } from './support.js';

const DAY = '2026-12-07';
const REQUIRED = ['TNM001', 'TNM002', 'TNM003', 'TNM010', 'TNM011', 'TNM012', 'TNM020', 'TNM021'];

async function untilNoon() {
  const h = createHarness({ now: vn(DAY, '07:55'), goLiveDate: d(DAY) });
  const sim = new TeamsSim(h);
  await h.jobs.bootstrap();
  await runClock(h, vn(DAY, '12:10'), [
    ...['TNM001', 'TNM002'].flatMap((p) => [
      { at: vn(DAY, '08:02'), run: () => sim.pressSent(p, 'CHECK_IN', 'Sáng') },
      { at: vn(DAY, '12:01'), run: () => sim.pressSent(p, 'CHECK_OUT', 'Sáng') },
    ]),
  ]);
  return { h, sim };
}

const pmCards = (h: ReturnType<typeof createHarness>) =>
  h.recorder.sent.filter((s) => s.intent.kind === 'CHECK_IN' && s.intent.shift === 'Chiều');

describe('UAT #4: 13:30 thẻ Check-in chiều, bấm ghi In chiều', () => {
  it('đúng 13:30:00 mọi người phải chấm công nhận thẻ Check-in chiều, trước đó thì chưa', async () => {
    const { h } = await untilNoon();
    await runClock(h, vnAt(DAY, '13:29:30'));
    expect(pmCards(h)).toEqual([]);
    await runClock(h, vnAt(DAY, '13:30:30'));
    expect(pmCards(h).map((s) => (s.target.kind === 'person' ? s.target.personnelId : '')).sort()).toEqual(REQUIRED);
    expect(pmCards(h).every((s) => s.at.getTime() === vn(DAY, '13:30').getTime())).toBe(true);
  });

  it('bấm lúc 13:40: ghi In chiều 13:40, đúng giờ, thẻ chuyển xanh; ngày vẫn 0.5X vì ca chiều còn mở', async () => {
    const { h, sim } = await untilNoon();
    let after: Awaited<ReturnType<TeamsSim['pressSent']>> | null = null;
    await runClock(h, vn(DAY, '13:45'), [
      { at: vn(DAY, '13:40'), run: async () => (after = await sim.pressSent('TNM001', 'CHECK_IN', 'Chiều')) },
    ]);
    expect(coloredTexts(after!, 'Good')).toEqual(['Đã check-in lúc 13:40']);
    expect(await sim.record('TNM001', DAY)).toMatchObject({
      inAfternoon: vn(DAY, '13:40'),
      lateMinutes: 0,
      shift1Status: 'Đúng giờ',
      shift2Status: null,
      dailyCode: '0.5X',
      sourceAudit: ['Tự bấm Teams'],
    });
  });

  it('bấm lúc 13:46: ghi In chiều 13:46, muộn 16 phút tính từ 13:30, thẻ hỏi lý do', async () => {
    const { h, sim } = await untilNoon();
    let after: Awaited<ReturnType<TeamsSim['pressSent']>> | null = null;
    await runClock(h, vn(DAY, '13:50'), [
      { at: vn(DAY, '13:46'), run: async () => (after = await sim.pressSent('TNM002', 'CHECK_IN', 'Chiều')) },
    ]);
    expect(allText(after!)).toContain('Bạn vào muộn 16 phút');
    expect(inputIds(after!)).toEqual(['reason']);
    expect(await sim.record('TNM002', DAY)).toMatchObject({ inAfternoon: vn(DAY, '13:46'), lateMinutes: 16 });
  });
});
