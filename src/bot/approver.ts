import type { Employee, Role } from '../shared/model/employee.js';
import type { HrRequest, RequestType } from '../shared/model/request.js';

function smallest(employees: Employee[], role: Role, except: string): Employee | null {
  const candidates = employees
    .filter((e) => e.active && e.role === role && e.personnelId !== except)
    .sort((a, b) => a.personnelId.localeCompare(b.personnelId));
  return candidates[0] ?? null;
}

/** Người duyệt theo bảng ở design mục 9, áp theo thứ tự 1–5. */
export function resolveApprover(requester: Employee, type: RequestType, employees: Employee[]): Employee | null {
  const admin = () => smallest(employees, 'Admin', requester.personnelId);
  if (requester.role === 'Admin') return smallest(employees, 'CEO', requester.personnelId);
  if (type === 'LATE_GRACE') return admin();
  if (requester.role === 'Head') return admin();
  if (requester.unit === null) return admin();
  const heads = employees.filter((e) => e.active && e.role === 'Head' && e.unit === requester.unit);
  if (heads.length !== 1) return admin();
  return heads[0]!;
}

/**
 * Người được giao duyệt, hoặc Admin duyệt thay khi người được giao không phải CEO.
 * Không ai quyết được đơn của chính mình.
 */
export function canDecide(actor: Employee, request: HrRequest, employees: Employee[]): boolean {
  if (!actor.active || actor.personnelId === request.personnelId) return false;
  if (actor.personnelId === request.approver) return true;
  if (actor.role !== 'Admin') return false;
  const assigned = employees.find((e) => e.personnelId === request.approver);
  return assigned?.role !== 'CEO';
}
