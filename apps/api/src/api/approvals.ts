import { canDecide } from '../bot/handlers/approval.js';
import type { View } from '../bot/view.js';
import { viewOfIntent } from '../bot/views.js';
import type { Employee } from '../shared/model/employee.js';
import type { SiteDeps } from '../site/deps.js';

/**
 * View chi tiết một đơn; `null` (404) khi không có đơn hoặc người xem không phải người duyệt lẫn người nộp.
 * Người nộp xem đơn còn chờ thì nhận state `forbidden` (không có nút duyệt).
 */
export async function approvalDetailView(deps: SiteDeps, actor: Employee | null, requestId: string): Promise<View | null> {
  if (actor === null) return null;
  const [request, employees] = await Promise.all([deps.requests.get(requestId), deps.employees.list()]);
  if (request === null) return null;
  const decider = canDecide(actor, request, employees);
  if (!decider && request.personnelId !== actor.personnelId) return null;

  const view = await viewOfIntent(deps, null, { kind: 'APPROVAL', workDate: request.workDate, requestId }, deps.clock.now());
  if (view.kind !== 'approval') return null;
  if (view.view.state.kind === 'pending' && !decider) {
    return { kind: 'approval', view: { ...view.view, state: { kind: 'forbidden' } } };
  }
  return view;
}
