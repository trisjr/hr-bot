import { TZDate } from '@date-fns/tz';
import { BUSINESS_TZ } from '../shared/time.js';
import type { MonthRef } from '../reports/weeks.js';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * `BangCong_2026-12_20270104-103000.xlsx`: tháng của bảng công và giờ tạo theo giờ VN (design 12).
 * Mỗi lần xuất một file mới; kèm giờ tới giây để không trùng tên (`ExportStore.save` từ chối trùng tên).
 */
export function exportFileName(month: MonthRef, now: Date): string {
  const z = new TZDate(now.getTime(), BUSINESS_TZ);
  const date = `${z.getFullYear()}${pad(z.getMonth() + 1)}${pad(z.getDate())}`;
  const time = `${pad(z.getHours())}${pad(z.getMinutes())}${pad(z.getSeconds())}`;
  return `BangCong_${month.year}-${pad(month.month)}_${date}-${time}.xlsx`;
}
