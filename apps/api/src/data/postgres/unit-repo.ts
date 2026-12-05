import type { CatalogUnit } from '../../shared/model/unit.js';
import type { UnitRepo } from '../../shared/ports/repos.js';
import { integerIdOf } from './codec.js';
import type { Database } from './db.js';

const UNIQUE_VIOLATION = '23505';

interface Row {
  id: number;
  name: string;
  active: boolean;
}

const toUnit = (r: Row): CatalogUnit => ({ id: String(r.id), name: r.name, active: r.active });

export class PgUnitRepo implements UnitRepo {
  constructor(private readonly db: Database) {}

  async list(): Promise<CatalogUnit[]> {
    const { rows } = await this.db.query<Row>('SELECT id, name, active FROM units ORDER BY lower(name) COLLATE "C", id');
    return rows.map(toUnit);
  }

  async add(name: string): Promise<CatalogUnit | null> {
    const { rows } = await this.db.query<Row>(
      'INSERT INTO units (name, active) VALUES ($1, true) ON CONFLICT (lower(name)) DO NOTHING RETURNING id, name, active',
      [name],
    );
    return rows[0] ? toUnit(rows[0]) : null;
  }

  async rename(id: string, name: string): Promise<CatalogUnit | 'not-found' | 'duplicate'> {
    const key = integerIdOf(id);
    if (key === null) return 'not-found';
    return this.db.transaction(async (tx) => {
      const current = await tx.query<Row>('SELECT id FROM units WHERE id = $1 FOR UPDATE', [key]);
      if (current.rows.length === 0) return 'not-found';
      const taken = await tx.query('SELECT 1 FROM units WHERE lower(name) = lower($1) AND id <> $2', [name, key]);
      if (taken.rows.length > 0) return 'duplicate';
      const { rows } = await tx.query<Row>('UPDATE units SET name = $2 WHERE id = $1 RETURNING id, name, active', [key, name]);
      return toUnit(rows[0]!);
    }).catch((e: unknown) => {
      // Lượt khác vừa lấy cùng tên sau bước kiểm tra: index unique chặn lại.
      if ((e as { code?: unknown }).code === UNIQUE_VIOLATION) return 'duplicate' as const;
      throw e;
    });
  }
}
