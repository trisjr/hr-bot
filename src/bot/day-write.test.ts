import { describe, expect, test } from 'vitest';
import { recordIdOf, type AttendanceRecord } from '../shared/model/attendance.js';
import type { DayInput } from '../shared/ports/attendance-rules.js';
import type { AdjustmentLogRepo } from '../shared/ports/repos.js';
import { parseLocalDate } from '../shared/time.js';
import { toLogEntries, writeDay, type DayWrite } from './day-write.js';
import { applyPunch, emptyRecord } from './punches.js';
import { ADMIN_CONVERSATION, D, makeTestDeps, RetryingAttendanceRepo, SHIFTS, vn, type TestDeps } from './testing/fixtures.js';

const at = (t: string) => vn('2026-12-07', t);

function proxyWrite(t: TestDeps, time: string, patch: Partial<DayWrite> = {}): DayWrite {
  const employee = t.employee('TNM001');
  return {
    employee,
    workDate: D,
    now: at('15:00'),
    actor: 'TNM020',
    reason: 'lỗi mạng',
    apply: (current) =>
      applyPunch({
        current,
        employee,
        workDate: D,
        slot: 'inMorning',
        at: at(time),
        trigger: 'proxy',
        overwrite: true,
        shifts: SHIFTS,
      }),
    ...patch,
  };
}

async function seedRecord(t: TestDeps, patch: Partial<AttendanceRecord>) {
  const base = emptyRecord(t.employee('TNM001'), D);
  await t.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
}

const failingLogs = (): AdjustmentLogRepo => ({
  append: () => Promise.reject(new Error('503')),
  listInRange: () => Promise.resolve([]),
});

