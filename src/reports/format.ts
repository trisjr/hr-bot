import { TZDate } from '@date-fns/tz';
import { BUSINESS_TZ, localDateOf, type LocalDate } from '../shared/time.js';

const pad = (n: number) => String(n).padStart(2, '0');

/** `0.6` thành `60.0%`; `null` (mẫu số 0) thành `—`. */
export function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return `${(Math.round(value * 1000) / 10).toFixed(1)}%`;
}

/** `2026-12-07` thành `07/12/2026`. */
export function formatDate(date: LocalDate): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

/** Giờ VN, `HH:mm`. */
export function formatTime(at: Date): string {
  const z = new TZDate(at.getTime(), BUSINESS_TZ);
  return `${pad(z.getHours())}:${pad(z.getMinutes())}`;
}

/** `DD/MM/YYYY HH:mm` giờ VN. */
export function formatDateTime(at: Date): string {
  return `${formatDate(localDateOf(at))} ${formatTime(at)}`;
}

/** Số công hoặc số giờ: bỏ phần thập phân thừa (`1.5`, `2`). */
export function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}
