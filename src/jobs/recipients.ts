// Ai nhận thẻ nào (Q10, Q19, plan P2 mục 3 "Báo cáo: ai nhận"). Toàn hàm thuần.
import type { ShiftName } from '../shared/model/attendance.js';
import type { Config } from '../shared/config.js';
import type { Employee } from '../shared/model/employee.js';
import type { Leave } from '../shared/model/leave.js';
import type { CardTarget } from '../shared/ports/card-sender.js';
import type { ReportAudience } from '../shared/ports/reports.js';
import type { LocalDate } from '../shared/time.js';

/**
 * Người phải chấm công ngày `date`: `Active`, `AttendanceRequired = Có`, trong `StartDate`–`EndDate`,
 * ngày ≥ `GoLiveDate`. Domain không xét `Active` nên jobs xét (Q10). Ngày làm việc do nơi gọi xét.
 */
export function isScheduled(e: Employee, date: LocalDate, goLiveDate: LocalDate): boolean {
  return (
    e.active &&
    e.attendanceRequired &&
    date >= goLiveDate &&
    date >= e.startDate &&
    (e.endDate === null || date <= e.endDate)
  );
}

/** Người đó nghỉ ca `shift` ngày `date` (`P`, `Ô`, `KL`; `Cả ngày` hoặc đúng ca). */
export function isOnLeave(leaves: Leave[], personnelId: string, date: LocalDate, shift: ShiftName): boolean {
  return leaves.some(
    (l) => l.personnelId === personnelId && l.date === date && (l.half === 'Cả ngày' || l.half === shift),
  );
}

/**
 * Người nhận thẻ Check-in, Check-out của ca `shift` (Q10, design mục 8): người phải chấm công, bỏ ca đang nghỉ.
 * Thẻ Check-out gửi cho mọi người nhận ca đó, kể cả người chưa check-in. Nơi gọi chỉ gọi cho ngày làm việc.
 */
export function punchCardRecipients(
  employees: Employee[],
  leaves: Leave[],
  date: LocalDate,
  shift: ShiftName,
  goLiveDate: LocalDate,
): Employee[] {
  return employees
    .filter((e) => isScheduled(e, date, goLiveDate) && !isOnLeave(leaves, e.personnelId, date, shift))
    .sort((a, b) => a.personnelId.localeCompare(b.personnelId));
}

export interface ReportRecipient {
  target: CardTarget;
  audience: ReportAudience;
}

const person = (e: Employee): CardTarget => ({ kind: 'person', personnelId: e.personnelId });

/**
 * Người nhận báo cáo của một vai:
 * - Admin: group chat `adminConversationId`.
 * - Head: mỗi Head `Active` có `Unit`; Unit có 2 Head thì cả hai nhận, Head không có `Unit` bị bỏ (Q19).
 * - CEO: mỗi CEO `Active` (chat 1-1), thêm `ceoConversationId` nếu có.
 */
export function reportRecipients(
  role: ReportAudience['role'],
  employees: Employee[],
  reports: Config['reports'],
): ReportRecipient[] {
  const active = employees.filter((e) => e.active).sort((a, b) => a.personnelId.localeCompare(b.personnelId));
  switch (role) {
    case 'Admin':
      return [{ target: { kind: 'conversation', conversationId: reports.adminConversationId }, audience: { role } }];
    case 'Head':
      return active.flatMap((e) =>
        e.role === 'Head' && e.unit !== null ? [{ target: person(e), audience: { role: 'Head' as const, unit: e.unit } }] : [],
      );
    case 'CEO': {
      const out: ReportRecipient[] = active.filter((e) => e.role === 'CEO').map((e) => ({ target: person(e), audience: { role } }));
      if (reports.ceoConversationId !== null) {
        out.push({ target: { kind: 'conversation', conversationId: reports.ceoConversationId }, audience: { role } });
      }
      return out;
    }
  }
}
