// Tạo và làm mới bản ghi chấm công theo `computeDay` (Q12, p1-decisions B6), đặt `LogworkStatus` (Q17).
import { emptyRecord } from '../bot/punches.js';
import { formatLogworkLines, readLogwork } from '../bot/handlers/logwork.js';
import { recordIdOf, type AttendanceRecord, type LogworkStatus } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { Leave } from '../shared/model/leave.js';
import type { HrRequest } from '../shared/model/request.js';
import type { DayInput, DayResult } from '../shared/ports/attendance-rules.js';
import { addDays, instantAt, localDateOf, type LocalDate } from '../shared/time.js';
import { isScheduled } from './recipients.js';
import type { JobContext } from './types.js';

const COMPUTED: (keyof DayResult)[] = [
  'shift1Status',
  'shift2Status',
  'dailyCode',
  'lateMinutes',
  'earlyMinutes',
  'shortfallMinutes',
  'otMinutes',
  'isCompensated',
];

/** Số bản ghi ghi song song: đủ nhanh mà không chiếm hết giới hạn request của Graph client. */
const WRITE_CONCURRENCY = 4;

const byDay = (personnelId: string, date: LocalDate) => `${personnelId}|${date}`;

function groupByDay<T>(items: T[], keyOf: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    map.set(key, [...(map.get(key) ?? []), item]);
  }
  return map;
}

