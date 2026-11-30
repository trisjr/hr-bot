import { createGraphClient } from './data/index.js';
import { buildService } from './service.js';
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
const service = await buildService(config, { graph: createGraphClient(config, clock), clock });

// Cache phải đầy trước slot đầu tiên (Q11). Site được gắn vào đây ở bước sau; hiện process chỉ chạy jobs.
await service.cache.refresh();
service.logger.info('Service đã khởi động', { appEnv: config.appEnv, now: clock.now().toISOString() });

await service.jobs.bootstrap();
service.jobs.start();

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  service.logger.info('Đang dừng', { signal });
  await service.jobs.stop();
  process.exit(0);
}
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
