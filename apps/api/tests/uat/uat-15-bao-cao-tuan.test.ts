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
import { d, listOf, metricsOf, rankingOf, reportsSent, sectionOf, textOf } from './support.js';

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
    expect(metricsOf(doc, 'Personnel Overview')).toEqual({ Active: '8', Joined: '0', Left: '0', 'Transferred Unit': '0' });
    expect(metricsOf(doc, 'Attendance Summary')).toEqual({
      'Check-ins': '80',
      'Check-outs': '80',
      'Full days': '40',
      'Missing-data shifts': '0',
    });
    expect(metricsOf(doc, 'Punctuality Compliance')).toEqual({ 'Late arrivals': '2', 'Early departures': '0', 'Shortfall minutes': '45' });
    expect(rankingOf(doc, 'Follow-up Next Week').map((r) => [r.label, r.value, r.display])).toEqual([
      ['Nguyễn Văn A', 2, '2 violations'],
    ]);
  });

  it('Head Ocean: kỷ luật Unit, đi muộn từng thành viên, vi phạm lặp lại, số dòng logwork', async () => {
    const doc = await weeklyDoc({ role: 'Head', unit: 'Ocean' });
    expect(metricsOf(doc, 'Headcount')).toEqual({ Members: '2' });
    expect(metricsOf(doc, 'Attendance')['Attendance Rate']).toMatch(/^100/);
    expect(metricsOf(doc, 'Attendance')['On-time Rate']).toMatch(/^90/);
    expect(rankingOf(doc, 'Member Compliance').map((r) => [r.label, r.display])).toEqual([
      ['Nguyễn Văn A', '2 late, 0 early'],
      ['Phạm Head Ocean', '0 late, 0 early'],
    ]);
    expect(rankingOf(doc, 'Repeat Violations').map((r) => [r.label, r.display])).toEqual([
      ['Nguyễn Văn A', '2 violations'],
    ]);
    // 3 dòng Thứ 2 + 2 dòng Thứ 5 (trùng hạng mục và nội dung vẫn đếm 2) của Nguyễn Văn A.
    expect(metricsOf(doc, 'Logwork')).toEqual({ 'Logwork Lines': '5' });
    expect(textOf(doc)).not.toContain('Lê Văn C');
  });

  it('CEO: chỉ số tuần, tuần đầu hiện "no comparison data yet", xếp hạng Unit, không có tên nhân viên', async () => {
    const doc = await weeklyDoc({ role: 'CEO' });
    const kpi = metricsOf(doc, 'Weekly Metrics');
    expect(kpi['Attendance Rate']).toContain('(80/80)');
    expect(kpi['On-time Rate']).toContain('(78/80)');
    expect(kpi['Absence Rate']).toContain('(0/80)');
    expect(kpi.Exceptions).toBe('2');
    expect(kpi['Compliance Trend']).toBe('no comparison data yet');
    const ranking = sectionOf(doc, 'Unit Ranking');
    expect(ranking.kind === 'table' && ranking.rows.map((r) => [r[0], r[1], r[4]])).toEqual([
      ['1', 'Pixel', '0'],
      ['2', 'Ocean', '5'],
    ]);
    expect(listOf(doc, 'Outstanding Issues')).toEqual(['1 Repeat Violator(s) this week']);
    expect(textOf(doc)).not.toContain('Nguyễn Văn A');
  });

  it('báo cáo ngày và tuần của cả 3 vai đọc logwork của bot, không gọi ClickUp', async () => {
    const before = h.logwork.calls.length;
    const audiences: ReportAudience[] = [{ role: 'Admin' }, { role: 'Head', unit: 'Ocean' }, { role: 'CEO' }];
    for (const audience of audiences) {
      await weeklyDoc(audience);
      await loadReport(h.siteDeps, { period: 'Ngày', audience, date: d(FRIDAY) });
    }
    expect(h.logwork.calls.slice(before)).toEqual([]);
  });
});
