// Chỉ test dùng. Chữ ký `createHarness` cố định: jobs, UAT và stress cùng dùng.
import { FIXTURE_EMPLOYEES, SHIFTS, aadOf, conversationOf, type TestLogger } from '../../bot/testing/fixtures.js';
import type { BotDeps } from '../../bot/deps.js';
import { LoggingCardSender } from '../../bot/logging-card-sender.js';
import { attendanceRules } from '../../domain/index.js';
import { createMonthlyExporter } from '../../export/index.js';
import { createReportBuilder, createReportDatasetLoader } from '../../reports/index.js';
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { FakeLogworkSource } from '../../shared/fakes/fake-logwork-source.js';
import { InMemoryExportStore } from '../../shared/fakes/in-memory-export-store.js';
import { createInMemoryRepos } from '../../shared/fakes/in-memory-repos.js';
import { RecordingCardSender } from '../../shared/fakes/recording-card-sender.js';
import type { Employee } from '../../shared/model/employee.js';
import type { ShiftConfig } from '../../shared/ports/attendance-rules.js';
import { parseLocalDate, type LocalDate } from '../../shared/time.js';
import { createJobs } from '../index.js';
import type { JobDeps, Jobs } from '../types.js';

export interface HarnessOptions {
  /** Giờ khởi đầu của `FakeClock`. */
  now: Date;
  /** Mặc định 2026-12-01, như `makeTestDeps` của `src/bot/testing`. */
  goLiveDate?: LocalDate;
  shifts?: ShiftConfig;
  /** Mặc định `FIXTURE_EMPLOYEES`. Mọi người đã cài app (có conversation). */
  employees?: Omit<Employee, 'id'>[];
  /** Mặc định `'conv-ceo'`; `null` thì báo cáo CEO chỉ gửi chat 1-1. */
  ceoConversationId?: string | null;
}

export const HARNESS_ADMIN_CONVERSATION = 'conv-admin-group';

/**
 * Dựng cả hệ thống trên bộ nhớ, dùng domain, báo cáo và exporter **thật**. `cards` là `LoggingCardSender`
 * bọc `recorder`, nên nhật ký thẻ (`repos.botState`) và danh sách `recorder.sent` luôn khớp nhau.
 *
 * `repos` là repo gốc: dùng `repos.leaves.seed/update/remove` để giả lập HR sửa SharePoint.
 */
export function createHarness(options: HarnessOptions) {
  const clock = new FakeClock(options.now);
  const repos = createInMemoryRepos(clock);
  const people = repos.employees.seed(options.employees ?? FIXTURE_EMPLOYEES);
  for (const e of people) {
    void repos.botState.upsertConversation({
      aadObjectId: aadOf(e.personnelId),
      upn: e.email,
      personnelId: e.personnelId,
      conversationId: conversationOf(e.personnelId),
      reference: { conversation: { id: conversationOf(e.personnelId) } },
    });
  }
  const exportStore = new InMemoryExportStore();
  const recorder = new RecordingCardSender(clock);
  const cards = new LoggingCardSender(recorder, repos.botState);
  const logwork = new FakeLogworkSource();
  const rules = attendanceRules;
  const shifts = options.shifts ?? SHIFTS;
  const goLiveDate = options.goLiveDate ?? parseLocalDate('2026-12-01');
  const lines: string[] = [];
  const logger: TestLogger = {
    lines,
    info: (msg, meta) => lines.push(`INFO ${msg} ${JSON.stringify(meta ?? {})}`),
    error: (msg, meta) => lines.push(`ERROR ${msg} ${JSON.stringify(meta ?? {})}`),
  };
  const config: BotDeps['config'] = {
    shifts,
    goLiveDate,
    reports: {
      adminConversationId: HARNESS_ADMIN_CONVERSATION,
      ceoConversationId: options.ceoConversationId === undefined ? 'conv-ceo' : options.ceoConversationId,
    },
  };
  const loader = createReportDatasetLoader(repos);
  const exporter = createMonthlyExporter({ loader, rules, shifts, goLiveDate, store: exportStore });

  // Luồng 1 thay `repos` ở đây bằng repo bọc cache thật và `refreshCache` bằng `cache.refresh`.
  const jobDeps: JobDeps = {
    clock,
    rules,
    logwork,
    cards,
    exporter,
    logger,
    employees: repos.employees,
    leaves: repos.leaves,
    holidays: repos.holidays,
    attendance: repos.attendance,
    requests: repos.requests,
    logs: repos.logs,
    botState: repos.botState,
    config,
    reports: createReportBuilder({ rules, shifts }),
    loader,
    refreshCache: () => Promise.resolve(),
  };

  const harness = {
    clock,
    repos,
    people,
    exportStore,
    recorder,
    cards,
    logwork,
    rules,
    logger,
    config,
    jobDeps,
    jobs: createJobs(jobDeps),
    /** Handler dùng bản này; `rescanLeaves` luôn trỏ tới `harness.jobs` hiện tại. */
    botDeps: undefined as unknown as BotDeps,
    /** Giả lập process khởi động lại: Jobs mới (`ran` rỗng) trên cùng repo và nhật ký thẻ. */
    restart(): Jobs {
      harness.jobs = createJobs(jobDeps);
      return harness.jobs;
    },
  };
  harness.botDeps = { ...jobDeps, rescanLeaves: () => harness.jobs.rescanLeaves() };
  return harness;
}

export type Harness = ReturnType<typeof createHarness>;
