import { expect, test } from 'vitest';
import { parseLocalDate as d } from '../../shared/time.js';
import { makeFact, makeRequest, PEOPLE } from '../testing/fixtures.js';
import { lateItems, repeatViolators, violationsOf } from './violations.js';

const chi = PEOPLE.chi;

test('violationsOf: gom vi phạm của từng ca và của ngày, mỗi vi phạm một dòng', () => {
  const facts = [
    makeFact({
      personnelId: chi.personnelId,
      fullName: chi.fullName,
      shifts: [{ violations: ['LATE_NOT_GRACED'] }, {}],
    }),
    makeFact({
      personnelId: PEOPLE.dung.personnelId,
      fullName: PEOPLE.dung.fullName,
      dayViolations: ['NO_LOGWORK'],
    }),
    makeFact({
      personnelId: PEOPLE.em.personnelId,
      fullName: PEOPLE.em.fullName,
      shifts: [{ violations: ['MISSING_DATA'] }, {}],
    }),
  ];
  const items = violationsOf(facts);
  expect(items).toHaveLength(3);
  expect(items.map((i) => [i.personnelId, i.shift, i.kind])).toEqual([
    [chi.personnelId, 'Sáng', 'LATE_NOT_GRACED'],
    [PEOPLE.dung.personnelId, null, 'NO_LOGWORK'],
    [PEOPLE.em.personnelId, 'Sáng', 'MISSING_DATA'],
  ]);
});

test('repeatViolators: 2 vi phạm là Repeat Violator, 1 thì không', () => {
  const facts = [
    makeFact({
      personnelId: chi.personnelId,
      fullName: chi.fullName,
      date: d('2026-12-07'),
      shifts: [{ violations: ['LATE_NOT_GRACED'] }, {}],
    }),
    makeFact({
      personnelId: chi.personnelId,
      fullName: chi.fullName,
      date: d('2026-12-09'),
      shifts: [{}, { violations: ['EARLY_LEAVE'] }],
    }),
    makeFact({
      personnelId: PEOPLE.binh.personnelId,
      fullName: PEOPLE.binh.fullName,
      shifts: [{ violations: ['MISSING_DATA'] }, {}],
    }),
  ];
  const result = repeatViolators(facts);
  expect(result.map((r) => [r.personnelId, r.count])).toEqual([[chi.personnelId, 2]]);
  expect(repeatViolators(facts, 3)).toEqual([]);
});

test('lateItems: kèm số phút, cờ báo trước và graced', () => {
  const an = PEOPLE.an.personnelId;
  const facts = [
    makeFact({
      personnelId: an,
      shifts: [{ lateMinutes: 20, status: 'Muộn' }, {}],
      requests: [makeRequest({ personnelId: an, type: 'LATE_NOTICE', shift: 'Sáng', status: 'Đã ghi nhận' })],
    }),
    makeFact({
      personnelId: PEOPLE.dung.personnelId,
      fullName: PEOPLE.dung.fullName,
      shifts: [{}, { lateMinutes: 35, status: 'Muộn', graced: true }],
    }),
    makeFact({ personnelId: PEOPLE.binh.personnelId }),
  ];
  expect(lateItems(facts)).toEqual([
    { personnelId: an, fullName: PEOPLE.an.fullName, shift: 'Sáng', lateMinutes: 20, preNotified: true, graced: false },
    {
      personnelId: PEOPLE.dung.personnelId,
      fullName: PEOPLE.dung.fullName,
      shift: 'Chiều',
      lateMinutes: 35,
      preNotified: false,
      graced: true,
    },
  ]);
});

test('lateItems: báo trước ca sáng không tính cho ca chiều', () => {
  const an = PEOPLE.an.personnelId;
  const fact = makeFact({
    personnelId: an,
    shifts: [{}, { lateMinutes: 20, status: 'Muộn' }],
    requests: [makeRequest({ personnelId: an, type: 'LATE_NOTICE', shift: 'Sáng', status: 'Đã ghi nhận' })],
  });
  expect(lateItems([fact])[0]!.preNotified).toBe(false);
});
