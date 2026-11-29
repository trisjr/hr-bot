// D2 (plan P2 mục 5, UAT #10): nghỉ cả ngày không nhận thẻ nào; nghỉ sáng không nhận 2 thẻ ca sáng.
import { describe, expect, test } from 'vitest';
import { fixtureEmployees, vn } from '../bot/testing/fixtures.js';
import type { Employee } from '../shared/model/employee.js';
import type { Leave } from '../shared/model/leave.js';
import { parseLocalDate } from '../shared/time.js';
import { isScheduled, punchCardRecipients, reportRecipients } from './recipients.js';
import { runClock, sentCards } from './testing/day.js';
import { createHarness } from './testing/harness.js';

const d = parseLocalDate;
const D = d('2026-12-08');
const GO_LIVE = d('2026-12-01');
const ids = (list: Employee[]) => list.map((e) => e.personnelId);
const leave = (personnelId: string, half: Leave['half'], type: Leave['type'] = 'P', date = D): Leave => ({
  id: `L-${personnelId}-${half}`,
  personnelId,
  date,
  type,
  half,
});

describe('isScheduled (Q10)', () => {
  const base = fixtureEmployees()[0]!;
  test.each([
    ['đang làm, phải chấm công', {}, true],
    ['Active = Không', { active: false }, false],
    ['AttendanceRequired = Không', { attendanceRequired: false }, false],
    ['trước StartDate', { startDate: d('2026-12-09') }, false],
    ['đúng StartDate', { startDate: D }, true],
    ['sau EndDate', { endDate: d('2026-12-07') }, false],
    ['đúng EndDate', { endDate: D }, true],
  ] as const)('%s', (_, patch, expected) => {
    expect(isScheduled({ ...base, ...patch }, D, GO_LIVE)).toBe(expected);
  });

  test('ngày trước GoLiveDate', () => {
    expect(isScheduled(base, D, d('2026-12-09'))).toBe(false);
  });
});

describe('punchCardRecipients', () => {
  const people = fixtureEmployees();
  const required = ['TNM001', 'TNM002', 'TNM003', 'TNM010', 'TNM011', 'TNM012', 'TNM020', 'TNM021'];

  test('không ai nghỉ: mọi người phải chấm công, không có CEO (AttendanceRequired = Không)', () => {
    expect(ids(punchCardRecipients(people, [], D, 'Sáng', GO_LIVE))).toEqual(required);
  });

  test('nghỉ cả ngày (P, Ô, KL) không nhận thẻ ca nào; nghỉ sáng không nhận ca sáng; nghỉ chiều không nhận ca chiều', () => {
    const leaves = [
      leave('TNM001', 'Cả ngày', 'Ô'),
      leave('TNM002', 'Sáng'),
      leave('TNM003', 'Chiều', 'KL'),
      // Nghỉ của ngày khác không ảnh hưởng.
      leave('TNM010', 'Cả ngày', 'P', d('2026-12-09')),
    ];
    expect(ids(punchCardRecipients(people, leaves, D, 'Sáng', GO_LIVE))).toEqual(
      required.filter((p) => !['TNM001', 'TNM002'].includes(p)),
    );
    expect(ids(punchCardRecipients(people, leaves, D, 'Chiều', GO_LIVE))).toEqual(
      required.filter((p) => !['TNM001', 'TNM003'].includes(p)),
    );
  });
});

describe('reportRecipients', () => {
  const config = { adminConversationId: 'conv-admin', ceoConversationId: 'conv-bom' };
  const people = fixtureEmployees();

  test('Admin: group chat cấu hình', () => {
    expect(reportRecipients('Admin', people, config)).toEqual([
      { target: { kind: 'conversation', conversationId: 'conv-admin' }, audience: { role: 'Admin' } },
    ]);
  });

  test('Head: mỗi Head Active có Unit, Unit có 2 Head thì cả hai nhận; Head không Unit hoặc nghỉ việc bị bỏ (Q19)', () => {
    const extra = [
      { ...people[3]!, id: 'X1', personnelId: 'TNM013', unit: null },
      { ...people[3]!, id: 'X2', personnelId: 'TNM014', active: false },
    ];
    expect(reportRecipients('Head', [...people, ...extra], config).map((r) => [r.target, r.audience])).toEqual([
      [{ kind: 'person', personnelId: 'TNM010' }, { role: 'Head', unit: 'Ocean' }],
      [{ kind: 'person', personnelId: 'TNM011' }, { role: 'Head', unit: 'Pixel' }],
      [{ kind: 'person', personnelId: 'TNM012' }, { role: 'Head', unit: 'Pixel' }],
    ]);
  });

  test('CEO: chat 1-1 của mỗi CEO Active, thêm kênh CEO nếu có cấu hình', () => {
    expect(reportRecipients('CEO', people, config).map((r) => r.target)).toEqual([
      { kind: 'person', personnelId: 'TNM030' },
      { kind: 'conversation', conversationId: 'conv-bom' },
    ]);
    expect(reportRecipients('CEO', people, { ...config, ceoConversationId: null }).map((r) => r.target)).toEqual([
      { kind: 'person', personnelId: 'TNM030' },
    ]);
  });
});

test('qua jobs: người nghỉ cả ngày không nhận thẻ nào, người nghỉ sáng không nhận 2 thẻ ca sáng (UAT #10)', async () => {
  const h = createHarness({ now: vn(D, '07:55'), goLiveDate: D });
  h.repos.leaves.seed([
    { personnelId: 'TNM001', date: D, type: 'P', half: 'Cả ngày' },
    { personnelId: 'TNM003', date: D, type: 'Ô', half: 'Sáng' },
  ]);
  await h.jobs.bootstrap();
  await runClock(h, vn(D, '17:31'));

  const of = (p: string) => sentCards(h).filter(([, who]) => who === p).map(([time, , label]) => `${time} ${label}`);
  expect(of('TNM001')).toEqual([]);
  expect(of('TNM003')).toEqual(['13:30:00 CHECK_IN Chiều', '17:30:00 CHECK_OUT Chiều']);
  expect(of('TNM002')).toEqual([
    '08:00:00 CHECK_IN Sáng',
    '12:00:00 CHECK_OUT Sáng',
    '13:30:00 CHECK_IN Chiều',
    '17:30:00 CHECK_OUT Chiều',
  ]);
});
