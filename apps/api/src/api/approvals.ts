import { approvalStateOf, approvalView, canDecide } from '../bot/handlers/approval.js';
import type { View } from '../bot/view.js';
import type { Employee } from '../shared/model/employee.js';
import { isOpenRequest } from '../shared/model/request.js';
import type { SiteDeps } from '../site/deps.js';

/**
 * View chi tiết một đơn; `null` (404) khi không có đơn hoặc người xem không phải Admin quyết được đơn lẫn người nộp.
 * Người nộp (kể cả Admin xem đơn của chính mình) xem đơn còn mở thì nhận state `forbidden` (không có nút).
 */
export async function approvalDetailView(deps: SiteDeps, actor: Employee | null, requestId: string): Promise<View | null> {
  if (actor === null) return null;
  const [request, employees] = await Promise.all([deps.requests.get(requestId), deps.employees.list()]);
  if (request === null) return null;
  const decider = canDecide(actor, request);
  if (!decider && request.personnelId !== actor.personnelId) return null;
  if (!decider && isOpenRequest(request.status)) return approvalView(deps, request, employees, { kind: 'forbidden' });
  return approvalView(deps, request, employees, await approvalStateOf(deps, request, employees, decider));
}
