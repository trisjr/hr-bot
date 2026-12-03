/**
 * UAT #12. Spec gốc mục III: "18:00 gửi Daily Report cho Admin → Thẻ kiểm soát gửi đúng Kênh Admin (đủ 10 nhóm chỉ số
 * chấm công, ngoại lệ & ca cần xử lý)." 10 nhóm theo spec mục 2.2 phần 1: Tổng nhân sự, Check-in, Check-out, Đúng giờ,
 * Đi muộn, Nghỉ phép, Thiếu dữ liệu, Giải trình, Ngoại lệ, Xử lý.
 * Design: mục 8 (chuỗi 18:00: quét, gửi thông báo giải trình, rồi báo cáo ngày Admin), mục 11 (mọi số đếm chỉ tính người
 * AttendanceRequired = Có; đã check-in, chưa check-out, đã check-out theo người; On-time Rate theo lượt In mọi nguồn; ca
 * đóng mà thiếu mốc ở mục thiếu dữ liệu; Ngoại lệ đếm theo RecordID trong ngày VN của At; Lỗi dữ liệu; Thông báo gửi lỗi
 * (design Power Automate mục 7); danh sách đơn chờ có nút duyệt 1 chạm, gồm đơn chờ Admin và đơn chờ Head), mục 5 (nơi nhận
 * Admin là các Admin Active và owner).
 * Spec khác design: On-time tính theo lượt check-in, không theo người (design 13 #4); thêm "Thông báo gửi lỗi", "Lỗi dữ liệu",
 * "Đơn chờ duyệt" (design mục 11). "Giải trình" đếm cả đơn xin ân hạn LATE_GRACE như ví dụ của spec 2.2 phần 2 ("giải
 * trình vào muộn"), theo plan P1 của reports-export.
 * Dữ liệu: tests/uat/report-day.ts.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { HARNESS_OWNER_EMAIL } from '../../src/jobs/testing/harness.js';
import { loadReport } from '../../src/site/reports.js';
import type { ReportDocument } from '../../src/shared/ports/reports.js';
import { DAY2, GRACE_REQUEST, reportDay, TNM001_EXPLANATION, TNM003_EXPLANATION, UNREACHED_NAME } from './report-day.js';
import { d, listOf, metricsOf, reportsSent, sectionOf } from './support.js';

let sent: ReturnType<typeof reportsSent>;
let doc: ReportDocument;

beforeAll(async () => {
  const { h } = await reportDay();
  sent = reportsSent(h, 'Ngày', 'Admin').filter((r) => r.workDate === DAY2);
  // Jobs chỉ gửi link; nội dung dựng như trang báo cáo trên site, ở đúng giờ gửi.
  h.clock.set(vn(DAY2, '18:00'));
  doc = await loadReport(h.siteDeps, { period: 'Ngày', audience: { role: 'Admin' }, date: d(DAY2) });
});

describe('UAT #12: 18:00 báo cáo ngày cho Admin', () => {
  it('gửi đúng 1 lần cho mỗi Admin Active và owner, đúng 18:00:00', () => {
    expect(sent.map((r) => [r.to, r.at])).toEqual([
      ['TNM020', vn(DAY2, '18:00')],
      ['TNM021', vn(DAY2, '18:00')],
      [HARNESS_OWNER_EMAIL, vn(DAY2, '18:00')],
    ]);
  });

  it('1. Tổng nhân sự Active: 9 người phải chấm công (không tính CEO)', () => {
    expect(metricsOf(doc, 'Total Active Personnel')).toMatchObject({ Active: '9', 'Open shifts': '1' });
  });

  it('2. Check-in: 6 trên 8 người phải làm (người nghỉ cả ngày không tính), chưa check-in: Đỗ Head Pixel 2, Đặng Văn E', () => {
    expect(listOf(doc, 'Check-in')).toEqual(['Checked in: 6/8', 'Not checked in: Đỗ Head Pixel 2', `Not checked in: ${UNREACHED_NAME}`]);
  });

  // Đã check-out theo người (design mục 11): TNM001, TNM002, TNM020, TNM021 và TNM010 (ca có In đều có Out, không còn ca mở;
  // ca chiều thiếu In của TNM010 nằm ở Thiếu dữ liệu).
  it('3. Check-out: 5 người đã tan ca, 1 người còn ca chiều đang mở (Võ Head Pixel 1)', () => {
    expect(listOf(doc, 'Check-out')).toEqual(['Checked out: 5/6', 'Not checked out: Võ Head Pixel 1']);
  });

  it('4. Đúng giờ: 10 trên 11 lượt check-in (gồm In sáng chấm hộ 08:00)', () => {
    expect(Object.values(metricsOf(doc, 'On-time'))[0]).toMatch(/^10\/11 /);
  });

  it('5. Đi muộn: Nguyễn Văn A muộn 20 phút ca sáng', () => {
    const late = listOf(doc, 'Late');
    expect(late).toHaveLength(1);
    expect(late[0]).toMatch(/^Nguyễn Văn A: 20 min late for morning shift/);
  });

  it('6. Nghỉ phép: Lê Văn C nghỉ P cả ngày', () => {
    expect(listOf(doc, 'Leave')).toEqual(['Lê Văn C: Annual leave (P) (full day)']);
  });

  it('7. Thiếu dữ liệu: Phạm Head Ocean thiếu In chiều; Đỗ Head Pixel 2 và Đặng Văn E không bấm gì', () => {
    const missing = listOf(doc, 'Missing Data');
    expect(missing.map((t) => t.split(':')[0])).toEqual(['Phạm Head Ocean', 'Đỗ Head Pixel 2', UNREACHED_NAME]);
    expect(missing[0]).toBe('Phạm Head Ocean: missing afternoon Check-in');
  });

  it('8. Giải trình nộp trong ngày: đã gửi 4, chờ duyệt 3, đã duyệt 1, từ chối 0', () => {
    expect(metricsOf(doc, 'Explanations')).toEqual({ Sent: '4', Pending: '3', Approved: '1', Rejected: '0' });
  });

  it('9. Ngoại lệ: 1 chấm công hộ, 1 điều chỉnh công do giải trình duyệt, 0 tự điền, 3 lỗi dữ liệu', () => {
    expect(Object.values(metricsOf(doc, 'Exceptions'))).toEqual(['1', '1', '0', '3']);
  });

  it('10. Cần xử lý ngay: 3 người thiếu dữ liệu kèm hạn 09/12 10:00, 3 đơn chờ Admin (mọi đơn về Admin), 3 lỗi dữ liệu', () => {
    const actions = listOf(doc, 'Immediate Actions');
    expect(actions).toHaveLength(9);
    expect(actions[0]).toBe('Phạm Head Ocean: missing afternoon Check-in, explanation due 09/12/2026 10:00');
    expect(actions).toContain('Nguyễn Văn A: Late grace request pending Admin approval');
    expect(actions).toContain('Lê Văn C: Missing punch explanation pending Admin approval');
    expect(actions).toContain('Nguyễn Văn A: Missing punch explanation pending Admin approval');
  });

  it('Lỗi dữ liệu: Out không có In, Unit 2 Head, Member không có Unit', () => {
    expect(listOf(doc, 'Data Errors').sort()).toEqual(
      [
        'Phạm Head Ocean: afternoon shift Out recorded without In',
        'Unit Pixel has 2 active Head(s) (requires exactly 1)',
        'Trần Thị B: Member or Head is missing a Unit',
      ].sort(),
    );
  });

  it('Thông báo gửi lỗi: thông báo Lỗi kèm lỗi, và thông báo Chờ gửi quá 15 phút', () => {
    expect(listOf(doc, 'Failed Notifications')).toEqual([
      'tnm040@tenomad.test: Check-in (Teams 502)',
      'tnm040@tenomad.test: Check-out (not sent after 15 minutes)',
    ]);
    expect(doc.sections.map((s) => s.heading)).not.toContain('Bot Not Installed');
  });

  it('Đơn chờ duyệt: mọi đơn còn mở đều chờ Admin, mỗi đơn có nút duyệt 1 chạm', () => {
    const s = sectionOf(doc, 'Pending Approvals');
    if (s.kind !== 'list') throw new Error('cần danh sách');
    expect(s.items.map((i) => i.approvalRequestId).sort()).toEqual([GRACE_REQUEST, TNM001_EXPLANATION, TNM003_EXPLANATION].sort());
  });
});
