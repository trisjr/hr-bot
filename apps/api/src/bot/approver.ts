import type { Employee } from '../shared/model/employee.js';
import type { HrRequest } from '../shared/model/request.js';
import { canDecideItem } from './admin-item.js';

/**
 * Admin nhận thẻ duyệt của một đơn: Admin đang hoạt động có PersonnelID nhỏ nhất, trừ người nộp.
 * Chỉ quyết định nơi gửi thẻ; Admin nào khác (trừ người nộp) cũng quyết được đơn (`canDecide`).
 */
export function resolveApprover(requester: Employee, employees: Employee[]): Employee | null {
  const admins = employees
    .filter((e) => e.active && e.role === 'Admin' && e.personnelId !== requester.personnelId)
    .sort((a, b) => a.personnelId.localeCompare(b.personnelId));
  return admins[0] ?? null;
}

/** Mọi đơn do Admin quyết; Head và CEO không quyết đơn nào, và không ai quyết đơn của chính mình. */
export function canDecide(actor: Employee, request: HrRequest): boolean {
  return canDecideItem(actor, request.personnelId);
}
