import { expect, test } from 'vitest';
import { FAKE_SERVER_TIME } from './graph/fake-graph.js';
import { SharePointRequestRepo } from './request-repo.js';
import { fakeSite, graphOver, type FakeSite } from './testing/fake-site.js';
import { request } from './testing/repo-contract.js';

const instance = (site: FakeSite) =>
  new SharePointRequestRepo(site.store('HR_Requests', graphOver(site.fake.fetch, site.clock).graph), site.clock);

test('2 instance cùng create một đơn thì chỉ có 1 đơn', async () => {
  const site = await fakeSite({ seed: 4 });
  const [a, b] = [instance(site), instance(site)];
  const [ra, rb] = await Promise.all([
    a.create(request({ type: 'NO_LOGWORK', reason: 'A' })),
    b.create(request({ type: 'NO_LOGWORK', reason: 'B' })),
  ]);
  expect(ra).toEqual(rb);
  expect(site.fake.itemsOf('HR_Requests')).toHaveLength(1);
});

test('createdAt lấy từ cột CreatedAt, không lấy từ Created', async () => {
  const site = await fakeSite();
  const repo = instance(site);
  const created = await repo.create(request());
  const raw = site.fake.itemsOf('HR_Requests')[0]!;
  expect(raw.Created).toBe(FAKE_SERVER_TIME);
  expect(raw.CreatedAt).toBe('2026-12-07T01:00:00Z');
  expect(created.createdAt).toEqual(new Date('2026-12-07T01:00:00Z'));
  expect((await repo.get(created.requestId))!.createdAt).toEqual(new Date('2026-12-07T01:00:00Z'));
});

test('lý do rỗng không làm mutate ghi thừa', async () => {
  const site = await fakeSite();
  const repo = instance(site);
  const created = await repo.create(request({ reason: '' }));
  site.clock.advance(1_000);
  await repo.mutate(created.requestId, (r) => ({ ...r }));
  expect(site.fake.requests.filter((r) => r.method === 'PATCH')).toEqual([]);
});

test('mutate kèm If-Match và vượt qua 412', async () => {
  const site = await fakeSite();
  const [a, b] = [instance(site), instance(site)];
  const created = await a.create(request());
  site.fake.beforeNext({ method: 'PATCH' }, async () => {
    await b.mutate(created.requestId, (r) => ({ ...r, note: 'ghi chú của B' }));
  });
  const result = await a.mutate(created.requestId, (r) => ({ ...r, status: 'Đã duyệt', decidedBy: 'TNM010' }));
  expect(result).toMatchObject({ status: 'Đã duyệt', decidedBy: 'TNM010', note: 'ghi chú của B' });
  const patches = site.fake.requests.filter((r) => r.method === 'PATCH');
  expect(patches.map((p) => p.status)).toEqual([200, 412, 200]);
  for (const p of patches) expect(p.headers['if-match']).toBeDefined();
});
