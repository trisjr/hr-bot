const TZ = 'Asia/Ho_Chi_Minh';
const DASH = '—';

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Tách một thời điểm ISO theo giờ VN; `null`, rỗng hoặc không đọc được thì `null` (không bao giờ "Invalid Date"). */
function vnParts(iso: string | null | undefined): Record<string, string> | null {
  if (iso === null || iso === undefined) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return Object.fromEntries(parts.formatToParts(date).map((p) => [p.type, p.value]));
}

/** `HH:MM` theo giờ VN; thiếu hoặc sai thì "—". */
export function formatTime(iso: string | null | undefined): string {
  const p = vnParts(iso);
  return p === null ? DASH : `${p.hour}:${p.minute}`;
}

/** `DD/MM/YYYY` từ ngày công `YYYY-MM-DD`; thiếu hoặc sai thì "—". */
export function formatDate(date: string | null | undefined): string {
  const m = typeof date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  return m === null ? DASH : `${m[3]}/${m[2]}/${m[1]}`;
}

/** `DD/MM/YYYY HH:MM` theo giờ VN; thiếu hoặc sai thì "—". */
export function formatDateTime(iso: string | null | undefined): string {
  const p = vnParts(iso);
  return p === null ? DASH : `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Ngày hiện tại theo giờ VN, `YYYY-MM-DD`. */
export function todayVn(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}
