import { describe, expect, test } from 'vitest';
import { parseLocalTime } from '../../shared/time.js';
import { D, makeTestDeps, recordOf, seedRecord, vn } from '../testing/fixtures.js';
import { expectView } from '../testing/views.js';
import { handleRecheckLogwork, readLogwork } from './logwork.js';

const at = (t: string) => vn('2026-12-07', t);
const recheck = { verb: 'recheckLogwork' as const, personnelId: 'TNM001', workDate: D };
const checkOut = async (t: ReturnType<typeof makeTestDeps>) =>
  expectView(await handleRecheckLogwork(t.deps, t.employee('TNM001'), recheck), 'checkOut').view;

describe('handleRecheckLogwork', () => {
  test('Kiểm tra lại: đọc lại LogworkSource, trả view mới, không ghi bản ghi', async () => {
    const t = makeTestDeps(at('17:40'));
    t.logwork.setDaily('TNM001', D, { status: 'Không', lines: [], error: null });
    const before = await checkOut(t);
    expect(before.logwork?.status).toBe('Không');

    t.logwork.setDaily('TNM001', D, {
      status: 'Có',
      lines: [{ time: parseLocalTime('16:00'), category: 'Dev', content: 'Sửa lỗi', status: 'Done' }],
      error: null,
    });
    const after = await checkOut(t);
    expect(t.logwork.calls).toHaveLength(2);
    expect(after.logwork).toMatchObject({ status: 'Có', lines: [{ time: '16:00', category: 'Dev', content: 'Sửa lỗi' }] });
    expect(after.state).toEqual({ kind: 'open' });
    expect(await recordOf(t, 'TNM001')).toBeNull();
  });

  test('Kiểm tra lại trước 18:00 khi đã Check-out: view done, đọc lại và hiện logwork', async () => {
    const t = makeTestDeps(at('17:50'));
    t.logwork.setDaily('TNM001', D, {
      status: 'Có',
      lines: [{ time: parseLocalTime('16:00'), category: 'Dev', content: 'Sửa lỗi', status: 'Done' }],
      error: null,
    });
    await seedRecord(t, 'TNM001', { outAfternoon: at('17:40') });
    const v = await checkOut(t);
    expect(v.state).toEqual({ kind: 'done', outAt: at('17:40') });
    expect(v.logwork).toMatchObject({ status: 'Có', lines: [{ time: '16:00', category: 'Dev', content: 'Sửa lỗi' }] });
    expect(t.logwork.calls).toHaveLength(1);
  });

  test('Kiểm tra lại sau 18:00 khi đã Check-out: view done, không đọc, không hiện logwork', async () => {
    const t = makeTestDeps(at('18:30'));
    t.logwork.setDaily('TNM001', D, { status: 'Không', lines: [], error: null });
    await seedRecord(t, 'TNM001', { outAfternoon: at('17:40') });
    const v = await checkOut(t);
    expect(v.state).toEqual({ kind: 'done', outAt: at('17:40') });
    expect(v.logwork).toBeNull();
    expect(t.logwork.calls).toEqual([]);
  });

  test('Kiểm tra lại sau 18:00 chưa có Out: thẻ vẫn mở, không hiện logwork', async () => {
    const t = makeTestDeps(at('18:30'));
    t.logwork.setDaily('TNM001', D, { status: 'Không', lines: [], error: null });
    const v = await checkOut(t);
    expect(v.state).toEqual({ kind: 'open' });
    expect(v.logwork).toBeNull();
    expect(t.logwork.calls).toEqual([]);
  });

  test('Kiểm tra lại ngoài khung: hết hạn', async () => {
    const t = makeTestDeps(at('16:00'));
    const v = await checkOut(t);
    expect(v.state.kind).toBe('expired');
    expect(t.logwork.calls).toEqual([]);
  });

  test('Kiểm tra lại lúc 23:59:00 chưa có Out: hết hạn, không đọc ClickUp', async () => {
    const t = makeTestDeps(at('23:59'));
    const v = await checkOut(t);
    expect(v.state).toEqual({ kind: 'expired', outAt: null });
    expect(v.logwork).toBeNull();
    expect(t.logwork.calls).toEqual([]);
  });

  test('Kiểm tra lại thẻ hôm qua khi đã có Out: hết hạn, vẫn hiện giờ Out', async () => {
    const t = makeTestDeps(vn('2026-12-08', '00:10'));
    await seedRecord(t, 'TNM001', { outAfternoon: at('17:40') });
    const v = await checkOut(t);
    expect(v.state).toEqual({ kind: 'expired', outAt: at('17:40') });
    expect(v.logwork).toBeNull();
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
