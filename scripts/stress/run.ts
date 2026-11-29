// Stress test trên SharePoint thật (UAT #7, DoD P2 D9 giai đoạn B, cần E1b). Chạy: `pnpm stress [--date YYYY-MM-DD]`.
//
// Ghi vào HR_Attendance_Records, HR_Requests, HR_Adjustment_Logs của site trong `SHAREPOINT_SITE_ID`. Nhân viên STRESS-01..25
// và conversation chỉ nằm trong bộ nhớ (không ghi HR_Employees, HR_Bot_State); không gửi thẻ Teams; không gọi ClickUp.
// Script KHÔNG xóa gì: cuối báo cáo in RecordID, mã đơn đã tạo để người chạy quyết định xóa.
// Định nghĩa "lượt" và thước đo: tests/uat/README.md.
import { createGraphClient, createSharePointRepos } from '../../src/data/index.js';
import { systemClock } from '../../src/shared/clock.js';
import { ConfigError, loadConfig } from '../../src/shared/config.js';
import { addDays, localDateOf, parseLocalDate, type LocalDate } from '../../src/shared/time.js';
import { findFreshWorkDate, formatReport, runStress, stressDeps, stressIdentities } from './stress.js';

/** Không có `--date` thì tìm ngày làm việc trống từ khoảng 10 năm sau ngày chạy: xa mọi dữ liệu thật, mỗi lần chạy một ngày mới. */
const DEFAULT_OFFSET_DAYS = 3653;

function dateArg(argv: string[]): LocalDate | null {
  const i = argv.indexOf('--date');
  if (i === -1) return null;
  const value = argv[i + 1];
  if (value === undefined) throw new Error('--date cần giá trị YYYY-MM-DD');
  return parseLocalDate(value);
}

async function main(): Promise<boolean> {
  const config = loadConfig(process.env);
  const graph = createGraphClient(config, systemClock);
  const repos = await createSharePointRepos({
    graph,
    siteId: config.sharepoint.siteId,
    clock: systemClock,
    warn: (m) => console.warn(m),
  });
  const shared = await stressIdentities(systemClock, config.goLiveDate);
  const deps = stressDeps(repos, shared, {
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
  console.log(`Site ${config.sharepoint.siteId}, ngày làm việc ${workDate}.`);

  const report = await runStress([deps], workDate);
  console.log(formatReport(report));
  return report.ok;
}

try {
  process.exitCode = (await main()) ? 0 : 1;
} catch (e) {
  if (!(e instanceof ConfigError)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
