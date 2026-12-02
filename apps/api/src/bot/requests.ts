import type { Employee } from '../shared/model/employee.js';
import { requestIdOf, type HrRequest, type NewHrRequest } from '../shared/model/request.js';
import { alertAdmin } from './day-write.js';
import type { BotDeps } from './deps.js';
import { resolveApprover } from './approver.js';

export type RequestDraft = Pick<
  NewHrRequest,
  'type' | 'workDate' | 'shift' | 'reason' | 'note' | 'preNotified' | 'submitDeadline' | 'otStart' | 'otEnd'
>;

/**
 * Tạo đơn `Chờ duyệt` và gửi thẻ duyệt cho người duyệt (design mục 9).
 * Đơn trùng mã thì dùng lại, không gửi thẻ lần nữa; riêng `OT` đang `Từ chối` thì mở lại và gửi lại.
 */
export async function submitRequest(
  deps: BotDeps,
  i: { requester: Employee; draft: RequestDraft; now: Date },
): Promise<{ request: HrRequest; created: boolean }> {
  const { requester, draft, now } = i;
  const requestId = requestIdOf(draft.type, draft.workDate, requester.personnelId, draft.shift);
  const [existing, employees] = await Promise.all([deps.requests.get(requestId), deps.employees.list()]);
  const created = existing === null || (existing.type === 'OT' && existing.status === 'Từ chối');
  const approver = resolveApprover(requester, draft.type, employees);

  const request = await deps.requests.create({
    ...draft,
    personnelId: requester.personnelId,
    status: 'Chờ duyệt',
    approver: approver?.personnelId ?? null,
    decidedBy: null,
    decidedAt: null,
  });
  if (!created) return { request, created };

  if (approver === null) {
    await alertAdmin(deps, `NO-APPROVER-${requestId}`, `No approver found for request ${requestId}.`, now);
    return { request, created };
  }
  try {
    await deps.cards.send(
      { kind: 'person', personnelId: approver.personnelId },
      { kind: 'APPROVAL', workDate: request.workDate, requestId },
    );
  } catch (e) {
    deps.logger.error('Không gửi được thẻ duyệt', { requestId, approver: approver.personnelId, error: String(e) });
    await alertAdmin(
      deps,
      `APPROVAL-FAILED-${requestId}`,
      `Failed to send approval card for request ${requestId} to ${approver.fullName}: ${String(e)}`,
      now,
    );
  }
  return { request, created };
}
