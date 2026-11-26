import { expect, test } from 'vitest';
import { parseLocalDate as d } from '../../shared/time.js';
import { makeDataset, makeRequest, PEOPLE, world } from '../testing/fixtures.js';
import { createdOnDate, pendingApprovals, pendingFor, pendingOverHours, waitsForAdmin } from './pending.js';

const id = (p: keyof typeof PEOPLE) => PEOPLE[p].personnelId;

function dataset(requests = [
  makeRequest({ personnelId: id('an'), type: 'NO_LOGWORK', shift: null, approver: id('chi') }),
  makeRequest({ personnelId: id('dung'), type: 'MISSING_PUNCH', shift: 'Chiều', approver: id('em') }),
  makeRequest({ personnelId: id('em'), type: 'LATE_GRACE', shift: 'Chiều', approver: id('giang') }),
  makeRequest({ personnelId: id('giang'), type: 'OT', shift: null, approver: id('hoa') }),
]) {
  return makeDataset({ employees: world().employees, requests });
}

test('pendingApprovals: chỉ Chờ duyệt, bỏ LATE_NOTICE', () => {
  const ds = dataset([
    makeRequest({ personnelId: id('an'), type: 'NO_LOGWORK', shift: null, approver: id('chi') }),
    makeRequest({ personnelId: id('an'), type: 'MISSING_PUNCH', approver: id('chi'), status: 'Đã duyệt' }),
    makeRequest({ personnelId: id('an'), type: 'LATE_GRACE', approver: id('chi'), status: 'Từ chối' }),
    makeRequest({ personnelId: id('an'), type: 'LATE_NOTICE', approver: null }),
  ]);
  const items = pendingApprovals(ds);
  expect(items.map((i) => i.request.type)).toEqual(['NO_LOGWORK']);
  expect(items[0]).toMatchObject({
    requesterName: PEOPLE.an.fullName,
    requesterUnit: 'Mountain',
    approverRole: 'Head',
    approverUnit: 'Mountain',
  });
});

test('pendingApprovals: đơn có workDate ngày trước vẫn có mặt, cũ trước', () => {
  const ds = dataset([
    makeRequest({
      personnelId: id('an'),
      type: 'NO_LOGWORK',
      shift: null,
      approver: id('chi'),
      workDate: d('2026-12-08'),
      createdAt: new Date('2026-12-09T03:00:00Z'),
    }),
    makeRequest({
      personnelId: id('binh'),
      type: 'MISSING_PUNCH',
      approver: id('chi'),
      workDate: d('2026-11-20'),
      createdAt: new Date('2026-11-21T03:00:00Z'),
    }),
  ]);
  expect(pendingApprovals(ds).map((i) => i.request.workDate)).toEqual([d('2026-11-20'), d('2026-12-08')]);
});

test('pendingFor Head: chỉ đơn có approver là Head của Unit, không có LATE_GRACE', () => {
  const items = pendingApprovals(dataset());
  const ocean = pendingFor({ role: 'Head', unit: 'Ocean' }, items);
  // Cùng Unit Ocean còn đơn LATE_GRACE của Head Ocean, nhưng approver là Admin nên không có.
  expect(ocean.map((i) => i.request.type)).toEqual(['MISSING_PUNCH']);
  const mountain = pendingFor({ role: 'Head', unit: 'Mountain' }, items);
  expect(mountain.map((i) => i.request.type)).toEqual(['NO_LOGWORK']);
  expect(pendingFor({ role: 'Head', unit: 'Pixel' }, items)).toEqual([]);
});

test('pendingFor Admin: gồm đơn chờ Admin và chờ Head, bỏ đơn chờ CEO', () => {
  const items = pendingApprovals(dataset());
  const admin = pendingFor({ role: 'Admin' }, items);
  expect(admin.map((i) => i.request.type).sort()).toEqual(['LATE_GRACE', 'MISSING_PUNCH', 'NO_LOGWORK']);
  expect(pendingFor({ role: 'CEO' }, items)).toHaveLength(4);
});

test('đơn không có người duyệt (approver trống hoặc không tìm thấy) là đơn chờ Admin', () => {
  const ds = dataset([
    makeRequest({ personnelId: id('an'), type: 'NO_LOGWORK', shift: null, approver: null }),
    makeRequest({ personnelId: id('binh'), type: 'MISSING_PUNCH', approver: 'TNM999' }),
    makeRequest({ personnelId: id('dung'), type: 'MISSING_PUNCH', shift: 'Chiều', approver: id('em') }),
    makeRequest({ personnelId: id('giang'), type: 'OT', shift: null, approver: id('hoa') }),
  ]);
  const items = pendingApprovals(ds);
  expect(items.map((i) => [i.requesterName, i.approverRole])).toEqual([
    [PEOPLE.an.fullName, null],
    [PEOPLE.binh.fullName, null],
    [PEOPLE.dung.fullName, 'Head'],
    [PEOPLE.giang.fullName, 'CEO'],
  ]);
  expect(items.map(waitsForAdmin)).toEqual([true, true, false, false]);
  // Admin thấy 2 đơn mồ côi và đơn chờ Head, không thấy đơn chờ CEO.
  expect(pendingFor({ role: 'Admin' }, items).map((i) => i.requesterName)).toEqual([
    PEOPLE.an.fullName,
    PEOPLE.binh.fullName,
    PEOPLE.dung.fullName,
  ]);
  // Head không thấy đơn mồ côi; CEO thấy mọi đơn; không đơn nào bị tính là chờ Head quá hạn.
  expect(pendingFor({ role: 'Head', unit: 'Mountain' }, items)).toEqual([]);
  expect(pendingFor({ role: 'CEO' }, items)).toHaveLength(4);
  expect(pendingOverHours(items, new Date('2027-01-01T00:00:00Z'), 24).map((i) => i.requesterName)).toEqual([
    PEOPLE.dung.fullName,
  ]);
});

test('pendingOverHours: đúng 24 giờ chưa tính, 24 giờ 1 phút tính', () => {
  const now = new Date('2026-12-09T03:00:00Z');
  const make = (createdAt: string, approver: string, type: 'MISSING_PUNCH' | 'LATE_GRACE' = 'MISSING_PUNCH') =>
    makeRequest({ personnelId: id('an'), type, shift: 'Sáng', approver, createdAt: new Date(createdAt) });
  const ds = dataset([
    make('2026-12-08T03:00:01Z', id('chi')), // 23h59m59s
    make('2026-12-08T03:00:00Z', id('em')), // đúng 24h
    make('2026-12-08T02:59:00Z', id('chi')), // 24h01m
    make('2026-12-07T03:00:00Z', id('giang'), 'LATE_GRACE'), // chờ Admin: không tính
  ]);
  const over = pendingOverHours(pendingApprovals(ds), now, 24);
  expect(over.map((i) => i.request.createdAt.toISOString())).toEqual(['2026-12-08T02:59:00.000Z']);
});

test('createdOnDate: 2026-12-07T17:00:00Z là 2026-12-08', () => {
  const r = makeRequest({ personnelId: id('an'), createdAt: new Date('2026-12-07T17:00:00Z') });
  expect(createdOnDate(r)).toBe(d('2026-12-08'));
  const before = makeRequest({ personnelId: id('an'), createdAt: new Date('2026-12-07T16:59:00Z') });
  expect(createdOnDate(before)).toBe(d('2026-12-07'));
});
