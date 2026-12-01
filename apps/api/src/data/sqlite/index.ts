import { mkdirSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { AppRepos } from '../../shared/ports/app-repos.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { ExportReader } from '../../shared/ports/export-store.js';
import type { HrDataWriter } from '../../shared/ports/hr-writer.js';
import type { LoginStore } from '../../shared/ports/login.js';
import type { NotificationOutbox } from '../../shared/ports/outbox.js';
import { SqliteAdjustmentLogRepo } from './adjustment-log-repo.js';
import { SqliteAttendanceRepo } from './attendance-repo.js';
import { SqliteBotStateRepo } from './bot-state-repo.js';
import { openDatabase } from './db.js';
import { SqliteExportStore } from './export-store.js';
import { SqliteLoginStore } from './login-store.js';
import { SqliteNotificationRepo } from './notification-repo.js';
import { SqliteEmployeeRepo, SqliteHolidayRepo, SqliteHrDataWriter, SqliteLeaveRepo } from './reference-repos.js';
import { SqliteRequestRepo } from './request-repo.js';

export interface SqliteRepos {
  db: DatabaseSync;
  repos: AppRepos;
  outbox: NotificationOutbox;
  writer: HrDataWriter;
  exportReader: ExportReader;
  loginStore: LoginStore;
}

/** Mở DB (`create` chuyển cho `openDatabase`), tạo `exportsDir` nếu chưa có, rồi dựng mọi repo. */
export function createSqliteRepos(o: {
  dbFile: string;
  exportsDir: string;
  baseUrl: string;
  clock: Clock;
  create?: boolean;
}): SqliteRepos {
  const db = openDatabase(o.dbFile, { create: o.create });
  mkdirSync(o.exportsDir, { recursive: true });
  const notifications = new SqliteNotificationRepo(db, o.clock);
  const exportStore = new SqliteExportStore(db, o.exportsDir, o.baseUrl, o.clock);
  return {
    db,
    repos: {
      employees: new SqliteEmployeeRepo(db),
      leaves: new SqliteLeaveRepo(db),
      holidays: new SqliteHolidayRepo(db),
      attendance: new SqliteAttendanceRepo(db),
      requests: new SqliteRequestRepo(db, o.clock),
      logs: new SqliteAdjustmentLogRepo(db),
      botState: new SqliteBotStateRepo(db, o.clock),
      notifications,
      exportStore,
    },
    outbox: notifications,
    writer: new SqliteHrDataWriter(db),
    exportReader: exportStore,
    loginStore: new SqliteLoginStore(db),
  };
}
