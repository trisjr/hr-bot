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
  return {
    upn,
    employee: await employeeByUpn(deps, upn),
    isOwner: upn.trim().toLowerCase() === deps.config.ownerEmail.trim().toLowerCase(),
  };
}
