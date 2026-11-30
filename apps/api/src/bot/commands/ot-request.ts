import { formatDate } from '../../shared/format.js';
import type { Employee } from '../../shared/model/employee.js';
import { instantAt, localDateOf } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import type { BotDeps } from '../deps.js';
import { submitRequest } from '../requests.js';
import { viewResult, type ActionResult } from '../view.js';

const NOT_REQUIRED = 'Bạn không thuộc diện chấm công nên không cần lệnh này.';
const refuse = (text: string): ActionResult => ({ kind: 'message', text });

export async function submitOtRequest(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'otRequest' }>,
): Promise<ActionResult> {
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
  return viewResult({
    kind: 'notice',
    title: 'Đăng ký OT',
    lines: [
      `Ngày ${formatDate(a.workDate)}, ${a.start}–${a.end}.`,
      `Trạng thái: ${request.status}${approver ? `, người duyệt: ${approver.fullName}` : ''}.`,
    ],
  });
}
