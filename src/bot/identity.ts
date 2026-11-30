import type { Employee } from '../shared/model/employee.js';
import type { BotDeps } from './deps.js';

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Người bấm: UPN khớp `Email` trong `HR_Employees` (không phân biệt hoa thường), chỉ lấy người `Active`. */
export async function employeeByUpn(deps: Pick<BotDeps, 'employees'>, upn: string): Promise<Employee | null> {
  const employees = await deps.employees.list();
  return employees.find((e) => e.active && sameEmail(e.email, upn)) ?? null;
}
