import { describe, expect, it } from 'vitest';
import { classifyTaskName } from './task-name.js';

describe('classifyTaskName', () => {
  it.each([
    ['MS - TrisJr - W48 - Report', 48],
    ['MS - TrisJr - W52 - Report', 52],
    ['MS - TrisJr - W53 - Report', 53],
    ['MS - TrisJr - W01 - Report', 1],
    ['MS - TrisJr - W05 - Report', 5],
  ])('khớp %s với tuần %i (W52 W53 W01)', (name, week) => {
    expect(classifyTaskName(name, week)).toEqual({ kind: 'match', project: 'MS', person: 'TrisJr' });
  });

  it('tên người có dấu cách và dấu gạch vẫn khớp', () => {
    expect(classifyTaskName('PX - Nguyễn Văn A-B - W48 - Report', 48)).toEqual({
      kind: 'match',
      project: 'PX',
      person: 'Nguyễn Văn A-B',
    });
  });

  it('số tuần khác hoặc thiếu Report thì none', () => {
    expect(classifyTaskName('MS - TrisJr - W47 - Report', 48)).toEqual({ kind: 'none' });
    expect(classifyTaskName('MS - TrisJr - W48 - Notes', 48)).toEqual({ kind: 'none' });
    expect(classifyTaskName('Họp sprint', 48)).toEqual({ kind: 'none' });
  });

  it.each([
    'MS - TrisJr - W48 - Report (copy)',
    'MS TrisJr W48 Report',
    'ms - trisjr - w48 - report',
    'MS_TrisJr_W48_Report',
  ])(
    'gần giống mà không khớp mẫu chặt, đúng số tuần: %s → near',
    (name) => {
      expect(classifyTaskName(name, 48)).toEqual({ kind: 'near' });
    },
  );

  it('gần giống nhưng số tuần khác thì vẫn none', () => {
    expect(classifyTaskName('MS - TrisJr - W47 - Report (copy)', 48)).toEqual({ kind: 'none' });
    expect(classifyTaskName('ms trisjr w480 report', 48)).toEqual({ kind: 'none' });
  });

  it('cắt khoảng trắng đầu và cuối trước khi khớp', () => {
    expect(classifyTaskName('  MS - TrisJr - W48 - Report  ', 48)).toEqual({
      kind: 'match',
      project: 'MS',
      person: 'TrisJr',
    });
  });
});
