// Bộ test hành vi dùng chung: chạy trên fake in-memory và trên repo thật qua FakeGraph.
// Chỉ dùng API của port, nên cùng một ca test chứng minh hai bản cài khớp nhau.
import { describe, expect, test } from 'vitest';
import type { FakeClock } from '../../shared/fakes/fake-clock.js';
import { recordIdOf, type AttendanceRecord } from '../../shared/model/attendance.js';
import type { NewHrRequest } from '../../shared/model/request.js';
import type { AdjustmentLogRepo, AttendanceRepo, RequestRepo } from '../../shared/ports/repos.js';
import { parseLocalDate, type LocalDate } from '../../shared/time.js';

const d = parseLocalDate;

export interface ContractHarness {
  clock: FakeClock;
  attendance: AttendanceRepo;
  logs: AdjustmentLogRepo;
  requests: RequestRepo;
}

export function request(patch: Partial<NewHrRequest> = {}): NewHrRequest {
  return {
    type: 'OT',
    personnelId: 'TNM001',
    workDate: d('2026-12-07'),
    shift: null,
    reason: 'Release',
    note: null,
    preNotified: false,
    status: 'Chờ duyệt',
    approver: 'TNM010',
    decidedBy: null,
    decidedAt: null,
    submitDeadline: null,
    otStart: new Date('2026-12-07T11:00:00Z'),
    otEnd: new Date('2026-12-07T13:00:00Z'),
    ...patch,
  };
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

  describe(`${label}: requests`, () => {
    test('create trùng mã đơn trả đúng đơn đã có', async () => {
      const { requests, clock } = await make();
      const first = await requests.create(request({ type: 'NO_LOGWORK', otStart: null, otEnd: null }));
      clock.advance(60_000);
      const second = await requests.create(request({ type: 'NO_LOGWORK', reason: 'khác', otStart: null, otEnd: null }));
      expect(second).toEqual(first);
      expect(first.createdAt).toEqual(new Date('2026-12-07T01:00:00Z'));
      expect(await requests.get(first.requestId)).toEqual(first);
      expect(await requests.listInRange(d('2026-12-07'), d('2026-12-07'))).toHaveLength(1);
    });

    test('đơn OT bị từ chối được mở lại với dữ liệu mới', async () => {
      const { requests, clock } = await make();
      const created = await requests.create(request());
      await requests.mutate(created.requestId, (r) => ({
        ...r,
        status: 'Từ chối',
        decidedBy: 'TNM010',
        decidedAt: clock.now(),
      }));
      clock.advance(60_000);
      const newEnd = new Date('2026-12-07T14:00:00Z');
      const reopened = await requests.create(request({ otEnd: newEnd }));
      expect(reopened.status).toBe('Chờ duyệt');
      expect(reopened.otEnd).toEqual(newEnd);
      expect(reopened.decidedBy).toBeNull();
      expect(reopened.decidedAt).toBeNull();
      expect(reopened.createdAt).toEqual(created.createdAt);
    });

    test('đơn NO_LOGWORK bị từ chối thì create lại vẫn trả đơn cũ', async () => {
      const { requests } = await make();
      const created = await requests.create(request({ type: 'NO_LOGWORK' }));
      await requests.mutate(created.requestId, (r) => ({ ...r, status: 'Từ chối' }));
      const again = await requests.create(request({ type: 'NO_LOGWORK' }));
      expect(again.status).toBe('Từ chối');
    });

    test('mutate đơn không tồn tại thì reject', async () => {
      const { requests } = await make();
      await expect(requests.mutate('REQ-x', (r) => r)).rejects.toThrow();
    });

    test('listInRange lấy cả hai đầu', async () => {
      const { requests } = await make();
      for (const day of ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01']) {
        await requests.create(request({ workDate: d(day) }));
      }
      const got = await requests.listInRange(d('2026-12-01'), d('2026-12-31'));
      expect(got.map((r) => r.workDate).sort()).toEqual(['2026-12-01', '2026-12-31']);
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
