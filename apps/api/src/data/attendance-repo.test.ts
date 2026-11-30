import { expect, test } from 'vitest';
import { recordIdOf, type AttendanceRecord } from '../shared/model/attendance.js';
import { parseLocalDate } from '../shared/time.js';
import { SharePointAttendanceRepo } from './attendance-repo.js';
import { fakeSite, graphOver } from './testing/fake-site.js';
import { record } from './testing/repo-contract.js';

const date = parseLocalDate('2026-12-07');
const id = recordIdOf(date, 'TNM001');
const T1 = new Date('2026-12-07T01:03:00Z');
const T2 = new Date('2026-12-07T06:31:00Z');

test('412 thì chạy lại fn với dữ liệu của writer kia', async () => {
  const site = await fakeSite();
  const repoA = new SharePointAttendanceRepo(site.store('HR_Attendance_Records'), site.clock);
  // Instance B có GraphClient và hàng đợi riêng, như một process khác.
  const repoB = new SharePointAttendanceRepo(
    site.store('HR_Attendance_Records', graphOver(site.fake.fetch, site.clock).graph),
    site.clock,
  );
  await repoA.mutate(id, () => record(date, 'TNM001'));

  // B ghi sau khi A đọc và trước khi PATCH của A tới.
  site.fake.beforeNext({ method: 'PATCH' }, async () => {
    await repoB.mutate(id, (cur) => ({ ...cur!, inAfternoon: T2 }));
  });
  const seen: (AttendanceRecord | null)[] = [];
  const result = await repoA.mutate(id, (cur) => {
    seen.push(cur);
    return { ...cur!, inMorning: T1 };
  });

  expect(seen).toHaveLength(2);
  expect(seen[0]!.inAfternoon).toBeNull();
  expect(seen[1]!.inAfternoon).toEqual(T2);
  expect(result).toMatchObject({ inMorning: T1, inAfternoon: T2 });
  expect(await repoA.get(id)).toMatchObject({ inMorning: T1, inAfternoon: T2 });
  expect(site.fake.requests.filter((r) => r.status === 412)).toHaveLength(1);
});

test('xóa một mốc thì gửi null và đọc lại được null', async () => {
  const site = await fakeSite();
  const repo = new SharePointAttendanceRepo(site.store('HR_Attendance_Records'), site.clock);
  await repo.mutate(id, () => record(date, 'TNM001', { inMorning: T1, sourceAudit: ['Tự điền'] }));
  await repo.mutate(id, (cur) => ({ ...cur!, inMorning: null, sourceAudit: [] }));
  const patch = site.fake.requests.filter((r) => r.method === 'PATCH').at(-1)!;
  expect(patch.body).toMatchObject({ InMorning: null, SourceAudit: [] });
  expect(site.fake.itemsOf('HR_Attendance_Records')[0]).not.toHaveProperty('InMorning');
  expect(await repo.get(id)).toMatchObject({ inMorning: null, sourceAudit: [] });
});

test('CreatedAt ghi một lần, UpdatedAt lấy theo clock', async () => {
  const site = await fakeSite();
  const repo = new SharePointAttendanceRepo(site.store('HR_Attendance_Records'), site.clock);
  await repo.mutate(id, () => record(date, 'TNM001'));
  site.clock.advance(60_000);
  await repo.mutate(id, (cur) => ({ ...cur!, inMorning: T1 }));
  const item = site.fake.itemsOf('HR_Attendance_Records')[0]!;
  expect(item.CreatedAt).toBe('2026-12-07T01:00:00Z');
  expect(item.UpdatedAt).toBe('2026-12-07T01:01:00Z');
});

test('bản ghi không đổi thì không ghi; Unit giữ nguyên thì không PATCH cột Unit', async () => {
  const site = await fakeSite();
  const repo = new SharePointAttendanceRepo(site.store('HR_Attendance_Records'), site.clock);
  await repo.mutate(id, () => record(date, 'TNM001', { unit: 'Ocean' }));
  await repo.mutate(id, (cur) => ({ ...cur! }));
  expect(site.fake.requests.filter((r) => r.method === 'PATCH')).toHaveLength(0);

  site.clock.advance(1_000);
  await repo.mutate(id, (cur) => ({ ...cur!, inMorning: T1 }));
  const patches = site.fake.requests.filter((r) => r.method === 'PATCH');
  expect(patches).toHaveLength(1);
  expect(Object.keys(patches[0]!.body as object).sort()).toEqual(['InMorning', 'UpdatedAt']);
});
