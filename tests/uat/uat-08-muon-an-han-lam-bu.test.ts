/**
 * UAT #8. Spec gốc mục III: "Check-in muộn <30p (có lý do, ân hạn 1 lần/tuần, Admin duyệt) → Tính đủ 1.0 công (X) nếu
 * làm bù đủ 8 tiếng; cờ IsCompensated = Yes."
 * Design: mục 7 (ân hạn: muộn dưới 30 phút, lần đầu trong tuần Thứ 2–CN, có lý do, Admin duyệt; làm bù đo bằng phút làm
 * sau giờ kết thúc ca cuối, chỉ bù phần muộn được ân hạn; đơn chờ duyệt tạm tính như không ân hạn, duyệt lúc nào cũng tính
 * lại), mục 8 (thẻ hỏi lý do sau khi đã ghi In), mục 9 (LATE_GRACE do Admin duyệt; Admin = Admin Active có PersonnelID nhỏ
 * nhất).
 * Spec khác design: "làm bù đủ 8 tiếng" đổi thành "làm bù đủ số phút muộn sau ca cuối" (design 13 #15, roadmap: "làm bù đủ
 * 20 phút sau ca cuối"); ân hạn mang nghĩa "được làm bù" (design 13 #8); đơn đi muộn do Admin duyệt, không phải Head
 * (design 13 #9). Kết quả của UAT #8 không đổi: X và IsCompensated = Yes.
 */
import { describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { allText, findAction, inputIds } from '../../src/cards/testing.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { requestIdOf } from '../../src/shared/model/request.js';
import { coloredTexts, d, TeamsSim } from './support.js';

const MON = '2026-12-07';
const TUE = '2026-12-08';
const GRACE = requestIdOf('LATE_GRACE', d(MON), 'TNM001', 'Sáng');

/** TNM001 vào 08:20 (muộn 20 phút), gửi lý do, rồi Out sáng 12:00 và In chiều `inAfternoon`. */
async function lateWithReason(inAfternoon = '13:30') {
  const h = createHarness({ now: vn(MON, '07:55') });
  const sim = new TeamsSim(h);
  const lateCard = await sim.punch('TNM001', MON, 'CHECK_IN', 'Sáng', '08:20');
  sim.at(MON, '08:21');
  const afterReason = await sim.pressCard('TNM001', lateCard, 'lateReason', {}, { reason: 'Kẹt xe trên cầu Sài Gòn' });
  await sim.punch('TNM001', MON, 'CHECK_OUT', 'Sáng', '12:00');
  await sim.punch('TNM001', MON, 'CHECK_IN', 'Chiều', inAfternoon);
  return { h, sim, lateCard, afterReason };
}

async function adminApproves(sim: TeamsSim, time: string) {
  sim.at(MON, time);
  const card = await sim.approvalCardFor('TNM020', GRACE);
  return sim.pressCard('TNM020', card, 'decide', { decision: 'approve' });
}

describe('UAT #8: muộn dưới 30 phút, có lý do, Admin duyệt ân hạn, làm bù đủ', () => {
  it('In 08:20: thẻ ghi In trước rồi hỏi lý do; gửi lý do tạo đơn LATE_GRACE chờ Admin TNM020 và gửi thẻ duyệt cho Admin', async () => {
    const { h, sim, lateCard, afterReason } = await lateWithReason();
    expect(allText(lateCard)).toContain('Bạn vào muộn 20 phút');
    expect(inputIds(lateCard)).toEqual(['reason']);
    expect((await sim.record('TNM001', MON))?.inMorning).toEqual(vn(MON, '08:20'));
    expect(allText(afterReason)).toContain('Đã gửi lý do cho Admin duyệt ân hạn');

    expect(await h.repos.requests.get(GRACE)).toMatchObject({
      type: 'LATE_GRACE',
      shift: 'Sáng',
      status: 'Chờ duyệt',
      approver: 'TNM020',
      reason: 'Kẹt xe trên cầu Sài Gòn',
      preNotified: false,
    });
    const approvals = h.recorder.sent.filter((s) => s.intent.kind === 'APPROVAL');
    expect(approvals.map((s) => s.target)).toEqual([{ kind: 'person', personnelId: 'TNM020' }]);
  });

  it('Admin duyệt lúc 14:00, Out chiều 17:50 (làm bù 20 phút sau 17:30): X, muộn 20, thiếu hụt 0, IsCompensated = Yes', async () => {
    const { h, sim } = await lateWithReason();
    const decided = await adminApproves(sim, '14:00');
    expect(allText(decided)).toContain('Đã duyệt bởi Hoàng Admin 1 lúc 14:00');
    expect(findAction(decided, 'decide')).toBeUndefined();

    await sim.punch('TNM001', MON, 'CHECK_OUT', 'Chiều', '17:50');
    expect(await sim.record('TNM001', MON)).toMatchObject({
      shift1Status: 'Muộn',
      shift2Status: 'Đúng giờ',
      dailyCode: 'X',
      lateMinutes: 20,
      shortfallMinutes: 0,
      isCompensated: true,
    });
    expect(await h.repos.requests.get(GRACE)).toMatchObject({ status: 'Đã duyệt', decidedBy: 'TNM020' });
  });

  it('Admin duyệt sau khi đã check-out (20:00): trước duyệt thiếu hụt 20, sau duyệt tính lại thành 0 và IsCompensated = Yes', async () => {
    const { sim } = await lateWithReason();
    await sim.punch('TNM001', MON, 'CHECK_OUT', 'Chiều', '17:50');
    expect(await sim.record('TNM001', MON)).toMatchObject({ shortfallMinutes: 20, isCompensated: false, dailyCode: 'X' });

    await adminApproves(sim, '20:00');
    expect(await sim.record('TNM001', MON)).toMatchObject({ shortfallMinutes: 0, isCompensated: true, dailyCode: 'X' });
  });

  it('làm bù thiếu (Out 17:40, bù 10/20 phút): phần còn thiếu 10 phút vào lũy kế, IsCompensated = No, công vẫn X', async () => {
    const { sim } = await lateWithReason();
    await adminApproves(sim, '14:00');
    await sim.punch('TNM001', MON, 'CHECK_OUT', 'Chiều', '17:40');
    expect(await sim.record('TNM001', MON)).toMatchObject({ shortfallMinutes: 10, isCompensated: false, dailyCode: 'X' });
  });

  it('ví dụ design mục 7: sáng muộn 20 có ân hạn, chiều In 13:46 (muộn 16, không ân hạn vì tuần đã dùng), Out 17:50: lũy kế 16', async () => {
    const h = createHarness({ now: vn(MON, '07:55') });
    const sim = new TeamsSim(h);
    const lateCard = await sim.punch('TNM001', MON, 'CHECK_IN', 'Sáng', '08:20');
    sim.at(MON, '08:21');
    await sim.pressCard('TNM001', lateCard, 'lateReason', {}, { reason: 'Kẹt xe' });
    await sim.punch('TNM001', MON, 'CHECK_OUT', 'Sáng', '12:00');
    const pm = await sim.punch('TNM001', MON, 'CHECK_IN', 'Chiều', '13:46');
    expect(allText(pm)).toContain('Tuần này bạn đã dùng ân hạn nên không xin thêm được.');
    await adminApproves(sim, '14:00');
    await sim.punch('TNM001', MON, 'CHECK_OUT', 'Chiều', '17:50');
    expect(await sim.record('TNM001', MON)).toMatchObject({ lateMinutes: 36, shortfallMinutes: 16, dailyCode: 'X' });
  });

  it('ân hạn 1 lần/tuần: Thứ 3 vào 08:18 không còn ô lý do, thẻ nói đã dùng ân hạn, cả 18 phút vào lũy kế', async () => {
    const { sim } = await lateWithReason();
    await adminApproves(sim, '14:00');
    await sim.punch('TNM001', MON, 'CHECK_OUT', 'Chiều', '17:50');

    const tue = await sim.punch('TNM001', TUE, 'CHECK_IN', 'Sáng', '08:18');
    expect(allText(tue)).toContain('Bạn vào muộn 18 phút. Tuần này bạn đã dùng ân hạn nên không xin thêm được.');
    expect(inputIds(tue)).toEqual([]);
    expect(findAction(tue, 'lateReason')).toBeUndefined();
    expect(coloredTexts(tue, 'Good')).toEqual(['Đã check-in lúc 08:18']);
    await sim.punch('TNM001', TUE, 'CHECK_OUT', 'Sáng', '12:00');
    await sim.punch('TNM001', TUE, 'CHECK_IN', 'Chiều', '13:30');
    await sim.punch('TNM001', TUE, 'CHECK_OUT', 'Chiều', '17:50');
    expect(await sim.record('TNM001', TUE)).toMatchObject({ shortfallMinutes: 18, isCompensated: false, dailyCode: 'X' });
  });
});
