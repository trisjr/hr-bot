/**
 * Smoke test với token thật (cần E3). Chỉ đọc.
 *
 *   pnpm tsx src/integrations/clickup/smoke.ts <clickUpUserId> [YYYY-MM-DD]
 *
 * Đọc `CLICKUP_API_TOKEN` và `CLICKUP_TEAM_ID` từ môi trường. Không in token.
 */
import { systemClock } from '../../shared/clock.js';
import { localDateOf, parseLocalDate } from '../../shared/time.js';
import { createClickUpLogworkSource } from './index.js';

async function main(): Promise<number> {
  const missing = ['CLICKUP_API_TOKEN', 'CLICKUP_TEAM_ID'].filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(`Thiếu biến môi trường: ${missing.join(', ')}`);
    return 1;
  }
  const [userId, dateArg] = process.argv.slice(2);
  if (!userId) {
    console.error('Cách dùng: pnpm tsx src/integrations/clickup/smoke.ts <clickUpUserId> [YYYY-MM-DD]');
    return 1;
  }
  const date = dateArg ? parseLocalDate(dateArg) : localDateOf(systemClock.now());

  const source = createClickUpLogworkSource({
    apiToken: process.env.CLICKUP_API_TOKEN!,
    teamId: process.env.CLICKUP_TEAM_ID!,
    clock: systemClock,
    // Không có danh sách nhân viên ở đây: dùng chính ClickUp user id làm mã nhân sự.
    employees: { list: () => Promise.resolve([{ personnelId: userId, clickUpUserId: userId }]) },
    onWarning: (message) => console.warn(`[cảnh báo] ${message}`),
  });
  const result = await source.getDailyLogwork(userId, date);

  console.log(`Ngày: ${date}`);
  console.log(`status: ${result.status}`);
  console.log(`số dòng: ${result.lines.length}`);
  console.log(`error: ${result.error ?? '(không)'}`);
  for (const line of result.lines) {
    console.log(`  [${line.time}] ${line.category} — ${line.content} (Status: ${line.status})`);
  }
  return result.status === 'Lỗi đọc' ? 2 : 0;
}

// Thoát hẳn: các bộ đếm hạn chót còn treo không được giữ tiến trình sống thêm.
process.exit(await main());
