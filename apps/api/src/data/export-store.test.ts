import { expect, test } from 'vitest';
import { ExportNameConflictError, SharePointExportStore } from './export-store.js';
import { fakeSite, SITE_ID } from './testing/fake-site.js';

const NAME = 'BangCong_2026-12_20261201-103000.xlsx';

test('save trả webUrl và lưu đúng nội dung', async () => {
  const site = await fakeSite();
  const store = new SharePointExportStore(site.graph, SITE_ID, site.ids.HR_Exports);
  const { url } = await store.save(NAME, new Uint8Array([1, 2, 3]));
  expect(url).toMatch(/^https:\/\/.+BangCong_2026-12_20261201-103000\.xlsx$/);
  expect([...site.fake.filesOf('HR_Exports').get(NAME)!]).toEqual([1, 2, 3]);

  await store.save('Khác.xlsx', new Uint8Array([9]));
  // Drive của thư viện chỉ tra một lần.
  expect(site.fake.requests.filter((r) => /\/lists\/[^/]+\/drive/.test(r.path))).toHaveLength(1);
});

test('save trùng tên thì ném ExportNameConflictError và giữ file cũ', async () => {
  const site = await fakeSite();
  const store = new SharePointExportStore(site.graph, SITE_ID, site.ids.HR_Exports);
  await store.save(NAME, new Uint8Array([1]));
  const err = await store.save(NAME, new Uint8Array([2])).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ExportNameConflictError);
  expect((err as ExportNameConflictError).fileName).toBe(NAME);
  expect([...site.fake.filesOf('HR_Exports').get(NAME)!]).toEqual([1]);
});
