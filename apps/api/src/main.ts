import { existsSync } from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { createGraphClient } from './data/index.js';
import { createServer, webDistDir } from './server.js';
import { buildService } from './service.js';
import { clockFromConfig } from './shared/clock.js';
import { ConfigError, loadConfig, type Config } from './shared/config.js';
import { createEntraAuth } from './site/auth.js';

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
const service = await buildService(config, { graph: createGraphClient(config, clock), clock });

// Cache phải đầy trước slot đầu tiên (Q11) và trước khi site nhận request.
await service.cache.refresh();
const distDir = webDistDir(process.env);
// Thiếu bản build không chặn khởi động: bot và API vẫn chạy, chỉ các trang web trả 503.
if (!existsSync(path.join(distDir, 'index.html'))) {
  service.logger.error('Chưa có bản build của web, các trang sẽ trả 503', { distDir });
}
const server = serve({
  fetch: createServer(service.siteDeps, createEntraAuth(config.entra), { distDir }).fetch,
  port: config.port,
});
service.logger.info('Service đã khởi động', { appEnv: config.appEnv, now: clock.now().toISOString() });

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
  await service.jobs.stop();
  process.exit(0);
}
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
