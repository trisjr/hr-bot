import { describe, expect, it } from 'vitest';
import { monthlyDeduction } from './deduction.js';

describe('monthlyDeduction', () => {
  it.each([
    [0, 0],
    [59, 0],
    [60, 0.25],
    [179, 0.25],
    [180, 0.5],
    [299, 0.5],
    [300, 0.75],
    [419, 0.75],
    [420, 1],
    [539, 1],
    [540, 1.25],
  ])('R17 bảng bậc: %i phút → %d công', (minutes, days) => {
    expect(monthlyDeduction(minutes)).toBe(days);
  });
});
