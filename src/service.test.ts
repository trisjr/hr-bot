// Một ngày làm việc đầy đủ qua `buildService` trên SharePoint giả (`fake-site`), Teams giả, ClickUp giả: lộ lỗi nối
// dây (cache bọc sai repo, payload, `Title` unique) ngay ở giai đoạn A. Đọc lại nhật ký `CARD` và
// `HR_Attendance_Records` qua repo và codec thật.
import { expect, test } from 'vitest';
import { handlePunch } from './bot/handlers/punch.js';
import { handleInstall } from './bot/identity.js';
import { FakeTransport, SHIFTS, vn } from './bot/testing/fixtures.js';
import { createSharePointRepos } from './data/index.js';
import { encodeFields } from './data/list-store.js';
import { SCHEMA } from './data/schema.js';
import { fakeSite, SITE_ID } from './data/testing/fake-site.js';
import { buildService } from './service.js';
import { FakeLogworkSource } from './shared/fakes/fake-logwork-source.js';
import type { Config } from './shared/config.js';
import { recordIdOf } from './shared/model/attendance.js';
import { parseLocalDate, parseLocalTime } from './shared/time.js';
import { cardLabel, recipient, vnClock } from './jobs/testing/day.js';

const D = parseLocalDate('2026-12-08');
const ADMIN_CONVERSATION = '19:admin@thread.v2';

const config: Config = {
  appEnv: 'development',
  port: 3978,
  goLiveDate: D,
  shifts: SHIFTS,
  reports: { adminConversationId: ADMIN_CONVERSATION, ceoConversationId: null },
  entra: { tenantId: 't', clientId: 'c', clientSecret: 's' },
  sharepoint: { siteId: SITE_ID },
  clickup: { apiToken: 'unused', teamId: 'unused' },
  devClockStart: null,
};

const PEOPLE = [
  { PersonnelID: 'TNM001', FullName: 'Nguyễn Văn A', Unit: 'Ocean', Role: 'Member', ClickUpUserId: '101' },
  { PersonnelID: 'TNM002', FullName: 'Trần Thị B', Unit: 'Ocean', Role: 'Member' },
  { PersonnelID: 'TNM010', FullName: 'Phạm Head Ocean', Unit: 'Ocean', Role: 'Head' },
  { PersonnelID: 'TNM020', FullName: 'Hoàng Admin', Role: 'Admin', LogworkRequired: false },
  { PersonnelID: 'TNM030', FullName: 'Ngô CEO', Role: 'CEO', AttendanceRequired: false, LogworkRequired: false },
];

