import type { DatabaseSync } from 'node:sqlite';
import type { LoginStore } from '../../shared/ports/login.js';
import { iso } from './codec.js';
import { transaction } from './db.js';

/** Bảng `login_tokens` (chỉ lưu SHA-256 của token) và `login_attempts`. */
export class SqliteLoginStore implements LoginStore {
  constructor(private readonly db: DatabaseSync) {}

  replaceToken(email: string, tokenHash: string, expiresAt: Date, now: Date): Promise<void> {
    return Promise.resolve().then(() =>
      transaction(this.db, () => {
        this.db.prepare('DELETE FROM login_tokens WHERE email = ? AND used_at IS NULL').run(email);
        this.db
          .prepare('INSERT INTO login_tokens (token_hash, email, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)')
          .run(tokenHash, email, iso(expiresAt), iso(now));
      }),
    );
  }

  consume(tokenHash: string, now: Date): Promise<string | null> {
    return Promise.resolve().then(() => {
      // Một câu UPDATE ... RETURNING: hai request cùng token chỉ một cái nhận được email.
      const row = this.db
        .prepare(
          `UPDATE login_tokens SET used_at = ?
           WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
           RETURNING email`,
        )
        .get(iso(now), tokenHash, iso(now)) as { email: string } | undefined;
      return row?.email ?? null;
    });
  }

  countAttempts(scope: 'email' | 'ip', key: string, since: Date): Promise<number> {
    return Promise.resolve().then(() => {
      const row = this.db
        .prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE scope = ? AND key = ? AND at >= ?')
        .get(scope, key, iso(since)) as { n: number };
      return row.n;
    });
  }

  recordAttempt(scope: 'email' | 'ip', key: string, at: Date): Promise<void> {
    return Promise.resolve().then(() => {
      this.db.prepare('INSERT INTO login_attempts (scope, key, at) VALUES (?, ?, ?)').run(scope, key, iso(at));
    });
  }

  prune(before: Date): Promise<void> {
    return Promise.resolve().then(() =>
      transaction(this.db, () => {
        this.db.prepare('DELETE FROM login_tokens WHERE created_at < ?').run(iso(before));
        this.db.prepare('DELETE FROM login_attempts WHERE at < ?').run(iso(before));
      }),
    );
  }
}
