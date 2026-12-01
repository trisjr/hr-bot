// Mã hóa giá trị model sang cột `jsonb` và ngược lại.

/** `Date` lồng trong giá trị được ghi thành `{"$date": iso}` để `decodeJson` khôi phục. */
export function encodeJson(v: unknown): string {
  return JSON.stringify(v, function (this: Record<string, unknown>, key: string, value: unknown) {
    const raw = this[key];
    return raw instanceof Date ? { $date: raw.toISOString() } : value;
  });
}

/** Nhận giá trị `jsonb` driver đã parse, khôi phục các `{"$date": iso}` thành `Date`. */
export function decodeJson<T>(v: unknown): T {
  return revive(v) as T;
}

function revive(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(revive);
  if (v === null || typeof v !== 'object') return v;
  const entries = Object.entries(v);
  if (entries.length === 1 && entries[0]![0] === '$date' && typeof entries[0]![1] === 'string') {
    return new Date(entries[0]![1]);
  }
  return Object.fromEntries(entries.map(([k, x]) => [k, revive(x)]));
}
