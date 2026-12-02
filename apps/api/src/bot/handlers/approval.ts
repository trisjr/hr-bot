import { recordIdOf } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import type { HrRequest } from '../../shared/model/request.js';
import { instantAt } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import { canDecide } from '../approver.js';
import { alertAdmin, writeDay, type DayWrite } from '../day-write.js';
import { notice, type BotDeps } from '../deps.js';
import { REQUEST_STATUS_LABELS, REQUEST_TITLE } from '../labels.js';
import { applyPunch, emptyRecord, isReversedShift, missingSlots, shiftSlots, standardTime, type PunchChange } from '../punches.js';
import { viewResult, type ActionResult, type ApprovalView, type View } from '../view.js';
import { weekRequestsOf } from './late.js';

export { canDecide };

export class AlreadyDecidedError extends Error {
  constructor(requestId: string) {
    super(`Đơn ${requestId} đã được quyết`);
    this.name = 'AlreadyDecidedError';
  }
}

/** Màn duyệt dựng từ dữ liệu hiện tại của đơn và bản ghi. */
export async function approvalView(
  deps: Pick<BotDeps, 'attendance'>,
  request: HrRequest,
  employees: Employee[],
  state: ApprovalView['state'],
): Promise<View> {
  const requester = employees.find((e) => e.personnelId === request.personnelId);
  const record = await deps.attendance.get(recordIdOf(request.workDate, request.personnelId));
  return {
    kind: 'approval',
    view: {
      request,
      requester: requester ?? { personnelId: request.personnelId, fullName: request.personnelId, unit: null },
      punches: record,
      state,
    },
  };
}

/** Đơn LATE_GRACE mà tuần đó đã có ân hạn khác thì không duyệt được (C11); đơn khác luôn duyệt được. */
export async function approveBlockedOf(
  deps: Pick<BotDeps, 'requests' | 'rules'>,
  request: HrRequest,
): Promise<'WEEK_USED' | null> {
  if (request.type !== 'LATE_GRACE') return null;
  const weekRequests = await weekRequestsOf(deps, request.personnelId, request.workDate);
  const eligible = deps.rules.isGraceEligible({
    workDate: request.workDate,
    lateMinutes: 1,
    hasReason: true,
    weekRequests,
    excludeRequestId: request.requestId,
  });
  return eligible ? null : 'WEEK_USED';
}

export function decidedState(request: HrRequest, employees: Employee[], retry = false): ApprovalView['state'] {
  const by = employees.find((e) => e.personnelId === request.decidedBy);
  return {
    kind: 'decided',
    status: request.status,
    decidedByName: by?.fullName ?? request.decidedBy ?? '—',
    decidedAt: request.decidedAt ?? request.createdAt,
    retry,
  };
}

/**
 * Tác động của một đơn đã quyết lên bản ghi chấm công (bước 6). Ghi đè không bao giờ xảy ra,
 * nên chạy lại an toàn.
 */
async function applyDecision(deps: BotDeps, request: HrRequest, requester: Employee, actor: Employee, now: Date) {
  const approved = request.status === 'Đã duyệt';
  const write = (apply: DayWrite['apply']) =>
    writeDay(deps, { employee: requester, workDate: request.workDate, now, actor: actor.personnelId, reason: request.reason, apply });

  if (approved && request.type === 'MISSING_PUNCH' && request.shift !== null) {
    const shift = request.shift;
    await write((current) => {
      let record = current;
      const changes: PunchChange[] = [];
      const reversed = isReversedShift(current, shift);
      const slots = reversed ? shiftSlots(shift) : missingSlots(current, shift);
      for (const slot of slots) {
        const r = applyPunch({
          current: record,
          employee: requester,
          workDate: request.workDate,
          slot,
          at: instantAt(request.workDate, standardTime(slot, deps.config.shifts)),
          trigger: 'explanation',
          overwrite: reversed,
          shifts: deps.config.shifts,
        });
        record = r.record;
        changes.push(...r.changes);
      }
      return { record: record ?? emptyRecord(requester, request.workDate), changes };
    });
    return;
  }

  if (approved && request.type === 'NO_LOGWORK') {
    await write((current, ctx) => {
      const base = current ?? emptyRecord(requester, request.workDate);
      const logworkStatus = deps.rules.logworkStatusOf({
        employee: requester,
        daily: null,
        leaves: ctx.leaves,
        requests: ctx.requests,
      });
      return { record: { ...base, logworkStatus }, changes: [] };
    });
    return;
  }

  // Còn lại chỉ tính lại công, và chỉ khi đã có bản ghi. Từ chối NO_LOGWORK không đụng LogworkStatus (G1).
  const existing = await deps.attendance.get(recordIdOf(request.workDate, request.personnelId));
  if (existing === null) return;
  await write((current) => ({ record: current ?? existing, changes: [] }));
}

