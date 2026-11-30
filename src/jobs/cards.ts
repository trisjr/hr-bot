// Danh sách thẻ của từng slot: Check-in, Check-out, OT, giải trình (design mục 8, 10, Q10, Q16, Q17, G4).
import { readLogwork } from '../bot/handlers/logwork.js';
import { recordIdOf, type AttendanceRecord, type ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { CardIntent, CardTarget } from '../shared/ports/card-sender.js';
import type { LocalDate } from '../shared/time.js';
import { isScheduled, punchCardRecipients } from './recipients.js';
import { loadDays } from './refresh.js';
import { sendAdminAlert, shortHash, type SendItem, type SendRun } from './send.js';
import type { JobContext, Slot } from './types.js';

const person = (personnelId: string): CardTarget => ({ kind: 'person', personnelId });

/**
 * Thẻ Check-in, Check-out của ca `shift` cho người nhận theo Q10. Thẻ Check-out chiều đọc logwork ngay trước
 * khi gửi (`null` khi người đó không phải logwork hoặc không có ClickUp user).
 */
export async function punchCardItems(
  ctx: JobContext,
  date: LocalDate,
  card: 'CHECK_IN' | 'CHECK_OUT',
  shift: ShiftName,
): Promise<SendItem[]> {
  const [employees, leaves] = await Promise.all([ctx.employees.list(), ctx.leaves.listInRange(date, date)]);
  return punchCardRecipients(employees, leaves, date, shift, ctx.config.goLiveDate).map((e): SendItem => {
    const target = person(e.personnelId);
    if (card === 'CHECK_IN') return { target, intent: { kind: 'CHECK_IN', workDate: date, shift } };
    const intent: CardIntent = { kind: 'CHECK_OUT', workDate: date, shift, logwork: null };
    if (shift === 'Sáng') return { target, intent };
    return { target, intent, prepare: async () => ({ ...intent, logwork: await readLogwork(ctx, e, date) }) };
  });
}

/** Thẻ OT In hoặc Out của đơn trong slot; đơn đã bị đổi, không còn `Đã duyệt` thì không gửi. */
export async function otCardItems(ctx: JobContext, slot: Slot): Promise<SendItem[]> {
  if (slot.requestId === null) return [];
  const request = await ctx.requests.get(slot.requestId);
  if (request === null || request.status !== 'Đã duyệt') return [];
  const punch = slot.kind === 'OT_IN' ? 'In' : 'Out';
  return [
    {
      target: person(request.personnelId),
      intent: { kind: 'OT_PUNCH', workDate: request.workDate, punch, requestId: request.requestId },
    },
  ];
}

/**
 * Thẻ giải trình ngày `date`, đọc bản ghi đã làm mới: `MISSING_PUNCH` cho mỗi ca `Chờ giải trình`, và
 * `NO_LOGWORK` cho ngày có `LogworkStatus = Không` khi `noLogwork`. Lúc 18:00 ca chiều chỉ `Chờ giải trình`
 * khi thiếu In chiều, vì khung Out chiều còn mở (design mục 8).
 */
export async function explanationItems(ctx: JobContext, date: LocalDate, opts: { noLogwork: boolean }): Promise<SendItem[]> {
  const data = await loadDays(ctx, date, date);
  const deadline = ctx.rules.explanationDeadline(date, data.holidays);
  const items: SendItem[] = [];
  const scheduled = data.employees
    .filter((e) => isScheduled(e, date, ctx.config.goLiveDate))
    .sort((a, b) => a.personnelId.localeCompare(b.personnelId));
  for (const e of scheduled) {
    const r = data.records.get(recordIdOf(date, e.personnelId));
    if (r === undefined) continue;
    for (const { requestType, shift } of pendingExplanations(r, opts)) {
      items.push({
        target: person(e.personnelId),
        intent: { kind: 'EXPLANATION', workDate: date, requestType, shift, deadline },
      });
    }
  }
  return items;
}

/** Các giải trình bản ghi `r` còn nợ: điều kiện chung của thẻ giải trình và mục "Việc cần làm" trên site. */
export function pendingExplanations(
  r: AttendanceRecord,
  opts: { noLogwork: boolean },
): { requestType: 'MISSING_PUNCH' | 'NO_LOGWORK'; shift: ShiftName | null }[] {
  const out: { requestType: 'MISSING_PUNCH' | 'NO_LOGWORK'; shift: ShiftName | null }[] = [];
  if (r.shift1Status === 'Chờ giải trình') out.push({ requestType: 'MISSING_PUNCH', shift: 'Sáng' });
  if (r.shift2Status === 'Chờ giải trình') out.push({ requestType: 'MISSING_PUNCH', shift: 'Chiều' });
  if (opts.noLogwork && r.logworkStatus === 'Không') out.push({ requestType: 'NO_LOGWORK', shift: null });
  return out;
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
    [`Không đọc được logwork ClickUp ngày ${date} của ${failed.length} người:`, ...lines].join('\n'),
  );
}
