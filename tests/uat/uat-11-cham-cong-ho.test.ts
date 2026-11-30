/**
 * UAT #11. Spec gốc mục III: "Admin thực hiện /chamcongho → Chọn nhân sự / All → Thao tác thành công và lưu vết vào
 * HR_Adjustment_Logs."
 * Design: mục 9 (/chamcongho chỉ Admin; mỗi lần chọn 1 trong 4 mốc; "1 nhân viên" được ghi đè; "Toàn bộ công ty" chỉ điền
 * mốc trống, chỉ người Active có AttendanceRequired = Có, bỏ ca đang nghỉ, từ chối ngày lễ và cuối tuần; lý do bắt buộc;
 * từ chối ngày tương lai; SourceAudit = ADMIN_PROXY, mỗi mốc bị đổi một dòng log kèm giá trị cũ), mục 6 (cột của
 * HR_Adjustment_Logs).
 * Spec khác design: mỗi lần chấm hộ ghi 1 trong 4 mốc, thay cho ô "Check-in/Check-out" của spec mục 1.5 (design 13 #17);
 * SourceAudit là multi-choice nên bản ghi giữ cả "Tự bấm Teams" lẫn "ADMIN_PROXY" (design 13 #10).
 */
import { describe, expect, it } from 'vitest';
import { vn } from '../../src/bot/testing/fixtures.js';
import type { Card } from '../../src/cards/common.js';
import { allText, findAction, inputIds } from '../../src/cards/testing.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { recordIdOf } from '../../src/shared/model/attendance.js';
import { cardIn, d, messageIn, TeamsSim } from './support.js';

const MON = '2026-12-07';
const SAT = '2026-12-12';

function setup() {
  const h = createHarness({ now: vn(MON, '07:55') });
  return { h, sim: new TeamsSim(h) };
}

async function proxyForm(sim: TeamsSim, date: string, time: string): Promise<Card> {
  sim.at(date, time);
  const replies = await sim.type('TNM020', '/chamcongho');
  const last = replies.at(-1);
  if (!last || !('card' in last)) throw new Error('Không nhận được thẻ /chamcongho');
  return last.card;
}

const iso = (date: string, time: string) => vn(date, time).toISOString();

