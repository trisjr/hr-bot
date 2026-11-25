import { FakeClock } from '../shared/fakes/fake-clock.js';
import { createInMemoryRepos } from '../shared/fakes/in-memory-repos.js';
import { SharePointAdjustmentLogRepo } from './adjustment-log-repo.js';
import { SharePointAttendanceRepo } from './attendance-repo.js';
import { SharePointBotStateRepo } from './bot-state-repo.js';
import { encodeFields, fieldsFromModel } from './list-store.js';
import { SharePointEmployeeRepo, SharePointHolidayRepo, SharePointLeaveRepo } from './reference-repos.js';
import { SharePointRequestRepo } from './request-repo.js';
import { SCHEMA, type ListName } from './schema.js';
import { fakeSite } from './testing/fake-site.js';
import { describeRepoContract } from './testing/repo-contract.js';

describeRepoContract('in-memory', () => {
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const repos = createInMemoryRepos(clock);
  return Promise.resolve({
    clock,
    ...repos,
    seedEmployees: (items) => void repos.employees.seed(items),
    seedLeaves: (items) => void repos.leaves.seed(items),
    seedHolidays: (items) => void repos.holidays.seed(items),
  });
});

describeRepoContract('SharePoint (FakeGraph)', async () => {
  const site = await fakeSite();
  const warn = (message: string) => {
    throw new Error(`Không được có cảnh báo: ${message}`);
  };
  const seed = (list: ListName) => (items: object[]) =>
    void site.fake.seedItems(
      list,
      items.map((i) => encodeFields(SCHEMA[list], fieldsFromModel(SCHEMA[list], i))),
    );
  return {
    clock: site.clock,
    attendance: new SharePointAttendanceRepo(site.store('HR_Attendance_Records'), site.clock),
    logs: new SharePointAdjustmentLogRepo(site.store('HR_Adjustment_Logs'), site.clock),
    requests: new SharePointRequestRepo(site.store('HR_Requests'), site.clock),
    employees: new SharePointEmployeeRepo(site.store('HR_Employees'), warn),
    leaves: new SharePointLeaveRepo(site.store('HR_Leaves'), warn),
    holidays: new SharePointHolidayRepo(site.store('HR_Holidays'), warn),
    botState: new SharePointBotStateRepo(site.store('HR_Bot_State'), site.clock),
    seedEmployees: seed('HR_Employees'),
    seedLeaves: seed('HR_Leaves'),
    seedHolidays: seed('HR_Holidays'),
  };
});
