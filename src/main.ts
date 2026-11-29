import { App } from '@microsoft/teams.apps';
import { createTransport, registerHandlers } from './bot/app.js';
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
const app = new App({
  clientId: config.entra.clientId,
  clientSecret: config.entra.clientSecret,
  tenantId: config.entra.tenantId,
});
const transport = createTransport(app);
const service = await buildService(config, { graph: createGraphClient(config, clock), transport, clock });

// Cache phải đầy trước lượt bấm đầu tiên (Q11): làm mới xong mới mở cổng.
await service.cache.refresh();
registerHandlers(app, service.deps, transport);
await app.start(config.port);
service.logger.info('Bot đã mở cổng', { port: config.port, appEnv: config.appEnv, now: clock.now().toISOString() });

await service.jobs.bootstrap();
service.jobs.start();

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  service.logger.info('Đang dừng', { signal });
  await service.jobs.stop();
  await app.stop();
  process.exit(0);
}
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
