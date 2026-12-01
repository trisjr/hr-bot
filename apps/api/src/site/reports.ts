import { dailyWindow, weeklyWindow } from '../reports/index.js';
import type { WeeklyTaskCounts } from '../shared/ports/logwork.js';
import type { ReportAudience, ReportDocument } from '../shared/ports/reports.js';
import { isoWeekOf, type LocalDate } from '../shared/time.js';
import type { SiteDeps } from './deps.js';
import type { Viewer } from './viewer.js';

/** Owner hoặc Admin xem vai Admin; Head có Unit xem Unit mình; CEO xem vai CEO; còn lại `null`. */
export function audienceFor(viewer: Viewer): ReportAudience | null {
  if (viewer.isOwner) return { role: 'Admin' };
  const e = viewer.employee;
  if (e === null) return null;
  if (e.role === 'Admin') return { role: 'Admin' };
  if (e.role === 'CEO') return { role: 'CEO' };
  if (e.role === 'Head' && e.unit !== null) return { role: 'Head', unit: e.unit };
  return null;
}

/** Dựng báo cáo tại thời điểm gọi. Đếm task ClickUp của báo cáo tuần lỗi thì truyền `null` và ghi log. */
export async function loadReport(
  deps: SiteDeps,
  r: { period: 'Ngày' | 'Tuần'; audience: ReportAudience; date: LocalDate },
): Promise<ReportDocument> {
  const ctx = { now: deps.clock.now(), goLiveDate: deps.config.goLiveDate };
  if (r.period === 'Ngày') {
    const w = dailyWindow(r.date);
    return deps.reports.daily(r.audience, await deps.loader.load(w.from, w.to), r.date, ctx);
  }
  const week = isoWeekOf(r.date);
  const w = weeklyWindow(week);
  const dataset = await deps.loader.load(w.from, w.to);
  // Báo cáo vai Admin không dùng số task ClickUp, nên không gọi ClickUp.
  let counts: WeeklyTaskCounts | null = {};
  if (r.audience.role !== 'Admin') {
    const ids = [...new Set(dataset.employees.flatMap((e) => (e.clickUpUserId === null ? [] : [e.clickUpUserId])))];
    try {
      counts = await deps.logwork.getWeeklyTaskCounts(ids, week);
    } catch (e) {
      deps.logger.error('Không đếm được task ClickUp cho báo cáo tuần', { week, error: String(e) });
      counts = null;
    }
  }
  return deps.reports.weekly(r.audience, dataset, week, ctx, counts);
}
