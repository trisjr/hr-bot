/**
 * UAT #2. Spec gốc mục III: "Bấm Check-in sáng lúc 08:05 → Thẻ chuyển xanh; tạo bản ghi mới trong SharePoint List
 * HR_Attendance_Records."
 * Design: mục 8 (thẻ Check-in sáng gửi 08:00, bấm được 08:00–12:00), mục 7 (In trong 08:00–08:15 là đúng giờ),
 * mục 5 (Action.Execute trả thẻ mới và update message gốc cho mọi client), mục 6 (RecordID, SourceAudit, log điều chỉnh).
 * Spec khác design: SourceAudit là multi-choice (design 13 #10). "Chuyển xanh" kiểm bằng dòng "Đã check-in lúc 08:05"
 * màu Good và thẻ không còn nút Check-in; giao diện trên client Teams thật cần E1a.
 */
import { describe, expect, it } from 'vitest';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { recordIdOf } from '../../src/shared/model/attendance.js';
import { checkInOf, d, SiteSim } from './support.js';
import { vn } from '../../src/bot/testing/fixtures.js';

const DAY = '2026-12-07'; // Thứ 2, sau GoLiveDate của harness

function setup() {
  const h = createHarness({ now: vn(DAY, '08:00') });
  return { h, sim: new SiteSim(h) };
}

describe('UAT #2: bấm Check-in sáng lúc 08:05', () => {
  it('màn 08:00 cho bấm Check-in; bấm lúc 08:05 tạo bản ghi mới với In sáng 08:05, đúng giờ, nguồn Tự bấm Teams', async () => {
    const { h, sim } = setup();
    const sent = await sim.punchView('TNM001', DAY, 'CHECK_IN', 'Sáng');
    expect(checkInOf(sent).state).toEqual({ kind: 'open' });
    expect(await h.repos.attendance.listInRange(d(DAY), d(DAY))).toEqual([]);

    sim.at(DAY, '08:05');
    await sim.pressPunch('TNM001', sent, 'confirm');

    const records = await h.repos.attendance.listInRange(d(DAY), d(DAY));
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      recordId: recordIdOf(d(DAY), 'TNM001'),
      personnelId: 'TNM001',
      unit: 'Ocean',
      inMorning: vn(DAY, '08:05'),
      outMorning: null,
      inAfternoon: null,
      outAfternoon: null,
      lateMinutes: 0,
      shortfallMinutes: 0,
      sourceAudit: ['Tự bấm Teams'],
    });
    // Ca sáng còn mở (chưa có Out, khung chưa đóng) nên chưa có trạng thái (design mục 6).
    expect(records[0]!.shift1Status).toBeNull();
    // Tự bấm không ghi log điều chỉnh (design mục 6: log chỉ cho thay đổi không do nhân viên tự bấm).
    expect(await h.repos.logs.listInRange(d(DAY), d(DAY))).toEqual([]);
  });

  it('màn trả về chuyển sang đã check-in lúc 08:05, không còn nút Check-in, không muộn, cho Tan ca sớm', async () => {
    const { sim } = setup();
    const sent = await sim.punchView('TNM001', DAY, 'CHECK_IN', 'Sáng');
    sim.at(DAY, '08:05');
    const after = checkInOf(await sim.pressPunch('TNM001', sent, 'confirm'));

    expect(after.state).toEqual({ kind: 'done', inAt: vn(DAY, '08:05'), late: { kind: 'none' }, outAt: null, canLeaveEarly: true });
  });

  it('bấm lại lúc 08:07 không tạo bản ghi thứ hai, giữ In sáng 08:05', async () => {
    const { h, sim } = setup();
    const sent = await sim.punchView('TNM001', DAY, 'CHECK_IN', 'Sáng');
    sim.at(DAY, '08:05');
    await sim.pressPunch('TNM001', sent, 'confirm');
    sim.at(DAY, '08:07');
    const again = checkInOf(await sim.pressPunch('TNM001', sent, 'confirm'));

    expect(again.state).toMatchObject({ kind: 'done', inAt: vn(DAY, '08:05') });
    const records = await h.repos.attendance.listInRange(d(DAY), d(DAY));
    expect(records.map((r) => r.inMorning)).toEqual([vn(DAY, '08:05')]);
  });

  it.skip('cần E1a: trang chuyển trạng thái đúng trên điện thoại và desktop (đăng nhập Entra thật) sau khi bấm, bản ghi hiện trên HR_Attendance_Records thật', () => {});
});
