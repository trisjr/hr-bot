import type { DailyLogwork, LogworkSource } from '../shared/ports/logwork.js';
import type { LogworkEntryRepo } from '../shared/ports/repos.js';

/** Logwork của một ngày là các dòng nhập trên site (ADR 0003): `Có` khi có dòng, `Không` khi không. */
export function createLogworkSource(entries: Pick<LogworkEntryRepo, 'listDay'>): LogworkSource {
  return {
    async getDailyLogwork(employee, date): Promise<DailyLogwork> {
      const lines = (await entries.listDay(employee.personnelId, date)).map((e) => ({
        time: null,
        category: e.category,
        content: e.content,
        status: e.status,
      }));
      return { status: lines.length > 0 ? 'Có' : 'Không', lines };
    },
  };
}
