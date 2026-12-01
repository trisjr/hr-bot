import type { DatabaseSync } from 'node:sqlite';
import type { AdjustmentLog, AdjustmentSource } from '../../shared/model/adjustment-log.js';
import type { AdjustmentLogRepo } from '../../shared/ports/repos.js';
import { addDays, instantAt, parseLocalTime, type LocalDate } from '../../shared/time.js';
import { fromIso, iso } from './codec.js';
import { transaction } from './db.js';

interface Row {
  id: number;
  at: string;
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

export class SqliteAdjustmentLogRepo implements AdjustmentLogRepo {
  constructor(private readonly db: DatabaseSync) {}

  append(entries: Omit<AdjustmentLog, 'id'>[]): Promise<void> {
    return Promise.resolve().then(() =>
      transaction(this.db, () => {
        const insert = this.db.prepare(
          `INSERT INTO adjustment_logs (at, actor, subject, source, record_id, field, old_value, new_value, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const e of entries) {
          insert.run(iso(e.at), e.actor, e.subject, e.source, e.recordId, e.field, e.oldValue, e.newValue, e.reason);
        }
      }),
    );
  }

  /** Lọc theo ngày VN của `at`: từ 00:00 ngày `from` tới trước 00:00 ngày sau `to`. */
  listInRange(from: LocalDate, to: LocalDate): Promise<AdjustmentLog[]> {
    const start = iso(instantAt(from, MIDNIGHT));
    const end = iso(instantAt(addDays(to, 1), MIDNIGHT));
    const rows = this.db
      .prepare('SELECT * FROM adjustment_logs WHERE at >= ? AND at < ? ORDER BY id')
      .all(start, end) as unknown as Row[];
    return Promise.resolve(
      rows.map((r) => ({
        id: String(r.id),
        at: fromIso(r.at)!,
        actor: r.actor,
        subject: r.subject,
        source: r.source as AdjustmentSource,
        recordId: r.record_id,
        field: r.field,
        oldValue: r.old_value,
        newValue: r.new_value,
        reason: r.reason,
      })),
    );
  }
}
