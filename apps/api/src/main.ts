import { serve } from '@hono/node-server';
import { createGraphClient } from './data/index.js';
import { buildService } from './service.js';
import { clockFromConfig } from './shared/clock.js';
import { ConfigError, loadConfig, type Config } from './shared/config.js';
import { createSite } from './site/app.js';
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
const server = serve({
  fetch: createSite(service.siteDeps, createEntraAuth(config.entra)).fetch,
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
