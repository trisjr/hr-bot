// Q12 (làm mới bản ghi đọc hàng loạt, chỉ ghi khi đổi), Q17 (đọc lại logwork), design mục 5 (`fn` thuần trên `current`).
import { describe, expect, test } from 'vitest';
import { emptyRecord } from '../bot/punches.js';
import { vn } from '../bot/testing/fixtures.js';
import { recordIdOf, type AttendanceRecord } from '../shared/model/attendance.js';
import type { AttendanceRepo } from '../shared/ports/repos.js';
import { parseLocalDate, type LocalDate } from '../shared/time.js';
import { refreshLogwork, refreshRecords } from './refresh.js';
import { createHarness, type Harness } from './testing/harness.js';
import type { JobContext } from './types.js';

const d = parseLocalDate;
const D = d('2026-12-08');

const ctxOf = (h: Harness, attendance: AttendanceRepo = h.jobDeps.attendance): JobContext => ({
  ...h.jobDeps,
  attendance,
  rescanLeaves: () => Promise.resolve(),
});

/** Đếm lượt đọc và lượt ghi của repo chấm công. */
function counting(inner: AttendanceRepo) {
  const counts = { list: 0, get: 0, mutate: 0 };
  const repo: AttendanceRepo = {
    get: (id) => (counts.get++, inner.get(id)),
    listInRange: (from, to) => (counts.list++, inner.listInRange(from, to)),
    mutate: (id, fn) => (counts.mutate++, inner.mutate(id, fn)),
  };
  return { counts, repo };
}

const seed = (h: Harness, personnelId: string, date: LocalDate, patch: Partial<AttendanceRecord>) => {
  const e = h.people.find((p) => p.personnelId === personnelId)!;
  return h.repos.attendance.mutate(recordIdOf(date, personnelId), () => ({ ...emptyRecord(e, date), ...patch }));
};

describe('refreshRecords', () => {
  test('đọc hàng loạt một lần, tạo bản ghi cho người phải chấm công, lần sau không đổi gì thì không ghi', async () => {
    const h = createHarness({ now: vn(D, '12:00'), goLiveDate: D });
    const { counts, repo } = counting(h.jobDeps.attendance);
    const ctx = ctxOf(h, repo);

    expect(await refreshRecords(ctx, { from: D, to: D }, vn(D, '12:00'))).toBe(8);
    expect(counts).toEqual({ list: 1, get: 0, mutate: 8 });
    expect((await h.repos.attendance.listInRange(D, D)).map((r) => r.personnelId).sort()).toEqual([
      'TNM001', 'TNM002', 'TNM003', 'TNM010', 'TNM011', 'TNM012', 'TNM020', 'TNM021',
    ]);

    expect(await refreshRecords(ctx, { from: D, to: D }, vn(D, '12:05'))).toBe(0);
    expect(counts.mutate).toBe(8);
    // 17:30 khung In chiều đóng: ca chiều thành `Chờ giải trình`, cả 8 bản ghi đổi nên ghi lại.
    expect(await refreshRecords(ctx, { from: D, to: D }, vn(D, '17:30'))).toBe(8);
  });

  test('không tạo bản ghi trước giờ vào ca sáng, ngày cuối tuần, người không phải chấm công hoặc ngày trước GoLiveDate', async () => {
    const h = createHarness({ now: vn(D, '07:59'), goLiveDate: D });
    const ctx = ctxOf(h);
    expect(await refreshRecords(ctx, { from: D, to: D }, vn(D, '07:59'))).toBe(0);
    expect(await refreshRecords(ctx, { from: d('2026-12-05'), to: d('2026-12-06') }, vn(D, '09:00'))).toBe(0);
    expect(await refreshRecords(ctx, { from: d('2026-12-07'), to: d('2026-12-07') }, vn(D, '09:00'))).toBe(0);
    expect(await h.repos.attendance.get(recordIdOf(D, 'TNM030'))).toBeNull();
  });

  test('ngày không làm việc: chỉ làm mới bản ghi OT đã có', async () => {
    const sat = d('2026-12-12');
    const h = createHarness({ now: vn(sat, '20:00'), goLiveDate: D });
    await seed(h, 'TNM001', sat, { inMorning: vn(sat, '09:00'), outAfternoon: vn(sat, '12:00') });
    await h.repos.requests.create({
      type: 'OT',
      personnelId: 'TNM001',
      workDate: sat,
      shift: null,
      reason: 'Deploy',
      note: null,
      preNotified: false,
      status: 'Đã duyệt',
      approver: 'TNM010',
      decidedBy: 'TNM010',
      decidedAt: vn('2026-12-11', '09:00'),
      submitDeadline: null,
      otStart: vn(sat, '09:00'),
      otEnd: vn(sat, '12:00'),
    });
    expect(await refreshRecords(ctxOf(h), { from: sat, to: sat }, vn(sat, '20:00'))).toBe(1);
    expect((await h.repos.attendance.get(recordIdOf(sat, 'TNM001')))?.otMinutes).toBe(180);
    expect(await h.repos.attendance.listInRange(sat, sat)).toHaveLength(1);
  });

  test('`computeDay` tính trên `current` trong `fn`: mốc bấm chen vào giữa lượt đọc và lượt ghi không bị mất, trạng thái khớp mốc', async () => {
    const h = createHarness({ now: vn(D, '12:00'), goLiveDate: D });
    await seed(h, 'TNM001', D, {});
    const inner = h.jobDeps.attendance;
    const racing: AttendanceRepo = {
      ...inner,
      get: (id) => inner.get(id),
      listInRange: (from, to) => inner.listInRange(from, to),
      async mutate(id, fn) {
        // Handler ghi In sáng ngay trước lượt ghi của jobs.
        await inner.mutate(id, (cur) => ({ ...cur!, inMorning: vn(D, '08:05'), outMorning: vn(D, '12:00') }));
        return inner.mutate(id, fn);
      },
    };
    await refreshRecords(ctxOf(h, racing), { from: D, to: D, only: (p) => p === 'TNM001' }, vn(D, '13:30'));
    const r = await h.repos.attendance.get(recordIdOf(D, 'TNM001'));
    expect(r?.inMorning).toEqual(vn(D, '08:05'));
    expect(r?.shift1Status).toBe('Đúng giờ');
  });
});