test('buildService chạy trọn một ngày trên fake-site: thẻ đúng giờ, nhật ký CARD và bản ghi chấm công đọc lại được qua codec thật', async () => {
  const site = await fakeSite();
  site.clock.set(vn(D, '07:50'));
  site.fake.seedItems(
    'HR_Employees',
    PEOPLE.map((p) =>
      encodeFields(SCHEMA.HR_Employees, {
        AttendanceRequired: true,
        LogworkRequired: true,
        Active: true,
        StartDate: parseLocalDate('2026-01-01'),
        Email: `${p.PersonnelID.toLowerCase()}@tenomad.test`,
        ...p,
      }),
    ),
  );
  const transport = new FakeTransport();
  const logwork = new FakeLogworkSource();
  logwork.setDaily('101', D, {
    status: 'Có',
    lines: [{ time: parseLocalTime('16:00'), category: 'Dev', content: 'Ghép service', status: 'Done' }],
    error: null,
  });
  const errors: string[] = [];
  const service = await buildService(config, {
    graph: site.graph,
    transport,
    logwork,
    clock: site.clock,
    logger: { info: () => undefined, error: (msg, meta) => errors.push(`${msg} ${JSON.stringify(meta)}`) },
  });

  await service.cache.refresh();
  for (const p of PEOPLE) {
    await handleInstall(service.deps, {
      conversationType: 'personal',
      conversationId: `conv-${p.PersonnelID}`,
      aadObjectId: `aad-${p.PersonnelID}`,
      upn: `${p.PersonnelID.toLowerCase()}@tenomad.test`,
      reference: { conversation: { id: `conv-${p.PersonnelID}` } },
    });
  }

  const employees = await service.deps.employees.list();
  const press = (pid: string, card: 'CHECK_IN' | 'CHECK_OUT', shift: 'Sáng' | 'Chiều') => async () => {
    const actor = employees.find((e) => e.personnelId === pid)!;
    await handlePunch(service.deps, actor, { verb: 'punch', personnelId: pid, workDate: D, card, shift, choice: 'confirm' });
  };
  const events = ['TNM001', 'TNM002', 'TNM010', 'TNM020'].flatMap((p) => [
    { at: vn(D, '08:05'), run: press(p, 'CHECK_IN', 'Sáng') },
    { at: vn(D, '12:01'), run: press(p, 'CHECK_OUT', 'Sáng') },
    { at: vn(D, '13:31'), run: press(p, 'CHECK_IN', 'Chiều') },
    // TNM002 quên check-out chiều.
    ...(p === 'TNM002' ? [] : [{ at: vn(D, '17:40'), run: press(p, 'CHECK_OUT', 'Chiều') }]),
  ]);

  await service.jobs.bootstrap();
  const until = vn('2026-12-09', '00:00').getTime();
  while (site.clock.now().getTime() < until) {
    const next = site.clock.now().getTime() + 30_000;
    while (events.length > 0 && events[0]!.at.getTime() <= next) {
      const ev = events.shift()!;
      site.clock.set(ev.at);
      await ev.run();
    }
    site.clock.set(new Date(next));
    await service.jobs.tick();
    events.sort((a, b) => a.at.getTime() - b.at.getTime());
  }

  expect(errors).toEqual([]);
  // Thẻ tới đúng conversation đã lưu lúc cài app.
  const byConversation = (id: string) => transport.sent.filter((s) => s.conversationId === id).length;
  expect(byConversation('conv-TNM001')).toBe(4);
  expect(byConversation('conv-TNM002')).toBe(5);
  expect(byConversation('conv-TNM010')).toBe(5);
  expect(byConversation('conv-TNM030')).toBe(1);
  expect(byConversation(ADMIN_CONVERSATION)).toBe(1);

  // Đọc lại bằng repo mới trên cùng site: dữ liệu đi qua codec thật của SharePoint.
  const fresh = await createSharePointRepos({ graph: site.graph, siteId: SITE_ID, clock: site.clock, warn: () => undefined });
  const log = await fresh.botState.listCards(D);
  expect(log.every((e) => e.status === 'Đã gửi' && e.activityId !== null)).toBe(true);
  expect(
    log
      .map((e) => `${vnClock(e.updatedAt).slice(0, 5)} ${recipient(e.target)} ${cardLabel(e.intent)}`)
      .sort(),
  ).toEqual(
    [
      ...['TNM001', 'TNM002', 'TNM010', 'TNM020'].flatMap((p) => [
        `08:00 ${p} CHECK_IN Sáng`,
        `12:00 ${p} CHECK_OUT Sáng`,
        `13:30 ${p} CHECK_IN Chiều`,
        `17:30 ${p} CHECK_OUT Chiều`,
      ]),
      `18:00 ${ADMIN_CONVERSATION} REPORT Ngày Admin`,
      '18:00 TNM010 REPORT Ngày Head',
      '18:15 TNM030 REPORT Ngày CEO',
      '23:59 TNM002 EXPLANATION MISSING_PUNCH Chiều',
    ].sort(),
  );
  // Nhật ký REPORT chỉ giữ tiêu đề, không giữ nội dung (chốt 29/11/2026); nội dung nằm trên thẻ đã gửi.
  const report = log.find((e) => e.intent.kind === 'REPORT' && e.intent.audience.role === 'Admin');
  expect(report?.intent.kind === 'REPORT' && report.intent.document.sections).toEqual([]);
  expect(report?.intent.kind === 'REPORT' && report.intent.document.title).not.toBe('');
  const adminCard = transport.sent.find((s) => s.conversationId === ADMIN_CONVERSATION);
  expect(JSON.stringify(adminCard?.card)).toContain('Thiếu dữ liệu');

  const records = new Map((await fresh.attendance.listInRange(D, D)).map((r) => [r.personnelId, r]));
  expect([...records.keys()].sort()).toEqual(['TNM001', 'TNM002', 'TNM010', 'TNM020']);
  expect(records.get('TNM001')).toMatchObject({ dailyCode: 'X', logworkStatus: 'Có', shift1Status: 'Đúng giờ' });
  expect(records.get('TNM002')).toMatchObject({ shift1Status: 'Đúng giờ', shift2Status: 'Chờ giải trình' });
  expect(records.get('TNM020')?.logworkStatus).toBe('Không áp dụng');
  expect(await fresh.attendance.get(recordIdOf(D, 'TNM030'))).toBeNull();

  // Không request Graph nào lỗi.
  expect(site.fake.requests.filter((r) => r.status >= 400)).toEqual([]);
});
