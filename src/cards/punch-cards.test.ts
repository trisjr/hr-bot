import { describe, expect, test } from 'vitest';
import type { CheckInView, CheckOutView, LatePrompt } from '../bot/view.js';
import type { DailyLogwork } from '../shared/ports/logwork.js';
import { instantAt, parseLocalDate, parseLocalTime } from '../shared/time.js';
import { renderCheckIn, renderCheckOut, renderOtPunch } from './punch-cards.js';
import { allActions, allText, findAction, inputIds } from './testing.js';

const D = parseLocalDate('2026-12-07');
const at = (t: string) => instantAt(D, parseLocalTime(t));
const checkIn = (state: CheckInView['state']): CheckInView => ({ personnelId: 'TNM001', workDate: D, shift: 'Sáng', state });
const checkOut = (state: CheckOutView['state'], logwork: DailyLogwork | null = null, shift: 'Sáng' | 'Chiều' = 'Chiều'): CheckOutView => ({
  personnelId: 'TNM001',
  workDate: D,
  shift,
  logwork,
  state,
});
const done = (late: LatePrompt, canLeaveEarly = true) =>
  checkIn({ kind: 'done', inAt: at('08:20'), late, outAt: null, canLeaveEarly });

describe('thẻ Check-in', () => {
  test('thẻ Check-in mở có nút punch confirm mang personnelId, workDate, shift', () => {
    const c = renderCheckIn(checkIn({ kind: 'open' }));
    expect(findAction(c, 'punch', { personnelId: 'TNM001', workDate: D, shift: 'Sáng', card: 'CHECK_IN', choice: 'confirm' })).toBeDefined();
  });

  test('đã check-in: hiện giờ In, có nút early khi canLeaveEarly, không còn nút confirm', () => {
    const c = renderCheckIn(done({ kind: 'none' }));
    expect(allText(c)).toContain('08:20');
    expect(findAction(c, 'punch', { choice: 'early' })).toBeDefined();
    expect(findAction(c, 'punch', { choice: 'confirm' })).toBeUndefined();
    expect(findAction(renderCheckIn(done({ kind: 'none' }, false)), 'punch', { choice: 'early' })).toBeUndefined();
  });

  test('đã tan ca sớm: hiện giờ Out, không còn nút', () => {
    const c = renderCheckIn(checkIn({ kind: 'done', inAt: at('08:00'), late: { kind: 'none' }, outAt: at('10:30'), canLeaveEarly: true }));
    expect(allText(c)).toContain('10:30');
    expect(allActions(c)).toHaveLength(0);
  });

  test('muộn còn ân hạn: thẻ có ô lý do', () => {
    const c = renderCheckIn(done({ kind: 'askReason', lateMinutes: 20 }));
    expect(inputIds(c)).toContain('reason');
    expect(findAction(c, 'lateReason', { personnelId: 'TNM001', workDate: D, shift: 'Sáng' })).toBeDefined();
  });

  test('ineligible TOO_LATE và WEEK_USED nói lý do, không có ô lý do', () => {
    const tooLate = renderCheckIn(done({ kind: 'ineligible', lateMinutes: 35, why: 'TOO_LATE' }));
    expect(allText(tooLate)).toContain('từ 30 phút');
    expect(inputIds(tooLate)).toEqual([]);
    const used = renderCheckIn(done({ kind: 'ineligible', lateMinutes: 20, why: 'WEEK_USED' }));
    expect(allText(used)).toContain('đã dùng ân hạn');
  });

  test('graceRequested preNotified có chữ theo lời báo trước', () => {
    expect(allText(renderCheckIn(done({ kind: 'graceRequested', lateMinutes: 20, preNotified: true })))).toContain(
      'theo lời báo trước',
    );
  });

  test('hết hạn: chữ Đã hết hạn, vui lòng giải trình, không có action', () => {
    const c = renderCheckIn(checkIn({ kind: 'expired', inAt: null, outAt: null }));
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allText(c)).not.toContain('Đã check-in');
    expect(allActions(c)).toHaveLength(0);
  });

  test('hết hạn: giữ giờ In và Out tan ca sớm đã ghi, không có ô nhập', () => {
    const c = renderCheckIn(checkIn({ kind: 'expired', inAt: at('08:05'), outAt: at('10:30') }));
    expect(allText(c)).toContain('Đã check-in lúc 08:05');
    expect(allText(c)).toContain('Đã tan ca sớm lúc 10:30');
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allActions(c)).toHaveLength(0);
    expect(inputIds(c)).toEqual([]);
  });
});

