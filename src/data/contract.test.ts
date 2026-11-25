import { FakeClock } from '../shared/fakes/fake-clock.js';
import { createInMemoryRepos } from '../shared/fakes/in-memory-repos.js';
import { SharePointAdjustmentLogRepo } from './adjustment-log-repo.js';
import { SharePointAttendanceRepo } from './attendance-repo.js';
import { fakeSite } from './testing/fake-site.js';
import { describeRepoContract } from './testing/repo-contract.js';

describeRepoContract('in-memory', () => {
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const repos = createInMemoryRepos(clock);
  return Promise.resolve({ clock, attendance: repos.attendance, logs: repos.logs });
});

describeRepoContract('SharePoint (FakeGraph)', async () => {
  const site = await fakeSite();
  return {
    clock: site.clock,
    attendance: new SharePointAttendanceRepo(site.store('HR_Attendance_Records'), site.clock),
    logs: new SharePointAdjustmentLogRepo(site.store('HR_Adjustment_Logs'), site.clock),
  };
});
