import { FakeClock } from '../shared/fakes/fake-clock.js';
import { createInMemoryRepos } from '../shared/fakes/in-memory-repos.js';
import { createSharePointRepos } from './index.js';
import { encodeFields, fieldsFromModel } from './list-store.js';
import { SCHEMA, type ListName } from './schema.js';
import { fakeSite, SITE_ID } from './testing/fake-site.js';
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
    seedEmployees: seed('HR_Employees'),
    seedLeaves: seed('HR_Leaves'),
    seedHolidays: seed('HR_Holidays'),
  };
});
