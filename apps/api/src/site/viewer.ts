import { employeeByUpn } from '../bot/identity.js';
import type { Employee } from '../shared/model/employee.js';
import type { SiteDeps } from './deps.js';

export interface Viewer {
  upn: string;
  /** Người `Active` trong `HR_Employees` khớp UPN; `null` khi không nhận ra (kể cả owner). */
  employee: Employee | null;
  isOwner: boolean;
}

export async function resolveViewer(deps: SiteDeps, upn: string): Promise<Viewer> {
  const employee = await employeeByUpn(deps, upn);
  const isOwner = upn.trim().toLowerCase() === deps.config.ownerEmail.trim().toLowerCase();
  if (employee === null && !isOwner) deps.logger.info('UPN không khớp nhân viên', { upn });
  return { upn, employee, isOwner };
}
