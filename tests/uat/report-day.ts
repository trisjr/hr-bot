// Kịch bản 2 ngày dùng chung cho UAT #12, #13, #14: báo cáo ngày 08/12/2026 (Thứ 3) có đủ các tình huống của spec gốc
// mục 2.2. Ngày 07/12 chỉ để có thẻ giải trình mà nhân viên nộp trong ngày 08/12. Mọi lượt bấm đi qua thẻ jobs đã gửi
// và handler thật; nghỉ phép, nhân viên đọc qua cache thật.
//
// Ngày 08/12 (fixture + TNM040):
// - TNM001 (Ocean): In 08:20 có lý do (LATE_GRACE chờ Admin), đủ 3 mốc còn lại; 10:00 /dangkyot 18:30–20:00 (OT chờ Head Ocean).
// - TNM002 (không Unit): đủ 4 mốc đúng giờ.
// - TNM003 (Pixel): nghỉ P cả ngày; 09:00 nộp giải trình thiếu mốc ca sáng ngày 07/12 (Pixel có 2 Head nên chờ Admin).
// - TNM010 (Head Ocean): In 08:05, Out sáng 12:01, không In chiều, Out chiều 17:40; 09:05 nộp giải trình thiếu In chiều
//   ngày 07/12, Admin TNM020 duyệt lúc 09:30.
// - TNM011 (Head Pixel): In 08:03, Out 12:02, In 13:31, chưa Out chiều lúc 18:00.
// - TNM012 (Head Pixel): không bấm gì.
// - TNM020 (Admin): In sáng do Admin TNM021 chấm hộ 08:00 (lúc 09:00), các mốc còn lại tự bấm.
// - TNM021 (Admin): đủ 4 mốc.
// - TNM040 (Ocean, mới thêm vào HR_Employees): mọi thẻ gửi lỗi, không bấm gì; HR_Notifications có 1 thông báo Lỗi
//   và 1 thông báo Chờ gửi quá 15 phút.
import { FIXTURE_EMPLOYEES, vn } from '../../src/bot/testing/fixtures.js';
import { runClock, type ClockEvent } from '../../src/jobs/testing/day.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { requestIdOf } from '../../src/shared/model/request.js';
import { parseLocalTime } from '../../src/shared/time.js';
import { d, TeamsSim } from './support.js';

export const DAY1 = '2026-12-07';
export const DAY2 = '2026-12-08';
export const UNREACHED = 'TNM040';
export const UNREACHED_NAME = 'Đặng Văn E';
export const OT_REQUEST = requestIdOf('OT', d(DAY2), 'TNM001', null);
export const GRACE_REQUEST = requestIdOf('LATE_GRACE', d(DAY2), 'TNM001', 'Sáng');
export const TNM003_EXPLANATION = requestIdOf('MISSING_PUNCH', d(DAY1), 'TNM003', 'Sáng');
export const TNM010_EXPLANATION = requestIdOf('MISSING_PUNCH', d(DAY1), 'TNM010', 'Chiều');

