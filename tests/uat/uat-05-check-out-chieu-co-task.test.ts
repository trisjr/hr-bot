/**
 * UAT #5. Spec gốc mục III: "Đúng 17:30 gửi thẻ Check-out chiều (Có task) → Thẻ hiển thị task ClickUp hôm nay → Bấm xác
 * nhận hoàn thành 1.0 công."
 * Design: mục 8 (thẻ Check-out chiều 17:30, hiện logwork hôm nay trước 18:00), mục 10 (đọc logwork theo ngày, đặt
 * LogworkStatus lúc Check-out chiều, cột ClickUpTasks), mục 7 (đủ 2 ca hợp lệ là X).
 * Spec khác design: mã task dạng "#TNM-101" được thay bằng các dòng logwork (design 13 #7). Thẻ 17:30 do jobs gửi
 * (phần 2); ở đây dựng thẻ từ đúng `CardIntent` jobs sẽ gửi, kèm kết quả đọc ClickUp lúc 17:30.
 * Phần cần môi trường thật: logwork đọc từ task ClickUp thật (E3 token, E4 task mẫu).
 */
import { describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { allText, findAction } from '../../src/cards/testing.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import type { DailyLogwork } from '../../src/shared/ports/logwork.js';
import { parseLocalTime } from '../../src/shared/time.js';
import { coloredTexts, d, TeamsSim } from './support.js';

const DAY = '2026-12-07';
const LOGWORK: DailyLogwork = {
  status: 'Có',
  lines: [
    { time: parseLocalTime('09:00'), category: 'HR Bot', content: 'Viết test UAT', status: 'Done' },
    { time: parseLocalTime('14:00'), category: 'HR Bot', content: 'Soát design', status: 'In Progress' },
  ],
  error: null,
};

async function morningAndAfternoonIn() {
  const h = createHarness({ now: vn(DAY, '07:55') });
  const sim = new TeamsSim(h);
  h.logwork.setDaily('cu1', d(DAY), LOGWORK);
  await sim.punch('TNM001', DAY, 'CHECK_IN', 'Sáng', '08:00');
  await sim.punch('TNM001', DAY, 'CHECK_OUT', 'Sáng', '12:00');
  await sim.punch('TNM001', DAY, 'CHECK_IN', 'Chiều', '13:30');
  // Jobs đọc ClickUp lúc 17:30 rồi gửi thẻ kèm kết quả.
  sim.at(DAY, '17:30');
  const read = await h.logwork.getDailyLogwork('cu1', d(DAY));
  const sent = await sim.punchCard('TNM001', DAY, 'CHECK_OUT', 'Chiều', read);
  return { h, sim, sent };
}

describe('UAT #5: thẻ Check-out chiều 17:30 khi có task ClickUp', () => {
  it('thẻ 17:30 hiện các dòng logwork hôm nay và nút Xác nhận check-out, không có cảnh báo', async () => {
    const { sent } = await morningAndAfternoonIn();
    const text = allText(sent);
    expect(text).toContain('Logwork hôm nay:');
    expect(text).toContain('[09:00] HR Bot — Viết test UAT (Done)');
    expect(text).toContain('[14:00] HR Bot — Soát design (In Progress)');
    expect(text).not.toContain('CẢNH BÁO');
    expect(findAction(sent, 'punch', { choice: 'confirm', card: 'CHECK_OUT', shift: 'Chiều' })).toBeDefined();
    expect(findAction(sent, 'recheckLogwork')).toBeUndefined();
  });

  it('bấm xác nhận lúc 17:35: ghi Out chiều, ngày đủ 1.0 công (X), LogworkStatus Có, ClickUpTasks lưu các dòng logwork', async () => {
    const { h, sim, sent } = await morningAndAfternoonIn();
    sim.at(DAY, '17:35');
    const after = await sim.pressCard('TNM001', sent, 'punch', { choice: 'confirm' });

    expect(coloredTexts(after, 'Good')).toEqual(['Đã check-out lúc 17:35']);
    const r = await sim.record('TNM001', DAY);
    expect(r).toMatchObject({
      inMorning: vn(DAY, '08:00'),
      outMorning: vn(DAY, '12:00'),
      inAfternoon: vn(DAY, '13:30'),
      outAfternoon: vn(DAY, '17:35'),
      shift1Status: 'Đúng giờ',
      shift2Status: 'Đúng giờ',
      dailyCode: 'X',
      lateMinutes: 0,
      earlyMinutes: 0,
      shortfallMinutes: 0,
      logworkStatus: 'Có',
      clickUpTasks: '[09:00] HR Bot — Viết test UAT (Status: Done)\n[14:00] HR Bot — Soát design (Status: In Progress)',
    });
    // Design mục 10: lúc Check-out chiều bot đọc lại ClickUp để đặt LogworkStatus.
    const reads = h.logwork.calls.filter((c) => c.method === 'getDailyLogwork');
    expect(reads.length).toBe(2);
    expect(reads.every((c) => c.args[0] === 'cu1' && c.args[1] === DAY)).toBe(true);
  });

  it.skip('cần E3, E4: thẻ 17:30 hiện logwork đọc từ task ClickUp thật của người test (token hr-bot, task logwork tuần)', () => {});
});
