import { existsSync } from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { startBackups } from './data/sqlite/backup.js';
import { createSqliteRepos } from './data/sqlite/index.js';
import { createFlowClient, createLogOnlyFlowClient, type FlowClient } from './notify/flow-client.js';
import { createServer, webDistDir } from './server.js';
import { buildService, consoleLogger } from './service.js';
import { clockFromConfig } from './shared/clock.js';
import { ConfigError, loadConfig, type Config } from './shared/config.js';

function readConfig(): Config {
  try {
    return loadConfig(process.env);
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(e.message);
      process.exit(1);
    }
    throw e;
  }
}

const config = readConfig();
const clock = clockFromConfig(config);
const logger = consoleLogger;

const dbFile = path.join(config.data.dir, 'hr-bot.db');
const exportsDir = path.join(config.data.dir, 'exports');
// Production không tự tạo DB rỗng: chỉ `import:hr --apply` tạo file DB.
if (config.appEnv === 'production' && !existsSync(dbFile)) {
  console.error(
    `Chưa có cơ sở dữ liệu ${dbFile}. Tạo bằng: pnpm --filter @hr-bot/api import:hr --employees <file> --apply`,
  );
  process.exit(1);
}
const sqlite = createSqliteRepos({
  dbFile,
  exportsDir,
  baseUrl: config.site.baseUrl,
  clock,
  create: config.appEnv === 'development',
});

const flows: FlowClient[] = config.notify.flowUrls.map((url) =>
  createFlowClient({ url, secret: config.notify.flowSecret ?? '', clock }),
);
if (flows.length === 0) {
  logger.info('dev: không gọi flow');
  flows.push(createLogOnlyFlowClient((message, meta) => logger.info(message, { ...meta })));
}

const service = await buildService(config, {
  repos: sqlite.repos,
  outbox: sqlite.outbox,
  loginStore: sqlite.loginStore,
  exportReader: sqlite.exportReader,
  flows,
  clock,
  logger,
});

// Cache phải đầy trước slot đầu tiên (Q11) và trước khi site nhận request.
await service.cache.refresh();
const distDir = webDistDir(process.env);
// Thiếu bản build không chặn khởi động: bot và API vẫn chạy, chỉ các trang web trả 503.
if (!existsSync(path.join(distDir, 'index.html'))) {
  service.logger.error('Chưa có bản build của web, các trang sẽ trả 503', { distDir });
}
const server = serve({
  fetch: createServer(service.siteDeps, service.login, { distDir }).fetch,
  port: config.port,
});
service.logger.info('Service đã khởi động', { appEnv: config.appEnv, now: clock.now().toISOString() });

service.dispatcher.start();
const backups = startBackups({ db: sqlite.db, backupDir: config.data.backupDir, exportsDir, clock, logger });
await service.jobs.bootstrap();
service.jobs.start();

const SERVER_CLOSE_TIMEOUT_MS = 10_000;
let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  service.logger.info('Đang dừng', { signal });
  // Ngừng nhận request trước (chờ tối đa 10 giây cho request đang chạy), rồi mới dừng job.
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, SERVER_CLOSE_TIMEOUT_MS);
    server.close(() => {
      clearTimeout(timer);
      resolve();
    });
  });
  // Dừng job trước dispatcher: lượt job đang chạy có thể còn ghi thông báo và gọi `kick`.
  await service.jobs.stop();
  await service.dispatcher.stop();
  backups.stop();
  sqlite.db.close();
  process.exit(0);
}
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
