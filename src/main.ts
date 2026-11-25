import { ConfigError, loadConfig } from './shared/config.js';

try {
  const config = loadConfig(process.env);
  console.log(`config ok (APP_ENV=${config.appEnv})`);
} catch (e) {
  if (e instanceof ConfigError) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
