import { describe, expect, test } from 'vitest';
import { allText, findAction } from '../../cards/testing.js';
import { parseLocalTime } from '../../shared/time.js';
import { cardOf, D, makeTestDeps, recordOf, seedRecord, vn } from '../testing/fixtures.js';
import { handleRecheckLogwork, readLogwork } from './logwork.js';

const at = (t: string) => vn('2026-12-07', t);
const recheck = { verb: 'recheckLogwork' as const, personnelId: 'TNM001', workDate: D };

describe('handleRecheckLogwork', () => {
  test('Kiểm tra lại: đọc lại LogworkSource, trả thẻ mới, không ghi bản ghi', async () => {
    const t = makeTestDeps(at('17:40'));
    t.logwork.setDaily('cu1', D, { status: 'Không', lines: [], error: null });
    const before = cardOf(await handleRecheckLogwork(t.deps, t.employee('TNM001'), recheck));
    expect(allText(before)).toContain('CẢNH BÁO');

    t.logwork.setDaily('cu1', D, {
      status: 'Có',
      lines: [{ time: parseLocalTime('16:00'), category: 'Dev', content: 'Sửa lỗi', status: 'Done' }],
      error: null,
    });
    const after = cardOf(await handleRecheckLogwork(t.deps, t.employee('TNM001'), recheck));
    expect(t.logwork.calls).toHaveLength(2);
    expect(allText(after)).toContain('[16:00] Dev — Sửa lỗi');
    expect(findAction(after, 'punch', { choice: 'confirm' })).toBeDefined();
    expect(await recordOf(t, 'TNM001')).toBeNull();
  });

  test('Kiểm tra lại sau khi đã Check-out: thẻ done', async () => {
    const t = makeTestDeps(at('17:50'));
    await seedRecord(t, 'TNM001', { outAfternoon: at('17:40') });
    const c = cardOf(await handleRecheckLogwork(t.deps, t.employee('TNM001'), recheck));
    expect(allText(c)).toContain('Đã check-out lúc 17:40');
    expect(findAction(c, 'punch')).toBeUndefined();
  });

  test('Kiểm tra lại sau 18:00 chưa có Out: thẻ 2 lựa chọn', async () => {
    const t = makeTestDeps(at('18:30'));
    const c = cardOf(await handleRecheckLogwork(t.deps, t.employee('TNM001'), recheck));
    expect(findAction(c, 'punch', { choice: 'forgot' })).toBeDefined();
  });

  test('Kiểm tra lại ngoài khung: hết hạn', async () => {
    const t = makeTestDeps(at('16:00'));
    const c = cardOf(await handleRecheckLogwork(t.deps, t.employee('TNM001'), recheck));
    expect(allText(c)).toContain('Đã hết hạn');
    expect(t.logwork.calls).toEqual([]);
  });
});

describe('readLogwork', () => {
  test('người không phải logwork hoặc thiếu ClickUp user: null, không gọi ClickUp', async () => {
    const t = makeTestDeps(at('17:40'));
    expect(await readLogwork(t.deps, t.employee('TNM002'), D)).toBeNull();
    expect(await readLogwork(t.deps, t.employee('TNM020'), D)).toBeNull();
    expect(t.logwork.calls).toEqual([]);
  });
});
