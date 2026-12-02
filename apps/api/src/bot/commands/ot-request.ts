import { formatDate } from '../../shared/format.js';
import type { Employee } from '../../shared/model/employee.js';
import { instantAt, localDateOf } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import type { BotDeps } from '../deps.js';
import { REQUEST_STATUS_LABELS } from '../labels.js';
import { submitRequest } from '../requests.js';
import { viewResult, type ActionResult } from '../view.js';

const NOT_REQUIRED = 'You are not required to track attendance, so this command is not needed.';
const refuse = (text: string): ActionResult => ({ kind: 'message', text });

export async function submitOtRequest(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'otRequest' }>,
): Promise<ActionResult> {
  const now = deps.clock.now();
  if (!actor.attendanceRequired) return refuse(NOT_REQUIRED);
  const reason = a.reason.trim();
  if (reason === '') return refuse('Please enter a reason.');
  if (a.end <= a.start) return refuse('End time must be after start time.');
  if (a.workDate < localDateOf(now)) return refuse('Cannot submit an OT request for a past date.');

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
    title: 'OT request',
    lines: [
      `Date ${formatDate(a.workDate)}, ${a.start}–${a.end}.`,
      `Status: ${REQUEST_STATUS_LABELS[request.status]}${approver ? `, approver: ${approver.fullName}` : ''}.`,
    ],
  });
}
