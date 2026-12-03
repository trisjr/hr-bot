/**
 * UAT #13. Spec gốc mục III: "18:00 gửi Unit Report cho Head → Thẻ gửi riêng từng Head (kèm danh sách yêu cầu giải trình
 * Pending Approval để duyệt 1 chạm)." Spec mục 2.2 phần 2: Nhân sự, Chấm công, Vắng mặt, Đi muộn, Giải trình chờ Head,
 * Ngoại lệ; nút [Phê duyệt (1 chạm)] / [Từ chối].
 * Design: mục 11 (báo cáo Head chỉ có đơn có Approver là chính Head đó, theo Unit; chỉ dữ liệu Unit của Head), mục 9
 * (LATE_GRACE do Admin duyệt; Unit không có đúng 1 Head thì đơn về Admin; người không có quyền bấm Duyệt chỉ nhận
 * thông báo riêng). Plan P2 Q19 (Unit có 2 Head thì cả hai thấy báo cáo Unit).
 * Design Power Automate mục 5.4, 7 (đổi so với design gốc): Head không nhận thông báo báo cáo, họ mở trang báo cáo vai
 * Head trên site; jobs chỉ gửi link báo cáo cho Admin và owner. Nên ở đây nội dung báo cáo Head dựng như trang báo cáo
 * (`loadReport`), còn "không gửi link" là khẳng định riêng.
 * Spec khác design: đơn đi muộn do Admin duyệt nên không có trong báo cáo Head (design 13 #9). Dữ liệu: report-day.ts.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import type { Harness } from '../../src/jobs/testing/harness.js';
import { loadReport } from '../../src/site/reports.js';
import type { ReportDocument } from '../../src/shared/ports/reports.js';
import { DAY2, reportDay, TNM001_EXPLANATION, UNREACHED_NAME } from './report-day.js';
import { d, listOf, messageIn, metricsOf, sectionOf, type SiteSim, textOf } from './support.js';

let h: Harness;
let sim: SiteSim;
let ocean: ReportDocument;
let pixel: ReportDocument;

beforeAll(async () => {
  ({ h, sim } = await reportDay());
  h.clock.set(vn(DAY2, '18:00'));
  ocean = await loadReport(h.siteDeps, { period: 'Ngày', audience: { role: 'Head', unit: 'Ocean' }, date: d(DAY2) });
  pixel = await loadReport(h.siteDeps, { period: 'Ngày', audience: { role: 'Head', unit: 'Pixel' }, date: d(DAY2) });
});

describe('UAT #13: báo cáo ngày vai Head', () => {
  it('Head không nhận thông báo báo cáo: jobs chỉ gửi link cho Admin và owner', () => {
    const toHeads = h.recorder.sent.filter(
      (s) => s.intent.kind === 'REPORT' && s.target.kind === 'person' && ['TNM010', 'TNM011', 'TNM012'].includes(s.target.personnelId),
    );
    expect(toHeads).toEqual([]);
  });

  it('báo cáo Ocean: chỉ người Ocean; quân số 3, có mặt 2; đi muộn, vắng mặt đúng người', () => {
    const doc = ocean;
    expect(metricsOf(doc, 'Headcount')).toEqual({ Members: '3', Present: '2' });
    expect(listOf(doc, 'Late').map((t) => t.split(':')[0])).toEqual(['Nguyễn Văn A']);
    expect(listOf(doc, 'Absent')).toEqual([`${UNREACHED_NAME}: no punch data yet`]);
    const text = textOf(doc);
    for (const outsider of ['Lê Văn C', 'Võ Head Pixel 1', 'Đỗ Head Pixel 2', 'Trần Thị B']) expect(text).not.toContain(outsider);
  });

  it('đơn chờ Head Ocean: chỉ giải trình thiếu mốc của Nguyễn Văn A, không có đơn LATE_GRACE (chờ Admin) dù cùng người, có nút duyệt', () => {
    const s = sectionOf(ocean, 'Pending Your Approval');
    if (s.kind !== 'list') throw new Error('cần danh sách');
    expect(s.items).toEqual([
      { text: 'Nguyễn Văn A: Missing punch explanation on 07/12/2026 (Quên bấm)', approvalRequestId: TNM001_EXPLANATION },
    ]);
    expect(textOf(ocean)).not.toContain('Late grace');
    // Pixel có 2 Head nên đơn của Pixel về Admin: báo cáo Pixel (cả hai Head cùng thấy) không có đơn chờ.
    expect(listOf(pixel, 'Pending Your Approval')).toEqual([]);
  });

  it('bấm Duyệt 1 chạm trên trang báo cáo: Head khác Unit bị từ chối riêng; Head Ocean duyệt thì đơn thành Đã duyệt', async () => {
    sim.at(DAY2, '18:30');
    // Nút Duyệt và Từ chối của trang báo cáo gắn với `approvalRequestId` của dòng (đã kiểm ở test trên).
    expect(messageIn(await sim.pressDecision('TNM011', TNM001_EXPLANATION, 'approve', { from: 'report' }))).toBe(
      'You do not have permission to decide on this request.',
    );
    expect((await h.repos.requests.get(TNM001_EXPLANATION))?.status).toBe('Chờ duyệt');

    const reply = messageIn(await sim.pressDecision('TNM010', TNM001_EXPLANATION, 'approve', { from: 'report' }));
    expect(reply).toContain('Approved');
    expect(await h.repos.requests.get(TNM001_EXPLANATION)).toMatchObject({ status: 'Đã duyệt', decidedBy: 'TNM010', decidedAt: vn(DAY2, '18:30') });
  });
});
