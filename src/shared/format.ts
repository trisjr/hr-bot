import { TZDate } from '@date-fns/tz';
import { BUSINESS_TZ, type LocalDate } from './time.js';

const pad = (n: number) => String(n).padStart(2, '0');

/** `HH:MM` theo giờ VN. */
export function formatTime(instant: Date): string {
  const z = new TZDate(instant.getTime(), BUSINESS_TZ);
  return `${pad(z.getHours())}:${pad(z.getMinutes())}`;
}

/** `DD/MM/YYYY`. */
export function formatDate(date: LocalDate): string {
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}`;
}

/** `DD/MM/YYYY HH:MM` theo giờ VN. */
export function formatDateTime(instant: Date): string {
  const z = new TZDate(instant.getTime(), BUSINESS_TZ);
  return `${pad(z.getDate())}/${pad(z.getMonth() + 1)}/${z.getFullYear()} ${formatTime(instant)}`;
}
