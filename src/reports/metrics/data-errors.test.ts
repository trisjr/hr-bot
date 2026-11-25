import { expect, test } from 'vitest';
import type { ConversationEntry } from '../../shared/model/bot-state.js';
import { parseLocalDate as d } from '../../shared/time.js';
import { LABELS } from '../labels.js';
import { makeDataset, makeEmployee, makeRecord, PEOPLE, punch, world } from '../testing/fixtures.js';
import { scriptedRules } from '../testing/scripted-rules.js';
import { dataErrors, notInstalled } from './data-errors.js';

const L = LABELS.dataErrors;
const rules = scriptedRules();
const DAY = d('2026-12-08');
const an = PEOPLE.an;

function conversation(personnelId: string | null, upn = 'x@example.test'): ConversationEntry {
  return {
    aadObjectId: `aad-${upn}`,
    upn,
    personnelId,
    conversationId: 'conv',
    reference: {},
    updatedAt: new Date('2026-12-01T00:00:00Z'),
  };
}

test('dataErrors: dữ liệu sạch không có lỗi', () => {
  expect(dataErrors(world(), DAY, rules)).toEqual([]);
});

test('dataErrors: Out sáng sớm hơn In sáng', () => {
  const ds = world();
  ds.records = [
    makeRecord(an.personnelId, '2026-12-08', {
      inMorning: punch('2026-12-08', '08:00'),
      outMorning: punch('2026-12-08', '07:00'),
    }),
  ];
  expect(dataErrors(ds, DAY, rules)).toEqual([
    { kind: 'PUNCH_ORDER', text: L.outBeforeIn(an.fullName, L.parts.morning) },
  ]);
});

test('dataErrors: Out chiều không có In chiều', () => {
  const ds = world();
  ds.records = [makeRecord(an.personnelId, '2026-12-08', { outAfternoon: punch('2026-12-08', '17:30') })];
  expect(dataErrors(ds, DAY, rules)).toEqual([
    { kind: 'PUNCH_ORDER', text: L.outWithoutIn(an.fullName, L.parts.afternoon) },
  ]);
});

test('dataErrors: bản ghi OT cuối tuần so inMorning với outAfternoon và không báo sai', () => {
  const ds = world();
  ds.records = [
    makeRecord(an.personnelId, '2026-12-12', {
      inMorning: punch('2026-12-12', '09:00'),
      outAfternoon: punch('2026-12-12', '15:00'),
    }),
  ];
  expect(dataErrors(ds, d('2026-12-12'), rules)).toEqual([]);

  ds.records = [
    makeRecord(an.personnelId, '2026-12-12', {
      inMorning: punch('2026-12-12', '15:00'),
      outAfternoon: punch('2026-12-12', '09:00'),
    }),
  ];
  expect(dataErrors(ds, d('2026-12-12'), rules).map((e) => e.kind)).toEqual(['PUNCH_ORDER']);
});

test('dataErrors: chỉ xét bản ghi của đúng ngày báo cáo', () => {
  const ds = world();
  ds.records = [makeRecord(an.personnelId, '2026-12-07', { outMorning: punch('2026-12-07', '12:00') })];
  expect(dataErrors(ds, DAY, rules)).toEqual([]);
});

test('dataErrors: UPN không khớp (personnelId null)', () => {
  const ds = world();
  ds.conversations = [conversation(null, 'la@example.test'), conversation(an.personnelId)];
  expect(dataErrors(ds, DAY, rules)).toEqual([
    { kind: 'UPN_UNMATCHED', text: L.upnUnmatched('la@example.test') },
  ]);
});

test('dataErrors: Unit có 0 Head và Unit có 2 Head', () => {
  const ds = world();
  ds.employees.push(makeEmployee({ personnelId: 'TNM810', unit: 'Pixel', role: 'Member' }));
  ds.employees.push(makeEmployee({ personnelId: 'TNM811', unit: 'Ocean', role: 'Head' }));
  const errors = dataErrors(ds, DAY, rules).filter((e) => e.kind === 'UNIT_HEAD_COUNT');
  expect(errors.map((e) => e.text)).toEqual([L.unitHeadCount('Ocean', 2), L.unitHeadCount('Pixel', 0)]);
});

test('dataErrors: Member không có Unit', () => {
  const ds = world();
  ds.employees.push(makeEmployee({ personnelId: 'TNM812', fullName: 'Thiếu Unit', unit: null, role: 'Member' }));
  expect(dataErrors(ds, DAY, rules)).toEqual([
    { kind: 'UNIT_MISSING', text: L.unitMissing('Thiếu Unit') },
  ]);
});

test('dataErrors: Active = Không mà EndDate = null', () => {
  const ds = world();
  ds.employees.push(
    makeEmployee({ personnelId: 'TNM813', fullName: 'Nghỉ chưa ngày', active: false, endDate: null }),
  );
  expect(dataErrors(ds, DAY, rules)).toEqual([
    { kind: 'INACTIVE_NO_END_DATE', text: L.inactiveNoEndDate('Nghỉ chưa ngày') },
  ]);
});

test('dataErrors: hai dòng nghỉ trùng ca', () => {
  const ds = world();
  ds.leaves = [
    { id: 'a', personnelId: an.personnelId, date: DAY, type: 'P', half: 'Cả ngày' },
    { id: 'b', personnelId: an.personnelId, date: DAY, type: 'KL', half: 'Sáng' },
    { id: 'c', personnelId: PEOPLE.binh.personnelId, date: DAY, type: 'P', half: 'Sáng' },
    { id: 'd', personnelId: PEOPLE.binh.personnelId, date: DAY, type: 'P', half: 'Chiều' },
  ];
  expect(dataErrors(ds, DAY, rules)).toEqual([
    { kind: 'LEAVE_OVERLAP', text: L.leaveOverlap(an.fullName, 'Sáng') },
  ]);
});

test('notInstalled: gồm CEO, kèm cờ attendanceRequired', () => {
  const ds = world();
  ds.conversations = [conversation(an.personnelId)];
  const missing = notInstalled(ds);
  const ceo = missing.find((p) => p.personnelId === PEOPLE.hoa.personnelId);
  expect(ceo).toEqual({ personnelId: PEOPLE.hoa.personnelId, fullName: PEOPLE.hoa.fullName, attendanceRequired: false });
  expect(missing.find((p) => p.personnelId === PEOPLE.binh.personnelId)?.attendanceRequired).toBe(true);
});

test('notInstalled: người có conversation không có trong danh sách, người không Active cũng không', () => {
  const ds = makeDataset({
    employees: [
      makeEmployee({ personnelId: 'TNM820' }),
      makeEmployee({ personnelId: 'TNM821' }),
      makeEmployee({ personnelId: 'TNM822', active: false, endDate: d('2026-11-30') }),
    ],
    conversations: [conversation('TNM820')],
  });
  expect(notInstalled(ds).map((p) => p.personnelId)).toEqual(['TNM821']);
});
