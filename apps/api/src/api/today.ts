import { explanationOpensAt, punchWindow } from '../bot/windows.js';
import { SHIFT_LABELS } from '../bot/labels.js';
import type { View } from '../bot/view.js';
import { viewOfIntent } from '../bot/views.js';
import { pendingExplanations } from '../jobs/cards.js';
import { isOnLeave, isScheduled } from '../jobs/recipients.js';
import { linkFor } from '../notify/notification-card.js';
import { formatDate, formatTime } from '../shared/format.js';
import { recordIdOf, type ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { LeaveType } from '../shared/model/leave.js';
import type { HrRequest } from '../shared/model/request.js';
import { addDays, localDateOf } from '../shared/time.js';
import type { SiteDeps } from '../site/deps.js';
import { pendingForViewer } from '../site/pending.js';

export interface TodoItem {
  text: string;
  href: string;
}

/** Nguồn mốc của bản ghi hôm nay; chấm hộ chỉ biết theo ngày vì `sourceAudit` là tập theo bản ghi. */
export interface TodaySources {
  autoFilledMorningOut: boolean;
  hasProxyPunch: boolean;
}

/** Lý do cả ngày không có khối chấm công; `null` là ngày làm việc bình thường hoặc người đó không phải chấm công hôm nay. */
export type DayOff = { kind: 'holiday'; name: string } | { kind: 'weekend' } | { kind: 'leave'; type: LeaveType } | null;

const SHIFTS: ShiftName[] = ['Sáng', 'Chiều'];
const EXPLANATION_LOOKBACK_DAYS = 14;

const shortDate = (date: Parameters<typeof formatDate>[0]) => formatDate(date).slice(0, 5);

/**
 * Các khối chấm công hôm nay, lý do ngày hoặc ca không có khối, việc giải trình còn nợ, nguồn mốc hôm nay và đơn chờ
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
  todo: TodoItem[];
  pending: { request: HrRequest; requesterName: string }[];
  sources: TodaySources;
}> {
  const today = localDateOf(now);
  const { goLiveDate } = deps.config;
  const from = addDays(today, -EXPLANATION_LOOKBACK_DAYS) < goLiveDate ? goLiveDate : addDays(today, -EXPLANATION_LOOKBACK_DAYS);
  const [holidays, leaves, records, pendingRequests, employees] = await Promise.all([
    deps.holidays.listInRange(from, addDays(today, 31)),
    deps.leaves.listInRange(today, today),
    deps.attendance.listInRange(from, today),
    pendingForViewer(deps, employee, today),
    deps.employees.list(),
  ]);
  const holidayDates = holidays.map((h) => h.date).sort();
  const pid = employee.personnelId;

  // Ngày lễ thắng nghỉ phép; cuối tuần là ngày không làm việc mà không phải ngày lễ.
  const scheduled = isScheduled(employee, today, goLiveDate);
  const holiday = holidays.find((h) => h.date === today);
  const ownLeaves = leaves.filter((l) => l.personnelId === pid && l.date === today);
  const fullDayLeave = ownLeaves.find((l) => l.half === 'Cả ngày');
  const dayOff: DayOff = !scheduled
    ? null
    : holiday !== undefined
      ? { kind: 'holiday', name: holiday.name }
      : !deps.rules.isWorkingDay(today, holidayDates)
        ? { kind: 'weekend' }
        : fullDayLeave !== undefined
          ? { kind: 'leave', type: fullDayLeave.type }
          : null;
  const shiftsOnLeave =
    scheduled && dayOff === null
      ? SHIFTS.flatMap((shift) => {
          const leave = ownLeaves.find((l) => l.half === shift);
          return leave === undefined ? [] : [{ shift, type: leave.type }];
        })
      : [];

  const punches: View[] = [];
  if (scheduled && deps.rules.isWorkingDay(today, holidayDates)) {
    for (const shift of SHIFTS) {
      if (isOnLeave(leaves, pid, today, shift)) continue;
      punches.push(await viewOfIntent(deps, pid, { kind: 'CHECK_IN', workDate: today, shift }, now));
      punches.push(await viewOfIntent(deps, pid, { kind: 'CHECK_OUT', workDate: today, shift, logwork: null }, now));
    }
  }

  const byId = new Map(records.map((r) => [r.recordId, r]));
  const todo: TodoItem[] = [];
  for (let date = from; date <= today; date = addDays(date, 1)) {
    const record = byId.get(recordIdOf(date, pid));
    if (record === undefined || !isScheduled(employee, date, goLiveDate)) continue;
    // Giải trình (cả thiếu mốc lẫn NO_LOGWORK) chỉ mở từ 18:00 ngày đó; trước đó người dùng còn thời gian bổ sung.
    if (now < explanationOpensAt(date)) continue;
    const deadline = deps.rules.explanationDeadline(date, holidayDates);
    for (const { requestType, shift } of pendingExplanations(record, { noLogwork: true })) {
      const intent = { kind: 'EXPLANATION' as const, workDate: date, requestType, shift, deadline };
      const view = await viewOfIntent(deps, pid, intent, now);
      if (view.kind !== 'explanation' || view.view.state.kind !== 'open') continue;
      const what =
        shift === null
          ? `logwork on ${shortDate(date)}`
          : `${SHIFT_LABELS[shift].toLowerCase()} shift punch on ${shortDate(date)}`;
      const due = `${formatTime(deadline)} ${shortDate(localDateOf(deadline))}`;
      todo.push({ text: `Submit explanation for missing ${what}, due ${due}`, href: linkFor(intent, '') });
    }
  }
  const nameOf = (id: string) => employees.find((e) => e.personnelId === id)?.fullName ?? id;
  const pending = pendingRequests
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.requestId.localeCompare(b.requestId))
    .map((request) => ({ request, requesterName: nameOf(request.personnelId) }));
  const own = byId.get(recordIdOf(today, pid));
  const sources: TodaySources = {
    autoFilledMorningOut: own?.flags.includes('AUTO_OUT_MORNING') ?? false,
    hasProxyPunch: own?.sourceAudit.includes('ADMIN_PROXY') ?? false,
  };
  return { punches, dayOff, shiftsOnLeave, todo, pending, sources };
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
