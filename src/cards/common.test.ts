import { describe, expect, test } from 'vitest';
import { parseLocalDate } from '../shared/time.js';
import { card, execute, formatDate, formatDateTime, formatTime, renderExpired, text } from './common.js';
import { allActions, allText, findAction } from './testing.js';

describe('nền thẻ', () => {
  test('formatTime và formatDate theo giờ VN', () => {
    expect(formatTime(new Date('2026-12-07T01:05:00Z'))).toBe('08:05');
    expect(formatDate(parseLocalDate('2026-12-07'))).toBe('07/12/2026');
    expect(formatDateTime(new Date('2026-12-07T17:30:00Z'))).toBe('08/12/2026 00:30');
  });

  test('thẻ có version 1.5 và type AdaptiveCard', () => {
    const c = card('Tiêu đề', [text('a')]);
    expect(c.version).toBe('1.5');
    expect(c.type).toBe('AdaptiveCard');
    expect(c.actions).toBeUndefined();
  });

  test('execute đặt verb và data', () => {
    const a = execute('Duyệt', { verb: 'decide', requestId: 'R1', decision: 'approve', from: 'approval' }, 'positive');
    expect(a).toMatchObject({ type: 'Action.Execute', verb: 'decide', style: 'positive', data: { requestId: 'R1' } });
    const c = card('x', [], [a]);
    expect(findAction(c, 'decide', { decision: 'approve' })).toBeDefined();
    expect(findAction(c, 'decide', { decision: 'reject' })).toBeUndefined();
  });

  test('thẻ hết hạn: chữ Đã hết hạn, vui lòng giải trình, không có action', () => {
    const c = renderExpired('Check-in sáng', parseLocalDate('2026-12-07'));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allActions(c)).toHaveLength(0);
  });

  test('thẻ hết hạn giữ các mốc đã ghi, trước chữ hết hạn', () => {
    const c = renderExpired('Check-in sáng', parseLocalDate('2026-12-07'), ['Đã check-in lúc 08:05']);
    expect(allText(c).split('\n')).toEqual(['Check-in sáng', 'Ngày 07/12/2026', 'Đã check-in lúc 08:05', 'Đã hết hạn, vui lòng giải trình']);
  });
});
