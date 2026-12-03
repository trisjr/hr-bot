import { describe, expect, test } from 'vitest';
import type { Employee } from '../shared/model/employee.js';
import type { HrRequest, RequestType } from '../shared/model/request.js';
import { canDecide, resolveApprover } from './approver.js';
import { fixtureEmployees } from './testing/fixtures.js';

const all = fixtureEmployees();
const byId = (id: string, list: Employee[] = all) => list.find((e) => e.personnelId === id)!;
const approverOf = (requester: string, type: RequestType, list: Employee[] = all) =>
  resolveApprover(byId(requester, list), type, list)?.personnelId ?? null;

function req(personnelId: string, approver: string | null): HrRequest {
  return { requestId: 'R', personnelId, approver } as HrRequest;
}

describe('resolveApprover', () => {
  test('dòng 1: LATE_GRACE về Admin', () => {
    expect(approverOf('TNM001', 'LATE_GRACE')).toBe('TNM020');
  });

  test('dòng 2: MISSING_PUNCH, NO_LOGWORK về Head của Unit', () => {
    for (const type of ['MISSING_PUNCH', 'NO_LOGWORK'] as const) {
      expect(approverOf('TNM001', type)).toBe('TNM010');
    }
  });

  test('dòng 3: đơn của Head về Admin', () => {
    expect(approverOf('TNM010', 'MISSING_PUNCH')).toBe('TNM020');
  });

  test('dòng 4: đơn của Admin về CEO', () => {
    expect(approverOf('TNM020', 'MISSING_PUNCH')).toBe('TNM030');
  });

  test('Admin nộp LATE_GRACE vẫn về CEO', () => {
    expect(approverOf('TNM021', 'LATE_GRACE')).toBe('TNM030');
  });

  test('nhiều Admin: lấy PersonnelID nhỏ nhất trừ người nộp', () => {
    // TNM020 nộp thì về CEO (bước 1); bỏ CEO đi thì cũng không bao giờ là chính TNM020.
    expect(approverOf('TNM020', 'MISSING_PUNCH')).toBe('TNM030');
    expect(approverOf('TNM010', 'MISSING_PUNCH')).toBe('TNM020');
    const noFirstAdmin = all.map((e) => (e.personnelId === 'TNM020' ? { ...e, active: false } : e));
    expect(approverOf('TNM010', 'MISSING_PUNCH', noFirstAdmin)).toBe('TNM021');
  });

  test('Unit có 2 Head thì về Admin', () => {
    expect(approverOf('TNM003', 'MISSING_PUNCH')).toBe('TNM020');
  });

  test('Member không có Unit thì về Admin', () => {
    expect(approverOf('TNM002', 'MISSING_PUNCH')).toBe('TNM020');
  });

  test('Head không active bị bỏ qua: Unit còn 0 Head thì về Admin', () => {
    const list = all.map((e) => (e.personnelId === 'TNM010' ? { ...e, active: false } : e));
    expect(approverOf('TNM001', 'MISSING_PUNCH', list)).toBe('TNM020');
  });

  test('Head không active bị bỏ qua: Unit 2 Head còn 1 thì về Head đó', () => {
    const list = all.map((e) => (e.personnelId === 'TNM012' ? { ...e, active: false } : e));
    expect(approverOf('TNM003', 'MISSING_PUNCH', list)).toBe('TNM011');
  });

  test('không có Admin nào thì null', () => {
    const list = all.filter((e) => e.role !== 'Admin');
    expect(approverOf('TNM001', 'LATE_GRACE', list)).toBeNull();
  });
});

describe('canDecide', () => {
  test('Approver được', () => {
    expect(canDecide(byId('TNM010'), req('TNM001', 'TNM010'), all)).toBe(true);
  });

  test('Admin duyệt thay đơn chờ Head được', () => {
    expect(canDecide(byId('TNM021'), req('TNM001', 'TNM010'), all)).toBe(true);
  });

  test('Admin duyệt đơn chờ Admin khác được, kể cả đơn chưa có người duyệt', () => {
    expect(canDecide(byId('TNM021'), req('TNM001', 'TNM020'), all)).toBe(true);
    expect(canDecide(byId('TNM021'), req('TNM001', null), all)).toBe(true);
  });

  test('Admin không quyết được đơn của chính mình', () => {
    expect(canDecide(byId('TNM020'), req('TNM020', 'TNM020'), all)).toBe(false);
  });

  test('Admin không quyết được đơn chờ CEO', () => {
    expect(canDecide(byId('TNM021'), req('TNM020', 'TNM030'), all)).toBe(false);
    expect(canDecide(byId('TNM030'), req('TNM020', 'TNM030'), all)).toBe(true);
  });

  test('Head Unit khác không được', () => {
    expect(canDecide(byId('TNM011'), req('TNM001', 'TNM010'), all)).toBe(false);
  });

  test('Member không được', () => {
    expect(canDecide(byId('TNM002'), req('TNM001', 'TNM010'), all)).toBe(false);
  });

  test('Người không active không được', () => {
    const head = { ...byId('TNM010'), active: false };
    expect(canDecide(head, req('TNM001', 'TNM010'), all)).toBe(false);
  });
});
