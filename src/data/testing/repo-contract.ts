// Bộ test hành vi dùng chung: chạy trên fake in-memory và trên repo thật qua FakeGraph.
// Chỉ dùng API của port, nên cùng một ca test chứng minh hai bản cài khớp nhau.
import { describe, expect, test } from 'vitest';
import type { FakeClock } from '../../shared/fakes/fake-clock.js';
import { recordIdOf, type AttendanceRecord } from '../../shared/model/attendance.js';
import type { CardLogEntry } from '../../shared/model/bot-state.js';
import type { Employee } from '../../shared/model/employee.js';
import type { Holiday, Leave } from '../../shared/model/leave.js';
import type { NewHrRequest } from '../../shared/model/request.js';
import { ExportNameConflictError, type ExportStore } from '../../shared/ports/export-store.js';
import type {
  AdjustmentLogRepo,
  AttendanceRepo,
  BotStateRepo,
  EmployeeRepo,
  HolidayRepo,
  LeaveRepo,
  NotificationRepo,
  RequestRepo,
} from '../../shared/ports/repos.js';
import { parseLocalDate, type LocalDate } from '../../shared/time.js';

const d = parseLocalDate;

export interface ContractHarness {
  clock: FakeClock;
  attendance: AttendanceRepo;
  logs: AdjustmentLogRepo;
  requests: RequestRepo;
  employees: EmployeeRepo;
  leaves: LeaveRepo;
  holidays: HolidayRepo;
  botState: BotStateRepo;
  notifications: NotificationRepo;
  exportStore: ExportStore;
  /** Nội dung file trong `HR_Exports`, đọc thẳng từ nơi lưu. */
  readExport(fileName: string): Uint8Array | undefined;
  /** Giả lập flow Power Automate ghi `Status = Đã gửi` cho thông báo `key`. */
  markNotificationSent(key: string): void;
  /** Giả lập HR nhập dữ liệu: phía fake gọi `seed`, phía thật gọi `FakeGraph.seedItems`. */
  seedEmployees(items: Omit<Employee, 'id'>[]): void;
  seedLeaves(items: Omit<Leave, 'id'>[]): void;
  seedHolidays(items: Omit<Holiday, 'id'>[]): void;
}

