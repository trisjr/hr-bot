// Mã hóa giá trị model sang cột SQLite và ngược lại.

export function iso(d: Date | null): string | null {
  return d === null ? null : d.toISOString();
}

export function fromIso(s: string | null): Date | null {
  return s === null ? null : new Date(s);
}

export function bool(b: boolean): 0 | 1 {
  return b ? 1 : 0;
}

/** `Date` lồng trong giá trị được ghi thành `{"$date": iso}` để `decodeJson` khôi phục. */
export function encodeJson(v: unknown): string {
  return JSON.stringify(v, function (this: Record<string, unknown>, key: string, value: unknown) {
    const raw = this[key];
    return raw instanceof Date ? { $date: raw.toISOString() } : value;
  });
}

export function decodeJson<T>(s: string): T {
  return JSON.parse(s, (_key, value: unknown) => {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const keys = Object.keys(value);
      const date = (value as { $date?: unknown }).$date;
      if (keys.length === 1 && typeof date === 'string') return new Date(date);
    }
    return value;
  }) as T;
}
