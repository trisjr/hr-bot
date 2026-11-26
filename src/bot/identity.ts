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

const CONVERSATION_TYPES = ['personal', 'groupChat', 'channel'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

/** Chỉ coi là chat 1-1 khi Teams nói đúng `personal`; giá trị thiếu hoặc lạ đi nhánh chỉ ghi log, không lưu. */
export const asConversationType = (t: string | undefined): ConversationType =>
  CONVERSATION_TYPES.find((c) => c === t) ?? 'channel';

export interface InstallInput {
  conversationType: ConversationType;
  conversationId: string;
  aadObjectId: string;
  upn: string | null;
  reference: unknown;
}

export async function handleInstall(deps: BotDeps, i: InstallInput): Promise<void> {
  if (i.conversationType !== 'personal') {
    // Lấy conversationId của group chat Admin, CEO cho cấu hình (design mục 11).
    deps.logger.info('Bot được thêm vào hội thoại', {
      conversationId: i.conversationId,
      conversationType: i.conversationType,
    });
    return;
  }
  if (i.upn === null) {
    deps.logger.error('Không lấy được UPN khi cài app', { aadObjectId: i.aadObjectId });
    return;
  }
  const employee = await employeeByUpn(deps, i.upn);
  await deps.botState.upsertConversation({
    aadObjectId: i.aadObjectId,
    upn: i.upn,
    personnelId: employee?.personnelId ?? null,
    conversationId: i.conversationId,
    reference: i.reference,
  });
  deps.logger.info('Đã lưu conversation', { aadObjectId: i.aadObjectId, personnelId: employee?.personnelId ?? null });
}
