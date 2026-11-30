import { renderNotice, type Card } from '../cards/common.js';
import { renderCheckIn, renderCheckOut, renderOtPunch } from '../cards/punch-cards.js';
import { renderAdminAlert, renderExportReady } from '../cards/report-card.js';
import { renderExplanation } from '../cards/request-cards.js';
import { recordIdOf } from '../shared/model/attendance.js';
import { requestIdOf } from '../shared/model/request.js';
import type { CardIntent } from '../shared/ports/card-sender.js';
import { instantAt } from '../shared/time.js';
import type { BotDeps } from './deps.js';
import { approvalCard, decidedState } from './handlers/approval.js';
import { explanationIssue } from './handlers/explanation.js';
import { assessLate, checkInDoneCard } from './handlers/late.js';
import { isReversedShift, missingSlots, slotOf } from './punches.js';
import { CHECKOUT_CHOICE_TIME, isOpen, otWindow, punchWindow } from './windows.js';

/** Phần `BotDeps` đủ để dựng thẻ; không gửi thẻ, không xuất file. */
export type ViewDeps = Omit<BotDeps, 'cards' | 'exporter' | 'rescanLeaves'>;

function requirePerson(personnelId: string | null, kind: CardIntent['kind']): string {
  if (personnelId === null) throw new Error(`Thẻ ${kind} phải gửi cho một người`);
  return personnelId;
}

/** Dựng thẻ của một `CardIntent` từ dữ liệu hiện tại; chỉ đọc. */
export async function renderIntent(deps: ViewDeps, personnelId: string | null, intent: CardIntent, now: Date): Promise<Card> {
  const shifts = deps.config.shifts;
  switch (intent.kind) {
    case 'CHECK_IN': {
      const pid = requirePerson(personnelId, intent.kind);
      const base = { personnelId: pid, workDate: intent.workDate, shift: intent.shift };
      const record = await deps.attendance.get(recordIdOf(intent.workDate, pid));
      const inAt = record?.[slotOf('CHECK_IN', intent.shift)] ?? null;
      if (record === null || inAt === null) {
        const w = punchWindow(intent.workDate, 'CHECK_IN', intent.shift, shifts);
        return renderCheckIn({ ...base, state: now >= w.end ? { kind: 'expired', inAt: null, outAt: null } : { kind: 'open' } });
      }
      const { prompt } = await assessLate(deps, { personnelId: pid, workDate: intent.workDate, shift: intent.shift, inAt });
      return checkInDoneCard(deps, { ...base, record, late: prompt, now });
    }
    case 'CHECK_OUT': {
      const pid = requirePerson(personnelId, intent.kind);
      // Logwork chỉ hiện khi thẻ còn mở trước 18:00 (design mục 8).
      const view = { personnelId: pid, workDate: intent.workDate, shift: intent.shift, logwork: null };
      const record = await deps.attendance.get(recordIdOf(intent.workDate, pid));
      const outAt = record?.[slotOf('CHECK_OUT', intent.shift)] ?? null;
      if (outAt !== null) return renderCheckOut({ ...view, state: { kind: 'done', outAt } });
      const w = punchWindow(intent.workDate, 'CHECK_OUT', intent.shift, shifts);
      if (now >= w.end) return renderCheckOut({ ...view, state: { kind: 'expired', outAt: null } });
      if (intent.shift === 'Chiều' && now >= instantAt(intent.workDate, CHECKOUT_CHOICE_TIME)) {
        return renderCheckOut({ ...view, state: { kind: 'choices' } });
      }
      return renderCheckOut({ ...view, logwork: intent.logwork, state: { kind: 'open' } });
    }
    case 'OT_PUNCH': {
      const pid = requirePerson(personnelId, intent.kind);
      const request = await deps.requests.get(intent.requestId);
      if (request === null || request.otStart === null || request.otEnd === null) {
        return renderNotice('OT', ['Không tìm thấy đơn OT.']);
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
      return renderOtPunch({
        personnelId: pid,
        requestId: request.requestId,
        workDate: request.workDate,
        punch: intent.punch,
        otStart: request.otStart,
        otEnd: request.otEnd,
        state,
      });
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
      return renderExplanation({
        personnelId: pid,
        workDate: intent.workDate,
        requestType: intent.requestType,
        shift: intent.shift,
        deadline: intent.deadline,
        issue: explanationIssue(intent.requestType, intent.shift, missing, reversed),
        state,
      });
    }
    case 'APPROVAL': {
      const [request, employees] = await Promise.all([deps.requests.get(intent.requestId), deps.employees.list()]);
      if (request === null) return renderNotice('Duyệt đơn', ['Không tìm thấy đơn này.']);
      const state =
        request.status === 'Chờ duyệt'
          ? { kind: 'pending' as const, approveBlocked: null }
          : decidedState(request, employees);
      return approvalCard(deps, request, employees, state);
    }
    case 'REPORT':
      // Báo cáo dựng lại mỗi lần mở trang trên site; intent không còn mang nội dung (Task 5 bỏ nhánh này).
      return renderNotice(intent.period === 'Ngày' ? 'Báo cáo ngày' : 'Báo cáo tuần', ['Mở trang báo cáo trên site để xem.']);
    case 'EXPORT_READY':
      return renderExportReady(intent.month, intent.url);
    case 'ADMIN_ALERT':
      return renderAdminAlert(intent.message);
  }
}
