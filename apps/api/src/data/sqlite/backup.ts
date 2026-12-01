import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { TZDate } from '@date-fns/tz';
import type { BotLogger } from '../../bot/deps.js';
import type { Clock } from '../../shared/ports/clock.js';
import { BUSINESS_TZ } from '../../shared/time.js';

const BACKUP_RE = /^hr-bot-\d{8}-\d{6}\.db$/;
const pad = (n: number) => String(n).padStart(2, '0');

/** `YYYYMMDD` và `HHmmss` theo giờ VN. */
function vnStamp(now: Date): { day: string; time: string } {
  const z = new TZDate(now.getTime(), BUSINESS_TZ);
  return {
    day: `${z.getFullYear()}${pad(z.getMonth() + 1)}${pad(z.getDate())}`,
    time: `${pad(z.getHours())}${pad(z.getMinutes())}${pad(z.getSeconds())}`,
  };
}

/** Bản sao nhất quán của DB đang mở; `destFile` không được tồn tại. */
export function backupDatabase(db: DatabaseSync, destFile: string): void {
  db.prepare('VACUUM INTO ?').run(destFile);
}

/**
 * Sao lưu DB vào `<backupDir>/hr-bot-YYYYMMDD-HHmmss.db` (giờ VN), chép `exportsDir` sang
 * `<backupDir>/exports` (không ghi đè file đã có), rồi chỉ giữ `keep` bản `.db` mới nhất.
 */
export function runBackup(o: {
  db: DatabaseSync;
  backupDir: string;
  exportsDir: string;
  now: Date;
  keep: number;
}): { file: string } {
  mkdirSync(o.backupDir, { recursive: true });
  const { day, time } = vnStamp(o.now);
  const file = join(o.backupDir, `hr-bot-${day}-${time}.db`);
  backupDatabase(o.db, file);
  if (existsSync(o.exportsDir)) {
    cpSync(o.exportsDir, join(o.backupDir, 'exports'), { recursive: true, force: false, errorOnExist: false });
  }
  const backups = readdirSync(o.backupDir)
    .filter((f) => BACKUP_RE.test(f))
    .sort();
  for (const old of backups.slice(0, Math.max(0, backups.length - o.keep))) {
    rmSync(join(o.backupDir, old));
  }
  return { file };
}

/**
 * Sao lưu mỗi ngày (giờ VN): kiểm ngay khi gọi và mỗi `intervalMs`, chỉ sao lưu khi chưa có bản
 * của ngày hiện tại. Lỗi thì ghi log, không ném.
 */
export function startBackups(o: {
  db: DatabaseSync;
  backupDir: string;
  exportsDir: string;
  clock: Clock;
  logger: BotLogger;
  keep?: number;
  intervalMs?: number;
}): { stop(): void } {
  const tick = () => {
    try {
      const now = o.clock.now();
      const prefix = `hr-bot-${vnStamp(now).day}-`;
      const done =
        existsSync(o.backupDir) && readdirSync(o.backupDir).some((f) => BACKUP_RE.test(f) && f.startsWith(prefix));
      if (done) return;
      const { file } = runBackup({ db: o.db, backupDir: o.backupDir, exportsDir: o.exportsDir, now, keep: o.keep ?? 30 });
      o.logger.info('Đã sao lưu cơ sở dữ liệu', { file });
    } catch (err) {
      o.logger.error('Sao lưu cơ sở dữ liệu lỗi', { error: err instanceof Error ? err.message : String(err) });
    }
  };
  tick();
  const timer = setInterval(tick, o.intervalMs ?? 3_600_000);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
