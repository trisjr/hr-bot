import { describe, expect, test } from 'vitest';
import { parseLocalDate } from '../time.js';
import { cardKey, type CardTarget } from './card-sender.js';

const workDate = parseLocalDate('2026-12-07');
const person = (personnelId: string): CardTarget => ({ kind: 'person', personnelId });
const emptyDoc = { title: '', sections: [] };

describe('cardKey', () => {
  test('định dạng khóa', () => {
    expect(cardKey(person('TNM001'), { kind: 'CHECK_IN', workDate, shift: 'Sáng' })).toBe(
      'CARD-2026-12-07-CHECK_IN-Sáng-TNM001',
    );
  });

  test('khác ca hoặc khác người thì khác khóa', () => {
    const am = cardKey(person('TNM001'), { kind: 'CHECK_IN', workDate, shift: 'Sáng' });
    const pm = cardKey(person('TNM001'), { kind: 'CHECK_IN', workDate, shift: 'Chiều' });
    const other = cardKey(person('TNM002'), { kind: 'CHECK_IN', workDate, shift: 'Sáng' });
    expect(new Set([am, pm, other]).size).toBe(3);
  });

  test('báo cáo Head của 2 Unit khác khóa', () => {
    const target = person('TNM010');
    const ocean = cardKey(target, {
      kind: 'REPORT',
      workDate,
      period: 'Ngày',
      audience: { role: 'Head', unit: 'Ocean' },
      document: emptyDoc,
    });
    const pixel = cardKey(target, {
      kind: 'REPORT',
      workDate,
      period: 'Ngày',
      audience: { role: 'Head', unit: 'Pixel' },
      document: emptyDoc,
    });
    expect(ocean).not.toBe(pixel);
  });

  test('cùng intent cùng người thì cùng khóa', () => {
    const intent = { kind: 'APPROVAL', workDate, requestId: 'REQ-1' } as const;
    expect(cardKey(person('TNM001'), intent)).toBe(cardKey(person('TNM001'), { ...intent }));
  });
});
