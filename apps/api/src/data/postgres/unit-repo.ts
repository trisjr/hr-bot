import type { CatalogUnit } from '../../shared/model/unit.js';
import type { UnitRepo } from '../../shared/ports/repos.js';
import type { Database } from './db.js';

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
}
