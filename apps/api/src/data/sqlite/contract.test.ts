import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { describeRepoContract, type ContractHarness } from '../testing/repo-contract.js';
import { SqliteAdjustmentLogRepo } from './adjustment-log-repo.js';
import { SqliteAttendanceRepo } from './attendance-repo.js';
import { openDatabase } from './db.js';
import { SqliteEmployeeRepo, SqliteHolidayRepo, SqliteHrDataWriter, SqliteLeaveRepo } from './reference-repos.js';
import { SqliteRequestRepo } from './request-repo.js';

describeRepoContract(
  'SQLite',
  () => {
    const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
    const db = openDatabase(':memory:');
    const writer = new SqliteHrDataWriter(db);
    const harness: Partial<ContractHarness> = {
      clock,
      employees: new SqliteEmployeeRepo(db),
      leaves: new SqliteLeaveRepo(db),
      holidays: new SqliteHolidayRepo(db),
      attendance: new SqliteAttendanceRepo(db),
      requests: new SqliteRequestRepo(db, clock),
      logs: new SqliteAdjustmentLogRepo(db),
      seedEmployees: async (items) => {
        for (const e of items) await writer.upsertEmployee(e);
      },
      seedLeaves: async (items) => {
        for (const l of items) await writer.addLeave(l);
      },
      seedHolidays: async (items) => {
        for (const h of items) await writer.addHoliday(h);
      },
    };
    // Các repo còn lại được thêm ở các task sau; chỉ chạy nhóm đã có.
    return Promise.resolve(harness as ContractHarness);
  },
  ['reference', 'attendance', 'requests', 'logs'],
);
