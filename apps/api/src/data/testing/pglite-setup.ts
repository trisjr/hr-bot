// globalSetup của vitest: dựng một DB PGlite đã chạy migration rồi ghi ra file, để mỗi file test nạp lại
// thay vì tự initdb và chạy migration (chậm, dễ quá timeout khi cả bộ test chạy song song).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { TestProject } from 'vitest/node';
import { pgliteDatabase } from './pglite-database.js';
import { migrate } from '../postgres/migrations.js';

declare module 'vitest' {
  export interface ProvidedContext {
    pgliteTemplate: string;
  }
}

export default async function setup(project: TestProject): Promise<() => void> {
  const dir = mkdtempSync(join(tmpdir(), 'hr-portal-pglite-'));
  const file = join(dir, 'template.tar');
  const pg = await PGlite.create();
  await migrate(pgliteDatabase(pg));
  writeFileSync(file, new Uint8Array(await (await pg.dumpDataDir('none')).arrayBuffer()));
  await pg.close();
  project.provide('pgliteTemplate', file);
  return () => rmSync(dir, { recursive: true, force: true });
}
