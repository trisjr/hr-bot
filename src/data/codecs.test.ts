import { expect, test } from 'vitest';
import type { CardIntent } from '../shared/ports/card-sender.js';
import { parseLocalDate, parseLocalTime } from '../shared/time.js';
import { decodeField, decodeJson, encodeField, encodeJson, PAYLOAD_MAX_CHARS } from './codecs.js';
import type { ColumnSpec, ColumnType } from './schema.js';

const d = parseLocalDate;
const col = (type: ColumnType): ColumnSpec => ({ name: 'X', field: 'x', type });

test('dateOnly ghi thành 00:00 giờ VN', () => {
  expect(encodeField(col('dateOnly'), d('2026-12-07'))).toBe('2026-12-06T17:00:00Z');
  expect(decodeField(col('dateOnly'), '2026-12-06T17:00:00Z')).toBe('2026-12-07');
  // Site để múi giờ UTC thì ngày HR gõ là 00:00Z, vẫn đọc đúng ngày.
  expect(decodeField(col('dateOnly'), '2026-12-07T00:00:00Z')).toBe('2026-12-07');
});

test('dateTime ghi rồi đọc lại đúng Date', () => {
  const at = new Date('2026-12-07T01:03:00Z');
  const raw = encodeField(col('dateTime'), at);
  expect(raw).toBe('2026-12-07T01:03:00Z');
  expect(decodeField(col('dateTime'), raw)).toEqual(at);
});

test('trường vắng mặt đọc thành giá trị mặc định', () => {
  for (const t of ['text', 'note', 'dateTime', 'dateOnly', 'choice', 'json'] as const) {
    expect(decodeField(col(t), undefined), t).toBeNull();
  }
  expect(decodeField(col('number'), undefined)).toBe(0);
  expect(decodeField(col('boolean'), undefined)).toBe(false);
  expect(decodeField(col('multiChoice'), undefined)).toEqual([]);
});

test('null vẫn ghi là null để xóa giá trị', () => {
  expect(encodeField(col('dateTime'), null)).toBeNull();
  expect(encodeField(col('text'), null)).toBeNull();
  expect(encodeField(col('note'), '')).toBeNull();
});

test('multiChoice ghi thành mảng chuỗi', () => {
  const value = ['Tự bấm Teams', 'ADMIN_PROXY'];
  const raw = encodeField(col('multiChoice'), value);
  expect(raw).toEqual(value);
  expect(raw).not.toBe(value);
  expect(decodeField(col('multiChoice'), raw)).toEqual(value);
});

test('json giữ nguyên mọi biến thể CardIntent', () => {
  const workDate = d('2026-12-07');
  const intents: CardIntent[] = [
    { kind: 'CHECK_IN', workDate, shift: 'Sáng' },
    {
      kind: 'CHECK_OUT',
      workDate,
      shift: 'Chiều',
      logwork: {
        status: 'Có',
        lines: [{ time: parseLocalTime('09:00'), category: 'Dev', content: 'Code', status: 'Done' }],
        error: null,
      },
    },
    { kind: 'OT_PUNCH', workDate, punch: 'In', requestId: 'REQ-1' },
    {
      kind: 'EXPLANATION',
      workDate,
      requestType: 'MISSING_PUNCH',
      shift: 'Sáng',
      deadline: new Date('2026-12-08T03:00:00Z'),
    },
    { kind: 'APPROVAL', workDate, requestId: 'REQ-2' },
    {
      kind: 'REPORT',
      workDate,
      period: 'Ngày',
      audience: { role: 'Head', unit: 'Ocean' },
      document: {
        title: 'Báo cáo',
        sections: [{ kind: 'metrics', heading: 'Tổng', items: [{ label: 'A', value: '1' }] }],
      },
    },
    { kind: 'EXPORT_READY', workDate, month: '2026-12', url: 'https://x/y.xlsx' },
    { kind: 'ADMIN_ALERT', workDate, alertId: 'a1', message: 'Lỗi' },
  ];
  for (const intent of intents) {
    expect(decodeJson(encodeJson(intent)), intent.kind).toEqual(intent);
  }
  const explanation = decodeJson(encodeJson(intents[3])) as { deadline: unknown };
  expect(explanation.deadline).toBeInstanceOf(Date);
});

test('json để nguyên chuỗi trông giống ISO', () => {
  const value = { message: '2026-12-07T01:00:00Z' };
  expect(decodeJson(encodeJson(value))).toEqual(value);
});

test('json vượt PAYLOAD_MAX_CHARS thì ném lỗi', () => {
  expect(() => encodeJson({ s: 'x'.repeat(PAYLOAD_MAX_CHARS) })).toThrow(/vượt giới hạn/);
});
