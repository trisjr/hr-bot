import { describe, expect, test } from 'vitest';
import { requestIdOf } from '../shared/model/request.js';
import { D, makeTestDeps, newRequest, OWNER_EMAIL, vn } from './testing/fixtures.js';
import { submitRequest, type RequestDraft } from './requests.js';

const NOW = vn('2026-12-08', '09:00');

const draft = (patch: Partial<RequestDraft> = {}): RequestDraft => ({
  type: 'MISSING_PUNCH',
  workDate: D,
  shift: 'Chiều',
  reason: 'Quên bấm',
  note: null,
  preNotified: false,
  submitDeadline: null,
  otStart: null,
  otEnd: null,
  ...patch,
});

describe('submitRequest', () => {
  test('đơn mới gửi APPROVAL đúng người duyệt', async () => {
    const t = makeTestDeps(NOW);
    const { request, created } = await submitRequest(t.deps, { requester: t.employee('TNM001'), draft: draft(), now: NOW });
    expect(created).toBe(true);
    expect(request).toMatchObject({ status: 'Chờ duyệt', approver: 'TNM010', personnelId: 'TNM001' });
    expect(t.cards.sent).toHaveLength(1);
    expect(t.cards.sent[0]!.target).toEqual({ kind: 'person', personnelId: 'TNM010' });
    expect(t.cards.sent[0]!.intent).toEqual({ kind: 'APPROVAL', workDate: D, requestId: request.requestId });
  });

  test('đơn trùng mã không gửi lại thẻ', async () => {
    const t = makeTestDeps(NOW);
    await submitRequest(t.deps, { requester: t.employee('TNM001'), draft: draft(), now: NOW });
    const again = await submitRequest(t.deps, { requester: t.employee('TNM001'), draft: draft({ reason: 'khác' }), now: NOW });
    expect(again.created).toBe(false);
    expect(again.request.reason).toBe('Quên bấm');
    expect(t.cards.sent).toHaveLength(1);
  });

  test('OT bị từ chối được mở lại và gửi lại thẻ duyệt', async () => {
    const t = makeTestDeps(NOW);
    await t.repos.requests.create(
      newRequest({ type: 'OT', personnelId: 'TNM001', status: 'Từ chối', approver: 'TNM010', decidedBy: 'TNM010' }),
    );
    const ot = draft({ type: 'OT', shift: null, otStart: vn('2026-12-07', '18:00'), otEnd: vn('2026-12-07', '20:00') });
    const { request, created } = await submitRequest(t.deps, { requester: t.employee('TNM001'), draft: ot, now: NOW });
    expect(created).toBe(true);
    expect(request.status).toBe('Chờ duyệt');
    expect(t.cards.sent.map((s) => s.intent.kind)).toEqual(['APPROVAL']);
  });

  test('không có người duyệt thì tạo đơn approver null và cảnh báo Admin', async () => {
    const t = makeTestDeps(NOW);
    for (const id of ['TNM020', 'TNM021']) t.repos.employees.update(t.employee(id).id, { active: false });
    const { request } = await submitRequest(t.deps, {
      requester: t.employee('TNM001'),
      draft: draft({ type: 'LATE_GRACE', shift: 'Sáng' }),
      now: NOW,
    });
    expect(request.approver).toBeNull();
    expect(await t.repos.requests.get(request.requestId)).not.toBeNull();
    expect(t.cards.sent).toHaveLength(1);
    // Không còn Admin Active: chỉ owner nhận.
    expect(t.cards.sent[0]!.target).toEqual({ kind: 'email', email: OWNER_EMAIL });
    expect(t.cards.sent[0]!.intent.kind).toBe('ADMIN_ALERT');
  });

  test('gửi thẻ duyệt lỗi thì đơn vẫn tạo và cảnh báo Admin', async () => {
    const t = makeTestDeps(NOW);
    t.cards.failFor({ kind: 'person', personnelId: 'TNM010' });
    const { request } = await submitRequest(t.deps, { requester: t.employee('TNM001'), draft: draft(), now: NOW });
    expect(await t.repos.requests.get(requestIdOf('MISSING_PUNCH', D, 'TNM001', 'Chiều'))).not.toBeNull();
    expect(request.approver).toBe('TNM010');
    expect(t.cards.sent.map((s) => s.intent.kind)).toEqual(['ADMIN_ALERT', 'ADMIN_ALERT', 'ADMIN_ALERT']);
    expect(t.logger.lines.some((l) => l.startsWith('ERROR'))).toBe(true);
  });
});
