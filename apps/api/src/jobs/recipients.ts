// Ai nhận thẻ nào (Q10, Q19, plan P2 mục 3 "Báo cáo: ai nhận"). Toàn hàm thuần.
import type { ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { Leave } from '../shared/model/leave.js';
import type { CardTarget } from '../shared/ports/card-sender.js';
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

/** Đơn nghỉ phủ ca `shift` ngày `date` của người đó (`Cả ngày` hoặc đúng ca), `undefined` nếu không nghỉ. */
export function leaveOn(leaves: Leave[], personnelId: string, date: LocalDate, shift: ShiftName): Leave | undefined {
  return leaves.find(
    (l) => l.personnelId === personnelId && l.date === date && (l.half === 'Cả ngày' || l.half === shift),
  );
}

/** Người đó nghỉ ca `shift` ngày `date` (`P`, `Ô`, `KL`; `Cả ngày` hoặc đúng ca). */
export function isOnLeave(leaves: Leave[], personnelId: string, date: LocalDate, shift: ShiftName): boolean {
  return leaveOn(leaves, personnelId, date, shift) !== undefined;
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

/**
 * Người nhận thông báo của Admin (báo cáo, `EXPORT_READY`, `ADMIN_ALERT`): mọi Admin `Active` theo `personnelId`
 * tăng dần, rồi owner. Owner trùng email với một Admin (không phân biệt hoa thường) thì không thêm lần nữa.
 */
export function adminTargets(employees: Employee[], ownerEmail: string): CardTarget[] {
  const admins = employees
    .filter((e) => e.active && e.role === 'Admin')
    .sort((a, b) => a.personnelId.localeCompare(b.personnelId));
  const owner = ownerEmail.trim().toLowerCase();
  const targets = admins.map((e): CardTarget => ({ kind: 'person', personnelId: e.personnelId }));
  if (!admins.some((e) => e.email.trim().toLowerCase() === owner)) targets.push({ kind: 'email', email: ownerEmail });
  return targets;
}
