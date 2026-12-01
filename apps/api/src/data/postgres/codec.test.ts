import { expect, test } from 'vitest';
import { decodeJson, encodeJson } from './codec.js';

test('encodeJson rồi decodeJson (sau khi jsonb parse) giữ nguyên Date lồng sâu', () => {
  const v = { a: [{ deadline: new Date('2026-12-07T11:00:00Z'), n: 1 }], s: 'x', z: null };
  const back = decodeJson<typeof v>(JSON.parse(encodeJson(v)));
  expect(back).toEqual(v);
  expect(back.a[0]!.deadline).toBeInstanceOf(Date);
});
