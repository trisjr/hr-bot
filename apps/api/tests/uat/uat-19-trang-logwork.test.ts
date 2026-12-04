/**
 * Trang Logwork (issue #59, ADR 0003). Người phải logwork xem các ngày làm việc của một tháng kèm dòng logwork, và
 * thêm, sửa, xóa dòng của mọi ngày trong tháng chưa chốt. Từ giờ chốt công (10:30 ngày 1 tháng sau) tháng đó chỉ xem.
 */
import type { LogworkMonthDto } from '@hr-bot/contract';
import { describe, expect, it } from 'vitest';
import { FIXTURE_EMPLOYEES, vn } from '../../src/bot/testing/fixtures.js';
import { createHarness } from '../../src/jobs/testing/harness.js';
import { checkOutOf, d, messageIn, SiteSim, viewIn } from './support.js';

/** Thứ 2 cutover. */
const CUTOVER = '2026-12-07';
const CATEGORIES = ['HR Bot', 'Internal'];
const LINE = { category: 'HR Bot', content: 'Viết API logwork', status: 'In Progress' };
const FULL_DAY = { inMorning: '08:00', outMorning: '12:00', inAfternoon: '13:30', outAfternoon: '17:30' };

/** Hạng mục `CATEGORIES` do Admin thêm sẵn (#67). */
async function setup(date: string) {
  const h = createHarness({ now: vn(date, '07:55'), employees: FIXTURE_EMPLOYEES, logworkCutover: d(CUTOVER) });
  for (const name of CATEGORIES) await h.repos.logworkCategories.add(name);
  return { h, sim: new SiteSim(h) };
}

/** Các dòng của ngày `date` trên trang Logwork, bỏ `lineId`. */
function entriesOn(page: LogworkMonthDto, date: string) {
  const day = page.days.find((x) => x.date === date);
  if (day === undefined) throw new Error(`Trang Logwork không có ngày ${date}; có: ${page.days.map((x) => x.date).join(', ')}`);
  return day.entries.map(({ category, content, status }) => ({ category, content, status }));
}

/** Gợi ý của form thêm dòng ngày `date` trên trang Logwork. */
function suggestionOn(page: LogworkMonthDto, date: string) {
  const day = page.days.find((x) => x.date === date);
  if (day === undefined) throw new Error(`Trang Logwork không có ngày ${date}; có: ${page.days.map((x) => x.date).join(', ')}`);
  return day.suggestion;
}

/** Chạy các job theo lịch tới `time` của ngày `date`. */
async function runJobsAt(h: Awaited<ReturnType<typeof setup>>['h'], date: string, time: string) {
  h.clock.set(vn(date, time));
  await h.jobs.tick();
}

