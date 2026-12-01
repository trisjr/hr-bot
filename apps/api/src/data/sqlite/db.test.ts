import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { openDatabase, transaction } from './db.js';
import { MIGRATIONS, migrate } from './migrations.js';

const TABLES = [
  'adjustment_logs',
  'attendance_records',
  'bot_state',
  'employees',
  'exports',
  'holidays',
  'leaves',
  'login_attempts',
  'login_tokens',
  'notifications',
  'requests',
  'schema_version',
];

const tmp = () => mkdtempSync(join(tmpdir(), 'hr-bot-db-'));
const maxVersion = (db: DatabaseSync) => (db.prepare('SELECT MAX(version) AS v FROM schema_version').get() as { v: number }).v;

test('openDatabase(:memory:) có đủ 12 bảng', () => {
  const db = openDatabase(':memory:');
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as { name: string }[];
  expect(rows.map((r) => r.name)).toEqual(TABLES);
});

test('migrate chạy lần hai không đổi phiên bản', () => {
  const db = openDatabase(':memory:');
  expect(maxVersion(db)).toBe(MIGRATIONS.length);
  migrate(db);
  expect(maxVersion(db)).toBe(MIGRATIONS.length);
});

test('DB ở phiên bản mới hơn code thì migrate ném lỗi', () => {
  const db = openDatabase(':memory:');
  db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (99, ?)').run('2026-12-01T00:00:00.000Z');
  expect(() => migrate(db)).toThrow('phiên bản mới hơn');
});

test('DB file bật WAL và busy_timeout 5000', () => {
  const db = openDatabase(join(tmp(), 'hr-bot.db'));
  expect(db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
  expect(db.prepare('PRAGMA busy_timeout').get()).toEqual({ timeout: 5000 });
  db.close();
});

test('transaction ném lỗi giữa chừng thì rollback và ném lại', () => {
  const db = openDatabase(':memory:');
  const boom = new Error('boom');
  expect(() =>
    transaction(db, () => {
      db.prepare('INSERT INTO exports (file_name, created_at) VALUES (?, ?)').run('a.xlsx', 'x');
      throw boom;
    }),
  ).toThrow(boom);
  expect(db.prepare('SELECT COUNT(*) AS n FROM exports').get()).toEqual({ n: 0 });
});

test('create: false với file chưa có thì ném lỗi và không tạo file', () => {
  const file = join(tmp(), 'hr-bot.db');
  expect(() => openDatabase(file, { create: false })).toThrow('Chưa có cơ sở dữ liệu');
  expect(() => openDatabase(file, { create: false })).toThrow(file);
  expect(existsSync(file)).toBe(false);
});
