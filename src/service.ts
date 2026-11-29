// Ghép các module thành service (plan P2 mục 3). `main.ts` gọi với Graph, Teams và ClickUp thật; test gọi trên
// `src/data/testing/fake-site.ts` với transport giả.
import { TeamsCardSender, type TeamsTransport } from './bot/card-sender.js';
import type { BotDeps, BotLogger } from './bot/deps.js';
import { LoggingCardSender } from './bot/logging-card-sender.js';
import type { ViewDeps } from './bot/views.js';
import type { GraphClient } from './data/graph/graph-client.js';
import { createSharePointRepos } from './data/index.js';
import { attendanceRules } from './domain/index.js';
import { createMonthlyExporter } from './export/index.js';
import { createClickUpLogworkSource } from './integrations/clickup/index.js';
import { createJobs, createRepoCache, type Jobs, type RepoCache } from './jobs/index.js';
import { createReportBuilder, createReportDatasetLoader } from './reports/index.js';
import { clockFromConfig } from './shared/clock.js';
import type { Config } from './shared/config.js';
import type { Clock } from './shared/ports/clock.js';
import type { LogworkSource } from './shared/ports/logwork.js';

export interface ServicePorts {
  graph: GraphClient;
  transport: TeamsTransport;
  /** Mặc định: ClickUp thật theo `config.clickup`. */
  logwork?: LogworkSource;
  /** Mặc định: `clockFromConfig(config)` (giờ dev khi có `DEV_CLOCK_START`). */
  clock?: Clock;
  logger?: BotLogger;
}

export interface Service {
  /** Cho `registerHandlers`; `rescanLeaves` là của `jobs`. */
  deps: BotDeps;
  jobs: Jobs;
  /** `main.ts` chờ `cache.refresh()` đầu tiên rồi mới mở cổng bot (Q11). */
  cache: RepoCache;
  clock: Clock;
  logger: BotLogger;
}

export const consoleLogger: BotLogger = {
  info: (msg, meta) => console.log(msg, JSON.stringify(meta ?? {})),
  error: (msg, meta) => console.error(msg, JSON.stringify(meta ?? {})),
};

/**
 * Graph → repo SharePoint → cache (`HR_Employees`, `HR_Leaves`, `HR_Holidays`, conversation; G2) → domain →
 * ClickUp → báo cáo, exporter → `TeamsCardSender` bọc bởi `LoggingCardSender` → `createJobs` →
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
  const loader = createReportDatasetLoader(data);
  const exporter = createMonthlyExporter({ loader, rules, shifts, goLiveDate, store: repos.exportStore });
  const viewDeps: ViewDeps = {
    clock,
    rules,
    logwork,
    logger,
    ...data,
    config: { shifts, goLiveDate, reports: config.reports },
  };
  const cards = new LoggingCardSender(new TeamsCardSender(viewDeps, ports.transport), data.botState);

  const jobs = createJobs({
    ...viewDeps,
    cards,
    exporter,
    reports: createReportBuilder({ rules, shifts }),
    loader,
    refreshCache: () => cache.refresh(),
  });
  const deps: BotDeps = { ...viewDeps, cards, exporter, rescanLeaves: jobs.rescanLeaves };
  return { deps, jobs, cache, clock, logger };
}
