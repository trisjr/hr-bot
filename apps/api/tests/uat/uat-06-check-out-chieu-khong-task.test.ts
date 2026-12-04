/**
 * UAT #6. Spec gốc mục III: "Đúng 17:30 gửi thẻ Check-out chiều (0 task) → Thẻ hiển thị cảnh báo yêu cầu cập nhật tiến độ
 * trước khi xác nhận."
 * Design: mục 10 (không có dòng logwork thì trang hiện cảnh báo và nút [Kiểm tra lại], bấm thì đọc lại; không chặn
 * check-out; check-out mà vẫn không có thì LogworkStatus = Không; không đọc được khác với không có), mục 7 (logwork
 * không bao giờ đổi công), mục 8 (danh sách logwork chỉ hiện trước 18:00).
 * Spec khác design: ô "nhập mã task" thay bằng nút [Kiểm tra lại] (design 13 #7); "trước khi xác nhận" không có nghĩa là
 * chặn: nút xác nhận vẫn còn (design mục 10). Thông báo giải trình NO_LOGWORK lúc 18:00 do jobs gửi, thuộc phần 2.
 */
import { describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { parseLocalTime } from '../../src/shared/time.js';
import { checkOutOf, d, SiteSim } from './support.js';

const DAY = '2026-12-07';

async function afternoonCard() {
  const h = createHarness({ now: vn(DAY, '07:55') });
  const sim = new SiteSim(h);
  await sim.punch('TNM001', DAY, 'CHECK_IN', 'Sáng', '08:00');
  await sim.punch('TNM001', DAY, 'CHECK_OUT', 'Sáng', '12:00');
  await sim.punch('TNM001', DAY, 'CHECK_IN', 'Chiều', '13:30');
  sim.at(DAY, '17:30');
  const read = await h.logwork.getDailyLogwork({ personnelId: 'TNM001' }, d(DAY)); // FakeLogworkSource mặc định: 'Không'
  const sent = await sim.punchView('TNM001', DAY, 'CHECK_OUT', 'Chiều', read);
  return { h, sim, sent };
}

describe('UAT #6: màn Check-out chiều 17:30 khi không có task ClickUp', () => {
  it('màn mang trạng thái chưa có logwork (hiện cảnh báo và Kiểm tra lại); vẫn cho Xác nhận check-out (không chặn)', async () => {
    const { sent } = await afternoonCard();
    const view = checkOutOf(sent);
    expect(view.logwork).toEqual({ status: 'Không', lines: [], error: null });
    expect(view.state).toEqual({ kind: 'open' });
  });

  it('cập nhật ClickUp rồi bấm Kiểm tra lại lúc 17:40: màn hiện dòng logwork mới, hết cảnh báo, chưa ghi Out', async () => {
    const { h, sim, sent } = await afternoonCard();
    h.logwork.setDaily('TNM001', d(DAY), {
      status: 'Có',
      lines: [{ time: parseLocalTime('16:30'), category: 'HR Bot', content: 'Cập nhật tiến độ', status: 'Done' }],
      error: null,
    });
    sim.at(DAY, '17:40');
    const shown = checkOutOf(sent);
    const after = checkOutOf(await sim.pressView('TNM001', 'recheckLogwork', { personnelId: shown.personnelId, workDate: shown.workDate }));

    expect(after.logwork).toMatchObject({ status: 'Có', lines: [{ time: '16:30', category: 'HR Bot', content: 'Cập nhật tiến độ', status: 'Done' }] });
    expect(after.state).toEqual({ kind: 'open' });
    expect((await sim.record('TNM001', DAY))?.outAfternoon).toBeNull();
  });

  it('không cập nhật mà vẫn xác nhận lúc 17:45: ghi Out, LogworkStatus Không, công vẫn X', async () => {
    const { sim, sent } = await afternoonCard();
    sim.at(DAY, '17:45');
    await sim.pressPunch('TNM001', sent);
    expect(await sim.record('TNM001', DAY)).toMatchObject({
      outAfternoon: vn(DAY, '17:45'),
      logworkStatus: 'Không',
      dailyCode: 'X',
      shortfallMinutes: 0,
    });
  });

  it('ClickUp lỗi: màn mang trạng thái Lỗi đọc (bot chưa đọc được, không phải vi phạm), check-out ghi LogworkStatus Lỗi đọc, không phải Không', async () => {
    const { h, sim } = await afternoonCard();
    h.logwork.setDaily('TNM001', d(DAY), { status: 'Lỗi đọc', lines: [], error: 'ClickUp 500' });
    sim.at(DAY, '17:30');
    const read = await h.logwork.getDailyLogwork({ personnelId: 'TNM001' }, d(DAY));
    const sent = await sim.punchView('TNM001', DAY, 'CHECK_OUT', 'Chiều', read);
    expect(checkOutOf(sent).logwork?.status).toBe('Lỗi đọc');

    sim.at(DAY, '17:45');
    await sim.pressPunch('TNM001', sent);
    expect(await sim.record('TNM001', DAY)).toMatchObject({ logworkStatus: 'Lỗi đọc', dailyCode: 'X' });
  });
});
