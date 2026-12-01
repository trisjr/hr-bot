/**
 * UAT #15. Spec gốc mục III: "18:00 & 18:15 Thứ 6 gửi 3 Báo cáo Tuần → Phát hành 3 bản báo cáo tuần (Head: 18:00 kỷ luật
 * Unit; Admin & CEO: 18:15 đối soát toàn diện & chỉ đạo)." Nội dung theo spec mục 2.3. Từ design Power Automate mục 5.4,
 * 7: chỉ Admin và owner nhận link báo cáo tuần; nội dung 3 vai dựng như trang báo cáo (`loadReport`).
 * Design: mục 8 (Thứ 6 thêm báo cáo tuần: Head 18:00, Admin và CEO 18:15), mục 11 (Attendance, On-time, Absence Rate
 * theo ca và lượt; Repeat Violator từ 2 lần vi phạm; xếp hạng Unit theo Attendance rồi On-time, Task Done chỉ hiển thị;
 * người không có Unit không vào xếp hạng; xu hướng tuân thủ so với tuần trước), mục 2 (tuần đầu hiện "chưa có dữ liệu so
 * sánh"), mục 10 (đếm task Done, In Progress). Plan P2 Q19, Q20 (gửi vào ngày làm việc cuối của tuần ISO).
 * Spec khác design: bỏ mục "trùng lặp dữ liệu" của báo cáo Admin tuần (design 13 #18); tỷ lệ theo ca (design 13 #4).
 * Báo cáo CEO tuần không có tên nhân viên (spec 2.3 phần 4). Dữ liệu: report-week.ts.
 *
 * Tính tay (8 người phải chấm công, 5 ngày, đủ 4 mốc mỗi ngày): 80 lượt In, 80 ca hoàn thành; 2 lượt muộn của Nguyễn Văn A
 * (20 + 25 = 45 phút, không ân hạn) nên On-time 78/80, Ocean 18/20; Nguyễn Văn A có 2 vi phạm là Repeat Violator.
 * Xếp hạng: Ocean và Pixel cùng Attendance 100%, Pixel On-time cao hơn nên hạng 1.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { HARNESS_OWNER_EMAIL, type Harness } from '../../src/jobs/testing/harness.js';
import { loadReport } from '../../src/site/reports.js';
import type { ReportAudience, ReportDocument } from '../../src/shared/ports/reports.js';
import { FRIDAY, reportWeek } from './report-week.js';
import { d, listOf, metricsOf, reportsSent, sectionOf, textOf } from './support.js';

let h: Harness;
const weekly = (role: 'Admin' | 'Head' | 'CEO') => reportsSent(h, 'Tuần', role);
/** Báo cáo tuần dựng như trang báo cáo trên site, ở 18:15 Thứ 6. */
const weeklyDoc = (audience: ReportAudience): Promise<ReportDocument> => {
  h.clock.set(vn(FRIDAY, '18:15'));
  return loadReport(h.siteDeps, { period: 'Tuần', audience, date: d(FRIDAY) });
};

// Mô phỏng cả tuần mất ~5 giây khi chạy riêng; cả bộ test chạy song song (kèm các file dựng PGlite) thì quá 10 giây mặc định.
beforeAll(async () => {
  ({ h } = await reportWeek());
}, 30_000);

describe('UAT #15: Thứ 6 báo cáo tuần', () => {
  // Design Power Automate mục 5.4, 7: chỉ Admin và owner nhận link báo cáo tuần; Head, CEO tự mở trang.
  it('chỉ Thứ 6 có báo cáo tuần: link vai Admin lúc 18:15:00 tới mỗi Admin Active và owner, Head và CEO không nhận gì', () => {
    const all = h.recorder.sent.filter((s) => s.intent.kind === 'REPORT' && s.intent.period === 'Tuần');
    expect(all.every((s) => s.intent.workDate === FRIDAY)).toBe(true);
    expect(weekly('Head')).toEqual([]);
    expect(weekly('CEO')).toEqual([]);
    expect(weekly('Admin').map((r) => [r.to, r.at])).toEqual([
      ['TNM020', vn(FRIDAY, '18:15')],
      ['TNM021', vn(FRIDAY, '18:15')],
      [HARNESS_OWNER_EMAIL, vn(FRIDAY, '18:15')],
    ]);
  });

  it('Admin: đối soát toàn công ty, đi muộn và phút thiếu hụt lũy kế, người cần theo dõi tuần sau', async () => {
    const doc = await weeklyDoc({ role: 'Admin' });
    expect(metricsOf(doc, 'Tổng quan nhân sự')).toEqual({ Active: '8', 'Vào làm': '0', 'Nghỉ việc': '0', 'Chuyển Unit': '0' });
    expect(metricsOf(doc, 'Tình trạng chấm công')).toEqual({
      'Lượt check-in': '80',
      'Lượt check-out': '80',
      'Ngày đủ công': '40',
      'Ca thiếu dữ liệu': '0',
    });
    expect(metricsOf(doc, 'Tuân thủ giờ giấc')).toEqual({ 'Lượt đi muộn': '2', 'Lượt về sớm': '0', 'Phút thiếu hụt': '45' });
    expect(listOf(doc, 'Cần theo dõi tuần sau')).toEqual(['Nguyễn Văn A: 2 lần vi phạm trong tuần']);
  });

  it('Head Ocean: kỷ luật Unit, đi muộn từng thành viên, vi phạm lặp lại, sản lượng ClickUp', async () => {
    const doc = await weeklyDoc({ role: 'Head', unit: 'Ocean' });
    expect(metricsOf(doc, 'Quân số')).toEqual({ 'Thành viên': '2' });
    expect(metricsOf(doc, 'Chấm công')['Attendance Rate']).toMatch(/^100/);
    expect(metricsOf(doc, 'Chấm công')['On-time Rate']).toMatch(/^90/);
    const table = sectionOf(doc, 'Tuân thủ từng thành viên');
    expect(table.kind === 'table' && table.rows).toEqual([
      ['Nguyễn Văn A', '2', '0'],
      ['Phạm Head Ocean', '0', '0'],
    ]);
    expect(listOf(doc, 'Vi phạm lặp lại')).toEqual(['Nguyễn Văn A: 2 lần vi phạm trong tuần']);
    expect(metricsOf(doc, 'Sản lượng ClickUp')).toEqual({ 'Task hoàn thành': '3', 'Task đang In Progress': '1' });
    expect(textOf(doc)).not.toContain('Lê Văn C');
  });

  it('CEO: chỉ số tuần, tuần đầu hiện "chưa có dữ liệu so sánh", xếp hạng Unit, không có tên nhân viên', async () => {
    const doc = await weeklyDoc({ role: 'CEO' });
    const kpi = metricsOf(doc, 'Chỉ số tuần');
    expect(kpi['Attendance Rate']).toContain('(80/80)');
    expect(kpi['On-time Rate']).toContain('(78/80)');
    expect(kpi['Absence Rate']).toContain('(0/80)');
    expect(kpi.Exceptions).toBe('2');
    expect(kpi['Xu hướng tuân thủ']).toBe('chưa có dữ liệu so sánh');
    const ranking = sectionOf(doc, 'Xếp hạng Unit');
    expect(ranking.kind === 'table' && ranking.rows.map((r) => [r[0], r[1], r[4]])).toEqual([
      ['1', 'Pixel', '0'],
      ['2', 'Ocean', '3'],
    ]);
    expect(listOf(doc, 'Vấn đề tồn đọng')).toEqual(['1 người là Repeat Violator trong tuần']);
    expect(textOf(doc)).not.toContain('Nguyễn Văn A');
  });
});