describe('refreshRecords: dữ liệu đổi giữa lượt đọc hàng loạt và lượt ghi', () => {
  async function lateWithGrace(h: Harness) {
    // Muộn 20 phút, làm bù 20 phút sau 17:30, đơn ân hạn đang chờ lúc jobs đọc hàng loạt.
    await seed(h, 'TNM001', D, {
      inMorning: vn(D, '08:20'),
      outMorning: vn(D, '12:00'),
      inAfternoon: vn(D, '13:30'),
      outAfternoon: vn(D, '17:50'),
    });
    return h.repos.requests.create({
      type: 'LATE_GRACE',
      personnelId: 'TNM001',
      workDate: D,
      shift: 'Sáng',
      reason: 'Kẹt xe',
      note: null,
      preNotified: true,
      status: 'Chờ duyệt',
      approver: 'TNM020',
      decidedBy: null,
      decidedAt: null,
      submitDeadline: null,
      otStart: null,
      otEnd: null,
    });
  }

  test('đơn ân hạn được duyệt sau lượt đọc, trước lượt ghi: đọc lại ngữ cảnh sau khi ghi và tính lại theo đơn mới', async () => {
    const h = createHarness({ now: vn(D, '18:00'), goLiveDate: D });
    const request = await lateWithGrace(h);
    const inner = h.jobDeps.attendance;
    let approved = false;
    const racing: AttendanceRepo = {
      get: (id) => inner.get(id),
      listInRange: (from, to) => inner.listInRange(from, to),
      async mutate(id, fn) {
        if (!approved) {
          approved = true;
          await h.repos.requests.mutate(request.requestId, (r) => ({
            ...r,
            status: 'Đã duyệt',
            decidedBy: 'TNM020',
            decidedAt: vn(D, '17:59'),
          }));
        }
        return inner.mutate(id, fn);
      },
    };

    await refreshRecords(ctxOf(h, racing), { from: D, to: D, only: (p) => p === 'TNM001' }, vn(D, '18:00'));
    expect(await h.repos.attendance.get(recordIdOf(D, 'TNM001'))).toMatchObject({
      lateMinutes: 20,
      shortfallMinutes: 0,
      isCompensated: true,
    });
  });

  test('dữ liệu đổi mãi: dừng sau số lượt tối đa và ghi log lỗi', async () => {
    const h = createHarness({ now: vn(D, '18:00'), goLiveDate: D });
    const request = await lateWithGrace(h);
    const inner = h.jobDeps.attendance;
    let n = 0;
    const flapping: AttendanceRepo = {
      get: (id) => inner.get(id),
      listInRange: (from, to) => inner.listInRange(from, to),
      async mutate(id, fn) {
        await h.repos.requests.mutate(request.requestId, (r) => ({ ...r, note: `lần ${++n}` }));
        return inner.mutate(id, fn);
      },
    };

    await refreshRecords(ctxOf(h, flapping), { from: D, to: D, only: (p) => p === 'TNM001' }, vn(D, '18:00'));
    expect(h.logger.lines.some((l) => l.startsWith('ERROR') && l.includes('vẫn đổi sau số lượt tính lại tối đa'))).toBe(true);
  });
});

