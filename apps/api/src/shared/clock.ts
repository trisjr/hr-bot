import type { Config } from './config.js';
import type { Clock } from './ports/clock.js';

export const systemClock: Clock = {
  now: () => new Date(),
};

/** Coi như lúc tạo là `start`, rồi chạy tiếp với tốc độ của `real`. */
export function createDevClock(start: Date, real: Clock = systemClock): Clock {
  const bootReal = real.now().getTime();
  const startMs = start.getTime();
  return {
    now: () => new Date(startMs + (real.now().getTime() - bootReal)),
  };
}

export function clockFromConfig(config: Pick<Config, 'devClockStart'>, real: Clock = systemClock): Clock {
  return config.devClockStart === null ? real : createDevClock(config.devClockStart, real);
}
