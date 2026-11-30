import type { DayFact } from '../facts.js';
import { onTimeRate } from './rates.js';

/** Có ít nhất một ca có mã thật (không phải `—`, không phải ca chưa có mã). */
export function weekHasData(facts: DayFact[]): boolean {
  return facts.some((f) => f.shifts.some((s) => s.cell !== '—' && s.cell !== null));
}

export type ComplianceTrend = 'Cải thiện' | 'Đi xuống' | 'Ổn định';

/**
 * Xu hướng tuân thủ (design 11): On-time Rate so với tuần trước, làm tròn 1 chữ số phần trăm;
 * chênh dưới 0,5 điểm là `Ổn định`. `null` khi tuần trước chưa có dữ liệu (tuần đầu tiên sau
 * go-live): báo cáo hiện "chưa có dữ liệu so sánh".
 */
export function complianceTrend(thisWeek: DayFact[], prevWeek: DayFact[]): ComplianceTrend | null {
  if (!weekHasData(prevWeek)) return null;
  const now = onTimeRate(thisWeek).value;
  const before = onTimeRate(prevWeek).value;
  if (now === null || before === null) return null;
  // Số nguyên theo phần mười của phần trăm, để không sai số thập phân.
  const diff = Math.round(now * 1000) - Math.round(before * 1000);
  if (diff >= 5) return 'Cải thiện';
  if (diff <= -5) return 'Đi xuống';
  return 'Ổn định';
}
