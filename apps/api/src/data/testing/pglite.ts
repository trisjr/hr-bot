// Chỉ test dùng: mỗi lần gọi một DB PGlite riêng đã chạy migration.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { inject } from 'vitest';
import type { Database } from '../postgres/db.js';
import { pgliteDatabase } from './pglite-database.js';

let template: Promise<PGlite> | undefined;

/** Nạp bản mẫu do `pglite-setup.ts` dựng (một lần mỗi file test), các lần sau chỉ clone. */
export async function openTestDatabase(): Promise<Database> {
  template ??= PGlite.create({ loadDataDir: new Blob([readFileSync(inject('pgliteTemplate'))]) });
  return pgliteDatabase(await (await template).clone());
}
