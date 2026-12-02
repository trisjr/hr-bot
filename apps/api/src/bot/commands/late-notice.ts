import { formatDate } from '../../shared/format.js';
import { recordIdOf } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import { requestIdOf } from '../../shared/model/request.js';
import { localDateOf } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import type { BotDeps } from '../deps.js';
import { SHIFT_LABELS } from '../labels.js';
import { slotOf } from '../punches.js';
import { viewResult, type ActionResult } from '../view.js';

const NOT_REQUIRED = 'You are not required to track attendance, so this command is not needed.';
const refuse = (text: string): ActionResult => ({ kind: 'message', text });

/**
 * `/baomuon`: lưu `LATE_NOTICE` `Đã ghi nhận`, không cần duyệt (design mục 9).
 * Ca đã có lời báo trước thì giữ lời cũ; câu trả lời luôn hiện lý do đang lưu, không phải lý do vừa gõ.
 */
export async function submitLateNotice(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'lateNotice' }>,
): Promise<ActionResult> {
  const now = deps.clock.now();
  if (!actor.attendanceRequired) return refuse(NOT_REQUIRED);
  const reason = a.reason.trim();
  if (reason === '') return refuse('Please enter a reason.');
  if (a.workDate < localDateOf(now)) return refuse('Cannot submit a late notice for a past date.');
  const record = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
  if (record?.[slotOf('CHECK_IN', a.shift)]) {
    return refuse(`You have already checked in for the ${SHIFT_LABELS[a.shift].toLowerCase()} shift.`);
  }

  const existing = await deps.requests.get(requestIdOf('LATE_NOTICE', a.workDate, actor.personnelId, a.shift));
  const stored = await deps.requests.create({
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
  const what = `${SHIFT_LABELS[a.shift].toLowerCase()} shift on ${formatDate(a.workDate)}`;
  return viewResult({
    kind: 'notice',
    title: 'Late notice',
    lines:
      existing === null
        ? [`Recorded: ${what}.`, `Reason: ${stored.reason}`]
        : [`You already submitted a late notice for ${what}; the earlier notice is kept.`, `Saved reason: ${stored.reason}`],
  });
}
