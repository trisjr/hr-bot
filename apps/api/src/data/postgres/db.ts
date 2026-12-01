import pg from 'pg';

export interface QueryResult<T> {
  rows: T[];
  /** Số dòng câu lệnh ghi đã đụng tới. */
  rowCount: number;
}

/** Chạy câu SQL tham số `$1, $2, ...`. `exec` chạy nhiều câu không tham số (migration). */
export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(text: string): Promise<void>;
}

/**
 * Kết nối DB. Cột `date` đọc ra chuỗi `YYYY-MM-DD`, `timestamptz` ra `Date`, `jsonb` ra giá trị đã parse.
 * Production dùng `connectPostgres`; test dùng PGlite (`src/data/testing/pglite.ts`).
 */
export interface Database extends Queryable {
  /** Chạy `fn` trong một giao dịch; `fn` ném lỗi thì rollback rồi ném lại. */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const DATE_OID = 1082;

function queryable(c: pg.Pool | pg.PoolClient): Queryable {
  return {
    async query<T>(text: string, params?: unknown[]) {
      const r = await c.query<T & pg.QueryResultRow>(text, params);
      return { rows: r.rows as T[], rowCount: r.rowCount ?? 0 };
    },
    async exec(text) {
      await c.query(text);
    },
  };
}

export function connectPostgres(url: string): Database {
  const types = new pg.TypeOverrides();
  types.setTypeParser(DATE_OID, (v: string) => v);
  const pool = new pg.Pool({ connectionString: url, types });
  return {
    ...queryable(pool),
    async transaction(fn) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query('BEGIN');
        const result = await fn(queryable(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {
          broken = true;
        });
        throw err;
      } finally {
        // Rollback lỗi thì bỏ kết nối thay vì trả về pool.
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

/** `INSERT ... ON CONFLICT (key) DO UPDATE` ghi đè mọi cột còn lại. */
export function upsertSql(table: string, key: string, columns: readonly string[]): string {
  const values = columns.map((_, i) => `$${i + 1}`).join(', ');
  const updates = columns
    .filter((c) => c !== key)
    .map((c) => `${c} = EXCLUDED.${c}`)
    .join(', ');
  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values}) ON CONFLICT (${key}) DO UPDATE SET ${updates}`;
}
