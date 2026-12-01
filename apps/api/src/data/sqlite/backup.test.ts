import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { BotLogger } from '../../bot/deps.js';
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { parseLocalDate } from '../../shared/time.js';
import { runBackup, startBackups } from './backup.js';
import { openDatabase } from './db.js';
import { SqliteHolidayRepo, SqliteHrDataWriter } from './reference-repos.js';

const T0 = new Date('2026-12-07T01:00:00Z');

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'hr-bot-backup-'));
  const exportsDir = join(root, 'exports');
  mkdirSync(exportsDir);
  return { root, exportsDir, backupDir: join(root, 'backups'), db: openDatabase(':memory:') };
}

const dbFiles = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.db'));

function recordingLogger() {
  const errors: string[] = [];
  const logger: BotLogger = { info: () => undefined, error: (msg) => void errors.push(msg) };
  return { logger, errors };
}

test('bản sao lưu mở lại được và có dữ liệu vừa ghi', async () => {
  const { db, backupDir, exportsDir } = setup();
  await new SqliteHrDataWriter(db).addHoliday({ date: parseLocalDate('2027-01-01'), name: 'Tết' });
  const { file } = runBackup({ db, backupDir, exportsDir, now: T0, keep: 30 });
  expect(file).toBe(join(backupDir, 'hr-bot-20261207-080000.db'));
  const copy = openDatabase(file, { create: false });
  const got = await new SqliteHolidayRepo(copy).listInRange(parseLocalDate('2027-01-01'), parseLocalDate('2027-01-01'));
  expect(got.map((h) => h.name)).toEqual(['Tết']);
  copy.close();
});

test('31 lần sao lưu chỉ còn 30 bản mới nhất', () => {
  const { db, backupDir, exportsDir } = setup();
  for (let i = 0; i < 31; i++) {
    runBackup({ db, backupDir, exportsDir, now: new Date(T0.getTime() + i * 86_400_000), keep: 30 });
  }
  const files = dbFiles(backupDir).sort();
  expect(files).toHaveLength(30);
  expect(files[0]).toBe('hr-bot-20261208-080000.db');
});

test('file xuất được chép sang backups/exports, chạy lần hai không lỗi', () => {
  const { db, backupDir, exportsDir } = setup();
  writeFileSync(join(exportsDir, 'a.xlsx'), new Uint8Array([1]));
  runBackup({ db, backupDir, exportsDir, now: T0, keep: 30 });
  runBackup({ db, backupDir, exportsDir, now: new Date(T0.getTime() + 1_000), keep: 30 });
  expect([...readFileSync(join(backupDir, 'exports', 'a.xlsx'))]).toEqual([1]);
});

test('startBackups chỉ sao lưu một lần mỗi ngày VN', () => {
  const { db, backupDir, exportsDir } = setup();
  const clock = new FakeClock(new Date('2026-12-07T16:00:00Z')); // 23:00 giờ VN
  const { logger, errors } = recordingLogger();
  const run = () => startBackups({ db, backupDir, exportsDir, clock, logger }).stop();
  run();
  expect(dbFiles(backupDir)).toHaveLength(1);
  clock.advance(30 * 60_000); // 23:30 cùng ngày VN
  run();
  expect(dbFiles(backupDir)).toHaveLength(1);
  clock.advance(60 * 60_000); // 00:30 ngày VN sau
  run();
  expect(dbFiles(backupDir).sort()).toEqual(['hr-bot-20261207-230000.db', 'hr-bot-20261208-003000.db']);
  expect(errors).toEqual([]);
});

test('sao lưu lỗi thì startBackups ghi log lỗi và không ném', () => {
  const { root, db, exportsDir } = setup();
  const backupDir = join(root, 'not-a-dir');
  writeFileSync(backupDir, '');
  const { logger, errors } = recordingLogger();
  expect(() =>
    startBackups({ db, backupDir, exportsDir, clock: new FakeClock(T0), logger }).stop(),
  ).not.toThrow();
  expect(errors).toHaveLength(1);
  expect(existsSync(join(backupDir, 'exports'))).toBe(false);
});