describe('refreshLogwork (Q17)', () => {
  test('đọc lại cho người có trạng thái null, Không, Lỗi đọc; giữ Có và Đã giải trình; ghi dòng logwork khi Có', async () => {
    const h = createHarness({
      now: vn(D, '18:00'),
      goLiveDate: D,
      employees: ['TNM001', 'TNM002', 'TNM003', 'TNM010'].map((p, i) => ({
        personnelId: p,
        fullName: p,
        email: `${p.toLowerCase()}@tenomad.test`,
        unit: 'Ocean',
        role: 'Member' as const,
        clickUpUserId: `${i + 1}`,
        attendanceRequired: true,
        logworkRequired: true,
        active: true,
        startDate: d('2026-01-01'),
        endDate: null,
        unitHistory: null,
      })),
    });
    await seed(h, 'TNM001', D, { logworkStatus: 'Không' });
    await seed(h, 'TNM002', D, { logworkStatus: 'Có', clickUpTasks: 'cũ' });
    await seed(h, 'TNM003', D, { logworkStatus: 'Đã giải trình' });
    // TNM010 chưa có trạng thái.
    const line = { time: '17:40', category: 'Dev', content: 'Viết job', status: 'Done' } as const;
    for (const id of ['1', '2', '3', '4']) {
      h.logwork.setDaily(id, D, { status: 'Có', lines: [{ ...line, time: line.time as never }], error: null });
    }

    await refreshLogwork(ctxOf(h), D, vn(D, '18:00'));
    const status = async (p: string) => (await h.repos.attendance.get(recordIdOf(D, p)))?.logworkStatus;
    expect(await status('TNM001')).toBe('Có');
    expect(await status('TNM002')).toBe('Có');
    expect((await h.repos.attendance.get(recordIdOf(D, 'TNM002')))?.clickUpTasks).toBe('cũ');
    expect(await status('TNM003')).toBe('Đã giải trình');
    expect(await status('TNM010')).toBe('Có');
    expect((await h.repos.attendance.get(recordIdOf(D, 'TNM001')))?.clickUpTasks).toBe('[17:40] Dev — Viết job (Status: Done)');
    expect(h.logwork.calls.map((c) => c.args[0]).sort()).toEqual(['1', '4']);
  });

  test('ClickUp lỗi: Lỗi đọc, không ném; ngày không làm việc thì không đọc ClickUp', async () => {
    const h = createHarness({ now: vn(D, '18:00'), goLiveDate: D });
    h.logwork.getDailyLogwork = () => Promise.reject(new Error('ClickUp 500'));
    await refreshLogwork(ctxOf(h), D, vn(D, '18:00'));
    expect((await h.repos.attendance.get(recordIdOf(D, 'TNM001')))?.logworkStatus).toBe('Lỗi đọc');

    const sat = d('2026-12-12');
    await refreshLogwork(ctxOf(h), sat, vn(sat, '18:00'));
    expect(await h.repos.attendance.listInRange(sat, sat)).toEqual([]);
  });
});
