import { recordIdOf, type AttendanceRecord } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import type { DailyLogwork } from '../../shared/ports/logwork.js';
import { instantAt, type LocalDate } from '../../shared/time.js';
import type { ActionData, PunchSlot } from '../action-data.js';
import { writeDay } from '../day-write.js';
import { notice, type BotDeps } from '../deps.js';
import { applyPunch, slotOf, standardTime } from '../punches.js';
import { viewResult, type ActionResult, type CheckOutView } from '../view.js';
import { CHECKOUT_CHOICE_TIME, isOpen, punchWindow } from '../windows.js';
import { checkInDoneView, decideLatePrompt, expiredCheckInView } from './late.js';
import { formatLogworkLines, readLogwork } from './logwork.js';

type PunchAction = Extract<ActionData, { verb: 'punch' }>;

const invalid = () => notice('Invalid card: this option does not apply to this card.');

/**
 * Ghi một mốc do nhân viên tự bấm. Mốc Out chiều đọc logwork trước rồi đặt `LogworkStatus`
 * trong cùng lần ghi (B5).
 */
async function writeSelfPunch(
  deps: BotDeps,
  i: { employee: Employee; workDate: LocalDate; slot: PunchSlot; at: Date; now: Date; daily: DailyLogwork | null },
): Promise<AttendanceRecord> {
  const withLogwork = i.slot === 'outAfternoon';
  const { record } = await writeDay(deps, {
    employee: i.employee,
    workDate: i.workDate,
    now: i.now,
    actor: i.employee.personnelId,
    reason: null,
    apply: (current, ctx) => {
      const r = applyPunch({
        current,
        employee: i.employee,
        workDate: i.workDate,
        slot: i.slot,
        at: i.at,
        trigger: 'self',
        overwrite: false,
        shifts: deps.config.shifts,
      });
      if (!withLogwork || r.changes.length === 0) return r;
      const logworkStatus = deps.rules.logworkStatusOf({
        employee: i.employee,
        daily: i.daily,
        leaves: ctx.leaves,
        requests: ctx.requests,
      });
      const clickUpTasks =
        logworkStatus === 'Có' && i.daily !== null ? formatLogworkLines(i.daily.lines) : r.record.clickUpTasks;
      return { ...r, record: { ...r.record, logworkStatus, clickUpTasks } };
    },
  });
  return record;
}

async function handleCheckIn(deps: BotDeps, actor: Employee, a: PunchAction, now: Date): Promise<ActionResult> {
  const base = { personnelId: actor.personnelId, workDate: a.workDate, shift: a.shift };
  if (!isOpen(punchWindow(a.workDate, 'CHECK_IN', a.shift, deps.config.shifts), now)) {
    const record = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
    return viewResult(expiredCheckInView(deps, { ...base, record }));
  }
  const inSlot = slotOf('CHECK_IN', a.shift);
  const outSlot = slotOf('CHECK_OUT', a.shift);

  if (a.choice === 'confirm') {
    const record = await writeSelfPunch(deps, { employee: actor, workDate: a.workDate, slot: inSlot, at: now, now, daily: null });
    const late = await decideLatePrompt(deps, {
      employee: actor,
      workDate: a.workDate,
      shift: a.shift,
      inAt: record[inSlot]!,
      now,
      createFromNotice: true,
    });
    return viewResult(checkInDoneView(deps, { ...base, record, late, now }));
  }

  if (a.choice !== 'early') return invalid();
  let record = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
  if (record === null || record[inSlot] === null) {
    return notice('No check-in time recorded for this shift yet. Please check in first.');
  }
  if (record[outSlot] === null) {
    const daily = outSlot === 'outAfternoon' ? await readLogwork(deps, actor, a.workDate) : null;
    record = await writeSelfPunch(deps, { employee: actor, workDate: a.workDate, slot: outSlot, at: now, now, daily });
  }
  const late = await decideLatePrompt(deps, {
    employee: actor,
    workDate: a.workDate,
    shift: a.shift,
    inAt: record[inSlot]!,
    now,
    createFromNotice: false,
  });
  return viewResult(checkInDoneView(deps, { ...base, record, late, now }));
}

async function handleCheckOut(deps: BotDeps, actor: Employee, a: PunchAction, now: Date): Promise<ActionResult> {
  const base = { personnelId: actor.personnelId, workDate: a.workDate, shift: a.shift };
  const checkOut = (view: Pick<CheckOutView, 'logwork' | 'state'>) =>
    viewResult({ kind: 'checkOut', view: { ...base, ...view } });
  const slot = slotOf('CHECK_OUT', a.shift);
  const existing = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
  const existingOut = existing?.[slot] ?? null;
  if (!isOpen(punchWindow(a.workDate, 'CHECK_OUT', a.shift, deps.config.shifts), now)) {
    return checkOut({ logwork: null, state: { kind: 'expired', outAt: existingOut } });
  }
  if (a.choice === 'early') return invalid();

  // Bấm lại khi đã có Out: không ghi, không đọc lại logwork, không hiện danh sách logwork.
  if (existingOut !== null) {
    return checkOut({ logwork: null, state: { kind: 'done', outAt: existingOut } });
  }

  const afterChoiceTime = now >= instantAt(a.workDate, CHECKOUT_CHOICE_TIME);
  if (a.shift === 'Chiều' && a.choice === 'confirm' && afterChoiceTime) {
    return checkOut({ logwork: null, state: { kind: 'choices' } });
  }

  const at = a.choice === 'forgot' ? instantAt(a.workDate, standardTime(slot, deps.config.shifts)) : now;
  // Luôn đọc lại logwork để đặt `LogworkStatus`; danh sách chỉ hiện trên thẻ trước 18:00.
  const daily = slot === 'outAfternoon' ? await readLogwork(deps, actor, a.workDate) : null;
  const record = await writeSelfPunch(deps, { employee: actor, workDate: a.workDate, slot, at, now, daily });
  const logwork = afterChoiceTime ? null : daily;
  return checkOut({ logwork, state: { kind: 'done', outAt: record[slot]! } });
}

export async function handlePunch(deps: BotDeps, actor: Employee, a: PunchAction): Promise<ActionResult> {
  const now = deps.clock.now();
  return a.card === 'CHECK_IN' ? handleCheckIn(deps, actor, a, now) : handleCheckOut(deps, actor, a, now);
}
