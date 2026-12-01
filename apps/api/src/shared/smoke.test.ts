import { expect, test } from 'vitest';

test('test chạy với TZ=UTC', () => {
  expect(process.env.TZ).toBe('UTC');
});
