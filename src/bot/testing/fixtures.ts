// Chỉ test dùng.
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { FakeLogworkSource } from '../../shared/fakes/fake-logwork-source.js';
import { createInMemoryRepos } from '../../shared/fakes/in-memory-repos.js';
import { RecordingCardSender } from '../../shared/fakes/recording-card-sender.js';
import { RecordingMonthlyExporter } from '../../shared/fakes/recording-monthly-exporter.js';
import type { Card } from '../../cards/common.js';
import { recordIdOf, type AttendanceRecord } from '../../shared/model/attendance.js';
import type { Employee, Role } from '../../shared/model/employee.js';
import type { NewHrRequest } from '../../shared/model/request.js';
import type { ShiftConfig } from '../../shared/ports/attendance-rules.js';
import type { AttendanceRepo } from '../../shared/ports/repos.js';
import { instantAt, parseLocalDate, parseLocalTime, type LocalDate } from '../../shared/time.js';
import type { TeamsTransport } from '../card-sender.js';
import type { BotDeps, BotLogger, CardResult, Reply } from '../deps.js';
import { emptyRecord } from '../punches.js';
import { StubRules } from './stub-rules.js';

/** Thời điểm theo giờ VN: `vn('2026-12-07', '08:05')`. */
export function vn(date: string, time: string): Date {
  return instantAt(parseLocalDate(date), parseLocalTime(time));
}

/** Ngày test mặc định, Thứ 2. */
export const D = parseLocalDate('2026-12-07');

export const SHIFTS: ShiftConfig = {
  morning: { start: parseLocalTime('08:00'), end: parseLocalTime('12:00') },
  afternoon: { start: parseLocalTime('13:30'), end: parseLocalTime('17:30') },
  onTimeWindowMinutes: 15,
};

export const ADMIN_CONVERSATION = 'conv-admin-group';

function person(personnelId: string, fullName: string, role: Role, unit: string | null, patch: Partial<Employee> = {}) {
  return {
    personnelId,
    fullName,
    email: `${personnelId.toLowerCase()}@tenomad.test`,
    unit,
    role,
    clickUpUserId: null,
    attendanceRequired: true,
    logworkRequired: role === 'Member' || role === 'Head',
    active: true,
    startDate: parseLocalDate('2026-01-01'),
    endDate: null,
    unitHistory: null,
    ...patch,
  } satisfies Omit<Employee, 'id'>;
}

export const FIXTURE_EMPLOYEES: Omit<Employee, 'id'>[] = [
  person('TNM001', 'Nguyễn Văn A', 'Member', 'Ocean', { clickUpUserId: 'cu1' }),
  person('TNM002', 'Trần Thị B', 'Member', null),
  person('TNM003', 'Lê Văn C', 'Member', 'Pixel'),
  person('TNM010', 'Phạm Head Ocean', 'Head', 'Ocean'),
  person('TNM011', 'Võ Head Pixel 1', 'Head', 'Pixel'),
  person('TNM012', 'Đỗ Head Pixel 2', 'Head', 'Pixel'),
  person('TNM020', 'Hoàng Admin 1', 'Admin', null),
  person('TNM021', 'Bùi Admin 2', 'Admin', null),
  person('TNM030', 'Ngô CEO', 'CEO', null, { attendanceRequired: false }),
];

/** `FIXTURE_EMPLOYEES` kèm `id`, dùng cho hàm thuần không đi qua repo. */
export function fixtureEmployees(): Employee[] {
  return FIXTURE_EMPLOYEES.map((e, i) => ({ ...e, id: `EMP-${i + 1}` }));
}

/** `aadObjectId` giả của một người trong fixture; mọi người đều đã cài app. */
export const aadOf = (personnelId: string) => `aad-${personnelId}`;
export const conversationOf = (personnelId: string) => `conv-${personnelId}`;

export type TestLogger = BotLogger & { lines: string[] };