describe('Sửa logwork của ngày trước trong tháng chưa chốt (#59)', () => {
  it('thêm dòng cho ngày trước: LogworkStatus và ClickUpTasks của ngày đó cập nhật; xóa dòng cuối về Không', async () => {
    const { h, sim } = await setup(CUTOVER);
    await sim.fullDay('TNM001', CUTOVER, FULL_DAY);
    await runJobsAt(h, CUTOVER, '23:59');
    expect((await sim.record('TNM001', CUTOVER))?.logworkStatus).toBe('Không');

    sim.at('2026-12-09', '10:00');
    const added = viewIn(await sim.addLogworkOn('TNM001', CUTOVER, LINE));
    expect(await sim.record('TNM001', CUTOVER)).toMatchObject({
      logworkStatus: 'Có',
      clickUpTasks: 'HR Bot — Viết API logwork (Status: In Progress)',
    });

    const lineId = checkOutOf(added).logworkEditor!.entries[0]!.lineId;
    viewIn(await sim.deleteLogworkOn('TNM001', CUTOVER, lineId));
    expect(await sim.record('TNM001', CUTOVER)).toMatchObject({ logworkStatus: 'Không', clickUpTasks: null });
  });

  it('tháng đã chốt (từ 10:30 ngày 1 tháng sau): thêm, sửa, xóa đều bị từ chối, bản ghi giữ nguyên; 10:29 vẫn ghi được', async () => {
    const DAY = '2026-12-31';
    const { sim } = await setup(DAY);
    await sim.fullDay('TNM001', DAY, FULL_DAY);

    sim.at('2027-01-01', '10:29');
    const added = viewIn(await sim.addLogworkOn('TNM001', DAY, LINE));
    const lineId = checkOutOf(added).logworkEditor!.entries[0]!.lineId;
    const before = await sim.record('TNM001', DAY);
    expect(before?.logworkStatus).toBe('Có');

    sim.at('2027-01-01', '10:30');
    const closed = 'This month is closed. Logwork can no longer be changed.';
    expect(messageIn(await sim.addLogworkOn('TNM001', DAY, { ...LINE, content: 'Dòng mới' }))).toBe(closed);
    expect(messageIn(await sim.editLogworkOn('TNM001', DAY, lineId, { ...LINE, status: 'Done' }))).toBe(closed);
    expect(messageIn(await sim.deleteLogworkOn('TNM001', DAY, lineId))).toBe(closed);
    expect(await sim.record('TNM001', DAY)).toEqual(before);

    const page = await sim.logworkPage('TNM001', '2026-12');
    expect(page.closed).toBe(true);
    expect(entriesOn(page, DAY)).toEqual([LINE]);
  });

  it('ngày sau hôm nay, cuối tuần và ngày lễ bị từ chối, không tạo bản ghi', async () => {
    const { h, sim } = await setup('2026-12-14');
    h.repos.holidays.seed([{ date: d('2026-12-11'), name: 'Nghỉ bù' }]);
    await h.cache.refresh();
    sim.at('2026-12-14', '10:00');

    expect(messageIn(await sim.addLogworkOn('TNM001', '2026-12-15', LINE))).toBe('You cannot log work for a future day.');
    for (const day of ['2026-12-12', '2026-12-13', '2026-12-11']) {
      expect(messageIn(await sim.addLogworkOn('TNM001', day, LINE))).toBe('This is not a working day for you.');
    }
    for (const day of ['2026-12-15', '2026-12-12', '2026-12-13', '2026-12-11']) {
      expect(await sim.record('TNM001', day)).toBeNull();
    }
  });
});

describe('Trang Logwork: các ngày làm việc của một tháng (#59)', () => {
  it('liệt kê ngày làm việc từ cutover tới hôm nay, mới nhất trước, cả ngày có và chưa có logwork; bỏ cuối tuần, ngày lễ', async () => {
    const { h, sim } = await setup('2026-12-14');
    h.repos.holidays.seed([{ date: d('2026-12-11'), name: 'Nghỉ bù' }]);
    await h.cache.refresh();
    sim.at('2026-12-14', '10:00');
    const meeting = { category: 'Internal', content: 'Họp', status: 'Done' };
    viewIn(await sim.addLogworkOn('TNM001', '2026-12-08', LINE));
    viewIn(await sim.addLogworkOn('TNM001', '2026-12-08', meeting));

    const page = await sim.logworkPage('TNM001', '2026-12');
    expect(page).toMatchObject({
      month: '2026-12',
      required: true,
      cutoverDate: CUTOVER,
      closesAt: vn('2027-01-01', '10:30').toISOString(),
      closed: false,
      categories: CATEGORIES,
    });
    expect(page.days.map((x) => x.date)).toEqual(['2026-12-14', '2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07']);
    expect(entriesOn(page, '2026-12-08')).toEqual([LINE, meeting]);
    expect(entriesOn(page, '2026-12-09')).toEqual([]);
    expect((await sim.logworkPage('TNM001', '2026-11')).days).toEqual([]);
  });

  it('nghỉ phép cả ngày: ngày vẫn hiện và đánh dấu nghỉ; nghỉ nửa ngày thì không', async () => {
    const { h, sim } = await setup('2026-12-10');
    h.repos.leaves.seed([
      { personnelId: 'TNM001', date: d('2026-12-08'), type: 'P', half: 'Cả ngày' },
      { personnelId: 'TNM001', date: d('2026-12-09'), type: 'P', half: 'Sáng' },
    ]);
    await h.cache.refresh();
    const page = await sim.logworkPage('TNM001', '2026-12');
    expect(page.days.map((x) => [x.date, x.onLeave])).toEqual([
      ['2026-12-10', false],
      ['2026-12-09', false],
      ['2026-12-08', true],
      ['2026-12-07', false],
    ]);

    // Ngày nghỉ phép vẫn ghi được logwork.
    viewIn(await sim.addLogworkOn('TNM001', '2026-12-08', LINE));
    const after = await sim.logworkPage('TNM001', '2026-12');
    expect(entriesOn(after, '2026-12-08')).toEqual([LINE]);
    expect(after.days.find((x) => x.date === '2026-12-08')?.onLeave).toBe(true);
  });

  it('người không phải logwork: trang không có ngày nào', async () => {
    const { sim } = await setup('2026-12-10');
    expect(await sim.logworkPage('TNM003', '2026-12')).toMatchObject({ required: false, days: [] });
  });
});

