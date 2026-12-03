// Người nhận thông báo của Admin (design Power Automate mục 5.4) và đường gửi thật qua `NotificationSender`:
// báo cáo ngày, tuần chỉ tới Admin và owner; cảnh báo tới từng người một lần; email rỗng thì nhật ký `Lỗi` và owner được báo.
import { describe, expect, test } from 'vitest';
import { LoggingCardSender } from '../bot/logging-card-sender.js';
import { FIXTURE_EMPLOYEES, vn } from '../bot/testing/fixtures.js';
import { NotificationSender } from '../notify/notification-sender.js';
import type { CardTarget } from '../shared/ports/card-sender.js';
import { parseLocalDate } from '../shared/time.js';
import { createJobs } from './index.js';
import { sendAdminAlert } from './send.js';
import { runClock, sentCards } from './testing/day.js';
import { createHarness, HARNESS_OWNER_EMAIL } from './testing/harness.js';

const FRIDAY = parseLocalDate('2026-12-11');
const THURSDAY = parseLocalDate('2026-12-10');
const person = (personnelId: string): CardTarget => ({ kind: 'person', personnelId });
const OWNER: CardTarget = { kind: 'email', email: HARNESS_OWNER_EMAIL };
const ADMIN_TARGETS = ['TNM020', 'TNM021', HARNESS_OWNER_EMAIL];

/** `HH:MM:SS người-nhận` của mọi thông báo có nhãn `label`, đã sắp xếp. */
const reports = (h: ReturnType<typeof createHarness>, label: string) =>
  sentCards(h).filter(([, , l]) => l === label).map(([time, who]) => `${time} ${who}`).sort();
const at = (time: string, who: string[]) => who.map((w) => `${time} ${w}`).sort();

describe('báo cáo chỉ tới Admin và owner', () => {
  test('Thứ 6: báo cáo ngày 18:00 và báo cáo tuần 18:15 tới mỗi Admin Active và owner, không tới Head hay CEO', async () => {
    const h = createHarness({ now: vn(FRIDAY, '17:55'), goLiveDate: FRIDAY });
    await h.jobs.bootstrap();
    await runClock(h, vn(FRIDAY, '18:16'));

    expect(reports(h, 'REPORT Ngày Admin')).toEqual(at('18:00:00', ADMIN_TARGETS));
    expect(reports(h, 'REPORT Tuần Admin')).toEqual(at('18:15:00', ADMIN_TARGETS));
    const reportReceivers = sentCards(h).filter(([, , l]) => l.startsWith('REPORT')).map(([, who]) => who);
    for (const other of ['TNM010', 'TNM011', 'TNM012', 'TNM030']) expect(reportReceivers).not.toContain(other);
  });

  test('Thứ 5 (không phải ngày làm việc cuối tuần): có báo cáo ngày, 18:15 không gửi gì', async () => {
    const h = createHarness({ now: vn(THURSDAY, '17:55'), goLiveDate: THURSDAY });
    await h.jobs.bootstrap();
    await runClock(h, vn(THURSDAY, '18:16'));

    expect(reports(h, 'REPORT Ngày Admin')).toHaveLength(ADMIN_TARGETS.length);
    expect(sentCards(h).filter(([time]) => time >= '18:15:00')).toEqual([]);
  });

  test('owner trùng email với một Admin: chỉ 2 thông báo (không gửi hai lần cho cùng một người)', async () => {
    const h = createHarness({ now: vn(FRIDAY, '17:55'), goLiveDate: FRIDAY, ownerEmail: 'TNM021@tenomad.test' });
    await h.jobs.bootstrap();
    await runClock(h, vn(FRIDAY, '18:01'));
    expect(reports(h, 'REPORT Ngày Admin')).toEqual(at('18:00:00', ['TNM020', 'TNM021']));
  });
});

describe('sendAdminAlert', () => {
  const run = (h: ReturnType<typeof createHarness>) => ({ workDate: FRIDAY, mode: 'tick' as const, now: h.clock.now() });
  const sentTo = (h: ReturnType<typeof createHarness>) =>
    h.recorder.sent.flatMap((s) => (s.intent.kind === 'ADMIN_ALERT' ? [s.target] : []));

  test('gửi tới từng Admin Active rồi owner, mỗi người một lần theo nhật ký riêng', async () => {
    const h = createHarness({ now: vn(FRIDAY, '10:00'), goLiveDate: FRIDAY });
    await sendAdminAlert(h.jobDeps, run(h), 'A1', 'Có chuyện');
    await sendAdminAlert(h.jobDeps, run(h), 'A1', 'Có chuyện');
    expect(sentTo(h)).toEqual([person('TNM020'), person('TNM021'), OWNER]);
  });

  test('một người nhận lỗi không chặn người còn lại; lần sau chỉ gửi tiếp cho người còn thiếu', async () => {
    const h = createHarness({ now: vn(FRIDAY, '10:00'), goLiveDate: FRIDAY });
    h.faults.failFor(person('TNM020'));
    await sendAdminAlert(h.jobDeps, run(h), 'A1', 'Có chuyện');
    expect(sentTo(h)).toEqual([person('TNM021'), OWNER]);

    h.faults.heal(person('TNM020'));
    await sendAdminAlert(h.jobDeps, run(h), 'A1', 'Có chuyện');
    expect(sentTo(h)).toEqual([person('TNM021'), OWNER, person('TNM020')]);
  });
});

describe('qua NotificationSender thật', () => {
  test('nhân viên có email rỗng: nhật ký thẻ của người đó là Lỗi, các người khác có item, owner nhận ADMIN_ALERT SEND-FAILED', async () => {
    const employees = FIXTURE_EMPLOYEES.map((e) => (e.personnelId === 'TNM003' ? { ...e, email: '' } : e));
    const h = createHarness({ now: vn(FRIDAY, '07:55'), goLiveDate: FRIDAY, employees });
    const cards = new LoggingCardSender(
      new NotificationSender({ employees: h.jobDeps.employees, notifications: h.repos.notifications, baseUrl: 'https://hr.example.com', adminChatId: null }),
      h.repos.botState,
    );
    h.jobs = createJobs({ ...h.jobDeps, cards });
    await h.jobs.bootstrap();
    await runClock(h, vn(FRIDAY, '08:01'));

    const log = await h.repos.botState.listCards(FRIDAY);
    const failed = log.find((e) => e.target.kind === 'person' && e.target.personnelId === 'TNM003' && e.cardKind === 'CHECK_IN');
    expect(failed).toMatchObject({ status: 'Lỗi' });
    expect(failed?.error).toContain('TNM003');

    const items = await h.repos.notifications.listInRange(FRIDAY, FRIDAY);
    const checkIns = items.filter((i) => i.kind === 'CHECK_IN');
    expect(checkIns).toHaveLength(7);
    expect(checkIns.every((i) => i.status === 'Chờ gửi' && i.recipient.includes('@'))).toBe(true);

    const alerts = items.filter((i) => i.kind === 'ADMIN_ALERT');
    expect(alerts.map((i) => i.recipient).sort()).toEqual([HARNESS_OWNER_EMAIL, 'tnm020@tenomad.test', 'tnm021@tenomad.test'].sort());
    expect(alerts.every((i) => i.key.includes('SEND-FAILED-'))).toBe(true);
    expect(JSON.stringify(alerts.find((i) => i.recipient === HARNESS_OWNER_EMAIL)?.card)).toContain('TNM003: CHECK_IN');
  });
});
