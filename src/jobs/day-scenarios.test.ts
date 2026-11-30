// D1 (plan P2 mục 5): mọi mốc giờ có job; 4 kịch bản ngày, tua `FakeClock` theo nhịp 30 giây, so khớp toàn bộ
// danh sách thẻ (giờ, người nhận, loại). Thẻ gửi ở nhịp `tick` đầu tiên của slot, nên giờ gửi đúng bằng `slot.at`.
import { describe, expect, test } from 'vitest';
import { vn } from '../bot/testing/fixtures.js';
import { parseLocalDate, parseLocalTime, type LocalDate } from '../shared/time.js';
import { punch, runClock, sentCards, type ClockEvent } from './testing/day.js';
import { createHarness, HARNESS_ADMIN_CONVERSATION, type Harness } from './testing/harness.js';

const ADMIN = HARNESS_ADMIN_CONVERSATION;
const HEADS = ['TNM010', 'TNM011', 'TNM012'];
const CEO = ['TNM030', 'conv-ceo'];
/** Người phải chấm công trong fixture (CEO có `AttendanceRequired = Không`). */
const REQUIRED = ['TNM001', 'TNM002', 'TNM003', 'TNM010', 'TNM011', 'TNM012', 'TNM020', 'TNM021'];

type Row = [string, string, string];

const rows = (time: string, label: string, who: string[]): Row[] => who.map((w) => [`${time}:00`, w, label]);
const sorted = (list: Row[]) => [...list].sort((a, b) => a.join('|').localeCompare(b.join('|')));
const except = (list: string[], ...out: string[]) => list.filter((p) => !out.includes(p));

/** Một ngày làm việc bình thường của người `who`, theo giờ ca mặc định. */
function fullDay(h: Harness, date: string, who: string[], times = ['08:02', '12:01', '13:32', '17:35']): ClockEvent[] {
  const [inAm, outAm, inPm, outPm] = times as [string, string, string, string];
  return who.flatMap((p) => [
    { at: vn(date, inAm), run: () => punch(h, p, 'CHECK_IN', 'Sáng') },
    { at: vn(date, outAm), run: () => punch(h, p, 'CHECK_OUT', 'Sáng') },
    { at: vn(date, inPm), run: () => punch(h, p, 'CHECK_IN', 'Chiều') },
    { at: vn(date, outPm), run: () => punch(h, p, 'CHECK_OUT', 'Chiều') },
  ]);
}

const logworkOk = (h: Harness, date: LocalDate) =>
  h.logwork.setDaily('cu1', date, {
    status: 'Có',
    lines: [{ time: parseLocalTime('09:00'), category: 'Dev', content: 'Làm job', status: 'Done' }],
    error: null,
  });

/** Chạy tiếp tới sáng hôm sau và khởi động lại process: không thêm thẻ nào. */
async function expectNoMoreCards(h: Harness, nextMorning: Date) {
  const before = sentCards(h);
  await runClock(h, new Date(h.clock.now().getTime() + 30 * 60_000));
  h.restart();
  await h.jobs.bootstrap();
  await runClock(h, nextMorning);
  expect(sentCards(h)).toEqual(before);
}

