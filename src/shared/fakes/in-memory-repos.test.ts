import { beforeEach, describe, expect, test } from 'vitest';
import { recordIdOf, type AttendanceRecord } from '../model/attendance.js';
import type { CardLogEntry } from '../model/bot-state.js';
import type { Employee } from '../model/employee.js';
import type { NewHrRequest } from '../model/request.js';
import { parseLocalDate, type LocalDate } from '../time.js';
import { FakeClock } from './fake-clock.js';
import { createInMemoryRepos, type InMemoryRepos } from './in-memory-repos.js';

const d = parseLocalDate;

function record(date: LocalDate, personnelId: string, patch: Partial<AttendanceRecord> = {}): AttendanceRecord {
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

function request(patch: Partial<NewHrRequest> = {}): NewHrRequest {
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

const employee: Omit<Employee, 'id'> = {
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

let clock: FakeClock;
let repos: InMemoryRepos;

beforeEach(() => {
  clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  repos = createInMemoryRepos(clock);
});

describe('employees, leaves, holidays', () => {
  test('seed rồi đọc lại đúng dữ liệu; update và remove có tác dụng', async () => {
    const [created] = repos.employees.seed([employee]);
    expect(await repos.employees.list()).toEqual([{ ...employee, id: created!.id }]);

    repos.employees.update(created!.id, { unit: 'Pixel' });
    expect((await repos.employees.list())[0]!.unit).toBe('Pixel');

    repos.employees.remove(created!.id);
    expect(await repos.employees.list()).toEqual([]);
  });

  test('listInRange lấy cả hai đầu', async () => {
    repos.leaves.seed(
      ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01'].map((date) => ({
        personnelId: 'TNM001',
        date: d(date),
        type: 'P' as const,
        half: 'Cả ngày' as const,
      })),
    );
    const dates = (await repos.leaves.listInRange(d('2026-12-01'), d('2026-12-31'))).map((l) => l.date);
    expect(dates.sort()).toEqual(['2026-12-01', '2026-12-31']);

    repos.holidays.seed([{ date: d('2027-01-01'), name: 'Tết Dương lịch' }]);
    expect(await repos.holidays.listInRange(d('2027-01-01'), d('2027-01-01'))).toHaveLength(1);
  });

  test('sửa object vừa đọc hoặc đã seed không đổi dữ liệu lưu', async () => {
    const input = { ...employee };
    repos.employees.seed([input]);
    input.fullName = 'Đã sửa';
    const [read] = await repos.employees.list();
    read!.fullName = 'Đã sửa';
    expect((await repos.employees.list())[0]!.fullName).toBe('Nguyễn Văn A');
  });
});

