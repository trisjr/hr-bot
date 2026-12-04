import type { LogworkEntry, LogworkEntryFields, LogworkEntryKey } from '../../shared/model/logwork.js';
import type { LogworkEntryRepo } from '../../shared/ports/repos.js';
import type { LocalDate } from '../../shared/time.js';
import { integerIdOf as idOf } from './codec.js';
import type { Database } from './db.js';

interface Row {
  id: number;
  personnel_id: string;
  work_date: string;
  added_at: Date;
  category: string;
  content: string;
  links: string[];
}

function toEntry(r: Row): LogworkEntry {
  return {
    lineId: String(r.id),
    personnelId: r.personnel_id,
    workDate: r.work_date as LocalDate,
    addedAt: r.added_at,
    category: r.category,
    content: r.content,
    links: r.links,
  };
}

export class PgLogworkEntryRepo implements LogworkEntryRepo {
  constructor(private readonly db: Database) {}

  async listDay(personnelId: string, workDate: LocalDate): Promise<LogworkEntry[]> {
    const { rows } = await this.db.query<Row>(
      'SELECT * FROM logwork_entries WHERE personnel_id = $1 AND work_date = $2 ORDER BY added_at, id',
      [personnelId, workDate],
    );
    return rows.map(toEntry);
  }

  async listRange(personnelId: string, from: LocalDate, to: LocalDate): Promise<LogworkEntry[]> {
    const { rows } = await this.db.query<Row>(
      'SELECT * FROM logwork_entries WHERE personnel_id = $1 AND work_date BETWEEN $2 AND $3 ORDER BY work_date, added_at, id',
      [personnelId, from, to],
    );
    return rows.map(toEntry);
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<LogworkEntry[]> {
    const { rows } = await this.db.query<Row>('SELECT * FROM logwork_entries WHERE work_date BETWEEN $1 AND $2', [from, to]);
    return rows.map(toEntry);
  }

  async add(e: Omit<LogworkEntry, 'lineId'>): Promise<LogworkEntry> {
    const { rows } = await this.db.query<Row>(
      `INSERT INTO logwork_entries (personnel_id, work_date, added_at, category, content, links)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [e.personnelId, e.workDate, e.addedAt, e.category, e.content, JSON.stringify(e.links)],
    );
    return toEntry(rows[0]!);
  }

  async update(key: LogworkEntryKey, f: LogworkEntryFields): Promise<LogworkEntry | null> {
    const id = idOf(key.lineId);
    if (id === null) return null;
    const { rows } = await this.db.query<Row>(
      `UPDATE logwork_entries SET category = $4, content = $5, links = $6
       WHERE id = $1 AND personnel_id = $2 AND work_date = $3 RETURNING *`,
      [id, key.personnelId, key.workDate, f.category, f.content, JSON.stringify(f.links)],
    );
    return rows[0] ? toEntry(rows[0]) : null;
  }

  async remove(key: LogworkEntryKey): Promise<boolean> {
    const id = idOf(key.lineId);
    if (id === null) return false;
    const { rows } = await this.db.query<{ id: number }>(
      'DELETE FROM logwork_entries WHERE id = $1 AND personnel_id = $2 AND work_date = $3 RETURNING id',
      [id, key.personnelId, key.workDate],
    );
    return rows.length > 0;
  }
}
