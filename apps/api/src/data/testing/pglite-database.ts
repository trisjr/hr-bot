// Postgres chạy trong process (PGlite) bọc thành `Database`. Dùng cho test và `pnpm stress`, không dùng ở production.
import { PGlite, types, type PGliteInterface } from '@electric-sql/pglite';
import type { Database, Queryable } from '../postgres/db.js';

const options = { parsers: { [types.DATE]: (v: string) => v } };

function queryable(c: Pick<PGliteInterface, 'query' | 'exec'>): Queryable {
  return {
    async query<T>(text: string, params?: unknown[]) {
      const r = await c.query<T>(text, params, options);
      return { rows: r.rows, rowCount: r.affectedRows ?? 0 };
    },
    async exec(text) {
      await c.exec(text, options);
    },
  };
}

export function pgliteDatabase(pg: PGliteInterface): Database {
  return {
    ...queryable(pg),
    transaction: (fn) => pg.transaction((tx) => fn(queryable(tx))),
    close: () => pg.close(),
  };
}

/** DB trống trong bộ nhớ, chưa chạy migration. */
export async function openMemoryDatabase(): Promise<Database> {
  return pgliteDatabase(await PGlite.create());
}
