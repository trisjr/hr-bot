import { describe, expect, it } from 'vitest';
import { mondayOfIsoWeek, updatedAfterOf } from './week.js';

describe('mondayOfIsoWeek', () => {
  it.each([
    [{ year: 2026, week: 48 }, '2026-11-23'],
    [{ year: 2026, week: 52 }, '2026-12-21'],
    [{ year: 2026, week: 53 }, '2026-12-28'],
    [{ year: 2027, week: 1 }, '2027-01-04'],
    [{ year: 2026, week: 1 }, '2025-12-29'],
    [{ year: 2025, week: 52 }, '2025-12-22'],
    [{ year: 2020, week: 53 }, '2020-12-28'],
  ])('%j → %s', (week, expected) => {
    expect(mondayOfIsoWeek(week)).toBe(expected);
  });
});

describe('updatedAfterOf', () => {
  it.each([
    [{ year: 2026, week: 53 }, '2026-12-26T17:00:00.000Z'],
    [{ year: 2027, week: 1 }, '2027-01-02T17:00:00.000Z'],
  ])('%j → %s', (week, expected) => {
    expect(updatedAfterOf(week).toISOString()).toBe(expected);
  });
});
