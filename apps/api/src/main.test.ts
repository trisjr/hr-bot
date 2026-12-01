import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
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

test('production chưa có hr-bot.db thì dừng với exit code 1, chỉ cách tạo bằng import:hr, không tạo DB', { timeout: 20_000 }, () => {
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
      DATA_DIR: dataDir,
    },
    encoding: 'utf8',
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('import:hr');
  expect(existsSync(path.join(dataDir, 'hr-bot.db'))).toBe(false);
});
