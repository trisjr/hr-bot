// Bộ test hành vi dùng chung: chạy trên fake in-memory và trên repo thật qua FakeGraph.
// Chỉ dùng API của port, nên cùng một ca test chứng minh hai bản cài khớp nhau.
import { describe, expect, test } from 'vitest';
import type { FakeClock } from '../../shared/fakes/fake-clock.js';
import { recordIdOf, type AttendanceRecord } from '../../shared/model/attendance.js';
import type { AdjustmentLogRepo, AttendanceRepo } from '../../shared/ports/repos.js';
import { parseLocalDate, type LocalDate } from '../../shared/time.js';

const d = parseLocalDate;

export interface ContractHarness {
  clock: FakeClock;
  attendance: AttendanceRepo;
  logs: AdjustmentLogRepo;
}

export function record(date: LocalDate, personnelId: string, patch: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    recordId: recordIdOf(date, personnelId),
    workDate: date,
    personnelId,
    fullName: 'Nguyễn Văn A',
    unit: 'Ocean',
    inMorning: null,
    outMorning: null,
    inAfternoon: null,
    outAfternoon: null,
    shift1Status: null,
    shift2Status: null,
    dailyCode: null,
    lateMinutes: 0,
    earlyMinutes: 0,
    shortfallMinutes: 0,
    otMinutes: 0,
    isCompensated: false,
    logworkStatus: null,
    clickUpTasks: null,
    sourceAudit: [],
    flags: [],
    ...patch,
  };
}

export function describeRepoContract(label: string, make: () => Promise<ContractHarness>): void {
  describe(`${label}: attendance`, () => {
    const date = d('2026-12-07');
    const id = recordIdOf(date, 'TNM001');

    test('ghi rồi đọc lại đúng, kể cả Date và mảng', async () => {
      const { attendance } = await make();
      const r = record(date, 'TNM001', {
        inMorning: new Date('2026-12-07T01:03:00Z'),
        shift1Status: 'Muộn',
        dailyCode: '0.5X',
        lateMinutes: 3,
        isCompensated: true,
        logworkStatus: 'Có',
        clickUpTasks: '09:00 Dev\n10:00 Test',
        sourceAudit: ['Tự bấm Teams', 'ADMIN_PROXY'],
        flags: ['AUTO_OUT_MORNING'],
      });
      expect(await attendance.mutate(id, () => r)).toEqual(r);
      expect(await attendance.get(id)).toEqual(r);
      expect(await attendance.get('ATT-khong-co')).toBeNull();
    });

    test('listInRange lấy cả hai đầu', async () => {
      const { attendance } = await make();
      for (const day of ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01']) {
        await attendance.mutate(recordIdOf(d(day), 'TNM001'), () => record(d(day), 'TNM001'));
      }
      const got = await attendance.listInRange(d('2026-12-01'), d('2026-12-31'));
      expect(got.map((r) => r.workDate).sort()).toEqual(['2026-12-01', '2026-12-31']);
    });

    test('25 lượt song song cùng bản ghi trong một instance không mất lượt nào', async () => {
      const { attendance } = await make();
      await Promise.all(
        Array.from({ length: 25 }, () =>
          attendance.mutate(id, (cur) => {
            const base = cur ?? record(date, 'TNM001');
            return { ...base, lateMinutes: base.lateMinutes + 1 };
          }),
        ),
      );
      expect((await attendance.get(id))!.lateMinutes).toBe(25);
    });

    test('fn ném lỗi thì bản ghi giữ nguyên và lượt sau vẫn chạy', async () => {
      const { attendance } = await make();
      await attendance.mutate(id, () => record(date, 'TNM001', { lateMinutes: 5 }));
      await expect(
        attendance.mutate(id, () => {
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      expect((await attendance.get(id))!.lateMinutes).toBe(5);
      const next = await attendance.mutate(id, (cur) => ({ ...cur!, lateMinutes: 6 }));
      expect(next.lateMinutes).toBe(6);
    });

    test('fn sửa thẳng current không làm đổi dữ liệu lưu', async () => {
      const { attendance } = await make();
      await attendance.mutate(id, () => record(date, 'TNM001'));
      await expect(
        attendance.mutate(id, (cur) => {
          cur!.lateMinutes = 99;
          throw new Error('bỏ ngang');
        }),
      ).rejects.toThrow();
      expect((await attendance.get(id))!.lateMinutes).toBe(0);
    });

    test('fn trả về RecordID khác thì bị từ chối', async () => {
      const { attendance } = await make();
      await expect(attendance.mutate(id, () => record(date, 'TNM002'))).rejects.toThrow();
      expect(await attendance.get(id)).toBeNull();
    });
  });

  describe(`${label}: adjustment logs`, () => {
    test('lọc theo ngày giờ VN của thời điểm ghi', async () => {
      const { logs } = await make();
      const base = {
        actor: 'BOT',
        subject: 'TNM001',
        source: 'Tự điền' as const,
        recordId: 'ATT-20261207-TNM001',
        field: 'OutMorning',
        oldValue: null,
        newValue: '2026-12-07T05:00:00.000Z',
        reason: null,
      };
      await logs.append([
        { ...base, at: new Date('2026-12-06T16:59:00Z') },
        { ...base, at: new Date('2026-12-06T17:00:00Z') },
        { ...base, at: new Date('2026-12-07T16:59:00Z') },
        { ...base, at: new Date('2026-12-07T17:00:00Z') },
      ]);
      const got = await logs.listInRange(d('2026-12-07'), d('2026-12-07'));
      expect(got.map((l) => l.at.toISOString()).sort()).toEqual([
        '2026-12-06T17:00:00.000Z',
        '2026-12-07T16:59:00.000Z',
      ]);
      expect(new Set(got.map((l) => l.id)).size).toBe(2);
    });
  });
}
