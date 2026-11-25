/**
 * Dev runner cho bước chạy thật trên "HR Bot (Dev)" (Task 18, cần E1a). Không phải code production.
 *
 *   node --env-file=.env --import tsx src/bot/dev/run-dev.ts
 *
 * - Repo trong bộ nhớ, seed nhân viên từ `.spike/dev-employees.json` (đã gitignore, chứa email thật).
 * - ClickUp giả, exporter giả; `rescanLeaves` không làm gì.
 * - Domain: `attendanceRules` của `src/domain/index.ts` nếu đã có, ngược lại `StubRules`.
 * - Gửi thẻ: `POST http://127.0.0.1:<PORT+1>/dev/send` với body `{ personnelId?, conversationId?, intent }`.
 *
 * Không có unit test, giống spike P0; bằng chứng ghi vào "Kết quả DoD" của plan.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { App } from '@microsoft/teams.apps';
import { clockFromConfig } from '../../shared/clock.js';
import { loadConfig } from '../../shared/config.js';
import { FakeLogworkSource } from '../../shared/fakes/fake-logwork-source.js';
import { createInMemoryRepos } from '../../shared/fakes/in-memory-repos.js';
import { RecordingMonthlyExporter } from '../../shared/fakes/recording-monthly-exporter.js';
import type { Employee } from '../../shared/model/employee.js';
import type { AttendanceRules } from '../../shared/ports/attendance-rules.js';
import type { CardIntent, CardTarget } from '../../shared/ports/card-sender.js';
import { createTransport, registerHandlers } from '../app.js';
import { TeamsCardSender } from '../card-sender.js';
import type { BotDeps, BotLogger } from '../deps.js';
import { LoggingCardSender } from '../logging-card-sender.js';
import { StubRules } from '../testing/stub-rules.js';
import type { ViewDeps } from '../views.js';

const EMPLOYEES_FILE = '.spike/dev-employees.json';

const logger: BotLogger = {
  info: (msg, meta) => console.log(msg, meta ?? ''),
  error: (msg, meta) => console.error(msg, meta ?? ''),
};

async function loadRules(): Promise<AttendanceRules> {
  // Đường dẫn để trong biến: nhánh chưa có `src/domain/` vẫn typecheck được.
  const domainPath = '../../domain/index.js';
  try {
    const mod = (await import(domainPath)) as { attendanceRules?: AttendanceRules };
    if (mod.attendanceRules) {
      logger.info('Dùng attendanceRules thật của src/domain');
      return mod.attendanceRules;
    }
  } catch {
    // Chưa có domain.
  }
  logger.info('Chưa có src/domain, dùng StubRules');
  return new StubRules();
}

/** Body JSON không giữ được `Date`: đổi lại các trường thời điểm của intent. */
function reviveIntent(raw: CardIntent): CardIntent {
  return raw.kind === 'EXPLANATION' ? { ...raw, deadline: new Date(raw.deadline) } : raw;
}

const config = loadConfig(process.env);
const clock = clockFromConfig(config);
const repos = createInMemoryRepos(clock);
repos.employees.seed(JSON.parse(readFileSync(EMPLOYEES_FILE, 'utf8')) as Omit<Employee, 'id'>[]);

const app = new App({
  clientId: config.entra.clientId,
  clientSecret: config.entra.clientSecret,
  tenantId: config.entra.tenantId,
});
const transport = createTransport(app);

const viewDeps: ViewDeps = {
  clock,
  rules: await loadRules(),
  logwork: new FakeLogworkSource(),
  logger,
  ...repos,
  config: { shifts: config.shifts, goLiveDate: config.goLiveDate, reports: config.reports },
};
const deps: BotDeps = {
  ...viewDeps,
  cards: new LoggingCardSender(new TeamsCardSender(viewDeps, transport), repos.botState),
  exporter: new RecordingMonthlyExporter(),
  rescanLeaves: () => Promise.resolve(),
};

registerHandlers(app, deps, transport);

createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/dev/send') {
    res.writeHead(404).end();
    return;
  }
  let body = '';
  req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
  req.on('end', () => {
    const run = async () => {
      const input = JSON.parse(body) as { personnelId?: string; conversationId?: string; intent: CardIntent };
      const target: CardTarget = input.personnelId
        ? { kind: 'person', personnelId: input.personnelId }
        : { kind: 'conversation', conversationId: input.conversationId ?? '' };
      return deps.cards.send(target, reviveIntent(input.intent));
    };
    run().then(
      (sent) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(sent)),
      (e: unknown) => res.writeHead(500, { 'content-type': 'text/plain' }).end(String(e)),
    );
  });
}).listen(config.port + 1, '127.0.0.1');

await app.start(config.port);
logger.info(`Bot: cổng ${config.port} (/api/messages). Gửi thẻ: POST http://127.0.0.1:${config.port + 1}/dev/send`, {
  now: clock.now().toISOString(),
});
