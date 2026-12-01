import { recordIdOf } from '../shared/model/attendance.js';
import { requestIdOf } from '../shared/model/request.js';
import type { CardIntent } from '../shared/ports/card-sender.js';
import type { DailyLogwork } from '../shared/ports/logwork.js';
import { instantAt } from '../shared/time.js';
import type { BotDeps } from './deps.js';
import { approvalView, approveBlockedOf, decidedState } from './handlers/approval.js';
import { explanationIssue } from './handlers/explanation.js';
import { assessLate, checkInDoneView } from './handlers/late.js';
import { isReversedShift, missingSlots, slotOf } from './punches.js';
import type { CheckOutView, View } from './view.js';
import { CHECKOUT_CHOICE_TIME, isOpen, otWindow, punchWindow } from './windows.js';

/** Phần `BotDeps` đủ để dựng view; không gửi thông báo, không xuất file. */
export type ViewDeps = Omit<BotDeps, 'cards' | 'exporter' | 'rescanLeaves'>;

/** Các intent có view riêng; báo cáo, link file và cảnh báo vận hành không có view. */
export type ViewIntent = Extract<CardIntent, { kind: 'CHECK_IN' | 'CHECK_OUT' | 'OT_PUNCH' | 'EXPLANATION' | 'APPROVAL' }>;

function requirePerson(personnelId: string | null, kind: ViewIntent['kind']): string {
  if (personnelId === null) throw new Error(`Màn ${kind} phải dành cho một người`);
  return personnelId;
}

/** Dựng view của một intent từ dữ liệu hiện tại; chỉ đọc. */
export async function viewOfIntent(deps: ViewDeps, personnelId: string | null, intent: ViewIntent, now: Date): Promise<View> {
  const shifts = deps.config.shifts;
  switch (intent.kind) {
    case 'CHECK_IN': {
      const pid = requirePerson(personnelId, intent.kind);
      const base = { personnelId: pid, workDate: intent.workDate, shift: intent.shift };
      const record = await deps.attendance.get(recordIdOf(intent.workDate, pid));
      const inAt = record?.[slotOf('CHECK_IN', intent.shift)] ?? null;
      if (record === null || inAt === null) {
        const w = punchWindow(intent.workDate, 'CHECK_IN', intent.shift, shifts);
        return {
          kind: 'checkIn',
          view: { ...base, state: now >= w.end ? { kind: 'expired', inAt: null, outAt: null } : { kind: 'open' } },
        };
      }
      const { prompt } = await assessLate(deps, { personnelId: pid, workDate: intent.workDate, shift: intent.shift, inAt });
      return checkInDoneView(deps, { ...base, record, late: prompt, now });
    }
    case 'CHECK_OUT': {
      const pid = requirePerson(personnelId, intent.kind);
      // Logwork chỉ hiện khi màn còn mở trước 18:00 (design mục 8).
      const checkOut = (state: CheckOutView['state'], logwork: DailyLogwork | null = null): View => ({
        kind: 'checkOut',
        view: { personnelId: pid, workDate: intent.workDate, shift: intent.shift, logwork, state },
      });
      const record = await deps.attendance.get(recordIdOf(intent.workDate, pid));
      const outAt = record?.[slotOf('CHECK_OUT', intent.shift)] ?? null;
      if (outAt !== null) return checkOut({ kind: 'done', outAt });
      const w = punchWindow(intent.workDate, 'CHECK_OUT', intent.shift, shifts);
      if (now >= w.end) return checkOut({ kind: 'expired', outAt: null });
      if (intent.shift === 'Chiều' && now >= instantAt(intent.workDate, CHECKOUT_CHOICE_TIME)) {
        return checkOut({ kind: 'choices' });
      }
      return checkOut({ kind: 'open' }, intent.logwork);
    }
    case 'OT_PUNCH': {
      const pid = requirePerson(personnelId, intent.kind);
      const request = await deps.requests.get(intent.requestId);
      if (request === null || request.otStart === null || request.otEnd === null) {
        return { kind: 'notice', title: 'OT', lines: ['Không tìm thấy đơn OT.'] };
      }
      const record = await deps.attendance.get(recordIdOf(request.workDate, pid));
      const at = record?.[intent.punch === 'In' ? 'inMorning' : 'outAfternoon'] ?? null;
      const w = otWindow(request, intent.punch);
      const state =
        at !== null
          ? { kind: 'done' as const, at }
          : isOpen(w, now) || now < w.start
            ? { kind: 'open' as const }
            : { kind: 'expired' as const, at: null };
      return {
        kind: 'otPunch',
        view: {
          personnelId: pid,
          requestId: request.requestId,
          workDate: request.workDate,
          punch: intent.punch,
          otStart: request.otStart,
          otEnd: request.otEnd,
          state,
        },
      };
    }
    case 'EXPLANATION': {
      const pid = requirePerson(personnelId, intent.kind);
      const [record, request] = await Promise.all([
        deps.attendance.get(recordIdOf(intent.workDate, pid)),
        deps.requests.get(requestIdOf(intent.requestType, intent.workDate, pid, intent.shift)),
      ]);
      const missing = intent.shift === null ? [] : missingSlots(record, intent.shift);
      const reversed = intent.shift !== null && isReversedShift(record, intent.shift);
      const state =
        request !== null
          ? { kind: 'submitted' as const, status: request.status }
          : now >= intent.deadline
            ? { kind: 'expired' as const }
            : intent.requestType === 'MISSING_PUNCH' && missing.length === 0 && !reversed
              ? { kind: 'resolved' as const }
              : { kind: 'open' as const };
      return {
        kind: 'explanation',
        view: {
          personnelId: pid,
          workDate: intent.workDate,
          requestType: intent.requestType,
          shift: intent.shift,
          deadline: intent.deadline,
          issue: explanationIssue(intent.requestType, intent.shift, missing, reversed),
          state,
        },
      };
    }
    case 'APPROVAL': {
      const [request, employees] = await Promise.all([deps.requests.get(intent.requestId), deps.employees.list()]);
      if (request === null) return { kind: 'notice', title: 'Duyệt đơn', lines: ['Không tìm thấy đơn này.'] };
      const state =
        request.status === 'Chờ duyệt'
          ? { kind: 'pending' as const, approveBlocked: await approveBlockedOf(deps, request) }
          : decidedState(request, employees);
      return approvalView(deps, request, employees, state);
    }
  }
}
