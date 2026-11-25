import { expect, test } from 'vitest';
import { parseLocalDate as d } from '../../shared/time.js';
import type { DayFact } from '../facts.js';
import { LABELS } from '../labels.js';
import { makeDataset, makeEmployee, makeFact, makeRequest, PEOPLE, world } from '../testing/fixtures.js';
import { rateFacts } from '../testing/rate-facts.js';
import { findHotspots } from './hotspots.js';
import { pendingApprovals } from './pending.js';
import { personnelChanges } from './personnel.js';

const NOW = new Date('2026-12-11T11:15:00Z');
const noPending = pendingApprovals(makeDataset());

/** Tuần có On-time Rate của Unit là `onTime / 20`. */
const week = (unit: string, onTime: number | null): DayFact[] =>
  onTime === null ? [] : rateFacts(unit, 20, 20, onTime);

test('hotspots: Unit On-time giảm 2 tuần liên tiếp', () => {
  const declining = findHotspots({
    weeks: [week('Ocean', 19), week('Ocean', 18), week('Ocean', 17)],
    pending: noPending,
    now: NOW,
  });
  expect(declining).toEqual([
    {
      rule: 'UNIT_ON_TIME_DECLINING',
      unit: 'Ocean',
      count: 0,
      text: LABELS.hotspots.UNIT_ON_TIME_DECLINING.text('Ocean'),
      suggestion: LABELS.hotspots.UNIT_ON_TIME_DECLINING.suggestion('Ocean'),
    },
  ]);
  // 95.0, 90.0, 90.0: tuần cuối không giảm thêm.
  expect(
    findHotspots({ weeks: [week('Ocean', 19), week('Ocean', 18), week('Ocean', 18)], pending: noPending, now: NOW }),
  ).toEqual([]);
  // Tuần −2 chưa có dữ liệu.
  expect(
    findHotspots({ weeks: [week('Ocean', null), week('Ocean', 18), week('Ocean', 17)], pending: noPending, now: NOW }),
  ).toEqual([]);
});

test('hotspots: On-time giảm xét riêng từng Unit', () => {
  const weeks: [DayFact[], DayFact[], DayFact[]] = [
    [...week('Ocean', 19), ...week('Mountain', 15)],
    [...week('Ocean', 18), ...week('Mountain', 16)],
    [...week('Ocean', 17), ...week('Mountain', 17)],
  ];
  const result = findHotspots({ weeks, pending: noPending, now: NOW });
  expect(result.map((h) => h.unit)).toEqual(['Ocean']);
});

function pendingAt(createdAt: string, approver: string, type: 'MISSING_PUNCH' | 'LATE_NOTICE' = 'MISSING_PUNCH') {
  return makeRequest({
    personnelId: PEOPLE.dung.personnelId,
    type,
    shift: 'Sáng',
    approver,
    createdAt: new Date(createdAt),
  });
}

test('hotspots: Head để đơn chờ quá 24 giờ', () => {
  const em = PEOPLE.em.personnelId;
  const run = (requests: ReturnType<typeof pendingAt>[]) =>
    findHotspots({
      weeks: [[], [], []],
      pending: pendingApprovals(makeDataset({ employees: world().employees, requests })),
      now: NOW,
    });
  // `NOW` là 2026-12-11T11:15:00Z; 24h01 trước là 2026-12-10T11:14:00Z.
  expect(run([pendingAt('2026-12-10T11:15:01Z', em)])).toEqual([]); // 23h59
  const over = run([pendingAt('2026-12-10T11:14:00Z', em)]); // 24h01
  expect(over).toEqual([
    {
      rule: 'HEAD_PENDING_OVER_24H',
      unit: 'Ocean',
      count: 1,
      text: LABELS.hotspots.HEAD_PENDING_OVER_24H.text('Ocean', 1),
      suggestion: LABELS.hotspots.HEAD_PENDING_OVER_24H.suggestion('Ocean'),
    },
  ]);
  expect(run([pendingAt('2026-12-01T00:00:00Z', PEOPLE.giang.personnelId)])).toEqual([]); // chờ Admin
  expect(run([pendingAt('2026-12-01T00:00:00Z', em, 'LATE_NOTICE')])).toEqual([]);
  expect(run([pendingAt('2026-12-10T11:14:00Z', em), pendingAt('2026-12-01T00:00:00Z', PEOPLE.chi.personnelId)]).map((h) => h.unit)).toEqual([
    'Mountain',
    'Ocean',
  ]);
});

