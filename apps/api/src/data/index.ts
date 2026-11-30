import type { Config } from '../shared/config.js';
import type { Clock } from '../shared/ports/clock.js';
import type { ExportStore } from '../shared/ports/export-store.js';
import type {
  AdjustmentLogRepo,
  AttendanceRepo,
  BotStateRepo,
  EmployeeRepo,
  HolidayRepo,
  LeaveRepo,
  NotificationRepo,
  RequestRepo,
} from '../shared/ports/repos.js';
import { SharePointAdjustmentLogRepo } from './adjustment-log-repo.js';
import { SharePointAttendanceRepo } from './attendance-repo.js';
import { SharePointBotStateRepo } from './bot-state-repo.js';
import { SharePointExportStore } from './export-store.js';
import { GraphClient } from './graph/graph-client.js';
import { createClientSecretTokenProvider } from './graph/token.js';
import { ListStore, resolveListIds } from './list-store.js';
import { SharePointNotificationRepo } from './notification-repo.js';
import { SharePointEmployeeRepo, SharePointHolidayRepo, SharePointLeaveRepo } from './reference-repos.js';
import { SharePointRequestRepo } from './request-repo.js';
import { SCHEMA, type ListName } from './schema.js';

export { ExportNameConflictError } from './export-store.js';
export { GraphClient, GraphError } from './graph/graph-client.js';
export { ConcurrencyError } from './list-store.js';

export interface SharePointDeps {
  graph: GraphClient;
  siteId: string;
  clock: Clock;
  /** Cảnh báo dòng HR nhập sai (C23), ghi vào log của service. */
  warn: (message: string) => void;
}

export interface SharePointRepos {
  employees: EmployeeRepo;
  leaves: LeaveRepo;
  holidays: HolidayRepo;
  attendance: AttendanceRepo;
  requests: RequestRepo;
  logs: AdjustmentLogRepo;
  botState: BotStateRepo;
  notifications: NotificationRepo;
  exportStore: ExportStore;
}

/** Tra ID các list một lần. Site thiếu list thì reject, để service không khởi động. */
export async function createSharePointRepos(d: SharePointDeps): Promise<SharePointRepos> {
  const ids = await resolveListIds(d.graph, d.siteId);
  const store = (name: ListName) => new ListStore(d.graph, d.siteId, ids[name], SCHEMA[name]);
  return {
    employees: new SharePointEmployeeRepo(store('HR_Employees'), d.warn),
    leaves: new SharePointLeaveRepo(store('HR_Leaves'), d.warn),
    holidays: new SharePointHolidayRepo(store('HR_Holidays'), d.warn),
    attendance: new SharePointAttendanceRepo(store('HR_Attendance_Records'), d.clock),
    requests: new SharePointRequestRepo(store('HR_Requests'), d.clock),
    logs: new SharePointAdjustmentLogRepo(store('HR_Adjustment_Logs'), d.clock),
    botState: new SharePointBotStateRepo(store('HR_Bot_State'), d.clock),
    notifications: new SharePointNotificationRepo(store('HR_Notifications'), d.clock, d.warn),
    exportStore: new SharePointExportStore(d.graph, d.siteId, ids.HR_Exports),
  };
}

/** Graph client thật: client credentials, `fetch` của Node, chờ bằng `setTimeout`. */
export function createGraphClient(config: Pick<Config, 'entra'>, clock: Clock): GraphClient {
  return new GraphClient({
    fetch: globalThis.fetch,
    token: createClientSecretTokenProvider(config.entra),
    clock,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
}
