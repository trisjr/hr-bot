import type { ActionData } from '../../cards/action-data.js';
import { renderOtPunch } from '../../cards/punch-cards.js';
import { recordIdOf } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import { writeDay } from '../day-write.js';
import { cardResult, notice, type BotDeps, type CardResult } from '../deps.js';
import { applyPunch } from '../punches.js';
import { isOpen, otWindow } from '../windows.js';

/** Thẻ OT cuối tuần, ngày lễ (G1): In ghi `inMorning`, Out ghi `outAfternoon`. */
export async function handleOtPunch(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'otPunch' }>,
): Promise<CardResult> {
  const now = deps.clock.now();
  const request = await deps.requests.get(a.requestId);
  if (request === null || request.type !== 'OT' || request.personnelId !== actor.personnelId) {
    return notice('Không tìm thấy đơn OT của bạn.');
  }
  if (request.status !== 'Đã duyệt' || request.otStart === null || request.otEnd === null) {
    return notice(`Đơn OT đang ở trạng thái "${request.status}", chưa ghi giờ được.`);
  }

  const view = {
    personnelId: actor.personnelId,
    requestId: request.requestId,
    workDate: request.workDate,
    punch: a.punch,
    otStart: request.otStart,
    otEnd: request.otEnd,
  };
  const slot = a.punch === 'In' ? 'inMorning' : 'outAfternoon';
  if (!isOpen(otWindow(request, a.punch), now)) {
    const existing = await deps.attendance.get(recordIdOf(request.workDate, actor.personnelId));
    return cardResult(renderOtPunch({ ...view, state: { kind: 'expired', at: existing?.[slot] ?? null } }));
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
  return cardResult(renderOtPunch({ ...view, state: { kind: 'done', at: record[slot]! } }));
}
