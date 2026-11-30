import { expect, test } from 'vitest';
import { FakeGraph } from '../../src/data/graph/fake-graph.js';
import { SCHEMA } from '../../src/data/schema.js';
import { graphOver, SITE_ID } from '../../src/data/testing/fake-site.js';
import { FakeClock } from '../../src/shared/fakes/fake-clock.js';
import { parseLocalDate } from '../../src/shared/time.js';
import { runSmoke } from './smoke.js';

test('smoke chạy đạt trên FakeGraph và dọn sạch dữ liệu thử', async () => {
  const fake = new FakeGraph();
  fake.installSchema(Object.values(SCHEMA));
  fake.seedItems('HR_Holidays', [{ Date: fake.hrEnterDate(parseLocalDate('2026-12-24')), Name: 'Noel thử' }]);
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const { graph } = graphOver(fake.fetch, clock);
  const lines: string[] = [];

  const report = await runSmoke({ graph, siteId: SITE_ID, clock, out: (l) => lines.push(l) });

  expect(report.steps.filter((s) => !s.ok)).toEqual([]);
  expect(report.ok).toBe(true);
  expect(report.steps).toHaveLength(12);
  expect(lines.join('\n')).toContain('đọc ra 2026-12-24');
  expect(fake.itemsOf('HR_Attendance_Records')).toEqual([]);
  expect(fake.itemsOf('HR_Bot_State')).toEqual([]);
  expect(fake.filesOf('HR_Exports').size).toBe(0);

  // Chạy lại được ngay, kể cả khi lần trước để sót dữ liệu.
  fake.seedItems('HR_Attendance_Records', [{ Title: 'ATT-20000101-SMOKE' }]);
  expect((await runSmoke({ graph, siteId: SITE_ID, clock, out: () => undefined })).ok).toBe(true);
  expect(fake.itemsOf('HR_Attendance_Records')).toEqual([]);
});

test('smoke báo lỗi khi Title chưa bật unique', async () => {
  const fake = new FakeGraph();
  fake.installSchema(Object.values(SCHEMA));
  fake.column('HR_Attendance_Records', 'Title').enforceUniqueValues = false;
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const report = await runSmoke({ graph: graphOver(fake.fetch, clock).graph, siteId: SITE_ID, clock, out: () => undefined });
  expect(report.ok).toBe(false);
  expect(report.steps.find((s) => s.name.startsWith('4.'))!.ok).toBe(false);
  expect(fake.itemsOf('HR_Attendance_Records')).toEqual([]);
});
