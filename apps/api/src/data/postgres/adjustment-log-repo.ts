import type { AdjustmentLog, AdjustmentSource } from '../../shared/model/adjustment-log.js';
import type { AdjustmentLogRepo } from '../../shared/ports/repos.js';
import { addDays, instantAt, parseLocalTime, type LocalDate } from '../../shared/time.js';
import type { Database } from './db.js';

interface Row {
  id: number;
  at: Date;
  actor: string;
  subject: string;
  source: string;
  record_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
}

const MIDNIGHT = parseLocalTime('00:00');

export class PgAdjustmentLogRepo implements AdjustmentLogRepo {
  constructor(private readonly db: Database) {}

  append(entries: Omit<AdjustmentLog, 'id'>[]): Promise<void> {
    return this.db.transaction(async (tx) => {
      for (const e of entries) {
        await tx.query(
          `INSERT INTO adjustment_logs (at, actor, subject, source, record_id, field, old_value, new_value, reason)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [e.at, e.actor, e.subject, e.source, e.recordId, e.field, e.oldValue, e.newValue, e.reason],
        );
      }
    });
  }

  /** Lọc theo ngày VN của `at`: từ 00:00 ngày `from` tới trước 00:00 ngày sau `to`. */
  async listInRange(from: LocalDate, to: LocalDate): Promise<AdjustmentLog[]> {
    const { rows } = await this.db.query<Row>('SELECT * FROM adjustment_logs WHERE at >= $1 AND at < $2 ORDER BY id', [
      instantAt(from, MIDNIGHT),
      instantAt(addDays(to, 1), MIDNIGHT),
    ]);
    return rows.map((r) => ({
      id: String(r.id),
      at: r.at,
      actor: r.actor,
      subject: r.subject,
      source: r.source as AdjustmentSource,
      recordId: r.record_id,
      field: r.field,
      oldValue: r.old_value,
      newValue: r.new_value,
      reason: r.reason,
    }));
  }
}