describe('D1: kịch bản ngày', () => {
  test('ngày thường (Thứ 2): đúng giờ, đúng người, không thiếu, không trùng; nghỉ phép, thiếu mốc, thiếu logwork', async () => {
    const D = parseLocalDate('2026-12-07');
    const h = createHarness({ now: vn(D, '07:55'), goLiveDate: D });
    h.repos.leaves.seed([
      { personnelId: 'TNM002', date: D, type: 'P', half: 'Sáng' },
      { personnelId: 'TNM021', date: D, type: 'P', half: 'Cả ngày' },
    ]);
    const events: ClockEvent[] = [
      ...fullDay(h, D, ['TNM001', 'TNM010', 'TNM011', 'TNM012']),
      // TNM002 nghỉ sáng: chỉ làm ca chiều.
      { at: vn(D, '13:31'), run: () => punch(h, 'TNM002', 'CHECK_IN', 'Chiều') },
      { at: vn(D, '17:40'), run: () => punch(h, 'TNM002', 'CHECK_OUT', 'Chiều') },
      // TNM003 quên In chiều.
      { at: vn(D, '08:03'), run: () => punch(h, 'TNM003', 'CHECK_IN', 'Sáng') },
      { at: vn(D, '12:02'), run: () => punch(h, 'TNM003', 'CHECK_OUT', 'Sáng') },
      { at: vn(D, '17:36'), run: () => punch(h, 'TNM003', 'CHECK_OUT', 'Chiều') },
      // TNM020 không check-out chiều.
      { at: vn(D, '08:04'), run: () => punch(h, 'TNM020', 'CHECK_IN', 'Sáng') },
      { at: vn(D, '12:03'), run: () => punch(h, 'TNM020', 'CHECK_OUT', 'Sáng') },
      { at: vn(D, '13:33'), run: () => punch(h, 'TNM020', 'CHECK_IN', 'Chiều') },
    ];
    // TNM001 (có ClickUp) không có dòng logwork hôm nay: `FakeLogworkSource` trả `Không`.

    await h.jobs.bootstrap();
    await runClock(h, vn('2026-12-08', '00:00'), events);

    const morning = except(REQUIRED, 'TNM002', 'TNM021');
    const afternoon = except(REQUIRED, 'TNM021');
    expect(sentCards(h)).toEqual(
      sorted([
        ...rows('08:00', 'CHECK_IN Sáng', morning),
        ...rows('12:00', 'CHECK_OUT Sáng', morning),
        ...rows('13:30', 'CHECK_IN Chiều', afternoon),
        ...rows('17:30', 'CHECK_OUT Chiều', afternoon),
        ...rows('18:00', 'EXPLANATION MISSING_PUNCH Chiều', ['TNM003']),
        ...rows('18:00', 'EXPLANATION NO_LOGWORK', ['TNM001']),
        ...rows('18:00', 'REPORT Ngày Admin', [ADMIN]),
        ...rows('18:00', 'REPORT Ngày Head', HEADS),
        ...rows('18:15', 'REPORT Ngày CEO', CEO),
        ...rows('23:59', 'EXPLANATION MISSING_PUNCH Chiều', ['TNM020']),
      ]),
    );
    await expectNoMoreCards(h, vn('2026-12-08', '07:55'));
  });

  test('ngày làm việc cuối tuần ISO (Thứ 6): thêm báo cáo tuần cho Head lúc 18:00, Admin và CEO lúc 18:15', async () => {
    const D = parseLocalDate('2026-12-11');
    const h = createHarness({ now: vn(D, '07:55'), goLiveDate: D });
    logworkOk(h, D);
    await h.jobs.bootstrap();
    await runClock(h, vn('2026-12-12', '00:00'), fullDay(h, D, REQUIRED));

    expect(sentCards(h)).toEqual(
      sorted([
        ...rows('08:00', 'CHECK_IN Sáng', REQUIRED),
        ...rows('12:00', 'CHECK_OUT Sáng', REQUIRED),
        ...rows('13:30', 'CHECK_IN Chiều', REQUIRED),
        ...rows('17:30', 'CHECK_OUT Chiều', REQUIRED),
        ...rows('18:00', 'REPORT Ngày Admin', [ADMIN]),
        ...rows('18:00', 'REPORT Ngày Head', HEADS),
        ...rows('18:00', 'REPORT Tuần Head', HEADS),
        ...rows('18:15', 'REPORT Ngày CEO', CEO),
        ...rows('18:15', 'REPORT Tuần Admin', [ADMIN]),
        ...rows('18:15', 'REPORT Tuần CEO', CEO),
      ]),
    );
    await expectNoMoreCards(h, vn('2026-12-12', '07:55'));
  });

  test('ngày lễ (Thứ 6 nghỉ lễ): không thẻ nào trong ngày lễ; báo cáo tuần chuyển về Thứ 5', async () => {
    const thu = parseLocalDate('2026-12-10');
    const fri = parseLocalDate('2026-12-11');
    const h = createHarness({ now: vn(thu, '07:55'), goLiveDate: thu });
    h.repos.holidays.seed([{ date: fri, name: 'Lễ thử' }]);
    logworkOk(h, thu);
    await h.jobs.bootstrap();
    await runClock(h, vn('2026-12-12', '00:00'), fullDay(h, thu, REQUIRED));

    const cards = sentCards(h);
    // 3 Head, group Admin, CEO chat 1-1 và kênh CEO.
    expect(cards.filter(([, , label]) => label.includes('Tuần')).length).toBe(6);
    expect(cards).toEqual(
      sorted([
        ...rows('08:00', 'CHECK_IN Sáng', REQUIRED),
        ...rows('12:00', 'CHECK_OUT Sáng', REQUIRED),
        ...rows('13:30', 'CHECK_IN Chiều', REQUIRED),
        ...rows('17:30', 'CHECK_OUT Chiều', REQUIRED),
        ...rows('18:00', 'REPORT Ngày Admin', [ADMIN]),
        ...rows('18:00', 'REPORT Ngày Head', HEADS),
        ...rows('18:00', 'REPORT Tuần Head', HEADS),
        ...rows('18:15', 'REPORT Ngày CEO', CEO),
        ...rows('18:15', 'REPORT Tuần Admin', [ADMIN]),
        ...rows('18:15', 'REPORT Tuần CEO', CEO),
      ]),
    );
    expect(h.recorder.sent.every((s) => s.intent.workDate === thu)).toBe(true);
    await expectNoMoreCards(h, vn('2026-12-12', '07:55'));
  });

  test('Thứ 7 có OT đã duyệt: chỉ thẻ OT In lúc OTStart và Out lúc OTEnd; duyệt trong khung thì job chỉ gửi Out', async () => {
    const sat = parseLocalDate('2026-12-12');
    const h = createHarness({ now: vn(sat, '07:55'), goLiveDate: sat });
    const ot = {
      type: 'OT' as const,
      workDate: sat,
      shift: null,
      reason: 'Deploy',
      note: null,
      preNotified: false,
      status: 'Đã duyệt' as const,
      approver: 'TNM010',
      decidedBy: 'TNM010',
      submitDeadline: null,
    };
    await h.repos.requests.create({
      ...ot,
      personnelId: 'TNM001',
      decidedAt: vn('2026-12-11', '15:00'),
      otStart: vn(sat, '09:00'),
      otEnd: vn(sat, '12:00'),
    });
    // Duyệt lúc 14:30, trong khung 14:00–16:00: thẻ In do handler duyệt gửi (p1-decisions J), job chỉ gửi Out.
    const lateApproval: ClockEvent = {
      at: vn(sat, '14:30'),
      run: () =>
        h.repos.requests.create({
          ...ot,
          personnelId: 'TNM003',
          decidedAt: vn(sat, '14:30'),
          otStart: vn(sat, '14:00'),
          otEnd: vn(sat, '16:00'),
        }),
    };
    await h.jobs.bootstrap();
    await runClock(h, vn('2026-12-13', '00:00'), [lateApproval]);

    expect(sentCards(h)).toEqual(
      sorted([
        ...rows('09:00', 'OT_PUNCH In', ['TNM001']),
        ...rows('12:00', 'OT_PUNCH Out', ['TNM001']),
        ...rows('16:00', 'OT_PUNCH Out', ['TNM003']),
      ]),
    );
    await expectNoMoreCards(h, vn('2026-12-13', '07:55'));
  });

  test('bộ ca khác (07:30–11:30, 13:00–17:00): giờ thẻ theo `config.shifts`, giờ báo cáo giữ 18:00 và 18:15', async () => {
    const D = parseLocalDate('2026-12-08');
    const shifts = {
      morning: { start: parseLocalTime('07:30'), end: parseLocalTime('11:30') },
      afternoon: { start: parseLocalTime('13:00'), end: parseLocalTime('17:00') },
      onTimeWindowMinutes: 10,
    };
    const h = createHarness({ now: vn(D, '07:25'), goLiveDate: D, shifts });
    logworkOk(h, D);
    await h.jobs.bootstrap();
    await runClock(h, vn('2026-12-09', '00:00'), fullDay(h, D, REQUIRED, ['07:31', '11:31', '13:01', '17:05']));

    expect(sentCards(h)).toEqual(
      sorted([
        ...rows('07:30', 'CHECK_IN Sáng', REQUIRED),
        ...rows('11:30', 'CHECK_OUT Sáng', REQUIRED),
        ...rows('13:00', 'CHECK_IN Chiều', REQUIRED),
        ...rows('17:00', 'CHECK_OUT Chiều', REQUIRED),
        ...rows('18:00', 'REPORT Ngày Admin', [ADMIN]),
        ...rows('18:00', 'REPORT Ngày Head', HEADS),
        ...rows('18:15', 'REPORT Ngày CEO', CEO),
      ]),
    );
    await expectNoMoreCards(h, vn('2026-12-09', '07:25'));
  });
});