describe('UAT #11: Admin chấm công hộ và lưu vết vào HR_Adjustment_Logs', () => {
  it('Admin gõ /chamcongho nhận mẫu chọn phạm vi, nhân viên, 1 trong 4 mốc, ngày, giờ, lý do; Member và Head bị từ chối', async () => {
    const { sim } = setup();
    const form = await proxyForm(sim, MON, '10:00');
    expect(inputIds(form)).toEqual(['mode', 'personnelId', 'slot', 'workDate', 'time', 'reason']);
    expect(findAction(form, 'proxy')).toBeDefined();
    const text = allText(form);
    for (const slot of ['In sáng', 'Out sáng', 'In chiều', 'Out chiều']) expect(text).toContain(slot);
    expect(text).toContain('TNM001 - Nguyễn Văn A (Ocean)');
    expect(text).not.toContain('TNM030'); // CEO: AttendanceRequired = Không

    for (const who of ['TNM001', 'TNM010']) {
      expect(await sim.type(who, '/chamcongho')).toEqual([{ text: 'Chỉ Admin dùng được /chamcongho.' }]);
    }
  });

  it('chế độ 1 nhân viên: ghi đè In sáng 08:20 thành 08:00, SourceAudit thêm ADMIN_PROXY, 1 dòng log kèm giá trị cũ', async () => {
    const { h, sim } = setup();
    await sim.punch('TNM001', MON, 'CHECK_IN', 'Sáng', '08:20');
    const form = await proxyForm(sim, MON, '10:00');
    const reason = 'Lỗi mạng lúc 08:00, Head xác nhận';
    const result = cardIn(
      await sim.press('TNM020', form, 'proxy', {}, {
        mode: 'one',
        personnelId: 'TNM001',
        slot: 'inMorning',
        workDate: MON,
        time: '08:00',
        reason,
      }),
    );

    expect(allText(result)).toContain('Đã ghi In sáng 08:00 ngày 07/12/2026 cho Nguyễn Văn A (TNM001).');
    expect(await sim.record('TNM001', MON)).toMatchObject({
      inMorning: vn(MON, '08:00'),
      lateMinutes: 0,
      sourceAudit: ['Tự bấm Teams', 'ADMIN_PROXY'],
    });
    const logs = await h.repos.logs.listInRange(d(MON), d(MON));
    expect(logs).toEqual([
      {
        id: expect.any(String) as string,
        at: vn(MON, '10:00'),
        actor: 'TNM020',
        subject: 'TNM001',
        source: 'ADMIN_PROXY',
        recordId: recordIdOf(d(MON), 'TNM001'),
        field: 'InMorning',
        oldValue: iso(MON, '08:20'),
        newValue: iso(MON, '08:00'),
        reason,
      },
    ]);
  });

  it('chế độ toàn bộ công ty: chỉ điền mốc trống cho người phải chấm công, bỏ người nghỉ, mỗi người 1 dòng log', async () => {
    const { h, sim } = setup();
    h.repos.leaves.seed([{ personnelId: 'TNM003', date: d(MON), type: 'P', half: 'Cả ngày' }]);
    await sim.punch('TNM001', MON, 'CHECK_IN', 'Sáng', '08:00');
    await sim.punch('TNM001', MON, 'CHECK_OUT', 'Sáng', '12:05');

    const form = await proxyForm(sim, MON, '12:30');
    const reason = 'Mất điện toàn công ty';
    const result = cardIn(
      await sim.press('TNM020', form, 'proxy', {}, { mode: 'all', slot: 'outMorning', workDate: MON, time: '12:00', reason }),
    );

    const text = allText(result);
    expect(text).toContain('Đã ghi: 6 người.');
    expect(text).toContain('Bỏ qua vì đã có mốc: 1 người.');
    expect(text).toContain('Bỏ qua vì nghỉ: 1 người.');

    const written = ['TNM002', 'TNM010', 'TNM011', 'TNM012', 'TNM020', 'TNM021'];
    const logs = await h.repos.logs.listInRange(d(MON), d(MON));
    expect(logs.map((l) => l.subject).sort()).toEqual(written);
    for (const l of logs) {
      expect(l).toMatchObject({
        actor: 'TNM020',
        source: 'ADMIN_PROXY',
        field: 'OutMorning',
        oldValue: null,
        newValue: iso(MON, '12:00'),
        reason,
        recordId: recordIdOf(d(MON), l.subject),
      });
    }
    for (const pid of written) {
      expect(await sim.record(pid, MON)).toMatchObject({ outMorning: vn(MON, '12:00'), sourceAudit: ['ADMIN_PROXY'] });
    }
    expect((await sim.record('TNM001', MON))?.outMorning).toEqual(vn(MON, '12:05'));
    expect(await sim.record('TNM003', MON)).toBeNull();
    expect(await sim.record('TNM030', MON)).toBeNull();
  });

  it('thiếu lý do, ngày tương lai, chế độ toàn công ty vào Thứ 7: bị từ chối, không ghi bản ghi hay log', async () => {
    const { h, sim } = setup();
    const form = await proxyForm(sim, MON, '10:00');
    const base = { mode: 'one', personnelId: 'TNM001', slot: 'inMorning', workDate: MON, time: '08:00' };

    expect(messageIn(await sim.press('TNM020', form, 'proxy', {}, { ...base, reason: '  ' }))).toBe('Lý do là bắt buộc.');
    expect(messageIn(await sim.press('TNM020', form, 'proxy', {}, { ...base, workDate: '2026-12-08', reason: 'x' }))).toBe(
      'Không chấm hộ cho ngày tương lai.',
    );
    const satForm = await proxyForm(sim, '2026-12-14', '09:00');
    expect(
      messageIn(await sim.press('TNM020', satForm, 'proxy', {}, { mode: 'all', slot: 'inMorning', workDate: SAT, time: '08:00', reason: 'x' })),
    ).toBe('Chế độ toàn bộ công ty không áp cho ngày lễ và cuối tuần.');

    expect(await h.repos.attendance.listInRange(d(MON), d('2026-12-14'))).toEqual([]);
    expect(await h.repos.logs.listInRange(d(MON), d('2026-12-14'))).toEqual([]);
  });
});
