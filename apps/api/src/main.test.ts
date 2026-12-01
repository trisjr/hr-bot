import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

// tsx biên dịch nguội mất ~2 s một mình, lâu hơn khi cả bộ test chạy song song: timeout mặc định 5 s không đủ.
test('thiếu cấu hình thì service dừng với exit code 1 và báo tên biến', { timeout: 20_000 }, () => {
  const result = spawnSync('node_modules/.bin/tsx', ['src/main.ts'], {
    env: { PATH: process.env.PATH },
    encoding: 'utf8',
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('ENTRA_TENANT_ID');
});
