import { expect, test } from 'vitest';
import { recordIdOf } from '../shared/model/attendance.js';
import { requestIdOf } from '../shared/model/request.js';
import { addDays, instantAt, parseLocalDate, parseLocalTime } from '../shared/time.js';
import { FakeGraph } from './graph/fake-graph.js';
import { createSharePointRepos } from './index.js';
import { encodeFields } from './list-store.js';
import { SCHEMA, type ListName } from './schema.js';
import { fakeSite, graphOver, SITE_ID } from './testing/fake-site.js';
import { employee, record, request } from './testing/repo-contract.js';

const d = parseLocalDate;
const noWarn = (message: string) => {
  throw new Error(message);
};

test('reject khi site thiếu list', async () => {
  const fake = new FakeGraph();
  fake.installSchema(Object.values(SCHEMA).filter((s) => s.name !== 'HR_Bot_State'));
  const { graph, sleeps } = graphOver(fake.fetch);
  await expect(
    createSharePointRepos({ graph, siteId: SITE_ID, clock: { now: () => new Date(0) }, warn: noWarn }),
  ).rejects.toThrow(/HR_Bot_State/);
  expect(sleeps).toEqual([]);
});

test('mọi truy vấn của mọi repo qua được chế độ ngưỡng nghiêm ngặt', async () => {
  const THRESHOLD = 20;
  const site = await fakeSite({ listViewThreshold: THRESHOLD, pageSize: 7 });
  const start = d('2026-11-01');
  const days = Array.from({ length: 30 }, (_, i) => addDays(start, i));
  const seed = (list: ListName, rows: Record<string, unknown>[]) =>
    site.fake.seedItems(list, rows.map((r) => encodeFields(SCHEMA[list], r)));

  seed(
    'HR_Employees',
    days.map((_, i) => ({
      PersonnelID: `TNM${i}`,
      FullName: employee.fullName,
      Email: `p${i}@x`,
      Role: 'Member',
      Active: true,
      StartDate: employee.startDate,
    })),
  );
  seed('HR_Leaves', days.map((date) => ({ PersonnelID: 'TNM1', Date: date, Type: 'P', Half: 'Cả ngày' })));
  seed('HR_Holidays', days.map((date) => ({ Date: date, Name: 'Lễ' })));
  seed(
    'HR_Attendance_Records',
    days.map((date) => ({ Title: recordIdOf(date, 'TNM1'), WorkDate: date, PersonnelID: 'TNM1' })),
  );
  seed(
    'HR_Requests',
    days.map((date) => ({ Title: requestIdOf('NO_LOGWORK', date, 'TNM1', null), WorkDate: date, Type: 'NO_LOGWORK' })),
  );
  seed(
    'HR_Adjustment_Logs',
    days.map((date) => ({ Title: 'ATT', At: instantAt(date, parseLocalTime('10:00')), Source: 'Tự điền' })),
  );
  seed('HR_Bot_State', [
    ...days.slice(0, 25).map((date) => ({ Title: `CARD-${date}`, Kind: 'CARD', WorkDate: date, Payload: { target: null, intent: null } })),
    ...days.slice(25).map((_, i) => ({ Title: `CONV-aad${i}`, Kind: 'CONVERSATION', AadObjectId: `aad${i}`, Payload: {} })),
  ]);
  seed('HR_Notifications', days.map((date) => ({ Title: `CARD-${date}`, Kind: 'CHECK_IN', WorkDate: date, Status: 'Chờ gửi', Card: {} })));
  for (const list of Object.keys(SCHEMA) as ListName[]) {
    if (list !== 'HR_Exports') expect(site.fake.itemsOf(list).length, list).toBeGreaterThan(THRESHOLD);
  }

  const repos = await createSharePointRepos({ graph: site.graph, siteId: SITE_ID, clock: site.clock, warn: noWarn });
  const from = d('2026-11-10');
  const to = d('2026-11-16');
  expect(await repos.employees.list()).toHaveLength(30);
  expect(await repos.leaves.listInRange(from, to)).toHaveLength(7);
  expect(await repos.holidays.listInRange(from, to)).toHaveLength(7);
  expect(await repos.attendance.listInRange(from, to)).toHaveLength(7);
  expect(await repos.attendance.get(recordIdOf(from, 'TNM1'))).not.toBeNull();
  expect(await repos.requests.listInRange(from, to)).toHaveLength(7);
  expect(await repos.requests.get(requestIdOf('NO_LOGWORK', from, 'TNM1', null))).not.toBeNull();
  expect(await repos.logs.listInRange(from, to)).toHaveLength(7);
  expect(await repos.botState.listConversations()).toHaveLength(5);
  expect(await repos.botState.getConversation('aad0')).not.toBeNull();
  expect(await repos.botState.listCards(from)).toHaveLength(1);
  expect(await repos.botState.getCard(`CARD-${from}`)).not.toBeNull();
  expect(await repos.notifications.listInRange(from, to)).toHaveLength(7);

  // Ghi cũng chỉ đọc theo `Title` đã index.
  await repos.attendance.mutate(recordIdOf(from, 'TNM1'), (cur) => ({ ...cur!, lateMinutes: 1 }));
  await repos.requests.create(request({ workDate: from, personnelId: 'TNM9' }));
  await repos.attendance.mutate(recordIdOf(to, 'TNM9'), () => record(to, 'TNM9'));
  await repos.notifications.enqueue({ key: 'CARD-new', recipient: 'a@x', kind: 'CHECK_IN', workDate: from, card: {} });

  const errors = site.fake.requests.filter((r) => r.status >= 400);
  expect(errors).toEqual([]);
  // Chỉ `HR_Employees` (list nhỏ) được liệt kê không lọc; mọi list khác đều lọc trên cột đã index.
  const unfiltered = site.fake.requests.filter(
    (r) => r.method === 'GET' && /\/items\?/.test(r.path) && !r.path.includes('$filter'),
  );
  expect(new Set(unfiltered.map((r) => r.path.split('/items')[0]))).toEqual(
    new Set([`sites/${SITE_ID}/lists/${site.ids.HR_Employees}`]),
  );
  // `employees.list()` đi qua phân trang (30 item, trang 7).
  expect(site.fake.requests.filter((r) => r.path.includes('$skiptoken')).length).toBeGreaterThan(0);
});
