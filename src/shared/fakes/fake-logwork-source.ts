import type { DailyLogwork, LogworkSource, WeeklyTaskCounts } from '../ports/logwork.js';
import type { IsoWeek, LocalDate } from '../time.js';

const NONE: DailyLogwork = { status: 'Không', lines: [], error: null };

export class FakeLogworkSource implements LogworkSource {
  readonly calls: { method: 'getDailyLogwork' | 'getWeeklyTaskCounts'; args: unknown[] }[] = [];
  private readonly daily = new Map<string, DailyLogwork>();
  private readonly weekly = new Map<string, WeeklyTaskCounts>();

  setDaily(clickUpUserId: string, date: LocalDate, result: DailyLogwork): void {
    this.daily.set(`${clickUpUserId}|${date}`, structuredClone(result));
  }

  setWeekly(week: IsoWeek, counts: WeeklyTaskCounts): void {
    this.weekly.set(`${week.year}-W${week.week}`, structuredClone(counts));
  }

  getDailyLogwork(clickUpUserId: string, date: LocalDate): Promise<DailyLogwork> {
    this.calls.push({ method: 'getDailyLogwork', args: [clickUpUserId, date] });
    return Promise.resolve(structuredClone(this.daily.get(`${clickUpUserId}|${date}`) ?? NONE));
  }

  getWeeklyTaskCounts(clickUpUserIds: string[], week: IsoWeek): Promise<WeeklyTaskCounts> {
    this.calls.push({ method: 'getWeeklyTaskCounts', args: [[...clickUpUserIds], week] });
    const all = this.weekly.get(`${week.year}-W${week.week}`) ?? {};
    const result: WeeklyTaskCounts = {};
    for (const id of clickUpUserIds) result[id] = all[id] ?? { done: 0, inProgress: 0 };
    return Promise.resolve(structuredClone(result));
  }
}
