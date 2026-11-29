// Báo cáo ngày và tuần (design mục 8, 11, Q18, Q19, Q20, p1-decisions B11).
import { dailyWindow, weeklyWindow } from '../reports/index.js';
import type { CardIntent } from '../shared/ports/card-sender.js';
import type { WeeklyTaskCounts } from '../shared/ports/logwork.js';
import type { ReportAudience, ReportDataset } from '../shared/ports/reports.js';
import { isoWeekOf, type LocalDate } from '../shared/time.js';
import { reportRecipients } from './recipients.js';
import type { SendItem } from './send.js';
import type { JobContext } from './types.js';

export interface ReportPlan {
  period: 'Ngày' | 'Tuần';
  role: ReportAudience['role'];
}

const EMPTY_DOCUMENT = { title: '', sections: [] };

/**
 * Thẻ báo cáo của ngày `date` cho mọi người nhận của từng `plans`. Dataset đọc một lần cho mọi người nhận, và
 * chỉ khi có thẻ thật sự cần gửi; nội dung tính lúc gửi (Q18). Đếm task tuần lỗi thì truyền `null` (B11).
 */
export async function reportItems(ctx: JobContext, date: LocalDate, plans: ReportPlan[]): Promise<SendItem[]> {
  const employees = await ctx.employees.list();
  const week = isoWeekOf(date);
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    if (!memo.has(key)) memo.set(key, load());
    return memo.get(key) as Promise<T>;
  };
  const daily = () => once('daily', () => { const w = dailyWindow(date); return ctx.loader.load(w.from, w.to); });
  const weekly = () => once('weekly', () => { const w = weeklyWindow(week); return ctx.loader.load(w.from, w.to); });
  const taskCounts = () =>
    once('taskCounts', async (): Promise<WeeklyTaskCounts | null> => {
      const ds: ReportDataset = await weekly();
      const ids = [...new Set(ds.employees.flatMap((e) => (e.clickUpUserId === null ? [] : [e.clickUpUserId])))];
      try {
        return await ctx.logwork.getWeeklyTaskCounts(ids, week);
      } catch (e) {
        ctx.logger.error('Không đếm được task ClickUp cho báo cáo tuần', { week, error: String(e) });
        return null;
      }
    });

  return plans.flatMap(({ period, role }) =>
    reportRecipients(role, employees, ctx.config.reports).map(({ target, audience }): SendItem => {
      const base = { kind: 'REPORT', workDate: date, period, audience } as const;
      return {
        target,
        intent: { ...base, document: EMPTY_DOCUMENT },
        prepare: async (): Promise<CardIntent> => {
          const reportCtx = { now: ctx.clock.now(), goLiveDate: ctx.config.goLiveDate };
          const document =
            period === 'Ngày'
              ? ctx.reports.daily(audience, await daily(), date, reportCtx)
              : ctx.reports.weekly(audience, await weekly(), week, reportCtx, await taskCounts());
          return { ...base, document };
        },
      };
    }),
  );
}
