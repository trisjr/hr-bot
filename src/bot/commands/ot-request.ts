import type { ActionData } from '../../cards/action-data.js';
import { formatDate, renderNotice } from '../../cards/common.js';
import { renderOtRequestForm } from '../../cards/forms.js';
import type { Employee } from '../../shared/model/employee.js';
import { instantAt, localDateOf } from '../../shared/time.js';
import { cardResult, type BotDeps, type CardResult, type Reply } from '../deps.js';
import { submitRequest } from '../requests.js';

const NOT_REQUIRED = 'Bạn không thuộc diện chấm công nên không cần lệnh này.';
const refuse = (text: string): CardResult => ({ kind: 'message', text });

export async function showOtRequestForm(deps: BotDeps, actor: Employee, reply: Reply): Promise<void> {
  if (!actor.attendanceRequired) return reply({ text: NOT_REQUIRED });
  return reply({ card: renderOtRequestForm({ workDate: localDateOf(deps.clock.now()) }) });
}

export async function submitOtRequest(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'otRequest' }>,
): Promise<CardResult> {
  const now = deps.clock.now();
  if (!actor.attendanceRequired) return refuse(NOT_REQUIRED);
  const reason = a.reason.trim();
  if (reason === '') return refuse('Cần nhập lý do.');
  if (a.end <= a.start) return refuse('Giờ kết thúc phải sau giờ bắt đầu.');
  if (a.workDate < localDateOf(now)) return refuse('Không đăng ký OT cho ngày đã qua.');

  const { request } = await submitRequest(deps, {
    requester: actor,
    draft: {
      type: 'OT',
      workDate: a.workDate,
      shift: null,
      reason,
      note: null,
      preNotified: false,
      submitDeadline: null,
      otStart: instantAt(a.workDate, a.start),
      otEnd: instantAt(a.workDate, a.end),
    },
    now,
  });
  const approver = (await deps.employees.list()).find((e) => e.personnelId === request.approver);
  return cardResult(
    renderNotice('Đăng ký OT', [
      `Ngày ${formatDate(a.workDate)}, ${a.start}–${a.end}.`,
      `Trạng thái: ${request.status}${approver ? `, người duyệt: ${approver.fullName}` : ''}.`,
    ]),
  );
}
