import { instantAt, localDateOf, parseLocalTime, type LocalDate } from '../shared/time.js';
import type { ColumnSpec } from './schema.js';

/** Dưới giới hạn khoảng 63.999 ký tự của cột Multiple lines of text. */
export const PAYLOAD_MAX_CHARS = 60_000;

const MIDNIGHT = parseLocalTime('00:00');

/** ISO không có mili giây, đúng độ chính xác của cột DateTime trên SharePoint. */
export function isoSeconds(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function encodeJson(value: unknown): string {
  const text = JSON.stringify(value, function (this: Record<string, unknown>, key: string, v: unknown) {
    // `toJSON` của Date chạy trước replacer, nên phải xem giá trị gốc qua `this[key]`.
    const original = this[key];
    return original instanceof Date ? { $date: original.toISOString() } : v;
  });
  if (text.length > PAYLOAD_MAX_CHARS) {
    throw new Error(`Payload dài ${text.length} ký tự, vượt giới hạn ${PAYLOAD_MAX_CHARS}`);
  }
  return text;
}

export function decodeJson(text: string): unknown {
  return JSON.parse(text, (_key, v: unknown) => {
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      const keys = Object.keys(v);
      const date = (v as { $date?: unknown }).$date;
      if (keys.length === 1 && typeof date === 'string') return new Date(date);
    }
    return v;
  });
}

const str = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

/** `null` vẫn là `null`, để PATCH xóa được giá trị trên SharePoint. */
export function encodeField(col: ColumnSpec, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  switch (col.type) {
    case 'text':
    case 'note':
    case 'choice':
      // SharePoint không phân biệt chuỗi rỗng với trống: ghi null để so sánh thay đổi cho đúng.
      return str(value) === '' ? null : str(value);
    case 'number':
      return value;
    case 'boolean':
      return value;
    case 'dateOnly':
      return isoSeconds(instantAt(value as LocalDate, MIDNIGHT));
    case 'dateTime':
      return isoSeconds(value as Date);
    case 'multiChoice':
      return [...(value as string[])];
    case 'json':
      return encodeJson(value);
  }
}

/** Graph bỏ hẳn trường rỗng khỏi response: trường vắng mặt đọc thành giá trị mặc định theo kiểu. */
export function decodeField(col: ColumnSpec, raw: unknown): unknown {
  const missing = raw === null || raw === undefined || raw === '';
  switch (col.type) {
    case 'number':
      return missing ? 0 : Number(raw);
    case 'boolean':
      return missing ? false : raw === true;
    case 'multiChoice':
      if (missing) return [];
      return Array.isArray(raw) ? raw.map(str) : [str(raw)];
    default:
      if (missing) return null;
  }
  switch (col.type) {
    case 'text':
    case 'note':
    case 'choice':
      return str(raw);
    case 'dateOnly':
      return localDateOf(new Date(str(raw)));
    case 'dateTime':
      return new Date(str(raw));
    case 'json':
      return decodeJson(str(raw));
  }
}
