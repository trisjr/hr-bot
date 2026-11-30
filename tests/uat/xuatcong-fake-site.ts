// Một lần /xuatcong 12/2026 trên SharePoint giả (`fake-site`) với dữ liệu mẫu của UAT #16: mọi repo là repo SharePoint
// thật đi qua GraphClient, bọc bởi RepoCache thật và jobs (`rescanLeaves`) thật như service đang chạy (plan P2 Q1).
import type { BotDeps } from '../../src/bot/deps.js';
import { LoggingCardSender } from '../../src/bot/logging-card-sender.js';
import { routeMessage } from '../../src/bot/router.js';
import { aadOf, conversationOf, recordReplies, SHIFTS } from '../../src/bot/testing/fixtures.js';
import { createSharePointRepos } from '../../src/data/index.js';
import { encodeFields, fieldsFromModel } from '../../src/data/list-store.js';
import { SCHEMA, type ListName } from '../../src/data/schema.js';
import { fakeSite, SITE_ID } from '../../src/data/testing/fake-site.js';
import { attendanceRules } from '../../src/domain/index.js';
import { createMonthlyExporter } from '../../src/export/index.js';
import { createJobs, createRepoCache } from '../../src/jobs/index.js';
import { createReportBuilder, createReportDatasetLoader } from '../../src/reports/index.js';
import { FakeClock } from '../../src/shared/fakes/fake-clock.js';
import { FakeLogworkSource } from '../../src/shared/fakes/fake-logwork-source.js';
import { RecordingCardSender } from '../../src/shared/fakes/recording-card-sender.js';
import type { Employee } from '../../src/shared/model/employee.js';
import {
  ADMIN,
  EXPORT_AT,
  GO_LIVE,
  PROXY_LOG,
  SAMPLE_HOLIDAYS,
  SAMPLE_LEAVES,
  SAMPLE_REQUESTS,
  sampleEmployees,
  sampleRecords,
} from './sample-month.js';

export async function xuatcongOnFakeSite() {
  const site = await fakeSite();
  const clock = new FakeClock(EXPORT_AT);
  const sp = await createSharePointRepos({ graph: site.graph, siteId: SITE_ID, clock, warn: () => {} });

  // Dữ liệu nạp thẳng vào site giả (như đã có sẵn trên SharePoint), không tính vào số request của lệnh.
  const employees = sampleEmployees();
  const raw = (list: ListName, model: object, extra: Record<string, unknown> = {}) =>
    encodeFields(SCHEMA[list], { ...fieldsFromModel(SCHEMA[list], model), ...extra });
  site.fake.seedItems('HR_Employees', employees.map((e) => raw('HR_Employees', e)));
  site.fake.seedItems('HR_Leaves', SAMPLE_LEAVES.map((l) => raw('HR_Leaves', l)));
  site.fake.seedItems('HR_Holidays', SAMPLE_HOLIDAYS.map((x) => raw('HR_Holidays', x)));
  const records = sampleRecords(employees.map((e, i): Employee => ({ ...e, id: String(i + 1) })));
  site.fake.seedItems(
    'HR_Attendance_Records',
    records.map((r) => raw('HR_Attendance_Records', r, { Title: r.recordId, CreatedAt: EXPORT_AT, UpdatedAt: EXPORT_AT })),
  );
  site.fake.seedItems('HR_Requests', SAMPLE_REQUESTS.map((r) => raw('HR_Requests', r, { Title: r.requestId })));
  await sp.logs.append([PROXY_LOG]);
  for (const e of employees) {
    await sp.botState.upsertConversation({
      aadObjectId: aadOf(e.personnelId),
      upn: e.email,
      personnelId: e.personnelId,
      conversationId: conversationOf(e.personnelId),
      reference: null,
    });
  }

  const cache = createRepoCache(
    { employees: sp.employees, leaves: sp.leaves, holidays: sp.holidays, botState: sp.botState },
    clock,
  );
  const data = {
    employees: cache.employees,
    leaves: cache.leaves,
    holidays: cache.holidays,
    attendance: sp.attendance,
    requests: sp.requests,
    logs: sp.logs,
    botState: cache.botState,
  };
  const loader = createReportDatasetLoader(data);
  const exporter = createMonthlyExporter({ loader, rules: attendanceRules, shifts: SHIFTS, goLiveDate: GO_LIVE, store: sp.exportStore });
  const logger = { info: () => {}, error: () => {} };
  const config: BotDeps['config'] = {
    shifts: SHIFTS,
    goLiveDate: GO_LIVE,
    reports: { adminConversationId: 'conv-admin', ceoConversationId: null },
  };
  const cards = new LoggingCardSender(new RecordingCardSender(clock), data.botState);
  const logwork = new FakeLogworkSource();
  const jobs = createJobs({
    clock,
    rules: attendanceRules,
    logwork,
    cards,
    exporter,
    logger,
    ...data,
    config,
    reports: createReportBuilder({ rules: attendanceRules, shifts: SHIFTS }),
    loader,
    refreshCache: () => cache.refresh(),
  });
  const deps: BotDeps = {
    clock,
    rules: attendanceRules,
    logwork,
    cards,
    exporter,
    rescanLeaves: jobs.rescanLeaves,
    logger,
    ...data,
    config,
  };

  // Làm nóng cache và snapshot như service đã khởi động; không tính vào lượt gọi /xuatcong.
  await jobs.rescanLeaves();

  const before = site.fake.requests.length;
  const { replies, reply } = recordReplies();
  await routeMessage(deps, { aadObjectId: aadOf(ADMIN), text: '/xuatcong 12/2026' }, reply);
  const requests = site.fake.requests.slice(before);

  /** `<METHOD> <list hoặc đích>` → số request, để ghi phân loại vào README. */
  const names = new Map(Object.entries(site.ids).map(([name, id]) => [id, name]));
  const breakdown: Record<string, number> = {};
  for (const r of requests) {
    const list = /lists\/([^/?]+)/.exec(r.path)?.[1];
    const target = list !== undefined ? (names.get(list) ?? list) : r.path.startsWith('drives/') ? 'drive HR_Exports' : r.path;
    const key = `${r.method} ${target}`;
    breakdown[key] = (breakdown[key] ?? 0) + 1;
  }
  return { site, replies, requests, breakdown, records };
}
