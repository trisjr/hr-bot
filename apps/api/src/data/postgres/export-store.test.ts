import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { ExportNameConflictError } from '../../shared/ports/export-store.js';
import { openTestDatabase } from '../testing/pglite.js';
import { PgExportStore } from './export-store.js';

const NAME = 'BangCong_2026-12_20261201-103000.xlsx';

async function setup() {
  const root = mkdtempSync(join(tmpdir(), 'hr-portal-exports-'));
  const dir = join(root, 'exports');
  mkdirSync(dir);
  const db = await openTestDatabase();
  const clock = new FakeClock(new Date('2026-12-01T03:30:00Z'));
  const store = new PgExportStore(db, dir, 'https://hr.example.com', clock);
  const rows = async () => (await db.query<{ file_name: string }>('SELECT file_name FROM exports')).rows.map((r) => r.file_name);
  return { root, dir, store, rows };
}

test('save lưu file, ghi bảng và trả url có tên đã mã hóa', async () => {
  const { dir, store, rows } = await setup();
  const { url } = await store.save(NAME, new Uint8Array([1, 2, 3]));
  expect(url).toBe(`https://hr.example.com/exports/${encodeURIComponent(NAME)}`);
  expect([...readFileSync(join(dir, NAME))]).toEqual([1, 2, 3]);
  expect(await rows()).toEqual([NAME]);
  expect([...(await store.read(NAME))!]).toEqual([1, 2, 3]);
});

test.each(['../x.xlsx', 'a/b.xlsx', 'a\\b.xlsx', 'a..xlsx', 'x.xls', 'x .xlsx', '.xlsx', ''])(
  'tên không hợp lệ %j: save và read ném lỗi, không tạo file ngoài dir',
  async (name) => {
    const { root, dir, store, rows } = await setup();
    const before = readdirSync(root).sort();
    await expect(store.save(name, new Uint8Array([1]))).rejects.toThrow('Tên file xuất không hợp lệ');
    await expect(store.read(name)).rejects.toThrow('Tên file xuất không hợp lệ');
    expect(readdirSync(root).sort()).toEqual(before);
    expect(readdirSync(dir)).toEqual([]);
    expect(await rows()).toEqual([]);
  },
);

test('save trùng tên ném ExportNameConflictError và giữ file cũ', async () => {
  const { dir, store, rows } = await setup();
  await store.save(NAME, new Uint8Array([1]));
  await expect(store.save(NAME, new Uint8Array([2]))).rejects.toBeInstanceOf(ExportNameConflictError);
  expect([...readFileSync(join(dir, NAME))]).toEqual([1]);
  expect(await rows()).toEqual([NAME]);
});

test('read file chưa có trả null', async () => {
  const { store } = await setup();
  expect(await store.read(NAME)).toBeNull();
});

test('hai save song song cùng tên: đúng một cái thành công', async () => {
  const { store } = await setup();
  const results = await Promise.allSettled([
    store.save(NAME, new Uint8Array([1])),
    store.save(NAME, new Uint8Array([2])),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const rejected = results.filter((r) => r.status === 'rejected');
  expect(rejected).toHaveLength(1);
  expect(rejected[0]!.reason).toBeInstanceOf(ExportNameConflictError);
});

test('file đã có trên đĩa mà bảng chưa có: ném ExportNameConflictError, giữ file, không thêm dòng', async () => {
  const { dir, store, rows } = await setup();
  writeFileSync(join(dir, NAME), new Uint8Array([7]));
  const err = await store.save(NAME, new Uint8Array([2])).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ExportNameConflictError);
  expect([...readFileSync(join(dir, NAME))]).toEqual([7]);
  expect(await rows()).toEqual([]);
  expect(existsSync(join(dir, NAME))).toBe(true);
});
