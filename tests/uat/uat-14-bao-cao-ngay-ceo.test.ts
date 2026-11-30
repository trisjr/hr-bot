/**
 * UAT #14. Spec gốc mục III: "18:15 gửi Executive Report cho CEO → Thẻ gửi Kênh CEO/BOM (đủ 7 chỉ số KPI vĩ mô:
 * Attendance, On-time, Absence, Exceptions, Pending)." 7 chỉ số theo spec mục 2.2 phần 3: Personnel, Attendance Rate,
 * On-time Rate, Absence, Exceptions, Pending Approval (chờ Head), Pending HR.
 * Design: mục 11 (Attendance Rate = ca hoàn thành / ca phải làm, bỏ P, Ô, L và ca đang mở khỏi mẫu số, Chờ giải trình
 * trong mẫu số; On-time Rate theo lượt In; vi phạm từ describeDay; chỉ người AttendanceRequired = Có; "Chờ Head" nhóm theo
 * Unit; "Chờ Admin" gồm đơn không có người duyệt; nơi nhận CEO: chat 1-1, thêm kênh BOM nếu cấu hình), mục 8 (18:15).
 * Spec khác design: Attendance Rate tính theo ca, không theo người (design 13 #4); "Pending HR" là "Chờ Admin" (design
 * 13 #11). Báo cáo CEO không có tên nhân viên (spec 2.3 phần 4). Dữ liệu: report-day.ts.
 *
 * Tính tay cho 08/12 lúc 18:15 (9 người phải chấm công):
 * - Attendance: ca hoàn thành TNM001 2 (sáng Muộn, ân hạn đang chờ vẫn là ca đã làm), TNM002 2, TNM010 1, TNM011 1,
 *   TNM020 2, TNM021 2 = 10. Mẫu số: bỏ 2 ca P của TNM003 và ca chiều đang mở của TNM011; 10 + ca chiều Chờ giải trình của
 *   TNM010 + 2 ca của TNM012 + 2 ca của TNM040 = 15.
 * - On-time: 11 lượt In, chỉ In sáng 08:20 của TNM001 muộn.
 * - Absence: 2 ca nghỉ P của 1 người (Chờ giải trình chưa phải Ro).
 * - Exceptions: 5 ca thiếu dữ liệu (TNM010 chiều, TNM012 2 ca, TNM040 2 ca); muộn có ân hạn đang chờ chưa là vi phạm.
 * - Chờ Head: OT của TNM001 (Ocean). Chờ Admin: LATE_GRACE của TNM001, giải trình của TNM003.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import type { Harness } from '../../src/jobs/testing/harness.js';
import { DAY2, reportDay } from './report-day.js';
import { metricsOf, reportsSent, textOf } from './support.js';

let h: Harness;
const ceo = () => reportsSent(h, 'Ngày', 'CEO').filter((r) => r.workDate === DAY2);

beforeAll(async () => {
  ({ h } = await reportDay());
});

describe('UAT #14: 18:15 báo cáo ngày cho CEO', () => {
  it('gửi lúc 18:15:00 tới chat 1-1 của CEO và kênh BOM trong cấu hình, không gửi lúc 18:00', () => {
    expect(ceo().map((r) => [r.to, r.at]).sort()).toEqual([
      ['TNM030', vn(DAY2, '18:15')],
      ['conv-ceo', vn(DAY2, '18:15')],
    ]);
  });

  it('đủ 7 chỉ số, số liệu tính tay theo design mục 11', () => {
    const doc = ceo()[0]!.document;
    expect(metricsOf(doc, 'Chỉ số vận hành')).toEqual({
      'Tổng nhân sự Active': '9',
      'Attendance Rate': expect.stringContaining('(10/15 ca, 1 ca đang mở)') as string,
      'On-time Rate': expect.stringContaining('(10/11)') as string,
      Absence: '2 ca (1 người)',
      Exceptions: '5',
    });
    expect(metricsOf(doc, 'Độ trễ phê duyệt')).toEqual({ 'Chờ Head duyệt': '1 (Ocean: 1)', 'Chờ Admin': '2' });
  });

  it('báo cáo CEO không có tên nhân viên', () => {
    const text = textOf(ceo()[0]!.document);
    for (const name of ['Nguyễn Văn A', 'Trần Thị B', 'Lê Văn C', 'Phạm Head Ocean', 'Võ Head Pixel 1', 'Đỗ Head Pixel 2', 'Đặng Văn E']) {
      expect(text).not.toContain(name);
    }
  });

  it.skip('cần E1a: báo cáo 18:15 đến đúng chat CEO và kênh BOM trên Teams thật', () => {});
});
