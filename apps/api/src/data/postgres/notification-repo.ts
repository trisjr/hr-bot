import type { NewNotification, NotificationEntry } from '../../shared/model/notification.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { NotificationOutbox, PendingNotification } from '../../shared/ports/outbox.js';
import type { NotificationRepo } from '../../shared/ports/repos.js';
import { localDateOf, type LocalDate } from '../../shared/time.js';
import { decodeJson, encodeJson } from './codec.js';
import type { Database } from './db.js';

const LOGIN_LINK = 'LOGIN_LINK';

interface Row {
  key: string;
  recipient: string;
  kind: string;
  work_date: string;
  card: unknown;
  status: string;
  error: string | null;
  attempts: number;
  next_attempt_at: Date;
  created_at: Date;
  updated_at: Date;
}

const cardOf = (r: Row): unknown => (r.card === null ? null : decodeJson<unknown>(r.card));

/**
 * Bảng `notifications`: hàng đợi gửi qua flow. Link đăng nhập (`LOGIN_LINK`) bị xóa `card`
 * khi gửi xong hoặc thành `Lỗi`, và không xuất hiện trong `listInRange` (báo cáo).
 */
export class PgNotificationRepo implements NotificationRepo, NotificationOutbox {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  enqueue(n: NewNotification): Promise<void> {
    return this.insert(n.key, n.recipient, n.kind, n.workDate, n.card);
  }

  enqueueLoginLink(n: { key: string; recipient: string; card: unknown }): Promise<void> {
    return this.insert(n.key, n.recipient, LOGIN_LINK, localDateOf(this.clock.now()), n.card);
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<NotificationEntry[]> {
    const { rows } = await this.db.query<Row>(
      'SELECT * FROM notifications WHERE work_date BETWEEN $1 AND $2 AND kind <> $3 ORDER BY created_at, key COLLATE "C"',
      [from, to, LOGIN_LINK],
    );
    return rows.map((r) => ({
      key: r.key,
      recipient: r.recipient,
      kind: r.kind as NotificationEntry['kind'],
      workDate: r.work_date as LocalDate,
      card: cardOf(r),
      status: r.status as NotificationEntry['status'],
      error: r.error,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async listPending(limit: number, now: Date): Promise<PendingNotification[]> {
    const { rows } = await this.db.query<Row>(
      `SELECT * FROM notifications WHERE status = 'Chờ gửi' AND next_attempt_at <= $1
       ORDER BY kind = $2 DESC, created_at, key COLLATE "C" LIMIT $3`,
      [now, LOGIN_LINK, limit],
    );
    return rows.map((r) => ({
      key: r.key,
      recipient: r.recipient,
      kind: r.kind,
      card: cardOf(r),
      attempts: r.attempts,
      createdAt: r.created_at,
    }));
  }

  async markSent(key: string): Promise<void> {
    await this.db.query(
      `UPDATE notifications SET status = 'Đã gửi', error = NULL, updated_at = $1,
         card = CASE WHEN kind = $2 THEN NULL ELSE card END
       WHERE key = $3`,
      [this.clock.now(), LOGIN_LINK, key],
    );
  }

  async markAttemptFailed(key: string, error: string, retryAt: Date | null): Promise<void> {
    const now = this.clock.now();
    if (retryAt === null) {
      await this.db.query(
        `UPDATE notifications SET status = 'Lỗi', attempts = attempts + 1, error = $1, updated_at = $2,
           card = CASE WHEN kind = $3 THEN NULL ELSE card END
         WHERE key = $4`,
        [error, now, LOGIN_LINK, key],
      );
    } else {
      await this.db.query(
        `UPDATE notifications SET attempts = attempts + 1, error = $1, next_attempt_at = $2, updated_at = $3
         WHERE key = $4`,
        [error, retryAt, now, key],
      );
    }
  }

  async cancelPendingLoginLinks(recipient: string, reason: string): Promise<void> {
    await this.db.query(
      `UPDATE notifications SET status = 'Lỗi', error = $1, card = NULL, updated_at = $2
       WHERE kind = $3 AND status = 'Chờ gửi' AND lower(recipient) = lower($4)`,
      [reason, this.clock.now(), LOGIN_LINK, recipient],
    );
  }

  /** `key` đã có thì không làm gì. */
  private async insert(key: string, recipient: string, kind: string, workDate: LocalDate, card: unknown): Promise<void> {
    const now = this.clock.now();
    await this.db.query(
      `INSERT INTO notifications (key, recipient, kind, work_date, card, status, error, attempts,
         next_attempt_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'Chờ gửi', NULL, 0, $6, $6, $6)
       ON CONFLICT (key) DO NOTHING`,
      [key, recipient, kind, workDate, encodeJson(card), now],
    );
  }
}