describe('writeDay', () => {
  test('writeDay ghép DayResult vào bản ghi', async () => {
    const t = makeTestDeps(at('15:00'));
    t.rules.dayResult = { ...t.rules.dayResult, dailyCode: 'X', lateMinutes: 5 };
    const { record } = await writeDay(t.deps, proxyWrite(t, '08:00'));
    const stored = await t.repos.attendance.get(recordIdOf(D, 'TNM001'));
    expect(record.dailyCode).toBe('X');
    expect(stored).toMatchObject({ dailyCode: 'X', lateMinutes: 5, inMorning: at('08:00') });
  });

  test('computeDay nhận nghỉ phép và đơn của đúng người, đúng ngày, holidays tới workDate + 31', async () => {
    const t = makeTestDeps(at('15:00'));
    t.repos.leaves.seed([
      { personnelId: 'TNM001', date: D, type: 'P', half: 'Chiều' },
      { personnelId: 'TNM002', date: D, type: 'P', half: 'Cả ngày' },
      { personnelId: 'TNM001', date: parseLocalDate('2026-12-08'), type: 'P', half: 'Cả ngày' },
    ]);
    t.repos.holidays.seed([
      { date: parseLocalDate('2026-12-31'), name: 'trong cửa sổ' },
      { date: parseLocalDate('2027-01-07'), name: 'D + 31' },
      { date: parseLocalDate('2027-01-08'), name: 'ngoài cửa sổ' },
      { date: parseLocalDate('2026-12-06'), name: 'trước ngày' },
    ]);
    const base = {
      reason: 'x',
      note: null,
      preNotified: false,
      status: 'Chờ duyệt' as const,
      approver: 'TNM010',
      decidedBy: null,
      decidedAt: null,
      submitDeadline: null,
      otStart: null,
      otEnd: null,
      shift: 'Chiều' as const,
      type: 'MISSING_PUNCH' as const,
    };
    await t.repos.requests.create({ ...base, personnelId: 'TNM001', workDate: D });
    await t.repos.requests.create({ ...base, personnelId: 'TNM002', workDate: D });
    await t.repos.requests.create({ ...base, personnelId: 'TNM001', workDate: parseLocalDate('2026-12-08') });

    await writeDay(t.deps, proxyWrite(t, '08:00'));

    const input = t.rules.callsOf('computeDay')[0] as DayInput;
    expect(input.leaves.map((l) => [l.personnelId, l.date])).toEqual([['TNM001', D]]);
    expect(input.requests.map((r) => [r.personnelId, r.workDate])).toEqual([['TNM001', D]]);
    expect([...input.holidays].sort()).toEqual(['2026-12-31', '2027-01-07']);
    expect(input).toMatchObject({ workDate: D, goLiveDate: '2026-12-01', now: at('15:00'), shifts: SHIFTS });
    expect(input.employee.personnelId).toBe('TNM001');
    expect(input.record?.inMorning).toEqual(at('08:00'));
  });

  test('log có OldValue và NewValue dạng ISO', async () => {
    const t = makeTestDeps(at('15:00'));
    await seedRecord(t, { inMorning: at('08:40') });
    await writeDay(t.deps, proxyWrite(t, '08:00'));
    const logs = await t.repos.logs.listInRange(D, D);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      at: at('15:00'),
      actor: 'TNM020',
      subject: 'TNM001',
      source: 'ADMIN_PROXY',
      recordId: 'ATT-20261207-TNM001',
      field: 'InMorning',
      oldValue: at('08:40').toISOString(),
      newValue: at('08:00').toISOString(),
      reason: 'lỗi mạng',
    });
  });

  test('writeDay: fn bị gọi 2 lần thì log lấy theo lần cuối', async () => {
    const t = makeTestDeps(at('15:00'));
    await seedRecord(t, { inMorning: at('08:40') });
    t.deps.attendance = new RetryingAttendanceRepo(t.repos.attendance);
    await writeDay(t.deps, proxyWrite(t, '08:00'));
    const logs = await t.repos.logs.listInRange(D, D);
    expect(logs).toHaveLength(1);
    expect(logs[0]!.oldValue).toBe(at('08:40').toISOString());
  });

  test('append lỗi: writeDay vẫn resolve và gửi ADMIN_ALERT tới hội thoại Admin', async () => {
    const t = makeTestDeps(at('15:00'));
    t.deps.logs = failingLogs();
    const { record } = await writeDay(t.deps, proxyWrite(t, '08:00'));
    expect(record.inMorning).toEqual(at('08:00'));
    expect(t.cards.sent).toHaveLength(1);
    expect(t.cards.sent[0]!.target).toEqual({ kind: 'conversation', conversationId: ADMIN_CONVERSATION });
    expect(t.cards.sent[0]!.intent.kind).toBe('ADMIN_ALERT');
    expect(t.logger.lines.filter((l) => l.startsWith('ERROR'))).toHaveLength(1);
  });

  test('append lỗi và gửi cảnh báo cũng lỗi: writeDay vẫn resolve, logger có 2 dòng lỗi', async () => {
    const t = makeTestDeps(at('15:00'));
    t.deps.logs = failingLogs();
    t.cards.failFor({ kind: 'conversation', conversationId: ADMIN_CONVERSATION });
    await expect(writeDay(t.deps, proxyWrite(t, '08:00'))).resolves.toBeDefined();
    expect(t.logger.lines.filter((l) => l.startsWith('ERROR'))).toHaveLength(2);
  });

  test('fn ném lỗi thì writeDay reject và không ghi log', async () => {
    const t = makeTestDeps(at('15:00'));
    const w = proxyWrite(t, '08:00', {
      apply: () => {
        throw new Error('hỏng');
      },
    });
    await expect(writeDay(t.deps, w)).rejects.toThrow('hỏng');
    expect(await t.repos.logs.listInRange(D, D)).toEqual([]);
    expect(await t.repos.attendance.get(recordIdOf(D, 'TNM001'))).toBeNull();
  });
});

describe('toLogEntries', () => {
  test('Tự điền ghi actor BOT; proxy ghi actor là Admin; self không ra dòng', () => {
    const entries = toLogEntries(
      [
        { slot: 'inAfternoon', oldValue: null, newValue: at('13:35'), source: null },
        { slot: 'outMorning', oldValue: null, newValue: at('12:00'), source: 'Tự điền' },
        { slot: 'inMorning', oldValue: at('08:40'), newValue: at('08:00'), source: 'ADMIN_PROXY' },
      ],
      { at: at('15:00'), actor: 'TNM020', subject: 'TNM001', recordId: 'R', reason: 'lý do' },
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ actor: 'BOT', source: 'Tự điền', field: 'OutMorning', reason: null, oldValue: null });
    expect(entries[1]).toMatchObject({ actor: 'TNM020', source: 'ADMIN_PROXY', field: 'InMorning', reason: 'lý do' });
  });
});
