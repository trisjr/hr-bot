// Design mục 2, UAT #7: mất lượt bấm khi nhiều người bấm cùng lúc là thất bại.
import { describe, expect, test } from 'vitest';
import { recordIdOf, type AttendanceRecord } from '../shared/model/attendance.js';
import { parseLocalDate } from '../shared/time.js';
import { SharePointAttendanceRepo } from './attendance-repo.js';
import type { FakeGraphOptions } from './graph/fake-graph.js';
import { fakeSite, graphOver, type FakeSite } from './testing/fake-site.js';
import { record } from './testing/repo-contract.js';

const date = parseLocalDate('2026-12-07');
const id = recordIdOf(date, 'TNM001');
const SEEDS = [1, 2, 3, 4, 5];

/** Một instance repo với GraphClient và hàng đợi riêng, như một process khác. */
function instance(site: FakeSite, fetch: typeof globalThis.fetch = site.fake.fetch) {
  return new SharePointAttendanceRepo(
    site.store('HR_Attendance_Records', graphOver(fetch, site.clock).graph),
    site.clock,
  );
}

/** Thêm marker vào `clickUpTasks`: mất hay ghi đè một lượt thì thiếu marker. */
const addMarker = (marker: string) => (cur: AttendanceRecord | null) => {
  const base = cur ?? record(date, 'TNM001');
  return {
    ...base,
    clickUpTasks: base.clickUpTasks === null ? marker : `${base.clickUpTasks}\n${marker}`,
    lateMinutes: base.lateMinutes + 1,
  };
};

const markersOf = (r: AttendanceRecord | null) => new Set((r?.clickUpTasks ?? '').split('\n').filter(Boolean));

async function until(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 10_000 && !cond(); i++) await new Promise<void>((r) => setImmediate(r));
  if (!cond()) throw new Error('Chờ quá lâu');
}

function conflicts(site: FakeSite) {
  const posts = site.fake.requests.filter((r) => r.method === 'POST' && r.path.includes('/items'));
  return {
    duplicates: posts.filter((r) => r.status === 400 || r.status === 409).length,
    preconditionFailed: site.fake.requests.filter((r) => r.status === 412).length,
  };
}

async function twoInstances(o: FakeGraphOptions, wrap?: (f: typeof globalThis.fetch) => typeof globalThis.fetch) {
  const site = await fakeSite(o);
  const fetch = wrap ? wrap(site.fake.fetch) : site.fake.fetch;
  const repos = [instance(site, fetch), instance(site, fetch)];
  const results = await Promise.allSettled(
    Array.from({ length: 25 }, (_, i) => repos[i % 2]!.mutate(id, addMarker(`M${i}`))),
  );
  return { site, repo: repos[0]!, results };
}

describe('25 lượt ghi song song', () => {
  test.each(SEEDS)('25 lượt vào 1 bản ghi qua 2 instance giữ đủ 25 marker (seed %i)', async (seed) => {
    const { site, repo, results } = await twoInstances({ seed });
    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    const final = await repo.get(id);
    expect(markersOf(final)).toEqual(new Set(Array.from({ length: 25 }, (_, i) => `M${i}`)));
    expect(final!.lateMinutes).toBe(25);
    expect(site.fake.itemsOf('HR_Attendance_Records')).toHaveLength(1);
    // Test chỉ có giá trị khi xung đột thật sự xảy ra.
    const c = conflicts(site);
    expect(c.duplicates + c.preconditionFailed).toBeGreaterThan(0);
  });

  test('tranh nhau tạo mới và tranh nhau cập nhật đều được giải quyết', async () => {
    const site = await fakeSite({ seed: 1 });
    const a = instance(site);
    const b = instance(site);
    const titleGets = () =>
      site.fake.requests.filter((r) => r.method === 'GET' && r.path.includes("fields/Title eq 'ATT-")).length;

    // Vòng 1: A và B cùng thấy chưa có bản ghi rồi cùng POST, một bên bị trùng.
    site.fake.beforeNext({ method: 'POST' }, () => until(() => titleGets() >= 2));
    await Promise.all([a.mutate(id, addMarker('A1')), b.mutate(id, addMarker('B1'))]);

    // Vòng 2: A và B cùng đọc một ETag rồi cùng PATCH, một bên nhận 412.
    const base = titleGets();
    site.fake.beforeNext({ method: 'PATCH' }, () => until(() => titleGets() >= base + 2));
    await Promise.all([a.mutate(id, addMarker('A2')), b.mutate(id, addMarker('B2'))]);

    const c = conflicts(site);
    expect(c.duplicates).toBe(1);
    expect(c.preconditionFailed).toBeGreaterThanOrEqual(1);
    const final = await a.get(id);
    expect(markersOf(final)).toEqual(new Set(['A1', 'B1', 'A2', 'B2']));
    expect(final!.lateMinutes).toBe(4);
    expect(site.fake.itemsOf('HR_Attendance_Records')).toHaveLength(1);
  });

  test('25 lượt vào 1 bản ghi trong 1 instance chạy tuần tự, không có 412', async () => {
    const site = await fakeSite({ seed: 9 });
    const repo = instance(site);
    await Promise.all(Array.from({ length: 25 }, (_, i) => repo.mutate(id, addMarker(`M${i}`))));
    const final = await repo.get(id);
    expect(markersOf(final).size).toBe(25);
    expect(final!.lateMinutes).toBe(25);
    expect(conflicts(site)).toEqual({ duplicates: 0, preconditionFailed: 0 });
  });

  test.each(SEEDS)('25 lượt vào 25 bản ghi khi bị 429 dồn dập (seed %i)', async (seed) => {
    const site = await fakeSite({ seed });
    site.fake.failNext({}, { status: 429, retryAfter: 1 }, 10);
    const repos = [instance(site), instance(site)];
    const start = new Date('2026-12-07T01:00:00Z').getTime();
    const pids = Array.from({ length: 25 }, (_, i) => `TNM${String(i).padStart(3, '0')}`);
    const results = await Promise.allSettled(
      pids.map((pid, i) =>
        repos[i % 2]!.mutate(recordIdOf(date, pid), () =>
          record(date, pid, { inMorning: new Date(start + i * 60_000), sourceAudit: ['Tự bấm Teams'] }),
        ),
      ),
    );
    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    expect(site.fake.requests.filter((r) => r.status === 429)).toHaveLength(10);

    const all = await repos[0]!.listInRange(date, date);
    expect(all).toHaveLength(25);
    for (const [i, pid] of pids.entries()) {
      const r = all.find((x) => x.personnelId === pid);
      expect(r, pid).toMatchObject({
        recordId: recordIdOf(date, pid),
        inMorning: new Date(start + i * 60_000),
        sourceAudit: ['Tự bấm Teams'],
      });
    }
  });

  test('bỏ If-Match thì kịch bản 2 instance mất marker (chứng minh test bắt được lỗi thật)', async () => {
    const dropIfMatch = (f: typeof globalThis.fetch): typeof globalThis.fetch =>
      (input, init) => {
        if (init?.method === 'PATCH') {
          const headers = { ...(init.headers as Record<string, string>) };
          delete headers['If-Match'];
          return f(input, { ...init, headers });
        }
        return f(input, init);
      };
    const { site, repo, results } = await twoInstances({ seed: 1 }, dropIfMatch);
    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    expect(site.fake.requests.filter((r) => r.method === 'PATCH' && 'if-match' in r.headers)).toEqual([]);
    expect(markersOf(await repo.get(id)).size).toBeLessThan(25);
  });
});
