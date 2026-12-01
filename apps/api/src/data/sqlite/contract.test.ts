import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { describeRepoContract, type ContractHarness } from '../testing/repo-contract.js';
import { SqliteAdjustmentLogRepo } from './adjustment-log-repo.js';
import { SqliteAttendanceRepo } from './attendance-repo.js';
import { SqliteBotStateRepo } from './bot-state-repo.js';
import { openDatabase } from './db.js';
import { SqliteExportStore } from './export-store.js';
import { SqliteNotificationRepo } from './notification-repo.js';
import { SqliteEmployeeRepo, SqliteHolidayRepo, SqliteHrDataWriter, SqliteLeaveRepo } from './reference-repos.js';
import { SqliteRequestRepo } from './request-repo.js';

describeRepoContract(
  'SQLite',
  () => {
    const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
    const db = openDatabase(':memory:');
    const writer = new SqliteHrDataWriter(db);
    const notifications = new SqliteNotificationRepo(db, clock);
    const exportsDir = mkdtempSync(join(tmpdir(), 'hr-bot-contract-'));
    const harness: Partial<ContractHarness> = {
      clock,
      employees: new SqliteEmployeeRepo(db),
      leaves: new SqliteLeaveRepo(db),
      holidays: new SqliteHolidayRepo(db),
      attendance: new SqliteAttendanceRepo(db),
      requests: new SqliteRequestRepo(db, clock),
      logs: new SqliteAdjustmentLogRepo(db),
      botState: new SqliteBotStateRepo(db, clock),
      notifications,
      exportStore: new SqliteExportStore(db, exportsDir, 'https://hr.example.com', clock),
      readExport: (name) => {
        try {
          return new Uint8Array(readFileSync(join(exportsDir, name)));
        } catch {
          return undefined;
        }
      },
      markNotificationSent: (key) => notifications.markSent(key),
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
  ['reference', 'attendance', 'requests', 'logs', 'botState', 'notifications', 'exports'],
);
