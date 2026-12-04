import type { Employee } from '../model/employee.js';
import type { DailyLogwork, LogworkSource, WeeklyTaskCounts } from '../ports/logwork.js';
import type { IsoWeek, LocalDate } from '../time.js';

const NONE: DailyLogwork = { status: 'Không', lines: [], error: null };

/** Theo `personnelId`: `setDaily`, `setWeekly` và `calls` đều dùng mã nhân sự. */
export class FakeLogworkSource implements LogworkSource {
  readonly calls: { method: 'getDailyLogwork' | 'getWeeklyTaskCounts'; args: unknown[] }[] = [];
  private readonly daily = new Map<string, DailyLogwork>();
  private readonly weekly = new Map<string, WeeklyTaskCounts>();

  setDaily(personnelId: string, date: LocalDate, result: DailyLogwork): void {
    this.daily.set(`${personnelId}|${date}`, structuredClone(result));
  }

  setWeekly(week: IsoWeek, counts: WeeklyTaskCounts): void {
    this.weekly.set(`${week.year}-W${week.week}`, structuredClone(counts));
  }

  getDailyLogwork({ personnelId }: Pick<Employee, 'personnelId'>, date: LocalDate): Promise<DailyLogwork> {
    this.calls.push({ method: 'getDailyLogwork', args: [personnelId, date] });
    return Promise.resolve(structuredClone(this.daily.get(`${personnelId}|${date}`) ?? NONE));
  }

  getWeeklyTaskCounts(employees: Pick<Employee, 'personnelId'>[], week: IsoWeek): Promise<WeeklyTaskCounts> {
    const personnelIds = employees.map((e) => e.personnelId);
    this.calls.push({ method: 'getWeeklyTaskCounts', args: [[...personnelIds], week] });
    const all = this.weekly.get(`${week.year}-W${week.week}`) ?? {};
    const result: WeeklyTaskCounts = {};
    for (const id of personnelIds) result[id] = all[id] ?? { done: 0, inProgress: 0 };
    return Promise.resolve(structuredClone(result));
  }
}
