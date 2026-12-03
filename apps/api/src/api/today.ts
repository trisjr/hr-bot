import { punchWindow } from '../bot/windows.js';
import type { View } from '../bot/view.js';
import { viewOfIntent } from '../bot/views.js';
import { isScheduled, leaveOn } from '../jobs/recipients.js';
import { recordIdOf, type ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { LeaveType } from '../shared/model/leave.js';
import { isFullDayAbsence, type HrRequest } from '../shared/model/request.js';
import { localDateOf } from '../shared/time.js';
import type { SiteDeps } from '../site/deps.js';
import { pendingForViewer } from '../site/pending.js';

/** Nguồn mốc của bản ghi hôm nay; chấm hộ chỉ biết theo ngày vì `sourceAudit` là tập theo bản ghi. */
export interface TodaySources {
  hasProxyPunch: boolean;
}

/** Lý do cả ngày không có khối chấm công; `null` là ngày làm việc bình thường hoặc người đó không phải chấm công hôm nay. */
export type DayOff = { kind: 'holiday'; name: string } | { kind: 'weekend' } | { kind: 'leave'; type: LeaveType } | null;

const SHIFTS: ShiftName[] = ['Sáng', 'Chiều'];

/**
 * Loại nghỉ của ca `shift` từ ca vắng Admin đã quyết P hoặc KL (issue #36): ca vắng của chính ca đó, hoặc ca sáng
 * quyết "Full day". Vắng không phép không phải nghỉ, nên người đó vẫn có khối chấm công (mốc In luôn thắng).
 */
function absenceLeaveOn(requests: HrRequest[], personnelId: string, shift: ShiftName): LeaveType | undefined {
  const r = requests.find(
    (q) =>
      q.type === 'ABSENT_SHIFT' &&
      q.personnelId === personnelId &&
      q.status === 'Đã duyệt' &&
      (q.shift === shift || (shift === 'Chiều' && isFullDayAbsence(q))),
  );
  const code = r?.absence?.code;
  return code === 'P' || code === 'KL' ? code : undefined;
}

/**
 * Các khối chấm công hôm nay, lý do ngày hoặc ca không có khối, nguồn mốc hôm nay và đơn chờ
 * `employee` duyệt tại `now`: đơn nộp sớm nhất trước, kèm tên người nộp (rơi về mã nhân viên nếu không tìm thấy).
 */
export async function todayPage(
  deps: SiteDeps,
  employee: Employee,
  now: Date,
): Promise<{
  punches: View[];
  dayOff: DayOff;
  shiftsOnLeave: { shift: ShiftName; type: LeaveType }[];
  pending: { request: HrRequest; requesterName: string }[];
  sources: TodaySources;
}> {
  const today = localDateOf(now);
  const { goLiveDate } = deps.config;
  const [holidays, leaves, requests, own, pending] = await Promise.all([
    deps.holidays.listInRange(today, today),
    deps.leaves.listInRange(today, today),
    deps.requests.listInRange(today, today),
    deps.attendance.get(recordIdOf(today, employee.personnelId)),
    pendingForViewer(deps, employee, today),
  ]);
  const holidayDates = holidays.map((h) => h.date).sort();
  const pid = employee.personnelId;

  // Ngày lễ thắng nghỉ phép; cuối tuần là ngày không làm việc mà không phải ngày lễ.
  const scheduled = isScheduled(employee, today, goLiveDate);
  const workingDay = deps.rules.isWorkingDay(today, holidayDates);
  const holiday = holidays.find((h) => h.date === today);
  /** Nghỉ của ca: dòng nghỉ phép trước, rồi quyết định ca vắng. */
  const leaveTypeOn = (shift: ShiftName) => leaveOn(leaves, pid, today, shift)?.type ?? absenceLeaveOn(requests, pid, shift);
  const fullDayType =
    leaves.find((l) => l.personnelId === pid && l.date === today && l.half === 'Cả ngày')?.type ??
    (requests.some((r) => r.personnelId === pid && isFullDayAbsence(r)) ? absenceLeaveOn(requests, pid, 'Sáng') : undefined);
  const dayOff: DayOff = !scheduled
    ? null
    : holiday !== undefined
      ? { kind: 'holiday', name: holiday.name }
      : !workingDay
        ? { kind: 'weekend' }
        : fullDayType !== undefined
          ? { kind: 'leave', type: fullDayType }
          : null;
  // Không còn nghỉ cả ngày nên đơn nghỉ phủ ca nào cũng là đơn nửa ngày của đúng ca đó.
  const shiftsOnLeave =
    scheduled && dayOff === null
      ? SHIFTS.flatMap((shift) => {
          const type = leaveTypeOn(shift);
          return type === undefined ? [] : [{ shift, type }];
        })
      : [];

  const punches: View[] = [];
  if (scheduled && workingDay) {
    for (const shift of SHIFTS) {
      if (leaveTypeOn(shift) !== undefined) continue;
      punches.push(await viewOfIntent(deps, pid, { kind: 'CHECK_IN', workDate: today, shift }, now));
      punches.push(await viewOfIntent(deps, pid, { kind: 'CHECK_OUT', workDate: today, shift, logwork: null }, now));
    }
  }

  pending.sort(
    (a, b) => a.request.createdAt.getTime() - b.request.createdAt.getTime() || a.request.requestId.localeCompare(b.request.requestId),
  );
  const sources: TodaySources = { hasProxyPunch: own?.sourceAudit.includes('ADMIN_PROXY') ?? false };
  return { punches, dayOff, shiftsOnLeave, pending, sources };
}

/**
 * Giờ mở của khối chấm công chưa mở, `null` nếu khối không phải check-in/check-out `open` hoặc đã tới giờ.
 * `viewOfIntent` coi mọi lúc trước `end` là `open`, nên khung chưa mở phải tách ra ở đây (spec mục 6.2).
 */
export function punchOpensAt(deps: SiteDeps, v: View, now: Date): Date | null {
  if ((v.kind !== 'checkIn' && v.kind !== 'checkOut') || v.view.state.kind !== 'open') return null;
  const card = v.kind === 'checkIn' ? 'CHECK_IN' : 'CHECK_OUT';
  const { start } = punchWindow(v.view.workDate, card, v.view.shift, deps.config.shifts);
  return now < start ? start : null;
}
