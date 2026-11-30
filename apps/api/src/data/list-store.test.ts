import { expect, test } from 'vitest';
import { parseLocalDate } from '../shared/time.js';
import { FakeGraph } from './graph/fake-graph.js';
import { ConcurrencyError, resolveListIds } from './list-store.js';
import { SCHEMA } from './schema.js';
import { fakeSite, graphOver, SITE_ID } from './testing/fake-site.js';

const d = parseLocalDate;

test('resolveListIds báo lỗi nêu tên list bị thiếu', async () => {
  const fake = new FakeGraph();
  fake.installSchema(Object.values(SCHEMA).filter((s) => s.name !== 'HR_Exports' && s.name !== 'HR_Leaves'));
  const { graph } = graphOver(fake.fetch);
  await expect(resolveListIds(graph, SITE_ID)).rejects.toThrow(/HR_Leaves, HR_Exports/);
});

test('biên khoảng ngày Date-only ở nửa đêm giờ VN', async () => {
  const site = await fakeSite();
  site.fake.seedItems(
    'HR_Attendance_Records',
    ['2026-11-29T17:00:00Z', '2026-11-30T17:00:00Z', '2026-12-30T17:00:00Z', '2026-12-31T17:00:00Z'].map((w, i) => ({
      Title: `ATT-${i}`,
      WorkDate: w,
    })),
  );
  const found = await site.store('HR_Attendance_Records').queryDateRange('WorkDate', d('2026-12-01'), d('2026-12-31'));
  expect(found.map((i) => i.fields.WorkDate).sort()).toEqual(['2026-12-01', '2026-12-31']);
});

test('đi theo nextLink tới hết trang', async () => {
  const site = await fakeSite({ pageSize: 3 });
  site.fake.seedItems(
    'HR_Attendance_Records',
    Array.from({ length: 10 }, (_, i) => ({ Title: `ATT-${i}`, WorkDate: '2026-12-06T17:00:00Z' })),
  );
  const store = site.store('HR_Attendance_Records');
  expect(await store.listAll()).toHaveLength(10);
  const ranged = await store.queryDateRange('WorkDate', d('2026-12-07'), d('2026-12-07'));
  expect(ranged.map((i) => i.fields.Title)).toEqual(Array.from({ length: 10 }, (_, i) => `ATT-${i}`));
  expect(site.fake.requests.filter((r) => r.method === 'GET' && r.path.includes('/items')).length).toBeGreaterThanOrEqual(8);
});

test('Title có dấu nháy, dấu tiếng Việt và ký tự đặc biệt vẫn tìm đúng', async () => {
  const site = await fakeSite();
  const title = "CARD-2026-12-07-CHECK_IN-Chiều-O'Neil:a@b";
  site.fake.seedItems('HR_Bot_State', [{ Title: title, Kind: 'CARD' }, { Title: 'CARD-khác', Kind: 'CARD' }]);
  const found = await site.store('HR_Bot_State').findByTitle(title);
  expect(found?.fields.Title).toBe(title);
});

for (const duplicateStatus of [400, 409] as const) {
  test(`tạo mới bị trùng Title thì đọc lại rồi cập nhật (status ${duplicateStatus})`, async () => {
    const site = await fakeSite({ duplicateStatus });
    site.fake.beforeNext({ method: 'POST' }, () => {
      site.fake.seedItems('HR_Attendance_Records', [{ Title: 'ATT-1', Unit: 'Ocean', DailyCode: 'P' }]);
      return Promise.resolve();
    });
    const seen: (string | null)[] = [];
    const result = await site.store('HR_Attendance_Records').upsertByTitle('ATT-1', (cur) => {
      seen.push(cur === null ? null : (cur.fields.Unit as string));
      return { DailyCode: 'X', Unit: cur === null ? 'Mới' : cur.fields.Unit };
    });
    expect(seen).toEqual([null, 'Ocean']);
    expect(result!.fields).toMatchObject({ Title: 'ATT-1', Unit: 'Ocean', DailyCode: 'X' });
    const items = site.fake.itemsOf('HR_Attendance_Records');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ Unit: 'Ocean', DailyCode: 'X' });
    expect(site.fake.requests.filter((r) => r.method === 'POST').map((r) => r.status)).toEqual([duplicateStatus]);
  });
}

test('PATCH chỉ gửi cột đổi và luôn kèm If-Match', async () => {
  const site = await fakeSite();
  const store = site.store('HR_Attendance_Records');
  await store.upsertByTitle('ATT-1', () => ({ Unit: 'Ocean', DailyCode: 'X', LateMinutes: 3 }));
  await store.upsertByTitle('ATT-1', (cur) => ({ ...cur!.fields, DailyCode: 'P' }));
  await store.upsertByTitle('ATT-1', (cur) => ({ ...cur!.fields, LateMinutes: 0, Unit: null }));
  const patches = site.fake.requests.filter((r) => r.method === 'PATCH');
  expect(patches.map((p) => p.body)).toEqual([{ DailyCode: 'P' }, { LateMinutes: 0, Unit: null }]);
  for (const p of patches) expect(p.headers['if-match']).toMatch(/^".+,\d+"$/);
  expect(site.fake.itemsOf('HR_Attendance_Records')[0]).not.toHaveProperty('Unit');
});

test('fn trả null thì không ghi gì', async () => {
  const site = await fakeSite();
  const store = site.store('HR_Attendance_Records');
  await store.upsertByTitle('ATT-1', () => ({ DailyCode: 'X' }));
  const before = site.fake.requests.length;
  const result = await store.upsertByTitle('ATT-1', () => null);
  expect(result?.fields.DailyCode).toBe('X');
  expect(site.fake.requests.slice(before).every((r) => r.method === 'GET')).toBe(true);
  expect(await store.upsertByTitle('ATT-2', () => null)).toBeNull();
});

test('bỏ cuộc với ConcurrencyError sau 10 lần xung đột', async () => {
  const site = await fakeSite();
  const store = site.store('HR_Attendance_Records');
  await store.upsertByTitle('ATT-1', () => ({ DailyCode: 'X' }));
  site.fake.failNext({ method: 'PATCH' }, { status: 412 }, 10);
  let calls = 0;
  await expect(
    store.upsertByTitle('ATT-1', () => {
      calls++;
      return { DailyCode: `P${calls}` };
    }),
  ).rejects.toBeInstanceOf(ConcurrencyError);
  expect(calls).toBe(10);
});
