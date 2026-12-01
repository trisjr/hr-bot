import { expect, test } from 'vitest';
import { decodeJson, encodeJson, fromIso, iso } from './codec.js';

test('encodeJson rồi decodeJson giữ nguyên Date lồng sâu', () => {
  const v = { a: [{ deadline: new Date('2026-12-07T11:00:00Z'), n: 1 }], s: 'x', z: null };
  const back = decodeJson<typeof v>(encodeJson(v));
  expect(back).toEqual(v);
  expect(back.a[0]!.deadline).toBeInstanceOf(Date);
});

test('iso và fromIso', () => {
  expect(iso(null)).toBeNull();
  expect(fromIso(null)).toBeNull();
  const t = new Date('2026-12-07T01:00:00Z');
  expect(iso(t)).toBe('2026-12-07T01:00:00.000Z');
  expect(fromIso(iso(t))).toEqual(t);
});
