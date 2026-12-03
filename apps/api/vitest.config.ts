import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'tests/**/*.test.ts'],
    // Múi giờ cố định cho mọi cách chạy, kể cả `vitest run <file>` không qua `pnpm test`.
    env: { TZ: 'UTC' },
    globalSetup: ['src/data/testing/pglite-setup.ts'],
    // Test chạy PGlite (UAT, stress, db) vượt 5 giây mặc định khi cả bộ chạy song song.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
