import { recordIdOf, type ShiftName } from '../../shared/model/attendance.js';
import { formatDate } from '../../shared/format.js';
import type { Employee } from '../../shared/model/employee.js';
import type { LocalDate } from '../../shared/time.js';
import type { ActionData, PunchSlot } from '../action-data.js';
import { loadDayContext } from '../day-write.js';
import { notice, type BotDeps } from '../deps.js';
import { isReversedShift, missingSlots } from '../punches.js';
import { submitRequest } from '../requests.js';
import { viewResult, type ActionResult, type ExplanationView } from '../view.js';
import { explanationOpensAt } from '../windows.js';

export const explanationNotOpenText = (workDate: LocalDate) =>
  `Explanations open at 18:00 on ${formatDate(workDate)}.`;

const SLOT_LABEL: Record<PunchSlot, string> = {
  inMorning: 'Morning Check-in',
  outMorning: 'Morning Check-out',
  inAfternoon: 'Afternoon Check-in',
  outAfternoon: 'Afternoon Check-out',
};

/** Dòng "Vấn đề ghi nhận" trên thẻ giải trình. */
export function explanationIssue(
  requestType: 'MISSING_PUNCH' | 'NO_LOGWORK',
  shift: ShiftName | null,
  missing: PunchSlot[],
  reversed = false,
): string {
  const shiftWord = shift === 'Sáng' ? 'morning' : 'afternoon';
  if (requestType === 'NO_LOGWORK') return 'Missing ClickUp logwork';
  if (reversed) return `Check-out time is earlier than check-in time for the ${shiftWord} shift`;
  if (missing.length === 0) return `Missing punch for the ${shiftWord} shift`;
  return `Missing ${missing.map((s) => SLOT_LABEL[s]).join(', ')}`;
}

export async function handleSubmitExplanation(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'explain' }>,
): Promise<ActionResult> {
  const now = deps.clock.now();
  if (now < explanationOpensAt(a.workDate)) return notice(explanationNotOpenText(a.workDate));
  if (a.requestType === 'MISSING_PUNCH' && a.shift === null) {
    return notice('Invalid card: a missing punch explanation must specify a shift.');
  }
  const [ctx, record] = await Promise.all([
    loadDayContext(deps, actor.personnelId, a.workDate),
    deps.attendance.get(recordIdOf(a.workDate, actor.personnelId)),
  ]);
  // Không tin hạn ghi trên thẻ.
  const deadline = deps.rules.explanationDeadline(a.workDate, ctx.holidays);
  const missing = a.shift === null ? [] : missingSlots(record, a.shift);
  const reversed = a.shift !== null && isReversedShift(record, a.shift);
  const view = (state: ExplanationView['state']) =>
    viewResult({
      kind: 'explanation',
      view: {
        personnelId: actor.personnelId,
        workDate: a.workDate,
        requestType: a.requestType,
        shift: a.shift,
        deadline,
        issue: explanationIssue(a.requestType, a.shift, missing, reversed),
        state,
      },
    });

  if (now >= deadline) return view({ kind: 'expired' });
  const reason = a.reasonChoice.trim();
  if (reason === '') return view({ kind: 'open', hint: 'Select a reason before submitting.' });
  if (a.requestType === 'MISSING_PUNCH' && missing.length === 0 && !reversed) return view({ kind: 'resolved' });

  // B7: đơn tạo lúc nhân viên bấm gửi.
  const { request } = await submitRequest(deps, {
    requester: actor,
    draft: {
      type: a.requestType,
      workDate: a.workDate,
      shift: a.shift,
      reason,
      note: a.note.trim() || null,
      preNotified: false,
      submitDeadline: deadline,
      otStart: null,
      otEnd: null,
    },
    now,
  });
  return view({ kind: 'submitted', status: request.status });
}