async function runAll(tasks: (() => Promise<unknown>)[], concurrency: number): Promise<unknown[]> {
  const errors: unknown[] = [];
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++]!;
      try {
        await task();
      } catch (e) {
        errors.push(e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return errors;
}

/** Dữ liệu một lần đọc hàng loạt cho [`from`, `to`]. */
export interface DayData {
  employees: Employee[];
  records: Map<string, AttendanceRecord>;
  leaves: Map<string, Leave[]>;
  requests: Map<string, HrRequest[]>;
  /** Ngày lễ phủ [`from`, `to + 31`]. */
  holidays: LocalDate[];
}

export async function loadDays(ctx: JobContext, from: LocalDate, to: LocalDate): Promise<DayData> {
  const [employees, records, leaves, requests, holidays] = await Promise.all([
    ctx.employees.list(),
    ctx.attendance.listInRange(from, to),
    ctx.leaves.listInRange(from, to),
    ctx.requests.listInRange(from, to),
    ctx.holidays.listInRange(from, addDays(to, 31)),
  ]);
  return {
    employees,
    records: new Map(records.map((r) => [r.recordId, r])),
    leaves: groupByDay(leaves, (l) => byDay(l.personnelId, l.date)),
    requests: groupByDay(requests, (r) => byDay(r.personnelId, r.workDate)),
    holidays: holidays.map((h) => h.date).sort(),
  };
}

/** `DayInput` của một người một ngày; ngày lễ cắt theo [`workDate`, `workDate + 31`] (G5). */
export function dayInputOf(ctx: JobContext, data: DayData, e: Employee, date: LocalDate, now: Date) {
  const end = addDays(date, 31);
  return (record: AttendanceRecord | null): DayInput => ({
    now,
    workDate: date,
    goLiveDate: ctx.config.goLiveDate,
    employee: e,
    record,
    leaves: data.leaves.get(byDay(e.personnelId, date)) ?? [],
    holidays: data.holidays.filter((h) => h >= date && h <= end),
    requests: data.requests.get(byDay(e.personnelId, date)) ?? [],
    shifts: ctx.config.shifts,
  });
}

export interface RefreshScope {
  from: LocalDate;
  to: LocalDate;
  /** Chỉ làm mới cặp người, ngày thỏa điều kiện; bỏ trống là mọi người, mọi ngày. */
  only?: (personnelId: string, date: LocalDate) => boolean;
}

/**
 * Làm mới bản ghi của [`from`, `to`] (cắt tới hôm nay): đọc hàng loạt một lần, tính `computeDay` trong bộ nhớ,
 * chỉ `mutate` bản ghi mới hoặc có trường tính toán đổi. Bản ghi chỉ tạo mới cho người phải chấm công, vào
 * ngày làm việc đã tới giờ vào ca sáng; ngày không làm việc chỉ làm mới bản ghi đã có (Q12).
 * Một bản ghi ghi lỗi không chặn bản ghi khác; cuối lượt ném lỗi gộp. Trả số bản ghi đã ghi.
 */
export async function refreshRecords(ctx: JobContext, scope: RefreshScope, now: Date): Promise<number> {
  const today = localDateOf(now);
  const to = scope.to < today ? scope.to : today;
  const from = scope.from < ctx.config.goLiveDate ? ctx.config.goLiveDate : scope.from;
  if (from > to) return 0;
  const data = await loadDays(ctx, from, to);
  const tasks: (() => Promise<unknown>)[] = [];

  for (let date = from; date <= to; date = addDays(date, 1)) {
    const working = ctx.rules.isWorkingDay(date, data.holidays);
    const started = now.getTime() >= instantAt(date, ctx.config.shifts.morning.start).getTime();
    for (const e of data.employees) {
      if (scope.only && !scope.only(e.personnelId, date)) continue;
      const recordId = recordIdOf(date, e.personnelId);
      const existing = data.records.get(recordId);
      const input = dayInputOf(ctx, data, e, date, now);
      if (existing === undefined) {
        if (!working || !started || !isScheduled(e, date, ctx.config.goLiveDate)) continue;
      } else {
        const result = ctx.rules.computeDay(input(existing));
        if (COMPUTED.every((f) => existing[f] === result[f])) continue;
      }
      // `fn` thuần, đặt giá trị tuyệt đối, tính trên `current` mới nhất (design mục 5).
      tasks.push(() =>
        ctx.attendance.mutate(recordId, (current) => {
          const base = current ?? emptyRecord(e, date);
          return { ...base, ...ctx.rules.computeDay(input(base)) };
        }),
      );
    }
  }

  const errors = await runAll(tasks, WRITE_CONCURRENCY);
  if (errors.length > 0) {
    throw new Error(`Làm mới ${errors.length}/${tasks.length} bản ghi lỗi, lỗi đầu: ${String(errors[0])}`);
  }
  return tasks.length;
}

/** Trạng thái đọc lại được (Q17): chưa có, `Không`, `Lỗi đọc`. Các trạng thái còn lại không bị đè. */
const REREAD: (LogworkStatus | null)[] = [null, 'Không', 'Lỗi đọc'];

/**
 * Đọc lại ClickUp và đặt `LogworkStatus` cho người phải chấm công và phải logwork ngày `date`, khi trạng thái
 * là `null`, `Không` hoặc `Lỗi đọc` (Q17, design mục 10). Chỉ cho ngày làm việc: `logworkStatusOf` không loại
 * ngày nghỉ. Đọc ClickUp lỗi thì `readLogwork` trả `Lỗi đọc`, không ném.
 */
export async function refreshLogwork(ctx: JobContext, date: LocalDate, now: Date): Promise<void> {
  const data = await loadDays(ctx, date, date);
  if (!ctx.rules.isWorkingDay(date, data.holidays)) return;
  const candidates = data.employees.filter((e) => {
    if (!isScheduled(e, date, ctx.config.goLiveDate) || !e.logworkRequired || e.clickUpUserId === null) return false;
    return REREAD.includes(data.records.get(recordIdOf(date, e.personnelId))?.logworkStatus ?? null);
  });
  const reads = await Promise.all(candidates.map(async (e) => ({ e, daily: await readLogwork(ctx, e, date) })));

  const tasks = reads.map(({ e, daily }) => () => {
    const input = dayInputOf(ctx, data, e, date, now);
    const { leaves, requests } = input(null);
    const status = ctx.rules.logworkStatusOf({ employee: e, daily, leaves, requests });
    const before = data.records.get(recordIdOf(date, e.personnelId));
    if (before !== undefined && before.logworkStatus === status && status !== 'Có') return Promise.resolve();
    return ctx.attendance.mutate(recordIdOf(date, e.personnelId), (current) => {
      const base = current ?? { ...emptyRecord(e, date), ...ctx.rules.computeDay(input(null)) };
      // Handler có thể đã đặt `Có`, `Đã giải trình` trong lúc đọc ClickUp: không đè.
      if (current !== null && !REREAD.includes(current.logworkStatus)) return current;
      const clickUpTasks = status === 'Có' && daily !== null ? formatLogworkLines(daily.lines) : base.clickUpTasks;
      return { ...base, logworkStatus: status, clickUpTasks };
    });
  });
  const errors = await runAll(tasks, WRITE_CONCURRENCY);
  if (errors.length > 0) throw new Error(`Ghi LogworkStatus lỗi ${errors.length} bản ghi, lỗi đầu: ${String(errors[0])}`);
}
