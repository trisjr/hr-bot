// Ghép các module thành service (plan P2 mục 3). `main.ts` gọi với Graph và ClickUp thật; test gọi trên
// `src/data/testing/fake-site.ts`.
import type { BotDeps, BotLogger } from './bot/deps.js';
import { LoggingCardSender } from './bot/logging-card-sender.js';
import type { ViewDeps } from './bot/views.js';
import type { GraphClient } from './data/graph/graph-client.js';
import { createSharePointRepos } from './data/index.js';
import { attendanceRules } from './domain/index.js';
import { createMonthlyExporter } from './export/index.js';
import { createClickUpLogworkSource } from './integrations/clickup/index.js';
import { createJobs, createRepoCache, type Jobs, type RepoCache } from './jobs/index.js';
import { NotificationSender } from './notify/notification-sender.js';
import { createReportBuilder, createReportDatasetLoader } from './reports/index.js';
import { clockFromConfig } from './shared/clock.js';
import type { Config } from './shared/config.js';
import type { Clock } from './shared/ports/clock.js';
import type { LogworkSource } from './shared/ports/logwork.js';
import type { SiteDeps } from './site/deps.js';

export interface ServicePorts {
  graph: GraphClient;
  /** Mặc định: ClickUp thật theo `config.clickup`. */
  logwork?: LogworkSource;
  /** Mặc định: `clockFromConfig(config)` (giờ dev khi có `DEV_CLOCK_START`). */
  clock?: Clock;
  logger?: BotLogger;
}

export interface Service {
  /** Cho handler của site; `rescanLeaves` là của `jobs`. */
  deps: BotDeps;
  /** `deps` kèm bộ dựng báo cáo, cho `createServer`. */
  siteDeps: SiteDeps;
  jobs: Jobs;
  /** `main.ts` chờ `cache.refresh()` đầu tiên rồi mới chạy `jobs` (Q11). */
  cache: RepoCache;
  clock: Clock;
  logger: BotLogger;
}

export const consoleLogger: BotLogger = {
  info: (msg, meta) => console.log(msg, JSON.stringify(meta ?? {})),
  error: (msg, meta) => console.error(msg, JSON.stringify(meta ?? {})),
};

/**
 * Graph → repo SharePoint → cache (`HR_Employees`, `HR_Leaves`, `HR_Holidays`; G2) → domain →
 * ClickUp → báo cáo, exporter → `NotificationSender` bọc bởi `LoggingCardSender` → `createJobs` →
 * `BotDeps.rescanLeaves = jobs.rescanLeaves`. Site thiếu list thì reject (service không khởi động).
 */
export async function buildService(config: Config, ports: ServicePorts): Promise<Service> {
  const clock = ports.clock ?? clockFromConfig(config);
  const logger = ports.logger ?? consoleLogger;
  const repos = await createSharePointRepos({
    graph: ports.graph,
    siteId: config.sharepoint.siteId,
    clock,
    warn: (message) => logger.error('Dữ liệu HR nhập sai', { message }),
  });
  const cache = createRepoCache(repos, clock);
  const rules = attendanceRules;
  const { shifts, goLiveDate } = config;
  const logwork =
    ports.logwork ??
    createClickUpLogworkSource({
      apiToken: config.clickup.apiToken,
      teamId: config.clickup.teamId,
      clock,
      onWarning: (message) => logger.info('ClickUp', { message }),
    });

  // `HR_Requests`, `HR_Attendance_Records`, `HR_Adjustment_Logs` luôn đọc thẳng (design mục 5).
  const data = {
    employees: cache.employees,
    leaves: cache.leaves,
    holidays: cache.holidays,
    attendance: repos.attendance,
    requests: repos.requests,
    logs: repos.logs,
    botState: cache.botState,
  };
  const loader = createReportDatasetLoader({ ...data, notifications: repos.notifications });
  const exporter = createMonthlyExporter({ loader, rules, shifts, goLiveDate, store: repos.exportStore });
  const viewDeps: ViewDeps = {
    clock,
    rules,
    logwork,
    logger,
    ...data,
    config: { shifts, goLiveDate, site: config.site, ownerEmail: config.ownerEmail },
  };
  const cards = new LoggingCardSender(
    new NotificationSender({ employees: data.employees, notifications: repos.notifications, baseUrl: config.site.baseUrl }),
    data.botState,
  );

  const jobs = createJobs({ ...viewDeps, cards, exporter, refreshCache: () => cache.refresh() });
  const deps: BotDeps = { ...viewDeps, cards, exporter, rescanLeaves: jobs.rescanLeaves };
  const reports = createReportBuilder({ rules, shifts });
  const siteDeps: SiteDeps = { ...deps, reports, loader };
  return { deps, siteDeps, jobs, cache, clock, logger };
}
