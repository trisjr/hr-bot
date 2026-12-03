// Danh sách thẻ của từng slot: Check-in, Check-out (design mục 8, 10, Q10, Q17, G4).
import { recordIdOf, type ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { CardIntent, CardTarget } from '../shared/ports/card-sender.js';
import type { LocalDate } from '../shared/time.js';
import { coveredByFullDay } from './absent.js';
import { punchCardRecipients } from './recipients.js';
import { loadDays } from './refresh.js';
import { sendAdminAlert, shortHash, type SendItem, type SendRun } from './send.js';
import type { JobContext } from './types.js';

const person = (personnelId: string): CardTarget => ({ kind: 'person', personnelId });

/**
 * Thẻ Check-in, Check-out của ca `shift` cho người nhận theo Q10. Thẻ không mang logwork nên không đọc ClickUp.
 */
export async function punchCardItems(
  ctx: JobContext,
  date: LocalDate,
  card: 'CHECK_IN' | 'CHECK_OUT',
  shift: ShiftName,
): Promise<SendItem[]> {
  const [employees, leaves, requests] = await Promise.all([
    ctx.employees.list(),
    ctx.leaves.listInRange(date, date),
    ctx.requests.listInRange(date, date),
  ]);
  // Ca vắng quyết "Full day" từ sáng là nghỉ cả ca chiều, như một dòng nghỉ phép (issue #36).
  const recipients = punchCardRecipients(employees, leaves, requests, date, shift, ctx.config.goLiveDate).filter(
    (e) => shift === 'Sáng' || !coveredByFullDay(requests, e.personnelId),
  );
  return recipients.map((e): SendItem => {
    const target = person(e.personnelId);
    if (card === 'CHECK_IN') return { target, intent: { kind: 'CHECK_IN', workDate: date, shift } };
    const intent: CardIntent = { kind: 'CHECK_OUT', workDate: date, shift, logwork: null };
    return { target, intent };
  });
}

/** Một `ADMIN_ALERT` gộp mọi người có `LogworkStatus = Lỗi đọc` ngày `date` (design mục 10, G4). */
export async function alertLogworkErrors(ctx: JobContext, run: SendRun, date: LocalDate): Promise<void> {
  const data = await loadDays(ctx, date, date);
  const failed: Employee[] = data.employees
    .filter((e) => data.records.get(recordIdOf(date, e.personnelId))?.logworkStatus === 'Lỗi đọc')
    .sort((a, b) => a.personnelId.localeCompare(b.personnelId));
  if (failed.length === 0) return;
  const lines = failed.map((e) => `- ${e.fullName} (${e.personnelId})`);
  await sendAdminAlert(
    ctx,
    run,
    `LOGWORK-READ-${shortHash(failed.map((e) => e.personnelId))}`,
    [`Failed to read ClickUp logwork on ${date} for ${failed.length} people:`, ...lines].join('\n'),
  );
}
