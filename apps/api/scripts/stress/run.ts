// Stress test trên SQLite (UAT #7). Chạy: `pnpm stress [--date YYYY-MM-DD]`.
//
// Ghi vào một file DB tạm trong thư mục tạm của hệ điều hành, xóa khi xong. Nhân viên STRESS-01..25 và nhật ký thẻ chỉ
// nằm trong bộ nhớ; không gửi thẻ đi đâu; không gọi ClickUp.
// Định nghĩa "lượt" và thước đo: tests/uat/README.md.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteRepos } from '../../src/data/sqlite/index.js';
import { systemClock } from '../../src/shared/clock.js';
import { ConfigError, loadConfig } from '../../src/shared/config.js';
import { addDays, localDateOf, parseLocalDate, type LocalDate } from '../../src/shared/time.js';
import { findFreshWorkDate, formatReport, runStress, stressDeps, stressIdentities } from './stress.js';

/** Không có `--date` thì tìm ngày làm việc trống từ khoảng 10 năm sau ngày chạy. */
const DEFAULT_OFFSET_DAYS = 3653;

function dateArg(argv: string[]): LocalDate | null {
  const i = argv.indexOf('--date');
  if (i === -1) return null;
  const value = argv[i + 1];
  if (value === undefined) throw new Error('--date cần giá trị YYYY-MM-DD');
  return parseLocalDate(value);
}

async function main(dir: string): Promise<boolean> {
  const config = loadConfig(process.env);
  const dbFile = join(dir, 'hr-bot.db');
  const sqlite = createSqliteRepos({
    dbFile,
    exportsDir: join(dir, 'exports'),
    baseUrl: config.site.baseUrl,
    clock: systemClock,
    create: true,
  });
  try {
    const shared = stressIdentities(systemClock, config.goLiveDate);
    const deps = stressDeps(sqlite.repos, shared, {
      clock: systemClock,
      config,
      logger: {
        info: (msg, meta) => console.log(msg, JSON.stringify(meta ?? {})),
        error: (msg, meta) => console.error(msg, JSON.stringify(meta ?? {})),
      },
    });
    const workDate =
      dateArg(process.argv.slice(2)) ??
      (await findFreshWorkDate(deps, addDays(localDateOf(systemClock.now()), DEFAULT_OFFSET_DAYS)));
    console.log(`DB tạm ${dbFile}, ngày làm việc ${workDate}.`);

    const report = await runStress([deps], workDate);
    console.log(formatReport(report));
    return report.ok;
  } finally {
    sqlite.db.close();
  }
}

const dir = mkdtempSync(join(tmpdir(), 'hr-bot-stress-'));
try {
  process.exitCode = (await main(dir)) ? 0 : 1;
} catch (e) {
  if (!(e instanceof ConfigError)) throw e;
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
