import { BOT_ACTOR, type AdjustmentLog } from '../shared/model/adjustment-log.js';
import { recordIdOf, type AttendanceRecord } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { Leave } from '../shared/model/leave.js';
import type { HrRequest } from '../shared/model/request.js';
import { addDays, localDateOf, type LocalDate } from '../shared/time.js';
import type { BotDeps } from './deps.js';
import { PUNCH_COLUMN, type PunchChange } from './punches.js';

export interface DayContext {
  /** Chỉ của người đó, ngày đó. */
  leaves: Leave[];
  /** Mọi ngày lễ trong [`workDate`, `workDate + 31`] (G5). */
  holidays: LocalDate[];
  /** Chỉ của người đó, ngày đó. */
  requests: HrRequest[];
}

export async function loadDayContext(deps: BotDeps, personnelId: string, workDate: LocalDate): Promise<DayContext> {
  const [leaves, holidays, requests] = await Promise.all([
    deps.leaves.listInRange(workDate, workDate),
    deps.holidays.listInRange(workDate, addDays(workDate, 31)),
    deps.requests.listInRange(workDate, workDate),
  ]);
  return {
    leaves: leaves.filter((l) => l.personnelId === personnelId),
    holidays: holidays.map((h) => h.date),
    requests: requests.filter((r) => r.personnelId === personnelId),
  };
}

export interface DayWrite {
  employee: Employee;
  workDate: LocalDate;
  now: Date;
  /** PersonnelID người thao tác, ghi vào log. */
  actor: string;
  reason: string | null;
  /** Thuần: không đọc clock, không I/O, không sửa `current`. */
  apply(current: AttendanceRecord | null, ctx: DayContext): { record: AttendanceRecord; changes: PunchChange[] };
}

/** Cách duy nhất để handler ghi `HR_Attendance_Records`: ghi mốc, tính lại công, rồi ghi log điều chỉnh. */
export async function writeDay(
  deps: BotDeps,
  w: DayWrite,
): Promise<{ record: AttendanceRecord; changes: PunchChange[] }> {
  const ctx = await loadDayContext(deps, w.employee.personnelId, w.workDate);
  const recordId = recordIdOf(w.workDate, w.employee.personnelId);
  // `mutate` có thể gọi `fn` nhiều lần; chỉ lần cuối là bản được ghi (B1).
  let last: PunchChange[] = [];
  const record = await deps.attendance.mutate(recordId, (current) => {
    const r = w.apply(current, ctx);
    const result = deps.rules.computeDay({
      now: w.now,
      workDate: w.workDate,
      goLiveDate: deps.config.goLiveDate,
      employee: w.employee,
      record: r.record,
      leaves: ctx.leaves,
      holidays: ctx.holidays,
      requests: ctx.requests,
      shifts: deps.config.shifts,
    });
    last = r.changes;
    return { ...r.record, ...result };
  });

  const entries = toLogEntries(last, {
    at: w.now,
    actor: w.actor,
    subject: w.employee.personnelId,
    recordId,
    reason: w.reason,
  });
  if (entries.length > 0) {
    try {
      await deps.logs.append(entries);
    } catch (e) {
      // G3: lượt ghi vẫn thành công, chỉ báo Admin.
      deps.logger.error('Không ghi được HR_Adjustment_Logs', { recordId, error: String(e) });
      await alertAdmin(
        deps,
        `ADJ-LOG-${recordId}-${w.now.getTime()}`,
        `Không ghi được ${entries.length} dòng log điều chỉnh của ${recordId}: ${String(e)}`,
        w.now,
      );
    }
  }
  return { record, changes: last };
}

export function toLogEntries(
  changes: PunchChange[],
  c: { at: Date; actor: string; subject: string; recordId: string; reason: string | null },
): Omit<AdjustmentLog, 'id'>[] {
  return changes.flatMap((ch) => {
    if (ch.source === null) return [];
    const auto = ch.source === 'Tự điền';
    return [
      {
        at: c.at,
        actor: auto ? BOT_ACTOR : c.actor,
        subject: c.subject,
        source: ch.source,
        recordId: c.recordId,
        field: PUNCH_COLUMN[ch.slot],
        oldValue: ch.oldValue?.toISOString() ?? null,
        newValue: ch.newValue.toISOString(),
        reason: auto ? null : c.reason,
      },
    ];
  });
}

/** Best-effort: lỗi gửi thì chỉ ghi log của service. */
export async function alertAdmin(deps: BotDeps, alertId: string, message: string, now: Date): Promise<void> {
  try {
    await deps.cards.send(
      { kind: 'conversation', conversationId: deps.config.reports.adminConversationId },
      { kind: 'ADMIN_ALERT', workDate: localDateOf(now), alertId, message },
    );
  } catch (e) {
    deps.logger.error('Không gửi được ADMIN_ALERT', { alertId, error: String(e) });
  }
}
