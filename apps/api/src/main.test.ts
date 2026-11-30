import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

test('thiếu cấu hình thì service dừng với exit code 1 và báo tên biến', () => {
  const result = spawnSync('node_modules/.bin/tsx', ['src/main.ts'], {
    env: { PATH: process.env.PATH },
    encoding: 'utf8',
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('ENTRA_TENANT_ID');
});
