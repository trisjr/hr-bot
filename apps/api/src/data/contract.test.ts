import { FakeClock } from '../shared/fakes/fake-clock.js';
import { InMemoryExportStore } from '../shared/fakes/in-memory-export-store.js';
import { createInMemoryRepos } from '../shared/fakes/in-memory-repos.js';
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
