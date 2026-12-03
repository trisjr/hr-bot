import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';

// tsx biên dịch nguội mất ~2 s một mình, lâu hơn khi cả bộ test chạy song song: timeout mặc định 5 s không đủ.
test('thiếu cấu hình thì service dừng với exit code 1 và báo tên biến', { timeout: 20_000 }, () => {
  const result = spawnSync('node_modules/.bin/tsx', ['src/main.ts'], {
    env: { PATH: process.env.PATH },
    encoding: 'utf8',
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('APP_ENV');
});

// DB chưa có schema thì dừng và chỉ cách tạo bằng import:hr: xem migrate với `create: false` trong data/postgres/db.test.ts.
test('production không kết nối được Postgres thì dừng với exit code 1', { timeout: 20_000 }, () => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'hr-bot-main-'));
  const result = spawnSync('node_modules/.bin/tsx', ['src/main.ts'], {
    env: {
      PATH: process.env.PATH,
      APP_ENV: 'production',
      GO_LIVE_DATE: '2026-12-07',
      SITE_BASE_URL: 'https://hr.example.com',
      SESSION_SECRET: 's'.repeat(32),
      OWNER_EMAIL: 'owner@tenomad.com',
      CLICKUP_API_TOKEN: 'token',
      CLICKUP_TEAM_ID: 'team',
      NOTIFY_FLOW_URLS: 'https://flow.example.com/a',
      NOTIFY_FLOW_SECRET: 'flow-secret',
      NOTIFY_ADMIN_CHAT_ID: '19:admins@thread.v2',
      DATA_DIR: dataDir,
      DATABASE_URL: 'postgres://hr:pw@127.0.0.1:1/hr_bot',
    },
    encoding: 'utf8',
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('ECONNREFUSED');
});