describe('attendance', () => {
  const date = d('2026-12-07');
  const id = recordIdOf(date, 'TNM001');

  test('ghi rồi đọc lại đúng, kể cả Date và mảng', async () => {
    const r = record(date, 'TNM001', {
      inMorning: new Date('2026-12-07T01:03:00Z'),
      sourceAudit: ['Tự bấm Teams'],
    });
    await repos.attendance.mutate(id, () => r);
    expect(await repos.attendance.get(id)).toEqual(r);
  });

  test('25 lượt song song cùng bản ghi không mất lượt nào', async () => {
    await Promise.all(
      Array.from({ length: 25 }, () =>
        repos.attendance.mutate(id, (cur) => {
          const base = cur ?? record(date, 'TNM001');
          return { ...base, lateMinutes: base.lateMinutes + 1 };
        }),
      ),
    );
    expect((await repos.attendance.get(id))!.lateMinutes).toBe(25);
  });

  test('25 lượt song song vào 25 bản ghi tạo đủ 25 bản ghi', async () => {
    await Promise.all(
      Array.from({ length: 25 }, (_, i) => {
        const pid = `TNM${String(i).padStart(3, '0')}`;
        return repos.attendance.mutate(recordIdOf(date, pid), () => record(date, pid));
      }),
    );
    expect(await repos.attendance.listInRange(date, date)).toHaveLength(25);
  });

  test('fn ném lỗi thì bản ghi giữ nguyên và lượt sau vẫn chạy', async () => {
    await repos.attendance.mutate(id, () => record(date, 'TNM001', { lateMinutes: 5 }));
    await expect(
      repos.attendance.mutate(id, () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect((await repos.attendance.get(id))!.lateMinutes).toBe(5);
    const next = await repos.attendance.mutate(id, (cur) => ({ ...cur!, lateMinutes: 6 }));
    expect(next.lateMinutes).toBe(6);
  });

  test('fn sửa thẳng current không làm đổi dữ liệu lưu', async () => {
    await repos.attendance.mutate(id, () => record(date, 'TNM001'));
    await expect(
      repos.attendance.mutate(id, (cur) => {
        cur!.lateMinutes = 99;
        throw new Error('bỏ ngang');
      }),
    ).rejects.toThrow();
    expect((await repos.attendance.get(id))!.lateMinutes).toBe(0);
  });

  test('fn trả về RecordID khác thì bị từ chối', async () => {
    await expect(
      repos.attendance.mutate(id, () => record(date, 'TNM002')),
    ).rejects.toThrow();
  });
});

describe('requests', () => {
  test('create trùng mã đơn trả đúng đơn đã có', async () => {
    const first = await repos.requests.create(request({ type: 'NO_LOGWORK' }));
    clock.advance(60_000);
    const second = await repos.requests.create(request({ type: 'NO_LOGWORK', reason: 'khác' }));
    expect(second).toEqual(first);
    expect(await repos.requests.listInRange(d('2026-12-07'), d('2026-12-07'))).toHaveLength(1);
  });

  test('đơn OT bị từ chối được mở lại với dữ liệu mới', async () => {
    const created = await repos.requests.create(request());
    await repos.requests.mutate(created.requestId, (r) => ({
      ...r,
      status: 'Từ chối',
      decidedBy: 'TNM010',
      decidedAt: clock.now(),
    }));
    const newEnd = new Date('2026-12-07T14:00:00Z');
    const reopened = await repos.requests.create(request({ otEnd: newEnd }));
    expect(reopened.status).toBe('Chờ duyệt');
    expect(reopened.otEnd).toEqual(newEnd);
    expect(reopened.decidedBy).toBeNull();
    expect(reopened.decidedAt).toBeNull();
  });

  test('đơn NO_LOGWORK bị từ chối thì create lại vẫn trả đơn cũ', async () => {
    const created = await repos.requests.create(request({ type: 'NO_LOGWORK' }));
    await repos.requests.mutate(created.requestId, (r) => ({ ...r, status: 'Từ chối' }));
    const again = await repos.requests.create(request({ type: 'NO_LOGWORK' }));
    expect(again.status).toBe('Từ chối');
  });

  test('mutate đơn không tồn tại thì reject', async () => {
    await expect(repos.requests.mutate('REQ-x', (r) => r)).rejects.toThrow();
  });
});

describe('adjustment logs', () => {
  test('lọc theo ngày giờ VN của thời điểm ghi', async () => {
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
    await repos.logs.append([
      { ...base, at: new Date('2026-12-07T16:59:00Z') },
      { ...base, at: new Date('2026-12-07T17:00:00Z') },
    ]);
    const logs = await repos.logs.listInRange(d('2026-12-07'), d('2026-12-07'));
    expect(logs.map((l) => l.at.toISOString())).toEqual(['2026-12-07T16:59:00.000Z']);
  });
});

describe('bot state', () => {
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

  test('putCard cùng key ghi đè, giữ trạng thái mới nhất', async () => {
    await repos.botState.putCard(card);
    clock.advance(1_000);
    await repos.botState.putCard({ ...card, status: 'Đã gửi', activityId: 'act-1' });
    const cards = await repos.botState.listCards(d('2026-12-07'));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ status: 'Đã gửi', activityId: 'act-1' });
    expect(cards[0]!.updatedAt.toISOString()).toBe('2026-12-07T01:00:01.000Z');
    expect(await repos.botState.getCard(card.key)).toEqual(cards[0]);
  });

  test('upsertConversation theo aadObjectId', async () => {
    const conv = {
      aadObjectId: 'aad-1',
      upn: 'a@tenomad.com',
      personnelId: 'TNM001',
      conversationId: 'a:1',
      reference: { serviceUrl: 'https://smba' },
    };
    await repos.botState.upsertConversation(conv);
    await repos.botState.upsertConversation({ ...conv, conversationId: 'a:2' });
    const all = await repos.botState.listConversations();
    expect(all).toHaveLength(1);
    expect(all[0]!.conversationId).toBe('a:2');
    expect((await repos.botState.getConversation('aad-1'))?.conversationId).toBe('a:2');
    expect(await repos.botState.getConversation('aad-x')).toBeNull();
  });
});
