import { FakeClock } from '../shared/fakes/fake-clock.js';
import { InMemoryExportStore } from '../shared/fakes/in-memory-export-store.js';
import { createInMemoryRepos } from '../shared/fakes/in-memory-repos.js';
import { createSharePointRepos } from './index.js';
import { encodeFields, fieldsFromModel } from './list-store.js';
import { SCHEMA, type ListName } from './schema.js';
import { fakeSite, SITE_ID } from './testing/fake-site.js';
import { describeRepoContract } from './testing/repo-contract.js';

describeRepoContract('in-memory', () => {
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const repos = createInMemoryRepos(clock);
  const exportStore = new InMemoryExportStore();
  return Promise.resolve({
    clock,
    ...repos,
    exportStore,
    readExport: (name) => exportStore.files.get(name),
    markNotificationSent: (key) => repos.notifications.markSent(key),
    seedEmployees: (items) => void repos.employees.seed(items),
    seedLeaves: (items) => void repos.leaves.seed(items),
    seedHolidays: (items) => void repos.holidays.seed(items),
  });
});

describeRepoContract('SharePoint (FakeGraph)', async () => {
  const site = await fakeSite();
  const repos = await createSharePointRepos({
    graph: site.graph,
    siteId: SITE_ID,
    clock: site.clock,
    warn: (message) => {
      throw new Error(`Không được có cảnh báo: ${message}`);
    },
  });
  const seed = (list: ListName) => (items: object[]) =>
    void site.fake.seedItems(
      list,
      items.map((i) => encodeFields(SCHEMA[list], fieldsFromModel(SCHEMA[list], i))),
    );
  return {
    clock: site.clock,
    ...repos,
    readExport: (name) => site.fake.filesOf('HR_Exports').get(name),
    markNotificationSent: (key) => {
      const item = site.fake.itemsOf('HR_Notifications').find((i) => i.Title === key)!;
      site.fake.editItem('HR_Notifications', item.id as string, { Status: 'Đã gửi' });
    },
    seedEmployees: seed('HR_Employees'),
    seedLeaves: seed('HR_Leaves'),
    seedHolidays: seed('HR_Holidays'),
  };
});
