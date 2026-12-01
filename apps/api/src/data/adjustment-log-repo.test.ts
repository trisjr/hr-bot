import { expect, test } from 'vitest';
import type { AdjustmentLog } from '../shared/model/adjustment-log.js';
import { parseLocalDate } from '../shared/time.js';
import { SharePointAdjustmentLogRepo } from './adjustment-log-repo.js';
import { fakeSite } from './testing/fake-site.js';

const d = parseLocalDate;

const full: Omit<AdjustmentLog, 'id'> = {
  at: new Date('2026-12-07T10:15:00Z'),
  actor: 'TNM010',
  subject: 'TNM001',
  source: 'ADMIN_PROXY',
  recordId: 'ATT-20261207-TNM001',
  field: 'InMorning',
  oldValue: '2026-12-07T01:20:00.000Z',
  newValue: '2026-12-07T01:00:00.000Z',
  reason: 'Quên bấm, Admin chấm hộ',
};

test('append ghi đủ 9 cột rồi đọc lại đúng', async () => {
  const site = await fakeSite();
  const repo = new SharePointAdjustmentLogRepo(site.store('HR_Adjustment_Logs'), site.clock);
  const firstPunch: Omit<AdjustmentLog, 'id'> = {
    ...full,
    at: new Date('2026-12-07T10:16:00Z'),
    source: 'Tự điền',
    actor: 'BOT',
    field: 'OutMorning',
    oldValue: null,
    reason: null,
  };
  await repo.append([full, firstPunch]);

  const raw = site.fake.itemsOf('HR_Adjustment_Logs')[0]!;
  for (const col of ['At', 'Actor', 'Subject', 'Source', 'RecordID', 'Field', 'OldValue', 'NewValue', 'Reason']) {
    expect(raw, col).toHaveProperty(col);
  }
  expect(raw).toMatchObject({ Title: full.recordId, CreatedAt: '2026-12-07T01:00:00Z' });

  const got = await repo.listInRange(d('2026-12-07'), d('2026-12-07'));
  expect(got).toEqual([
    { ...full, id: expect.any(String) as string },
    { ...firstPunch, id: expect.any(String) as string },
  ]);
});

test('append thử lại 429 nhưng không thử lại 503', async () => {
  const site = await fakeSite();
  const repo = new SharePointAdjustmentLogRepo(site.store('HR_Adjustment_Logs'), site.clock);
  site.fake.failNext({ method: 'POST' }, { status: 429, retryAfter: 1 });
  await repo.append([full]);
  expect(site.fake.itemsOf('HR_Adjustment_Logs')).toHaveLength(1);

  const lines = ['L1', 'L2', 'L3'].map((reason) => ({ ...full, reason }));
  const postsBefore = site.fake.requests.filter((r) => r.method === 'POST').length;
  await repo.append([lines[0]!]);
  site.fake.failNext({ method: 'POST' }, { status: 503 });
  await expect(repo.append(lines.slice(1))).rejects.toMatchObject({ status: 503 });

  const reasons = site.fake.itemsOf('HR_Adjustment_Logs').map((i) => i.Reason);
  expect(reasons).toEqual([full.reason, 'L1']);
  const posts = site.fake.requests.filter((r) => r.method === 'POST').slice(postsBefore);
  // Dòng 1 một POST; dòng 2 đúng một POST (503, không gửi lại); dòng 3 không được gửi.
  expect(posts.map((p) => p.status)).toEqual([201, 503]);
});