export function makeTestDeps(start: Date) {
  const clock = new FakeClock(start);
  const repos = createInMemoryRepos(clock);
  const people = repos.employees.seed(FIXTURE_EMPLOYEES);
  for (const e of people) {
    void repos.botState.upsertConversation({
      aadObjectId: aadOf(e.personnelId),
      upn: e.email,
      personnelId: e.personnelId,
      conversationId: conversationOf(e.personnelId),
      reference: { conversation: { id: conversationOf(e.personnelId) } },
    });
  }
  const rules = new StubRules();
  const logwork = new FakeLogworkSource();
  const cards = new RecordingCardSender(clock);
  const exporter = new RecordingMonthlyExporter();
  const lines: string[] = [];
  const logger: TestLogger = {
    lines,
    info: (msg, meta) => lines.push(`INFO ${msg} ${JSON.stringify(meta ?? {})}`),
    error: (msg, meta) => lines.push(`ERROR ${msg} ${JSON.stringify(meta ?? {})}`),
  };
  const rescans = { count: 0 };
  const deps: BotDeps = {
    clock,
    rules,
    logwork,
    cards,
    exporter,
    rescanLeaves: () => {
      rescans.count++;
      return Promise.resolve();
    },
    logger,
    ...repos,
    config: {
      shifts: SHIFTS,
      goLiveDate: parseLocalDate('2026-12-01'),
      reports: { adminConversationId: ADMIN_CONVERSATION, ceoConversationId: 'conv-ceo' },
    },
  };
  const employee = (personnelId: string): Employee => {
    const e = people.find((p) => p.personnelId === personnelId);
    if (!e) throw new Error(`Không có ${personnelId} trong fixture`);
    return e;
  };
  return { deps, repos, rules, logwork, cards, exporter, clock, logger, rescans, employee };
}

export type TestDeps = ReturnType<typeof makeTestDeps>;

/** Mọi bản ghi của ngày `date`. */
export const recordsOn = (t: TestDeps, date: LocalDate = D) => t.repos.attendance.listInRange(date, date);

export const recordOf = (t: TestDeps, personnelId: string, date: LocalDate = D) =>
  t.repos.attendance.get(recordIdOf(date, personnelId));

/** Đặt sẵn bản ghi (không qua `writeDay`, không log). */
export async function seedRecord(
  t: TestDeps,
  personnelId: string,
  patch: Partial<AttendanceRecord>,
  date: LocalDate = D,
): Promise<AttendanceRecord> {
  const base = emptyRecord(t.employee(personnelId), date);
  return t.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
}

export function newRequest(patch: Partial<NewHrRequest> & Pick<NewHrRequest, 'type' | 'personnelId'>): NewHrRequest {
  return {
    workDate: D,
    shift: null,
    reason: 'lý do',
    note: null,
    preNotified: false,
    status: 'Chờ duyệt',
    approver: null,
    decidedBy: null,
    decidedAt: null,
    submitDeadline: null,
    otStart: null,
    otEnd: null,
    ...patch,
  };
}

/** `TeamsTransport` giả: ghi lại lượt gửi và lượt update. */
export class FakeTransport implements TeamsTransport {
  readonly sent: { conversationId: string; card: Card }[] = [];
  readonly updated: { conversationId: string; activityId: string; card: Card }[] = [];
  failUpdate = false;

  send(conversationId: string, card: Card) {
    this.sent.push({ conversationId, card });
    return Promise.resolve({ id: `act-${this.sent.length}` });
  }

  update(conversationId: string, activityId: string, card: Card) {
    if (this.failUpdate) return Promise.reject(new Error('update 502'));
    this.updated.push({ conversationId, activityId, card });
    return Promise.resolve();
  }
}

/** `Reply` giả ghi lại mọi câu trả lời. */
export function recordReplies() {
  const replies: Parameters<Reply>[0][] = [];
  const reply: Reply = (c) => {
    replies.push(c);
    return Promise.resolve();
  };
  return { replies, reply };
}

/** Dòng thông báo trong `CardResult`; ném lỗi nếu kết quả là thẻ. */
export function messageOf(result: CardResult): string {
  if (result.kind !== 'message') throw new Error('Kết quả là thẻ, không phải message');
  return result.text;
}

/** Thẻ trong `CardResult`; ném lỗi nếu kết quả là message. */
export function cardOf(result: CardResult): Card {
  if (result.kind !== 'card') throw new Error(`Kết quả là message: ${result.text}`);
  return result.card;
}

/**
 * Giả lập repo thử lại: gọi `fn` một lần với bản sao cũ (không có `inMorning`) rồi bỏ kết quả,
 * sau đó mới gọi `fn` với `current` thật.
 */
export class RetryingAttendanceRepo implements AttendanceRepo {
  constructor(private readonly inner: AttendanceRepo) {}

  get(recordId: string) {
    return this.inner.get(recordId);
  }

  listInRange(from: LocalDate, to: LocalDate) {
    return this.inner.listInRange(from, to);
  }

  async mutate(recordId: string, fn: (current: AttendanceRecord | null) => AttendanceRecord) {
    const current = await this.inner.get(recordId);
    fn(current === null ? null : { ...current, inMorning: null });
    return this.inner.mutate(recordId, fn);
  }
}