export async function reportDay() {
  const h = createHarness({ now: vn(DAY1, '07:55'), goLiveDate: d(DAY1) });
  const sim = new TeamsSim(h);
  h.repos.employees.seed([
    {
      ...FIXTURE_EMPLOYEES[0]!,
      personnelId: UNREACHED,
      fullName: UNREACHED_NAME,
      email: 'tnm040@tenomad.test',
      clickUpUserId: null,
      logworkRequired: false,
    },
  ]);
  h.faults.failFor({ kind: 'person', personnelId: UNREACHED }, `Không gửi được thông báo cho ${UNREACHED}`);
  // Thông báo của TNM040 trong `HR_Notifications` (harness gửi qua `LoggingCardSender`, không qua `NotificationSender`):
  // một cái flow ghi Lỗi, một cái còn Chờ gửi từ đầu tuần.
  const note = { recipient: 'tnm040@tenomad.test', workDate: d(DAY2), card: {} };
  await h.repos.notifications.enqueue({ ...note, key: `NOTI-${DAY2}-IN`, kind: 'CHECK_IN' });
  h.repos.notifications.markFailed(`NOTI-${DAY2}-IN`, 'Teams 502');
  await h.repos.notifications.enqueue({ ...note, key: `NOTI-${DAY2}-OUT`, kind: 'CHECK_OUT' });
  h.repos.leaves.seed([{ personnelId: 'TNM003', date: d(DAY2), type: 'P', half: 'Cả ngày' }]);
  for (const day of [DAY1, DAY2]) {
    h.logwork.setDaily('cu1', d(day), {
      status: 'Có',
      lines: [{ time: parseLocalTime('09:00'), category: 'Dev', content: 'Làm API', status: 'Done' }],
      error: null,
    });
  }

  const at = (date: string, time: string, run: () => Promise<unknown>): ClockEvent => ({ at: vn(date, time), run });
  const press = (date: string, time: string, p: string, card: 'CHECK_IN' | 'CHECK_OUT', shift: 'Sáng' | 'Chiều') =>
    at(date, time, () => sim.pressSent(p, card, shift));
  const full = (date: string, p: string) => [
    press(date, '08:02', p, 'CHECK_IN', 'Sáng'),
    press(date, '12:01', p, 'CHECK_OUT', 'Sáng'),
    press(date, '13:32', p, 'CHECK_IN', 'Chiều'),
    press(date, '17:35', p, 'CHECK_OUT', 'Chiều'),
  ];
  const explain = (time: string, p: string, shift: 'Sáng' | 'Chiều') =>
    at(DAY2, time, async () => {
      const card = await sim.sentCard(
        p,
        (i) => i.kind === 'EXPLANATION' && i.workDate === DAY1 && i.requestType === 'MISSING_PUNCH' && i.shift === shift,
      );
      return sim.pressCard(p, card, 'explain', {}, { reasonChoice: 'Quên bấm', note: '' });
    });

  const day1: ClockEvent[] = [
    ...['TNM001', 'TNM002', 'TNM011', 'TNM012', 'TNM020', 'TNM021'].flatMap((p) => full(DAY1, p)),
    press(DAY1, '08:05', 'TNM010', 'CHECK_IN', 'Sáng'),
    press(DAY1, '12:01', 'TNM010', 'CHECK_OUT', 'Sáng'),
    press(DAY1, '17:40', 'TNM010', 'CHECK_OUT', 'Chiều'),
  ];
  const day2: ClockEvent[] = [
    at(DAY2, '08:20', async () => {
      const late = await sim.pressSent('TNM001', 'CHECK_IN', 'Sáng');
      return sim.pressCard('TNM001', late, 'lateReason', {}, { reason: 'Kẹt xe' });
    }),
    press(DAY2, '12:01', 'TNM001', 'CHECK_OUT', 'Sáng'),
    press(DAY2, '13:32', 'TNM001', 'CHECK_IN', 'Chiều'),
    press(DAY2, '17:35', 'TNM001', 'CHECK_OUT', 'Chiều'),
    ...full(DAY2, 'TNM002'),
    ...full(DAY2, 'TNM021'),
    explain('09:00', 'TNM003', 'Sáng'),
    explain('09:05', 'TNM010', 'Chiều'),
    at(DAY2, '09:30', async () => sim.pressCard('TNM020', await sim.approvalCardFor('TNM020', TNM010_EXPLANATION), 'decide', { decision: 'approve' })),
    at(DAY2, '09:00', async () => {
      const replies = await sim.type('TNM021', '/chamcongho');
      const form = replies.at(-1);
      if (!form || !('card' in form)) throw new Error('Không có mẫu /chamcongho');
      return sim.pressCard('TNM021', form.card, 'proxy', {}, {
        mode: 'one',
        personnelId: 'TNM020',
        slot: 'inMorning',
        workDate: DAY2,
        time: '08:00',
        reason: 'Quên điện thoại, Admin xác nhận',
      });
    }),
    at(DAY2, '10:00', async () => {
      const replies = await sim.type('TNM001', '/dangkyot');
      const form = replies.at(-1);
      if (!form || !('card' in form)) throw new Error('Không có mẫu /dangkyot');
      return sim.pressCard('TNM001', form.card, 'otRequest', {}, { workDate: DAY2, start: '18:30', end: '20:00', reason: 'Hỗ trợ release' });
    }),
    press(DAY2, '08:05', 'TNM010', 'CHECK_IN', 'Sáng'),
    press(DAY2, '12:01', 'TNM010', 'CHECK_OUT', 'Sáng'),
    press(DAY2, '17:40', 'TNM010', 'CHECK_OUT', 'Chiều'),
    press(DAY2, '08:03', 'TNM011', 'CHECK_IN', 'Sáng'),
    press(DAY2, '12:02', 'TNM011', 'CHECK_OUT', 'Sáng'),
    press(DAY2, '13:31', 'TNM011', 'CHECK_IN', 'Chiều'),
    press(DAY2, '12:01', 'TNM020', 'CHECK_OUT', 'Sáng'),
    press(DAY2, '13:32', 'TNM020', 'CHECK_IN', 'Chiều'),
    press(DAY2, '17:35', 'TNM020', 'CHECK_OUT', 'Chiều'),
  ];

  await h.jobs.bootstrap();
  await runClock(h, vn(DAY2, '18:16'), [...day1, ...day2]);
  return { h, sim };
}
