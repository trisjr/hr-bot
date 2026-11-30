import type { Employee } from '../shared/model/employee.js';
import type { BotDeps } from './deps.js';

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function employeeByUpn(deps: BotDeps, upn: string): Promise<Employee | null> {
  const employees = await deps.employees.list();
  return employees.find((e) => e.active && sameEmail(e.email, upn)) ?? null;
}

/** Người bấm: conversation đã lưu cho ra UPN, UPN khớp `Email` trong `HR_Employees` (không lưu PersonnelID cũ). */
export async function resolveActor(deps: BotDeps, aadObjectId: string): Promise<Employee | null> {
  const conversation = await deps.botState.getConversation(aadObjectId);
  if (conversation === null) return null;
  return employeeByUpn(deps, conversation.upn);
}
