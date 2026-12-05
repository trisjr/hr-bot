import { sameUnit } from '../shared/model/unit.js';
import type { ReportAudience } from '../shared/ports/reports.js';
import type { DayFact } from './facts.js';

/**
 * Nơi duy nhất lọc dữ liệu theo người nhận. Admin và CEO thấy toàn bộ; Head chỉ thấy các
 * fact có `unit` bằng Unit của Head (theo Unit tại từng ngày, nên người đổi Unit giữa tuần
 * xuất hiện ở đúng Unit của mỗi ngày).
 */
export function scopeFacts(audience: ReportAudience, facts: DayFact[]): DayFact[] {
  if (audience.role !== 'Head') return facts;
  return facts.filter((f) => sameUnit(f.unit, audience.unit));
}
