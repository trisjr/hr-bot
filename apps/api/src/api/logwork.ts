import type { LogworkDayDto, LogworkMonthDto, LogworkPersonDto } from '@hr-bot/contract';
import { logworkDayBlock } from '../bot/handlers/logwork.js';
import { leaveFor } from '../jobs/recipients.js';
import { firstDayOf, lastDayOf, monthClosesAt } from '../jobs/schedule.js';
import type { MonthRef } from '../jobs/types.js';
import { logworkApplies, type Employee } from '../shared/model/employee.js';
import { activeCategoryNames, suggestionOf, type LogworkEntry } from '../shared/model/logwork.js';
import { addDays, localDateOf, type LocalDate } from '../shared/time.js';
import type { SiteDeps } from '../site/deps.js';
import { proxyLabel } from './admin.js';
import { logworkEntryDto } from './serialize.js';

const pad = (n: number) => String(n).padStart(2, '0');

/** Tháng `YYYY-MM` trên đường dẫn; sai định dạng thì `null`. */
export function parseMonth(s: string): MonthRef | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s);
  return m === null ? null : { year: Number(m[1]), month: Number(m[2]) };
}

/**
 * Người xem `viewer` đọc được logwork của `target` (#60): của chính mình; Admin và CEO đọc mọi người; Head đọc người cùng
 * Unit. Không ai ghi logwork của người khác (router chặn).
 */
export function canReadLogwork(viewer: Employee, target: Employee): boolean {
  if (viewer.personnelId === target.personnelId) return true;
  if (viewer.role === 'Admin' || viewer.role === 'CEO') return true;
  return viewer.role === 'Head' && viewer.unit !== null && target.unit === viewer.unit;
}

/** Bộ chọn người của trang Logwork: chính `viewer` và người `Active` phải logwork mà `viewer` đọc được, sắp theo mã. */
export async function logworkPeople(deps: SiteDeps, viewer: Employee): Promise<LogworkPersonDto[]> {
  return (await deps.employees.list())
    .filter(
      (e) =>
        e.personnelId === viewer.personnelId || (e.active && logworkApplies(e) && canReadLogwork(viewer, e)),
    )
    .sort((a, b) => (a.personnelId < b.personnelId ? -1 : a.personnelId > b.personnelId ? 1 : 0))
    .map((e) => ({ personnelId: e.personnelId, label: proxyLabel(e) }));
}

/**
 * Trang Logwork của `employee` cho tháng `month` lúc `now` (#59): các ngày nhập logwork của tháng (`logworkDayBlock`),
 * mới nhất trước, kèm dòng của từng ngày. Qua giờ chốt công của tháng thì `closed`: trang chỉ xem.
 */
export async function logworkMonth(deps: SiteDeps, employee: Employee, month: MonthRef, now: Date): Promise<LogworkMonthDto> {
  const closesAt = monthClosesAt(month);
  const base = {
    month: `${month.year}-${pad(month.month)}`,
    person: { personnelId: employee.personnelId, fullName: employee.fullName },
    cutoverDate: deps.config.logwork.cutoverDate,
    closesAt: closesAt.toISOString(),
    closed: now >= closesAt,
  };
  if (!logworkApplies(employee)) return { ...base, required: false, categories: [], days: [] };

  const today = localDateOf(now);
  const from = firstDayOf(month);
  const last = lastDayOf(month);
  const to = last < today ? last : today;
  const pid = employee.personnelId;
  const [holidays, leaves, requests, entries, before, categories] = await Promise.all([
    deps.holidays.listInRange(from, to),
    deps.leaves.listInRange(from, to),
    deps.requests.listInRange(from, to),
    deps.logworkEntries.listRange(pid, from, to),
    deps.logworkEntries.lastDayBefore(pid, from),
    deps.logworkCategories.list(),
  ]);
  const holidayDates = holidays.map((h) => h.date);
  const active = activeCategoryNames(categories);
  const byDate = new Map<LocalDate, LogworkEntry[]>();
  for (const e of entries) byDate.set(e.workDate, [...(byDate.get(e.workDate) ?? []), e]);

  const days: LogworkDayDto[] = [];
  // Ngày có logwork gần nhất trước `date`, như `lastDayBefore`: tính cả ngày có dòng mà không còn trong danh sách.
  let previous = before;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const dayEntries = byDate.get(date) ?? [];
    if (logworkDayBlock(employee, date, { today, holidays: holidayDates, config: deps.config, rules: deps.rules }) === null) {
      const onLeave =
        leaveFor(leaves, requests, pid, date, 'Sáng') !== undefined && leaveFor(leaves, requests, pid, date, 'Chiều') !== undefined;
      days.push({
        date,
        onLeave,
        entries: dayEntries.map(logworkEntryDto),
        suggestion: suggestionOf(previous, active, dayEntries),
      });
    }
    if (dayEntries.length > 0) previous = dayEntries;
  }
  return { ...base, required: true, categories: active, days: days.reverse() };
}
