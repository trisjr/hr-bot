import type { IsoWeek } from '../shared/time.js';

// Ngày giờ dùng chung ở `src/shared/format.ts`; `src/export/` vẫn import hai hàm này từ đây (không sửa được `src/export/`).
export { formatDate, formatDateTime } from '../shared/format.js';

const pad = (n: number) => String(n).padStart(2, '0');

/** `0.6` thành `60.0%`; `null` (mẫu số 0) thành `—`. */
export function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return `${(Math.round(value * 1000) / 10).toFixed(1)}%`;
}

/** `{ year: 2026, week: 5 }` thành `W05/2026`. */
export function formatWeek(week: IsoWeek): string {
  return `W${pad(week.week)}/${week.year}`;
}

/** Số công hoặc số giờ: bỏ phần thập phân thừa (`1.5`, `2`). */
export function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}
