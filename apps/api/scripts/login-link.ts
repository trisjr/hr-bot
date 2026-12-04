/**
 * Lối thoát cho owner khi flow hoặc Teams lỗi: in ra link đăng nhập dùng một lần, hết hạn sau 10 phút.
 * Không gửi Teams, không tính giới hạn tốc độ. Chạy trên VPS:
 *
 *   pnpm --filter @hr-portal/api login-link <email>
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { connectPostgres } from '../src/data/postgres/db.js';
import { createPgRepos } from '../src/data/postgres/index.js';
import { systemClock } from '../src/shared/clock.js';
import { loadConfig } from '../src/shared/config.js';
import type { LoginService } from '../src/shared/ports/login.js';
import { createLoginService } from '../src/site/login-service.js';

/** Trả exit code: 0 đã in link, 1 email không được đăng nhập, 2 thiếu email. */
export async function runLoginLink(
  argv: string[],
  d: { login: LoginService; out: (s: string) => void; err: (s: string) => void },
): Promise<number> {
  const email = argv[0]?.trim() ?? '';
  if (email === '') {
    d.err('Cách dùng: login-link <email>');
    return 2;
  }
  const url = await d.login.issueLink(email);
  if (url === null) {
    d.err(`${email} không phải nhân viên Active hay OWNER_EMAIL, không cấp link.`);
    return 1;
  }
  d.out(url);
  return 0;
}

async function main(): Promise<number> {
  const config = loadConfig(process.env);
  const db = connectPostgres(config.data.databaseUrl);
  try {
    const pg = await createPgRepos({
      db,
      exportsDir: path.join(config.data.dir, 'exports'),
      baseUrl: config.site.baseUrl,
      clock: systemClock,
      create: false,
    });
    const login = createLoginService({
      store: pg.loginStore,
      outbox: pg.outbox,
      employees: pg.repos.employees,
      clock: systemClock,
      baseUrl: config.site.baseUrl,
      ownerEmail: config.ownerEmail,
    });
    return await runLoginLink(process.argv.slice(2), {
      login,
      out: (s) => console.log(s),
      err: (s) => console.error(s),
    });
  } finally {
    await db.close();
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