/** Đơn OT cuối tuần, ngày lễ được duyệt trong khung giờ OT: gửi thẻ In ngay. */
async function sendOtPunchIfOpen(deps: BotDeps, request: HrRequest, now: Date) {
  if (request.type !== 'OT' || request.status !== 'Đã duyệt' || !request.otStart || !request.otEnd) return;
  if (now < request.otStart || now >= request.otEnd) return;
  const holidays = (await deps.holidays.listInRange(request.workDate, request.workDate)).map((h) => h.date);
  if (deps.rules.classifyOtDay(request.workDate, holidays) === 'Ngày thường') return;
  try {
    await deps.cards.send(
      { kind: 'person', personnelId: request.personnelId },
      { kind: 'OT_PUNCH', workDate: request.workDate, punch: 'In', requestId: request.requestId },
    );
  } catch (e) {
    deps.logger.error('Không gửi được thẻ OT', { requestId: request.requestId, error: String(e) });
    await alertAdmin(
      deps,
      `OT-PUNCH-FAILED-${request.requestId}`,
      `Failed to send OT In card for request ${request.requestId}`,
      now,
    );
  }
}

export async function handleDecision(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'decide' }>,
): Promise<ActionResult> {
  const now = deps.clock.now();
  const [request, employees] = await Promise.all([deps.requests.get(a.requestId), deps.employees.list()]);
  if (request === null) return notice('Request not found.');
  const fromReport = a.from === 'report';
  const requester = employees.find((e) => e.personnelId === request.personnelId);
  const title = `${REQUEST_TITLE[request.type]} by ${requester?.fullName ?? request.personnelId}`;

  const respond = async (current: HrRequest, state: ApprovalView['state'], message: string): Promise<ActionResult> =>
    fromReport ? { kind: 'message', text: message } : viewResult(await approvalView(deps, current, employees, state));

  const decidedMessage = (r: HrRequest) => {
    const s = decidedState(r, employees);
    return s.kind === 'decided' ? `${title}: ${REQUEST_STATUS_LABELS[r.status]} (by ${s.decidedByName}).` : title;
  };

  /** Ghi tác động; lỗi thì báo Admin, đơn giữ trạng thái đã quyết. */
  const effects = async (r: HrRequest): Promise<boolean> => {
    if (!requester) {
      deps.logger.error('Không tìm thấy người nộp đơn', { requestId: r.requestId });
      return true;
    }
    try {
      await applyDecision(deps, r, requester, actor, now);
      return true;
    } catch (e) {
      deps.logger.error('Không cập nhật được bản ghi sau khi quyết đơn', { requestId: r.requestId, error: String(e) });
      await alertAdmin(
        deps,
        `DECISION-WRITE-${r.requestId}-${now.getTime()}`,
        `Request ${r.requestId} was decided, but updating the attendance record failed: ${String(e)}`,
        now,
      );
      return false;
    }
  };

  // 1b. Người không có quyền quyết và không phải người nộp thì không được xem chi tiết đơn, dù đơn đã quyết hay chưa.
  if (!canDecide(actor, request, employees) && actor.personnelId !== request.personnelId) {
    return notice('You do not have permission to decide on this request.');
  }

  // 2. Đơn đã quyết. Đơn MISSING_PUNCH đã duyệt mà mốc còn trống hoặc Out < In thì điền/sửa nốt (lần trước lỗi giữa chừng).
  if (request.status !== 'Chờ duyệt') {
    let ok = true;
    if (request.type === 'MISSING_PUNCH' && request.status === 'Đã duyệt' && request.shift !== null && canDecide(actor, request, employees)) {
      const record = await deps.attendance.get(recordIdOf(request.workDate, request.personnelId));
      if (missingSlots(record, request.shift).length > 0 || isReversedShift(record, request.shift)) {
        ok = await effects(request);
      }
    }
    return respond(request, decidedState(request, employees, !ok), decidedMessage(request));
  }

  // 3. Quyền. Chỉ báo người bấm; thẻ duyệt trong group chat giữ nguyên cho người có quyền.
  if (!canDecide(actor, request, employees)) return notice('You do not have permission to decide on this request.');

  // 4. Duyệt LATE_GRACE: chỉ kiểm lại điều kiện tuần (C11).
  if (a.decision === 'approve' && (await approveBlockedOf(deps, request)) === 'WEEK_USED') {
    return respond(
      request,
      { kind: 'pending', approveBlocked: 'WEEK_USED' },
      `${title}: grace has already been used this week, so this cannot be approved. You can still reject it.`,
    );
  }

  // 5. Quyết đơn, chỉ một lần.
  let decided: HrRequest;
  try {
    decided = await deps.requests.mutate(request.requestId, (current) => {
      if (current.status !== 'Chờ duyệt') throw new AlreadyDecidedError(current.requestId);
      const rejectNote = a.note.trim();
      return {
        ...current,
        status: a.decision === 'approve' ? 'Đã duyệt' : 'Từ chối',
        decidedBy: actor.personnelId,
        decidedAt: now,
        note:
          a.decision === 'reject' && rejectNote !== ''
            ? [current.note, `Rejection note: ${rejectNote}`].filter(Boolean).join('\n')
            : current.note,
      };
    });
  } catch (e) {
    if (!(e instanceof AlreadyDecidedError)) throw e;
    const latest = (await deps.requests.get(request.requestId)) ?? request;
    return respond(latest, decidedState(latest, employees), decidedMessage(latest));
  }

  // 6, 7. Tác động lên bản ghi và thẻ OT.
  const ok = await effects(decided);
  await sendOtPunchIfOpen(deps, decided, now);

  // 8.
  return respond(decided, decidedState(decided, employees, !ok), decidedMessage(decided));
}
