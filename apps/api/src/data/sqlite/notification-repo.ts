import type { DatabaseSync } from 'node:sqlite';
import type { NewNotification, NotificationEntry } from '../../shared/model/notification.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { NotificationOutbox, PendingNotification } from '../../shared/ports/outbox.js';
import type { NotificationRepo } from '../../shared/ports/repos.js';
import { localDateOf, type LocalDate } from '../../shared/time.js';
import { decodeJson, encodeJson, fromIso, iso } from './codec.js';

const LOGIN_LINK = 'LOGIN_LINK';

interface Row {
  key: string;
  recipient: string;
  kind: string;
  work_date: string;
  card: string | null;
  status: string;
  error: string | null;
  attempts: number;
  next_attempt_at: string;
  created_at: string;
  updated_at: string;
}

const cardOf = (r: Row): unknown => (r.card === null ? null : decodeJson<unknown>(r.card));

/**
 * Bảng `notifications`: hàng đợi gửi qua flow. Link đăng nhập (`LOGIN_LINK`) bị xóa `card`
 * khi gửi xong hoặc thành `Lỗi`, và không xuất hiện trong `listInRange` (báo cáo).
 */
export class SqliteNotificationRepo implements NotificationRepo, NotificationOutbox {
  constructor(
    private readonly db: DatabaseSync,
    private readonly clock: Clock,
  ) {}

  enqueue(n: NewNotification): Promise<void> {
    return Promise.resolve().then(() => this.insert(n.key, n.recipient, n.kind, n.workDate, n.card));
  }

  enqueueLoginLink(n: { key: string; recipient: string; card: unknown }): Promise<void> {
    return Promise.resolve().then(() =>
      this.insert(n.key, n.recipient, LOGIN_LINK, localDateOf(this.clock.now()), n.card),
    );
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<NotificationEntry[]> {
    const rows = this.db
      .prepare('SELECT * FROM notifications WHERE work_date BETWEEN ? AND ? AND kind <> ? ORDER BY created_at, key')
      .all(from, to, LOGIN_LINK) as unknown as Row[];
    return Promise.resolve(
      rows.map((r) => ({
        key: r.key,
        recipient: r.recipient,
        kind: r.kind as NotificationEntry['kind'],
        workDate: r.work_date as LocalDate,
        card: cardOf(r),
        status: r.status as NotificationEntry['status'],
        error: r.error,
        createdAt: fromIso(r.created_at)!,
        updatedAt: fromIso(r.updated_at)!,
      })),
    );
  }

  listPending(limit: number, now: Date): Promise<PendingNotification[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM notifications WHERE status = 'Chờ gửi' AND next_attempt_at <= ?
         ORDER BY kind = ? DESC, created_at, key LIMIT ?`,
      )
      .all(iso(now), LOGIN_LINK, limit) as unknown as Row[];
    return Promise.resolve(
      rows.map((r) => ({
        key: r.key,
        recipient: r.recipient,
        kind: r.kind,
        card: cardOf(r),
        attempts: r.attempts,
        createdAt: fromIso(r.created_at)!,
      })),
    );
  }

  markSent(key: string): Promise<void> {
    return Promise.resolve().then(() => {
      this.db
        .prepare(
          `UPDATE notifications SET status = 'Đã gửi', error = NULL, updated_at = ?,
             card = CASE WHEN kind = ? THEN NULL ELSE card END
           WHERE key = ?`,
        )
        .run(iso(this.clock.now()), LOGIN_LINK, key);
    });
  }

  markAttemptFailed(key: string, error: string, retryAt: Date | null): Promise<void> {
    return Promise.resolve().then(() => {
      const now = iso(this.clock.now());
      if (retryAt === null) {
        this.db
          .prepare(
            `UPDATE notifications SET status = 'Lỗi', attempts = attempts + 1, error = ?, updated_at = ?,
               card = CASE WHEN kind = ? THEN NULL ELSE card END
             WHERE key = ?`,
          )
          .run(error, now, LOGIN_LINK, key);
      } else {
        this.db
          .prepare(
            `UPDATE notifications SET attempts = attempts + 1, error = ?, next_attempt_at = ?, updated_at = ?
             WHERE key = ?`,
          )
          .run(error, iso(retryAt), now, key);
      }
    });
  }

  cancelPendingLoginLinks(recipient: string, reason: string): Promise<void> {
    return Promise.resolve().then(() => {
      this.db
        .prepare(
          `UPDATE notifications SET status = 'Lỗi', error = ?, card = NULL, updated_at = ?
           WHERE kind = ? AND status = 'Chờ gửi' AND lower(recipient) = lower(?)`,
        )
        .run(reason, iso(this.clock.now()), LOGIN_LINK, recipient);
    });
  }

  /** `key` đã có thì không làm gì. */
  private insert(key: string, recipient: string, kind: string, workDate: LocalDate, card: unknown): void {
    const now = iso(this.clock.now());
    this.db
      .prepare(
        `INSERT INTO notifications (key, recipient, kind, work_date, card, status, error, attempts,
           next_attempt_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'Chờ gửi', NULL, 0, ?, ?, ?)
         ON CONFLICT (key) DO NOTHING`,
      )
      .run(key, recipient, kind, workDate, encodeJson(card), now, now, now);
  }
}
