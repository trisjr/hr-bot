import type { LogworkCategory } from '../../shared/model/logwork.js';
import type { LogworkCategoryRepo } from '../../shared/ports/repos.js';
import { integerIdOf } from './codec.js';
import type { Database } from './db.js';

interface Row {
  id: number;
  name: string;
  active: boolean;
}

const UNIQUE_VIOLATION = '23505';

const toCategory = (r: Row): LogworkCategory => ({ id: String(r.id), name: r.name, active: r.active });

export class PgLogworkCategoryRepo implements LogworkCategoryRepo {
  constructor(private readonly db: Database) {}

  async list(): Promise<LogworkCategory[]> {
    const { rows } = await this.db.query<Row>('SELECT id, name, active FROM logwork_categories ORDER BY position, id');
    return rows.map(toCategory);
  }

  async add(name: string): Promise<LogworkCategory | null> {
    const { rows } = await this.db.query<Row>(
      `INSERT INTO logwork_categories (name, active, position)
       SELECT $1, true, COALESCE(MAX(position), 0) + 1 FROM logwork_categories
       ON CONFLICT (lower(name)) DO NOTHING
       RETURNING id, name, active`,
      [name],
    );
    return rows[0] ? toCategory(rows[0]) : null;
  }

  async update(id: string, patch: { name?: string; active?: boolean }): Promise<LogworkCategory | 'not-found' | 'duplicate'> {
    const key = integerIdOf(id);
    if (key === null) return 'not-found';
    return this.db.transaction(async (tx) => {
      const current = await tx.query<Row>('SELECT id, name, active FROM logwork_categories WHERE id = $1 FOR UPDATE', [key]);
      if (current.rows.length === 0) return 'not-found';
      if (patch.name !== undefined) {
        const taken = await tx.query('SELECT 1 FROM logwork_categories WHERE lower(name) = lower($1) AND id <> $2', [patch.name, key]);
        if (taken.rows.length > 0) return 'duplicate';
      }
      const { rows } = await tx.query<Row>(
        `UPDATE logwork_categories SET name = COALESCE($2, name), active = COALESCE($3, active)
         WHERE id = $1 RETURNING id, name, active`,
        [key, patch.name ?? null, patch.active ?? null],
      );
      return toCategory(rows[0]!);
    }).catch((e: unknown) => {
      // Lượt khác vừa lấy cùng tên sau bước kiểm tra: index unique chặn lại.
      if ((e as { code?: unknown }).code === UNIQUE_VIOLATION) return 'duplicate' as const;
      throw e;
    });
  }

  async reorder(ids: string[]): Promise<boolean> {
    const keys = ids.map(integerIdOf);
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: number }>('SELECT id FROM logwork_categories FOR UPDATE');
      const all = new Set(rows.map((r) => r.id));
      if (keys.length !== all.size || new Set(keys).size !== keys.length || !keys.every((k) => k !== null && all.has(k))) {
        return false;
      }
      for (const [i, k] of keys.entries()) {
        await tx.query('UPDATE logwork_categories SET position = $2 WHERE id = $1', [k, i + 1]);
      }
      return true;
    });
  }
}