describe('thẻ Check-out', () => {
  test('thẻ 17:30 có logwork liệt kê các dòng', () => {
    const c = renderCheckOut(
      checkOut({ kind: 'open' }, {
        status: 'Có',
        lines: [
          { time: parseLocalTime('09:00'), category: 'Dev', content: 'Làm API', status: 'Done' },
          { time: parseLocalTime('14:00'), category: 'Review', content: 'Soát PR', status: 'In Progress' },
        ],
        error: null,
      }),
    );
    expect(allText(c)).toContain('[09:00] Dev — Làm API');
    expect(allText(c)).toContain('[14:00] Review — Soát PR');
    expect(findAction(c, 'punch', { choice: 'confirm', card: 'CHECK_OUT' })).toBeDefined();
    expect(findAction(c, 'recheckLogwork')).toBeUndefined();
  });

  test('thẻ 17:30 không có logwork: cảnh báo và nút Kiểm tra lại', () => {
    const c = renderCheckOut(checkOut({ kind: 'open' }, { status: 'Không', lines: [], error: null }));
    expect(allText(c)).toContain('CẢNH BÁO');
    expect(findAction(c, 'recheckLogwork', { personnelId: 'TNM001', workDate: D })).toBeDefined();
  });

  test('thẻ 17:30 lỗi đọc: không cảnh báo vi phạm', () => {
    const c = renderCheckOut(checkOut({ kind: 'open' }, { status: 'Lỗi đọc', lines: [], error: 'timeout' }));
    expect(allText(c)).toContain('chưa đọc được logwork');
    expect(allText(c)).not.toContain('CẢNH BÁO');
  });

  test('choices: đúng 2 nút forgot và actual', () => {
    const c = renderCheckOut(checkOut({ kind: 'choices' }));
    const punches = allActions(c).filter((a) => a.verb === 'punch');
    expect(punches.map((a) => (a.data as { choice: string }).choice)).toEqual(['forgot', 'actual']);
  });

  test('choices: không hiện logwork dù có dữ liệu', () => {
    const c = renderCheckOut(checkOut({ kind: 'choices' }, { status: 'Không', lines: [], error: null }));
    expect(allText(c)).not.toContain('CẢNH BÁO');
    expect(findAction(c, 'recheckLogwork')).toBeUndefined();
    expect(allActions(c)).toHaveLength(2);
  });

  test('done: hiện giờ Out, không còn nút punch', () => {
    const c = renderCheckOut(checkOut({ kind: 'done', outAt: at('17:45') }));
    expect(allText(c)).toContain('Đã check-out lúc 17:45');
    expect(findAction(c, 'punch')).toBeUndefined();
  });

  test('Check-out sáng không có phần logwork', () => {
    const c = renderCheckOut(checkOut({ kind: 'open' }, { status: 'Không', lines: [], error: null }, 'Sáng'));
    expect(allText(c)).not.toContain('CẢNH BÁO');
    expect(allText(c)).toContain('Check-out sáng');
  });

  test('hết hạn', () => {
    expect(allText(renderCheckOut(checkOut({ kind: 'expired', outAt: null })))).toContain('Đã hết hạn, vui lòng giải trình');
  });

  test('hết hạn khi đã có Out: giữ giờ Out, không có nút', () => {
    const c = renderCheckOut(checkOut({ kind: 'expired', outAt: at('17:40') }, { status: 'Không', lines: [], error: null }));
    expect(allText(c)).toContain('Đã check-out lúc 17:40');
    expect(allText(c)).toContain('Đã hết hạn, vui lòng giải trình');
    expect(allActions(c)).toHaveLength(0);
  });
});

describe('thẻ OT', () => {
  const base = { personnelId: 'TNM001', requestId: 'REQ-OT', workDate: D, otStart: at('09:00'), otEnd: at('12:00') };

  test('OT: In mở có nút otPunch In; done hiện giờ', () => {
    const open = renderOtPunch({ ...base, punch: 'In', state: { kind: 'open' } });
    expect(findAction(open, 'otPunch', { punch: 'In', requestId: 'REQ-OT', personnelId: 'TNM001' })).toBeDefined();
    expect(allText(open)).toContain('09:00–12:00');
    const done = renderOtPunch({ ...base, punch: 'In', state: { kind: 'done', at: at('09:05') } });
    expect(allText(done)).toContain('09:05');
    expect(allActions(done)).toHaveLength(0);
  });
});