function violations(personnelId: string, count: number, unit = 'Mountain'): DayFact[] {
  return Array.from({ length: count }, (_, i) =>
    makeFact({
      personnelId,
      fullName: `Tên ${personnelId}`,
      unit,
      date: d(`2026-12-0${i + 1}`),
      shifts: [{ violations: ['LATE_NOT_GRACED'] }, {}],
    }),
  );
}

test('hotspots: Repeat Violator 2 tuần liên tiếp', () => {
  const run = (w2: DayFact[], w1: DayFact[], w0: DayFact[]) =>
    findHotspots({ weeks: [w2, w1, w0], pending: noPending, now: NOW }).filter(
      (h) => h.rule === 'REPEAT_VIOLATOR_2_WEEKS',
    );
  const result = run([], violations('P1', 3), violations('P1', 2));
  expect(result).toEqual([
    {
      rule: 'REPEAT_VIOLATOR_2_WEEKS',
      unit: 'Mountain',
      count: 1,
      text: LABELS.hotspots.REPEAT_VIOLATOR_2_WEEKS.text('Mountain', 1),
      suggestion: LABELS.hotspots.REPEAT_VIOLATOR_2_WEEKS.suggestion('Mountain'),
    },
  ]);
  // Không ghi tên người.
  expect(JSON.stringify(result)).not.toContain('Tên P1');
  // 2 và 1: tuần −1 chỉ có 1 vi phạm.
  expect(run([], violations('P1', 1), violations('P1', 2))).toEqual([]);
  // Tuần hiện tại và tuần −2, tuần −1 sạch.
  expect(run(violations('P1', 2), [], violations('P1', 2))).toEqual([]);
  // Hai người khác nhau mỗi tuần không phải cùng một người.
  expect(run([], violations('P1', 2), violations('P2', 2))).toEqual([]);
});

test('personnelChanges: vào làm, nghỉ việc và chuyển Unit trong tuần', () => {
  const week = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'].map(d);
  const employees = [
    makeEmployee({ personnelId: 'J1', fullName: 'Vào làm', startDate: d('2026-12-09') }),
    makeEmployee({ personnelId: 'J2', fullName: 'Vào cuối tuần', startDate: d('2026-12-12') }),
    makeEmployee({ personnelId: 'J3', fullName: 'Vào tuần sau', startDate: d('2026-12-14') }),
    makeEmployee({ personnelId: 'L1', fullName: 'Nghỉ việc', endDate: d('2026-12-10'), active: false }),
    makeEmployee({ personnelId: 'L2', fullName: 'Nghỉ tuần trước', endDate: d('2026-12-04'), active: false }),
    makeEmployee({ personnelId: 'N1', fullName: 'Không chấm công', startDate: d('2026-12-09'), attendanceRequired: false }),
  ];
  const facts = week.map((date, i) =>
    makeFact({ personnelId: 'T1', fullName: 'Chuyển Unit', unit: i < 2 ? 'Mountain' : 'Ocean', date }),
  );
  const result = personnelChanges(facts, employees, week);
  expect(result.joined.map((p) => p.personnelId)).toEqual(['J1', 'J2']);
  expect(result.left.map((p) => p.personnelId)).toEqual(['L1']);
  expect(result.transferred).toEqual([
    { person: { personnelId: 'T1', fullName: 'Chuyển Unit', unit: 'Ocean' }, from: 'Mountain', to: 'Ocean' },
  ]);
  expect(personnelChanges([], employees, []).joined).toEqual([]);
});