export const employee: Omit<Employee, 'id'> = {
  personnelId: 'TNM001',
  fullName: 'Nguyễn Văn A',
  email: 'a@tenomad.com',
  unit: 'Ocean',
  role: 'Member',
  clickUpUserId: '123',
  attendanceRequired: true,
  logworkRequired: true,
  active: true,
  startDate: d('2025-01-01'),
  endDate: null,
  unitHistory: null,
};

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
  describe(`${label}: employees, leaves, holidays`, () => {
    test('đọc lại đúng dữ liệu HR đã nhập, kể cả người không Active', async () => {
      const h = await make();
      const inactive = { ...employee, personnelId: 'TNM002', email: 'b@tenomad.com', active: false, endDate: d('2026-11-30') };
      const noUnit = { ...employee, personnelId: 'TNM003', email: 'c@tenomad.com', role: 'CEO' as const, unit: null };
      h.seedEmployees([employee, inactive, noUnit]);
      const got = await h.employees.list();
      expect(got).toEqual([employee, inactive, noUnit].map((e) => ({ ...e, id: expect.any(String) as string })));
    });

    test('listInRange của nghỉ phép và ngày lễ lấy cả hai đầu', async () => {
      const h = await make();
      h.seedLeaves(
        ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01'].map((date) => ({
          personnelId: 'TNM001',
          date: d(date),
          type: 'Ô' as const,
          half: 'Chiều' as const,
        })),
      );
      const leaves = await h.leaves.listInRange(d('2026-12-01'), d('2026-12-31'));
      expect(leaves.map((l) => l.date).sort()).toEqual(['2026-12-01', '2026-12-31']);
      expect(leaves[0]).toMatchObject({ personnelId: 'TNM001', type: 'Ô', half: 'Chiều' });

      h.seedHolidays([
        { date: d('2026-12-31'), name: 'Cuối năm' },
        { date: d('2027-01-01'), name: 'Tết Dương lịch' },
        { date: d('2027-01-02'), name: 'Nghỉ bù' },
      ]);
      const holidays = await h.holidays.listInRange(d('2027-01-01'), d('2027-01-01'));
      expect(holidays).toEqual([{ id: expect.any(String) as string, date: '2027-01-01', name: 'Tết Dương lịch' }]);
    });
  });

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

    test('lý do để trống đọc lại là chuỗi rỗng', async () => {
      const { requests } = await make();
      const created = await requests.create(request({ reason: '' }));
      expect(created.reason).toBe('');
      expect((await requests.get(created.requestId))!.reason).toBe('');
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

  describe(`${label}: bot state`, () => {
    const card: Omit<CardLogEntry, 'updatedAt'> = {
      key: 'CARD-2026-12-07-CHECK_IN-Sáng-TNM001',
      workDate: d('2026-12-07'),
      cardKind: 'CHECK_IN',
      status: 'Đang gửi',
      target: { kind: 'person', personnelId: 'TNM001' },
      intent: { kind: 'CHECK_IN', workDate: d('2026-12-07'), shift: 'Sáng' },
      conversationId: null,
      activityId: null,
      error: null,
    };
    const conv = {
      aadObjectId: 'aad-1',
      upn: 'a@tenomad.com',
      personnelId: 'TNM001',
      conversationId: 'a:1',
      reference: { serviceUrl: 'https://smba', conversation: { id: 'a:1' } },
    };

    test('putCard cùng key ghi đè, giữ trạng thái mới nhất', async () => {
      const { botState, clock } = await make();
      await botState.putCard(card);
      clock.advance(1_000);
      await botState.putCard({ ...card, status: 'Đã gửi', conversationId: 'a:1', activityId: 'act-1' });
      const cards = await botState.listCards(d('2026-12-07'));
      expect(cards).toHaveLength(1);
      expect(cards[0]).toEqual({
        ...card,
        status: 'Đã gửi',
        conversationId: 'a:1',
        activityId: 'act-1',
        updatedAt: new Date('2026-12-07T01:00:01.000Z'),
      });
      expect(await botState.getCard(card.key)).toEqual(cards[0]);
      expect(await botState.getCard('CARD-khong-co')).toBeNull();
    });

    test('listCards chỉ trả thẻ của đúng ngày đó', async () => {
      const { botState } = await make();
      for (const day of ['2026-12-06', '2026-12-07', '2026-12-08']) {
        await botState.putCard({
          ...card,
          key: `CARD-${day}-CHECK_IN-Sáng-TNM001`,
          workDate: d(day),
          intent: { kind: 'CHECK_IN', workDate: d(day), shift: 'Sáng' },
        });
      }
      const cards = await botState.listCards(d('2026-12-07'));
      expect(cards.map((c) => c.key)).toEqual(['CARD-2026-12-07-CHECK_IN-Sáng-TNM001']);
    });

    test('upsertConversation theo aadObjectId; getConversation trả entry hoặc null', async () => {
      const { botState } = await make();
      await botState.upsertConversation(conv);
      await botState.upsertConversation({ ...conv, conversationId: 'a:2', personnelId: null });
      await botState.putCard(card);
      const all = await botState.listConversations();
      expect(all).toHaveLength(1);
      expect(all[0]).toEqual({
        ...conv,
        conversationId: 'a:2',
        personnelId: null,
        updatedAt: new Date('2026-12-07T01:00:00Z'),
      });
      expect(await botState.getConversation('aad-1')).toEqual(all[0]);
      expect(await botState.getConversation('aad-x')).toBeNull();
    });
  });

  describe(`${label}: notifications`, () => {
    const card = { type: 'AdaptiveCard', version: '1.5', body: [{ type: 'TextBlock', text: 'Chấm công ca sáng' }] };
    const notification = (day: string) => ({
      key: `CARD-${day}-CHECK_IN-Sáng-TNM001`,
      recipient: 'a@tenomad.com',
      kind: 'CHECK_IN' as const,
      workDate: d(day),
      card,
    });

    test('enqueue tạo item Chờ gửi, giữ nguyên card', async () => {
      const { notifications } = await make();
      await notifications.enqueue(notification('2026-12-07'));
      const got = await notifications.listInRange(d('2026-12-07'), d('2026-12-07'));
      expect(got).toEqual([
        {
          ...notification('2026-12-07'),
          status: 'Chờ gửi',
          error: null,
          createdAt: new Date('2026-12-07T01:00:00Z'),
          updatedAt: new Date('2026-12-07T01:00:00Z'),
        },
      ]);
    });

    test('enqueue lại cùng key không ghi gì, kể cả card khác và sau khi flow đã gửi', async () => {
      const h = await make();
      const first = notification('2026-12-07');
      const otherCard = { ...card, body: [] };
      await h.notifications.enqueue(first);
      await h.notifications.enqueue({ ...first, card: otherCard });
      h.markNotificationSent(first.key);
      h.clock.advance(60_000);
      await h.notifications.enqueue({ ...first, card: otherCard });
      const got = await h.notifications.listInRange(d('2026-12-07'), d('2026-12-07'));
      expect(got).toHaveLength(1);
      expect(got[0]).toMatchObject({ card, status: 'Đã gửi', updatedAt: new Date('2026-12-07T01:00:00Z') });
    });

    test('listInRange lấy cả hai đầu', async () => {
      const { notifications } = await make();
      for (const day of ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']) {
        await notifications.enqueue(notification(day));
      }
      const got = await notifications.listInRange(d('2026-12-07'), d('2026-12-08'));
      expect(got.map((n) => n.workDate).sort()).toEqual(['2026-12-07', '2026-12-08']);
    });
  });

  describe(`${label}: export store`, () => {
    const name = 'BangCong_2026-12_20261201-103000.xlsx';

    test('save trả url và lưu đúng nội dung', async () => {
      const h = await make();
      const content = new Uint8Array([1, 2, 3]);
      const { url } = await h.exportStore.save(name, content);
      content[0] = 9;
      expect(url).toContain(name);
      expect([...h.readExport(name)!]).toEqual([1, 2, 3]);
    });

    test('save trùng tên thì reject ExportNameConflictError và giữ file cũ', async () => {
      const h = await make();
      await h.exportStore.save(name, new Uint8Array([1]));
      const err = await h.exportStore.save(name, new Uint8Array([2])).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ExportNameConflictError);
      expect((err as ExportNameConflictError).fileName).toBe(name);
      expect([...h.readExport(name)!]).toEqual([1]);
    });
  });
}
