import type { ActionData } from '../../cards/action-data.js';
import { formatDate, renderNotice } from '../../cards/common.js';
import { renderLateNoticeForm } from '../../cards/forms.js';
import { recordIdOf } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import { instantAt, localDateOf } from '../../shared/time.js';
import { cardResult, type BotDeps, type CardResult, type Reply } from '../deps.js';
import { slotOf } from '../punches.js';

const NOT_REQUIRED = 'Bạn không thuộc diện chấm công nên không cần lệnh này.';
const refuse = (text: string): CardResult => ({ kind: 'message', text });

export async function showLateNoticeForm(deps: BotDeps, actor: Employee, reply: Reply): Promise<void> {
  if (!actor.attendanceRequired) return reply({ text: NOT_REQUIRED });
  const now = deps.clock.now();
  const today = localDateOf(now);
  const shift = now < instantAt(today, deps.config.shifts.morning.end) ? 'Sáng' : 'Chiều';
  return reply({ card: renderLateNoticeForm({ workDate: today, shift }) });
}

/** `/baomuon`: lưu `LATE_NOTICE` `Đã ghi nhận`, không cần duyệt (design mục 9). */
export async function submitLateNotice(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'lateNotice' }>,
): Promise<CardResult> {
  const now = deps.clock.now();
  if (!actor.attendanceRequired) return refuse(NOT_REQUIRED);
  const reason = a.reason.trim();
  if (reason === '') return refuse('Cần nhập lý do.');
  if (a.workDate < localDateOf(now)) return refuse('Không báo trước cho ngày đã qua.');
  const record = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
  if (record?.[slotOf('CHECK_IN', a.shift)]) return refuse(`Bạn đã check-in ca ${a.shift.toLowerCase()} rồi.`);

  await deps.requests.create({
    type: 'LATE_NOTICE',
    personnelId: actor.personnelId,
    workDate: a.workDate,
    shift: a.shift,
    reason,
    note: null,
    preNotified: false,
    status: 'Đã ghi nhận',
    approver: null,
    decidedBy: null,
    decidedAt: null,
    submitDeadline: null,
    otStart: null,
    otEnd: null,
  });
  return cardResult(
    renderNotice('Báo trước đi muộn', [`Đã ghi nhận: ca ${a.shift.toLowerCase()} ngày ${formatDate(a.workDate)}.`, `Lý do: ${reason}`]),
  );
}
