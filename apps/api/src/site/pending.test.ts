import { expect, test } from 'vitest';
import { FIXTURE_EMPLOYEES, vn } from '../bot/testing/fixtures.js';
import { createHarness } from '../jobs/testing/harness.js';
import { parseLocalDate } from '../shared/time.js';
import { pendingForViewer } from './pending.js';

const DAY = '2026-12-07';
const D = parseLocalDate(DAY);

test('pendingForViewer: Admin thấy mọi đơn, Head chỉ đơn giao cho mình, Member không thấy gì', async () => {
  const h = createHarness({ now: vn(DAY, '09:00'), employees: FIXTURE_EMPLOYEES });
  const employee = (id: string) => h.people.find((p) => p.personnelId === id)!;
  const make = (approver: string, personnelId: string) =>
    h.repos.requests.create({
      type: 'LATE_GRACE', personnelId, workDate: D, shift: 'Sáng', reason: 'x', note: null, preNotified: false,
      status: 'Chờ duyệt', approver, decidedBy: null, decidedAt: null, submitDeadline: null, otStart: null, otEnd: null,
    });
  await make('TNM010', 'TNM001');
  await make('TNM020', 'TNM002');
  expect(await pendingForViewer(h.siteDeps, employee('TNM020'), D)).toHaveLength(2);
  expect(await pendingForViewer(h.siteDeps, employee('TNM010'), D)).toHaveLength(1);
  expect(await pendingForViewer(h.siteDeps, employee('TNM001'), D)).toEqual([]);
});
