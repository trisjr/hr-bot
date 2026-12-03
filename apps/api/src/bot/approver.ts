import type { Employee } from '../shared/model/employee.js';
import type { HrRequest } from '../shared/model/request.js';
import { canDecideItem } from './admin-item.js';

/**
 * Admin ghi vào trường `approver` của đơn: Admin đang hoạt động có PersonnelID nhỏ nhất, trừ người nộp; `null` khi
 * không còn Admin nào quyết được đơn. Thẻ luôn vào Nhóm Admin, và Admin nào khác (trừ người nộp) cũng quyết được (`canDecide`).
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
