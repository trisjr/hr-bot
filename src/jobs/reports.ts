// Thông báo báo cáo ngày và tuần (design Power Automate mục 5.4, 7). Báo cáo dựng lại mỗi lần mở trang trên site
// nên ở đây chỉ chọn người nhận; thông báo luôn ở vai Admin.
import type { LocalDate } from '../shared/time.js';
import { adminTargets } from './recipients.js';
import type { SendItem } from './send.js';
import type { JobContext } from './types.js';

/** Thông báo báo cáo của ngày `date`, mỗi kỳ trong `periods` gửi tới mọi Admin `Active` và owner. */
export async function reportItems(ctx: JobContext, date: LocalDate, periods: ('Ngày' | 'Tuần')[]): Promise<SendItem[]> {
  if (periods.length === 0) return [];
  const targets = adminTargets(await ctx.employees.list(), ctx.config.ownerEmail);
  return periods.flatMap((period) =>
    targets.map((target): SendItem => ({
      target,
      intent: { kind: 'REPORT', workDate: date, period, audience: { role: 'Admin' } },
    })),
  );
}
