import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from './migrations.js';

/**
 * Mở DB và chạy migration. `create: false` thì file phải có sẵn (production không tự tạo DB rỗng).
 */
export function openDatabase(file: string, opts: { create?: boolean } = {}): DatabaseSync {
  const inMemory = file === ':memory:';
  if (!inMemory && opts.create === false && !existsSync(file)) {
    throw new Error(`Chưa có cơ sở dữ liệu ở ${file}; chạy import:hr --apply để tạo.`);
  }
  const db = new DatabaseSync(file);
  try {
    if (!inMemory) db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db);
  } catch (err) {
    db.close();
    throw err;
  }
  return db;
}

/** Chạy `fn` (đồng bộ) trong một giao dịch; `fn` ném lỗi thì rollback rồi ném lại. */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
