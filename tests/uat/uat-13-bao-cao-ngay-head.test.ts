/**
 * UAT #13. Spec gốc mục III: "18:00 gửi Unit Report cho Head → Thẻ gửi riêng từng Head (kèm danh sách yêu cầu giải trình
 * Pending Approval để duyệt 1 chạm)." Spec mục 2.2 phần 2: Nhân sự, Chấm công, Vắng mặt, Đi muộn, Giải trình chờ Head,
 * Ngoại lệ; nút [Phê duyệt (1 chạm)] / [Từ chối].
 * Design: mục 11 (báo cáo Head chỉ có đơn có Approver là chính Head đó, theo Unit; chỉ dữ liệu Unit của Head; Head nhận
 * qua chat 1-1), mục 9 (LATE_GRACE do Admin duyệt; Unit không có đúng 1 Head thì đơn về Admin; người không có quyền bấm
 * Duyệt chỉ nhận thông báo riêng), mục 8 (chuỗi 18:00). Plan P2 Q19 (Unit có 2 Head thì cả hai nhận).
 * Spec khác design: đơn đi muộn do Admin duyệt nên không có trong báo cáo Head (design 13 #9). Dữ liệu: report-day.ts.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { findAction } from '../../src/cards/testing.js';
import type { Harness } from '../../src/jobs/testing/harness.js';
import { DAY2, NOT_INSTALLED_NAME, OT_REQUEST, reportDay } from './report-day.js';
import { listOf, messageIn, metricsOf, reportsSent, sectionOf, textOf, type TeamsSim } from './support.js';

let h: Harness;
let sim: TeamsSim;
const heads = () => reportsSent(h, 'Ngày', 'Head').filter((r) => r.workDate === DAY2);
const ocean = () => heads().find((r) => r.to === 'TNM010')!;

beforeAll(async () => {
  ({ h, sim } = await reportDay());
});

describe('UAT #13: 18:00 báo cáo ngày cho từng Head', () => {
  it('mỗi Head nhận riêng qua chat 1-1 lúc 18:00:00: Head Ocean báo cáo Ocean, 2 Head Pixel đều nhận báo cáo Pixel', () => {
    expect(heads().map((r) => [r.to, r.audience, r.at]).sort()).toEqual([
      ['TNM010', { role: 'Head', unit: 'Ocean' }, vn(DAY2, '18:00')],
      ['TNM011', { role: 'Head', unit: 'Pixel' }, vn(DAY2, '18:00')],
      ['TNM012', { role: 'Head', unit: 'Pixel' }, vn(DAY2, '18:00')],
    ]);
  });

  it('báo cáo Ocean: chỉ người Ocean; quân số 3, có mặt 2; đi muộn, vắng mặt đúng người', () => {
    const doc = ocean().document;
    expect(metricsOf(doc, 'Quân số')).toEqual({ 'Thành viên': '3', 'Có mặt': '2' });
    expect(listOf(doc, 'Đi muộn').map((t) => t.split(':')[0])).toEqual(['Nguyễn Văn A']);
    expect(listOf(doc, 'Vắng mặt')).toEqual([`${NOT_INSTALLED_NAME}: chưa có dữ liệu điểm danh`]);
    const text = textOf(doc);
    for (const outsider of ['Lê Văn C', 'Võ Head Pixel 1', 'Đỗ Head Pixel 2', 'Trần Thị B']) expect(text).not.toContain(outsider);
  });

  it('đơn chờ Head Ocean: chỉ đơn OT của Nguyễn Văn A, không có đơn LATE_GRACE (chờ Admin) dù cùng người, có nút duyệt', () => {
    const s = sectionOf(ocean().document, 'Đơn chờ bạn duyệt');
    if (s.kind !== 'list') throw new Error('cần danh sách');
    expect(s.items).toEqual([
      { text: 'Nguyễn Văn A: Đăng ký OT ngày 08/12/2026 (Hỗ trợ release)', approvalRequestId: OT_REQUEST },
    ]);
    expect(textOf(ocean().document)).not.toContain('Xin ân hạn');
    // Pixel có 2 Head nên đơn của Pixel về Admin: Head Pixel không có đơn chờ.
    for (const r of heads().filter((x) => x.to !== 'TNM010')) expect(listOf(r.document, 'Đơn chờ bạn duyệt')).toEqual([]);
  });

  it('bấm Duyệt 1 chạm trên thẻ báo cáo: Head khác Unit bị từ chối riêng; Head Ocean duyệt thì đơn thành Đã duyệt', async () => {
    const report = h.recorder.sent.find(
      (s) => s.intent.kind === 'REPORT' && s.target.kind === 'person' && s.target.personnelId === 'TNM010' && s.intent.workDate === DAY2,
    )!;
    sim.at(DAY2, '18:30');
    const card = await sim.cardFor('TNM010', report.intent);
    expect(findAction(card, 'decide', { requestId: OT_REQUEST, decision: 'approve', from: 'report' })).toBeDefined();
    expect(findAction(card, 'decide', { requestId: OT_REQUEST, decision: 'reject', from: 'report' })).toBeDefined();

    expect(messageIn(await sim.press('TNM011', card, 'decide', { requestId: OT_REQUEST, decision: 'approve' }))).toBe(
      'Bạn không có quyền quyết đơn này.',
    );
    expect((await h.repos.requests.get(OT_REQUEST))?.status).toBe('Chờ duyệt');

    const reply = messageIn(await sim.press('TNM010', card, 'decide', { requestId: OT_REQUEST, decision: 'approve' }));
    expect(reply).toContain('Đã duyệt');
    expect(await h.repos.requests.get(OT_REQUEST)).toMatchObject({ status: 'Đã duyệt', decidedBy: 'TNM010', decidedAt: vn(DAY2, '18:30') });
  });

  it.skip('cần E1a: báo cáo 18:00 đến đúng chat 1-1 của từng Head trên Teams thật, nút duyệt bấm được trên client', () => {});
});
