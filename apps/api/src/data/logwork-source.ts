import { logworkEnteredOnSite } from '../shared/model/logwork.js';
import type { DailyLogwork, LogworkSource } from '../shared/ports/logwork.js';
import type { LogworkEntryRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';

/**
 * Nguồn logwork theo mốc cutover (ADR 0003): ngày từ `cutoverDate` đọc các dòng nhập trên site, không gọi ClickUp và
 * không bao giờ trả `Lỗi đọc`; ngày trước đó vẫn đọc `clickUp`. Báo cáo không còn gọi `getWeeklyTaskCounts` (#62; #63 bỏ hẳn).
 * `cutoverDate = null` thì trả nguyên `clickUp`.
 */
export function withLogworkCutover(o: {
  clickUp: LogworkSource;
  entries: Pick<LogworkEntryRepo, 'listDay'>;
  cutoverDate: LocalDate | null;
}): LogworkSource {
  const { clickUp, entries, cutoverDate } = o;
  if (cutoverDate === null) return clickUp;
  return {
    async getDailyLogwork(employee, date): Promise<DailyLogwork> {
      if (!logworkEnteredOnSite(cutoverDate, date)) return clickUp.getDailyLogwork(employee, date);
      const lines = (await entries.listDay(employee.personnelId, date)).map((e) => ({
        time: null,
        category: e.category,
        content: e.content,
        status: e.status,
      }));
      return { status: lines.length > 0 ? 'Có' : 'Không', lines, error: null };
    },
    getWeeklyTaskCounts: (employees, week) => clickUp.getWeeklyTaskCounts(employees, week),
  };
}
