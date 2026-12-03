// Chỉ test dùng: mỗi lần gọi một DB PGlite riêng đã chạy migration.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { inject } from 'vitest';
import type { Database } from '../postgres/db.js';
import { pgliteDatabase } from './pglite-database.js';

let template: Promise<PGlite> | undefined;

/**
 * Nạp bản mẫu do `pglite-setup.ts` dựng (một lần mỗi file test), các lần sau chỉ clone.
 * PGlite chạy trong tiến trình và trả kết quả không qua hàng đợi timer, nên một vòng lặp query không dừng sẽ chiếm
 * event loop và `testTimeout` không bao giờ chạy. Mỗi query nhường event loop một lượt để timeout vẫn cắt được test treo.
 */
export async function openTestDatabase(): Promise<Database> {
  template ??= PGlite.create({ loadDataDir: new Blob([readFileSync(inject('pgliteTemplate'))]) });
  const db = pgliteDatabase(await (await template).clone());
  const query = db.query.bind(db);
  return {
    ...db,
    async query(text, params) {
      await new Promise((resolve) => setImmediate(resolve));
      return query(text, params);
    },
  };
}
