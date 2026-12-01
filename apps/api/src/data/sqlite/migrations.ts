import type { DatabaseSync } from 'node:sqlite';
import { systemClock } from '../../shared/clock.js';
import { transaction } from './db.js';

/** Phần tử i là migration version i+1. Chỉ thêm vào cuối, không sửa migration đã phát hành. */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    personnel_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    unit TEXT,
    role TEXT NOT NULL,
    click_up_user_id TEXT,
    attendance_required INTEGER NOT NULL,
    logwork_required INTEGER NOT NULL,
    active INTEGER NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT,
    unit_history TEXT
  );
  CREATE UNIQUE INDEX employees_personnel_id ON employees (personnel_id);
  CREATE UNIQUE INDEX employees_email ON employees (lower(email));

  CREATE TABLE leaves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    personnel_id TEXT NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    half TEXT NOT NULL
  );
  CREATE UNIQUE INDEX leaves_key ON leaves (personnel_id, date, type, half);
  CREATE INDEX leaves_date ON leaves (date);

  CREATE TABLE holidays (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    name TEXT NOT NULL
  );
  CREATE UNIQUE INDEX holidays_date ON holidays (date);

  CREATE TABLE attendance_records (
    record_id TEXT PRIMARY KEY,
    work_date TEXT NOT NULL,
    personnel_id TEXT NOT NULL,
    full_name TEXT NOT NULL,
    unit TEXT,
    in_morning TEXT,
    out_morning TEXT,
    in_afternoon TEXT,
    out_afternoon TEXT,
    shift1_status TEXT,
    shift2_status TEXT,
    daily_code TEXT,
    late_minutes INTEGER NOT NULL,
    early_minutes INTEGER NOT NULL,
    shortfall_minutes INTEGER NOT NULL,
    ot_minutes INTEGER NOT NULL,
    is_compensated INTEGER NOT NULL,
    logwork_status TEXT,
    click_up_tasks TEXT,
    source_audit TEXT NOT NULL,
    flags TEXT NOT NULL
  );
  CREATE INDEX attendance_records_work_date ON attendance_records (work_date);
  CREATE INDEX attendance_records_person_date ON attendance_records (personnel_id, work_date);

  CREATE TABLE requests (
    request_id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    personnel_id TEXT NOT NULL,
    work_date TEXT NOT NULL,
    shift TEXT,
    reason TEXT NOT NULL,
    note TEXT,
    pre_notified INTEGER NOT NULL,
    status TEXT NOT NULL,
    approver TEXT,
    decided_by TEXT,
    decided_at TEXT,
    submit_deadline TEXT,
    ot_start TEXT,
    ot_end TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX requests_work_date ON requests (work_date);
  CREATE INDEX requests_status ON requests (status);

  CREATE TABLE adjustment_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    subject TEXT NOT NULL,
    source TEXT NOT NULL,
    record_id TEXT NOT NULL,
    field TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    reason TEXT
  );
  CREATE INDEX adjustment_logs_at ON adjustment_logs (at);

  CREATE TABLE bot_state (
    key TEXT PRIMARY KEY,
    work_date TEXT NOT NULL,
    card_kind TEXT NOT NULL,
    status TEXT NOT NULL,
    target TEXT NOT NULL,
    intent TEXT NOT NULL,
    conversation_id TEXT,
    activity_id TEXT,
    error TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX bot_state_work_date ON bot_state (work_date);

  CREATE TABLE notifications (
    key TEXT PRIMARY KEY,
    recipient TEXT NOT NULL,
    kind TEXT NOT NULL,
    work_date TEXT NOT NULL,
    card TEXT,
    status TEXT NOT NULL,
    error TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX notifications_due ON notifications (status, next_attempt_at);
  CREATE INDEX notifications_work_date ON notifications (work_date);

  CREATE TABLE exports (
    file_name TEXT PRIMARY KEY,
    created_at TEXT NOT NULL
  );

  CREATE TABLE login_tokens (
    token_hash TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX login_tokens_email ON login_tokens (email);

  CREATE TABLE login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL CHECK (scope IN ('email', 'ip')),
    key TEXT NOT NULL,
    at TEXT NOT NULL
  );
  CREATE INDEX login_attempts_lookup ON login_attempts (scope, key, at);
  `,
];

/** Áp các migration chưa chạy, mỗi cái một giao dịch. DB mới hơn code thì ném lỗi. */
export function migrate(db: DatabaseSync): void {
  db.exec(
    'CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)',
  );
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_version').get() as { v: number | null };
  const current = row.v ?? 0;
  if (current > MIGRATIONS.length) {
    throw new Error(
      `Cơ sở dữ liệu ở phiên bản mới hơn code (${current} > ${MIGRATIONS.length}); hãy cập nhật code.`,
    );
  }
  for (let version = current + 1; version <= MIGRATIONS.length; version++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version - 1]!);
      db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').run(
        version,
        systemClock.now().toISOString(),
      );
    });
  }
}
