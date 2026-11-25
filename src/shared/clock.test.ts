import { expect, test } from 'vitest';
import { clockFromConfig, createDevClock, systemClock } from './clock.js';
import { FakeClock } from './fakes/fake-clock.js';

const start = new Date('2026-12-07T00:55:00Z');

test('dev clock chạy tiếp theo đồng hồ thật', () => {
  const real = new FakeClock(new Date('2026-11-25T03:00:00Z'));
  const dev = createDevClock(start, real);
  expect(dev.now().toISOString()).toBe('2026-12-07T00:55:00.000Z');
  real.advance(5 * 60_000);
  expect(dev.now().toISOString()).toBe('2026-12-07T01:00:00.000Z');
});

test('clockFromConfig chọn dev clock khi có devClockStart', () => {
  const real = new FakeClock(new Date('2026-11-25T03:00:00Z'));
  expect(clockFromConfig({ devClockStart: start }, real).now().toISOString()).toBe(
    '2026-12-07T00:55:00.000Z',
  );
  expect(clockFromConfig({ devClockStart: null })).toBe(systemClock);
});
