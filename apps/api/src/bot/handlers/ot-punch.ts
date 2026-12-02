import { recordIdOf } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import type { ActionData } from '../action-data.js';
import { writeDay } from '../day-write.js';
import { notice, type BotDeps } from '../deps.js';
import { REQUEST_STATUS_LABELS } from '../labels.js';
import { applyPunch } from '../punches.js';
import { viewResult, type ActionResult, type OtPunchView } from '../view.js';
import { isOpen, otWindow } from '../windows.js';

/** Thẻ OT cuối tuần, ngày lễ (G1): In ghi `inMorning`, Out ghi `outAfternoon`. */
export async function handleOtPunch(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'otPunch' }>,
): Promise<ActionResult> {
  const now = deps.clock.now();
  const request = await deps.requests.get(a.requestId);
  if (request === null || request.type !== 'OT' || request.personnelId !== actor.personnelId) {
    return notice('Your OT request was not found.');
  }
  if (request.status !== 'Đã duyệt' || request.otStart === null || request.otEnd === null) {
    return notice(`OT request is currently "${REQUEST_STATUS_LABELS[request.status]}" and cannot record punches yet.`);
  }

  const base = {
    personnelId: actor.personnelId,
    requestId: request.requestId,
    workDate: request.workDate,
    punch: a.punch,
    otStart: request.otStart,
    otEnd: request.otEnd,
  };
  const otPunch = (state: OtPunchView['state']) => viewResult({ kind: 'otPunch', view: { ...base, state } });
  const slot = a.punch === 'In' ? 'inMorning' : 'outAfternoon';
  if (!isOpen(otWindow(request, a.punch), now)) {
    const existing = await deps.attendance.get(recordIdOf(request.workDate, actor.personnelId));
    return otPunch({ kind: 'expired', at: existing?.[slot] ?? null });
  }

  const { record } = await writeDay(deps, {
    employee: actor,
    workDate: request.workDate,
    now,
    actor: actor.personnelId,
    reason: null,
    apply: (current) =>
      applyPunch({
        current,
        employee: actor,
        workDate: request.workDate,
        slot,
        at: now,
        trigger: 'self',
        overwrite: false,
        shifts: deps.config.shifts,
      }),
  });
  return otPunch({ kind: 'done', at: record[slot]! });
}
