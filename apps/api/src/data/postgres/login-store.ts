import type { LoginStore } from '../../shared/ports/login.js';
import type { Database } from './db.js';

/** Bảng `login_tokens` (chỉ lưu SHA-256 của token) và `login_attempts`. */
export class PgLoginStore implements LoginStore {
  constructor(private readonly db: Database) {}

  replaceToken(email: string, tokenHash: string, expiresAt: Date, now: Date): Promise<void> {
    return this.db.transaction(async (tx) => {
      await tx.query('DELETE FROM login_tokens WHERE email = $1 AND used_at IS NULL', [email]);
      await tx.query(
        'INSERT INTO login_tokens (token_hash, email, expires_at, used_at, created_at) VALUES ($1, $2, $3, NULL, $4)',
        [tokenHash, email, expiresAt, now],
      );
    });
  }

  async consume(tokenHash: string, now: Date): Promise<string | null> {
    // Một câu UPDATE ... RETURNING: hai request cùng token chỉ một cái nhận được email.
    const { rows } = await this.db.query<{ email: string }>(
      `UPDATE login_tokens SET used_at = $1
       WHERE token_hash = $2 AND used_at IS NULL AND expires_at > $1
       RETURNING email`,
      [now, tokenHash],
    );
    return rows[0]?.email ?? null;
  }

  async countAttempts(scope: 'email' | 'ip', key: string, since: Date): Promise<number> {
    const { rows } = await this.db.query<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM login_attempts WHERE scope = $1 AND key = $2 AND at >= $3',
      [scope, key, since],
    );
    return rows[0]!.n;
  }

  async recordAttempt(scope: 'email' | 'ip', key: string, at: Date): Promise<void> {
    await this.db.query('INSERT INTO login_attempts (scope, key, at) VALUES ($1, $2, $3)', [scope, key, at]);
  }

  prune(before: Date): Promise<void> {
    return this.db.transaction(async (tx) => {
      await tx.query('DELETE FROM login_tokens WHERE created_at < $1', [before]);
      await tx.query('DELETE FROM login_attempts WHERE at < $1', [before]);
    });
  }
}
