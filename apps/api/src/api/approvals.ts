import { canDecide } from '../bot/handlers/approval.js';
import type { View } from '../bot/view.js';
import { viewOfIntent } from '../bot/views.js';
import type { Employee } from '../shared/model/employee.js';
import type { HrRequest } from '../shared/model/request.js';
import { localDateOf } from '../shared/time.js';
import type { SiteDeps } from '../site/deps.js';
import { pendingForViewer } from '../site/pending.js';

/** Đơn `Chờ duyệt` của `employee` kèm tên người nộp (rơi về mã nhân viên nếu không tìm thấy), theo `pendingForViewer`. */
export async function pendingWithNames(
  deps: SiteDeps,
  employee: Employee,
): Promise<{ request: HrRequest; requesterName: string }[]> {
  const [pending, employees] = await Promise.all([
    pendingForViewer(deps, employee, localDateOf(deps.clock.now())),
    deps.employees.list(),
  ]);
  const nameOf = (id: string) => employees.find((e) => e.personnelId === id)?.fullName ?? id;
  return pending.map((request) => ({ request, requesterName: nameOf(request.personnelId) }));
}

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
