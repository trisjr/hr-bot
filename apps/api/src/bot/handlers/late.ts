import { recordIdOf, type AttendanceRecord, type ShiftName } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import type { HrRequest } from '../../shared/model/request.js';
import { addDays, type LocalDate } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import { notice, type BotDeps } from '../deps.js';
import { slotOf } from '../punches.js';
import { submitRequest } from '../requests.js';
import { viewResult, type ActionResult, type LatePrompt, type View } from '../view.js';
import { isOpen, punchWindow } from '../windows.js';

/** Đơn của người đó trong [`workDate − 6`, `workDate + 6`]; domain tự lọc theo tuần. */
export async function weekRequestsOf(deps: Pick<BotDeps, 'requests'>, personnelId: string, workDate: LocalDate): Promise<HrRequest[]> {
  const all = await deps.requests.listInRange(addDays(workDate, -6), addDays(workDate, 6));
  return all.filter((r) => r.personnelId === personnelId);
}

const sameShift = (r: HrRequest, type: HrRequest['type'], workDate: LocalDate, shift: ShiftName) =>
  r.type === type && r.workDate === workDate && r.shift === shift;

type LateDeps = Pick<BotDeps, 'rules' | 'requests' | 'config'>;

/**
 * Đánh giá một lượt In muộn, chỉ đọc. `askReason` kèm `notice` khi có lời báo trước của ca đó.
 * Mọi ngưỡng đều hỏi domain.
 */
export async function assessLate(
  deps: LateDeps,
  i: { personnelId: string; workDate: LocalDate; shift: ShiftName; inAt: Date },
): Promise<{ prompt: LatePrompt; notice: HrRequest | null }> {
  const lateMinutes = deps.rules.shiftLateMinutes(i.workDate, i.shift, i.inAt, deps.config.shifts);
  if (lateMinutes === 0) return { prompt: { kind: 'none' }, notice: null };

  const weekRequests = await weekRequestsOf(deps, i.personnelId, i.workDate);
  const grace = weekRequests.find((r) => sameShift(r, 'LATE_GRACE', i.workDate, i.shift));
  if (grace) return { prompt: { kind: 'graceRequested', lateMinutes, preNotified: grace.preNotified }, notice: null };

  const check = (minutes: number) =>
    deps.rules.isGraceEligible({
      workDate: i.workDate,
      lateMinutes: minutes,
      hasReason: true,
      weekRequests,
      excludeRequestId: null,
    });
  if (!check(lateMinutes)) {
    // Hỏi lại với 1 phút để biết lý do mà không tự giữ ngưỡng 30 phút.
    return { prompt: { kind: 'ineligible', lateMinutes, why: check(1) ? 'TOO_LATE' : 'WEEK_USED' }, notice: null };
  }
  const notice = weekRequests.find((r) => sameShift(r, 'LATE_NOTICE', i.workDate, i.shift)) ?? null;
  return { prompt: { kind: 'askReason', lateMinutes }, notice };
}

/**
 * Thẻ hỏi lý do muộn sau khi đã ghi In (design mục 8, C10). Có `LATE_NOTICE` và `createFromNotice`
 * thì tạo `LATE_GRACE` ngay.
 */
export async function decideLatePrompt(
  deps: BotDeps,
  i: { employee: Employee; workDate: LocalDate; shift: ShiftName; inAt: Date; now: Date; createFromNotice: boolean },
): Promise<LatePrompt> {
  const { prompt, notice } = await assessLate(deps, { ...i, personnelId: i.employee.personnelId });
  if (prompt.kind !== 'askReason') return prompt;
  const lateMinutes = prompt.lateMinutes;
  if (notice && i.createFromNotice) {
    await submitRequest(deps, {
      requester: i.employee,
      draft: {
        type: 'LATE_GRACE',
        workDate: i.workDate,
        shift: i.shift,
        reason: notice.reason,
        note: null,
        preNotified: true,
        submitDeadline: null,
        otStart: null,
        otEnd: null,
      },
      now: i.now,
    });
    return { kind: 'graceRequested', lateMinutes, preNotified: true };
  }
  return { kind: 'askReason', lateMinutes };
}

/**
 * Thẻ Check-in bấm ngoài khung: chỉ đọc, không còn nút, giữ mốc In và Out tan ca sớm đã ghi.
 * Out từ lúc khung đóng trở đi là Check-out thường, thuộc thẻ Check-out nên không hiện ở đây.
 */
export function expiredCheckInView(
  deps: Pick<BotDeps, 'config'>,
  v: { personnelId: string; workDate: LocalDate; shift: ShiftName; record: AttendanceRecord | null },
): View {
  const closesAt = punchWindow(v.workDate, 'CHECK_IN', v.shift, deps.config.shifts).end;
  const inAt = v.record?.[slotOf('CHECK_IN', v.shift)] ?? null;
  const out = v.record?.[slotOf('CHECK_OUT', v.shift)] ?? null;
  return {
    kind: 'checkIn',
    view: {
      personnelId: v.personnelId,
      workDate: v.workDate,
      shift: v.shift,
      state: { kind: 'expired', inAt, outAt: out !== null && out < closesAt ? out : null },
    },
  };
}

/** Thẻ Check-in sau khi đã có In. */
export function checkInDoneView(
  deps: Pick<BotDeps, 'config'>,
  v: { personnelId: string; workDate: LocalDate; shift: ShiftName; record: AttendanceRecord; late: LatePrompt; now: Date },
): View {
  const inAt = v.record[slotOf('CHECK_IN', v.shift)];
  if (inAt === null) throw new Error('checkInDoneView cần mốc In');
  const outAt = v.record[slotOf('CHECK_OUT', v.shift)];
  const open = isOpen(punchWindow(v.workDate, 'CHECK_IN', v.shift, deps.config.shifts), v.now);
  return {
    kind: 'checkIn',
    view: {
      personnelId: v.personnelId,
      workDate: v.workDate,
      shift: v.shift,
      state: { kind: 'done', inAt, late: v.late, outAt, canLeaveEarly: open },
    },
  };
}

export async function handleLateReason(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'lateReason' }>,
): Promise<ActionResult> {
  const now = deps.clock.now();
  const base = { personnelId: actor.personnelId, workDate: a.workDate, shift: a.shift };
  const record = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
  if (!isOpen(punchWindow(a.workDate, 'CHECK_IN', a.shift, deps.config.shifts), now)) {
    return viewResult(expiredCheckInView(deps, { ...base, record }));
  }
  const inAt = record?.[slotOf('CHECK_IN', a.shift)] ?? null;
  if (record === null || inAt === null) {
    return notice('No check-in time recorded for this shift yet. Please check in first.');
  }

  let late = await decideLatePrompt(deps, {
    employee: actor,
    workDate: a.workDate,
    shift: a.shift,
    inAt,
    now,
    createFromNotice: true,
  });
  if (late.kind === 'askReason') {
    const reason = a.reason.trim();
    if (reason === '') {
      late = { kind: 'reasonSkipped', lateMinutes: late.lateMinutes };
    } else {
      await submitRequest(deps, {
        requester: actor,
        draft: {
          type: 'LATE_GRACE',
          workDate: a.workDate,
          shift: a.shift,
          reason,
          note: null,
          preNotified: false,
          submitDeadline: null,
          otStart: null,
          otEnd: null,
        },
        now,
      });
      late = { kind: 'graceRequested', lateMinutes: late.lateMinutes, preNotified: false };
    }
  }
  return viewResult(checkInDoneView(deps, { ...base, record, late, now }));
}