describe('Gợi ý dòng In Progress của ngày logwork gần nhất (#59)', () => {
  const A = { category: 'HR Bot', content: 'Viết API logwork', status: 'In Progress' };
  const B = { category: 'Internal', content: 'Họp', status: 'Done' };
  const C = { category: 'Internal', content: 'Phỏng vấn', status: 'In Progress' };
  const asSuggested = ({ category, content }: typeof A) => ({ category, content });

  it('form của ngày sau gợi ý các dòng In Progress của ngày logwork gần nhất trước nó, trên màn Check-out lẫn trang Logwork', async () => {
    const { h, sim } = await setup(CUTOVER);
    sim.at(CUTOVER, '17:00');
    for (const line of [A, B, C]) viewIn(await sim.addLogworkOn('TNM001', CUTOVER, line));

    // 08/12 không logwork; 09/12 là hôm nay.
    const fromCutover = { from: CUTOVER, lines: [asSuggested(A), asSuggested(C)] };
    const shown = await sim.punchView('TNM001', '2026-12-09', 'CHECK_OUT', 'Chiều');
    expect(checkOutOf(shown).logworkEditor?.suggestion).toEqual(fromCutover);
    const page = await sim.logworkPage('TNM001', '2026-12');
    expect(suggestionOn(page, '2026-12-09')).toEqual(fromCutover);
    expect(suggestionOn(page, '2026-12-08')).toEqual(fromCutover);
    expect(suggestionOn(page, CUTOVER)).toBeNull();

    // Dòng đã có trong ngày (cùng hạng mục, nội dung) thì không gợi ý nữa.
    const carried = viewIn(await sim.addLogworkOn('TNM001', '2026-12-09', { ...A, status: 'Done' }));
    expect(checkOutOf(carried).logworkEditor?.suggestion).toEqual({ from: CUTOVER, lines: [asSuggested(C)] });

    // Hạng mục ngừng dùng không còn trong form nên không gợi ý; hết dòng thì không có gợi ý.
    const internal = (await h.repos.logworkCategories.list()).find((c) => c.name === 'Internal')!;
    await h.repos.logworkCategories.update(internal.id, { active: false });
    const after = await sim.logworkPage('TNM001', '2026-12');
    expect(suggestionOn(after, '2026-12-09')).toBeNull();
    expect(suggestionOn(after, '2026-12-08')).toEqual({ from: CUTOVER, lines: [asSuggested(A)] });
  });

  it('chưa có logwork nào trước ngày đó: không có gợi ý', async () => {
    const { sim } = await setup(CUTOVER);
    const shown = await sim.punchView('TNM001', CUTOVER, 'CHECK_OUT', 'Chiều');
    expect(checkOutOf(shown).logworkEditor?.suggestion).toBeNull();
    expect(suggestionOn(await sim.logworkPage('TNM001', '2026-12'), CUTOVER)).toBeNull();
  });
});
