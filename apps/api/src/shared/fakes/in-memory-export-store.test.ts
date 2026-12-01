import { expect, test } from 'vitest';
import { ExportNameConflictError } from '../ports/export-store.js';
import { InMemoryExportStore } from './in-memory-export-store.js';

test('save trả url và lưu đúng nội dung', async () => {
  const store = new InMemoryExportStore();
  const content = new Uint8Array([1, 2, 3]);
  const { url } = await store.save('BangCong_2026-12.xlsx', content);
  content[0] = 9;
  expect(url).toBe('memory://HR_Exports/BangCong_2026-12.xlsx');
  expect([...store.files.get('BangCong_2026-12.xlsx')!]).toEqual([1, 2, 3]);
});

test('read trả bản sao nội dung đã lưu, file chưa có trả null', async () => {
  const store = new InMemoryExportStore();
  await store.save('BangCong_2026-12.xlsx', new Uint8Array([1, 2]));
  expect([...(await store.read('BangCong_2026-12.xlsx'))!]).toEqual([1, 2]);
  expect(await store.read('khong-co.xlsx')).toBeNull();
});

test('save trùng tên file thì reject và giữ nội dung cũ', async () => {
  const store = new InMemoryExportStore();
  await store.save('BangCong_2026-12.xlsx', new Uint8Array([1]));
  await expect(store.save('BangCong_2026-12.xlsx', new Uint8Array([2]))).rejects.toBeInstanceOf(
    ExportNameConflictError,
  );
  expect([...store.files.get('BangCong_2026-12.xlsx')!]).toEqual([1]);
});
