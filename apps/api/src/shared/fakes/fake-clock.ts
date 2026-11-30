import type { Clock } from '../ports/clock.js';

/** Clock cho test: đặt được giờ và tua giờ. */
export class FakeClock implements Clock {
  private ms: number;

  constructor(start: Date) {
    this.ms = start.getTime();
  }

  now(): Date {
    return new Date(this.ms);
  }

  set(at: Date): void {
    this.ms = at.getTime();
  }

  advance(ms: number): void {
    this.ms += ms;
  }
}
