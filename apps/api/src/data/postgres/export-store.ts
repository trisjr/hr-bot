import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Clock } from '../../shared/ports/clock.js';
import { ExportNameConflictError, type ExportReader, type ExportStore } from '../../shared/ports/export-store.js';
import type { Database } from './db.js';

const NAME_RE = /^[A-Za-z0-9._-]+\.xlsx$/;

function checkName(fileName: string): void {
  if (!NAME_RE.test(fileName) || fileName.includes('..')) {
    throw new Error(`Tên file xuất không hợp lệ: ${fileName}`);
  }
}

const isErrno = (e: unknown, code: string) => (e as NodeJS.ErrnoException | null)?.code === code;

/** File xuất công nằm trong `dir`, mỗi file một dòng bảng `exports`. Không ghi đè (B14). */
export class PgExportStore implements ExportStore, ExportReader {
  constructor(
    private readonly db: Database,
    private readonly dir: string,
    private readonly baseUrl: string,
    private readonly clock: Clock,
  ) {}

  async save(fileName: string, content: Uint8Array): Promise<{ url: string }> {
    checkName(fileName);
    const path = join(this.dir, fileName);
    await this.db.transaction(async (tx) => {
      const { rowCount } = await tx.query(
        'INSERT INTO exports (file_name, created_at) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [fileName, this.clock.now()],
      );
      if (rowCount === 0) throw new ExportNameConflictError(fileName);
      try {
        writeFileSync(path, content, { flag: 'wx' });
      } catch (e) {
        if (isErrno(e, 'EEXIST')) throw new ExportNameConflictError(fileName);
        // Ghi dở thì xóa file để lần sau không bị coi là trùng tên.
        rmSync(path, { force: true });
        throw e;
      }
    });
    return { url: `${this.baseUrl}/exports/${encodeURIComponent(fileName)}` };
  }

  read(fileName: string): Promise<Uint8Array | null> {
    return Promise.resolve().then(() => {
      checkName(fileName);
      try {
        return new Uint8Array(readFileSync(join(this.dir, fileName)));
      } catch (e) {
        if (isErrno(e, 'ENOENT')) return null;
        throw e;
      }
    });
  }
}
