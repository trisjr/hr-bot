// Chỉ test dùng. Jobs chỉ gửi link báo cáo; nội dung dựng khi mở trang trên site. Hàm này dựng đúng báo cáo đó từ
// dữ liệu và giờ hiện tại của harness, để test kiểm số liệu của báo cáo ở nơi từng gửi thẻ.
import { dailyWindow, weeklyWindow } from '../../reports/index.js';
import type { WeeklyTaskCounts } from '../../shared/ports/logwork.js';
import type { ReportAudience, ReportDocument } from '../../shared/ports/reports.js';
import { isoWeekOf, type LocalDate } from '../../shared/time.js';
import type { Harness } from './harness.js';

export async function buildReport(
  h: Harness,
  period: 'Ngày' | 'Tuần',
  audience: ReportAudience,
  date: LocalDate,
): Promise<ReportDocument> {
  const ctx = { now: h.clock.now(), goLiveDate: h.config.goLiveDate };
  if (period === 'Ngày') {
    const w = dailyWindow(date);
    return h.reportBuilder.daily(audience, await h.loader.load(w.from, w.to), date, ctx);
  }
  const week = isoWeekOf(date);
  const w = weeklyWindow(week);
  const dataset = await h.loader.load(w.from, w.to);
  const ids = [...new Set(dataset.employees.flatMap((e) => (e.clickUpUserId === null ? [] : [e.clickUpUserId])))];
  let counts: WeeklyTaskCounts | null;
  try {
    counts = await h.logwork.getWeeklyTaskCounts(ids, week);
  } catch {
    counts = null;
  }
  return h.reportBuilder.weekly(audience, dataset, week, ctx, counts);
}
