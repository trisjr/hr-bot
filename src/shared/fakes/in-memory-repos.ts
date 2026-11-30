import { KeyedQueue } from '../keyed-queue.js';
import type { AdjustmentLog } from '../model/adjustment-log.js';
import type { AttendanceRecord } from '../model/attendance.js';
import type { CardLogEntry, ConversationEntry } from '../model/bot-state.js';
import type { Employee } from '../model/employee.js';
import type { Holiday, Leave } from '../model/leave.js';
import type { NewNotification, NotificationEntry } from '../model/notification.js';
import { requestIdOf, type HrRequest, type NewHrRequest } from '../model/request.js';
import type { Clock } from '../ports/clock.js';
import type {
  AdjustmentLogRepo,
  AttendanceRepo,
  BotStateRepo,
  EmployeeRepo,
  HolidayRepo,
  LeaveRepo,
  NotificationRepo,
  RequestRepo,
} from '../ports/repos.js';
import { localDateOf, type LocalDate } from '../time.js';

// Mọi lần đọc và ghi đều sao chép, để test không xanh nhờ dùng chung object.
const copy = <T>(value: T): T => structuredClone(value);
const inRange = (date: LocalDate, from: LocalDate, to: LocalDate) => date >= from && date <= to;

/** List do HR nhập: test gọi `seed`, `update`, `remove` để giả lập HR sửa SharePoint. */
class HrEditableList<T extends { id: string }> {
  protected readonly items = new Map<string, T>();
  private seq = 0;

  constructor(private readonly prefix: string) {}

  seed(items: Omit<T, 'id'>[]): T[] {
    return items.map((item) => {
      const created = { ...copy(item), id: `${this.prefix}-${++this.seq}` } as T;
      this.items.set(created.id, created);
      return copy(created);
    });
  }

  update(id: string, patch: Partial<Omit<T, 'id'>>): void {
    const current = this.items.get(id);
    if (!current) throw new Error(`Không có item ${id}`);
    this.items.set(id, { ...current, ...copy(patch) });
  }

  remove(id: string): void {
    this.items.delete(id);
  }

  protected all(): T[] {
    return [...this.items.values()].map(copy);
  }
}

export class InMemoryEmployeeRepo extends HrEditableList<Employee> implements EmployeeRepo {
  constructor() {
    super('EMP');
  }

  list(): Promise<Employee[]> {
    return Promise.resolve(this.all());
  }
}

export class InMemoryLeaveRepo extends HrEditableList<Leave> implements LeaveRepo {
  constructor() {
    super('LEAVE');
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<Leave[]> {
    return Promise.resolve(this.all().filter((l) => inRange(l.date, from, to)));
  }
}

export class InMemoryHolidayRepo extends HrEditableList<Holiday> implements HolidayRepo {
  constructor() {
    super('HOLIDAY');
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<Holiday[]> {
    return Promise.resolve(this.all().filter((h) => inRange(h.date, from, to)));
  }
}

export class InMemoryAttendanceRepo implements AttendanceRepo {
  private readonly records = new Map<string, AttendanceRecord>();
  private readonly queue = new KeyedQueue();

  get(recordId: string): Promise<AttendanceRecord | null> {
    const r = this.records.get(recordId);
    return Promise.resolve(r ? copy(r) : null);
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<AttendanceRecord[]> {
    return Promise.resolve(
      [...this.records.values()].filter((r) => inRange(r.workDate, from, to)).map(copy),
    );
  }

  mutate(
    recordId: string,
    fn: (current: AttendanceRecord | null) => AttendanceRecord,
  ): Promise<AttendanceRecord> {
    return this.queue.run(recordId, () => {
      const current = this.records.get(recordId);
      const next = fn(current ? copy(current) : null);
      if (next.recordId !== recordId) {
        throw new Error(`mutate(${recordId}) trả về bản ghi ${next.recordId}`);
      }
      this.records.set(recordId, copy(next));
      return Promise.resolve(copy(next));
    });
  }
}

export class InMemoryRequestRepo implements RequestRepo {
  private readonly requests = new Map<string, HrRequest>();
  private readonly queue = new KeyedQueue();

  constructor(private readonly clock: Clock) {}

  create(req: NewHrRequest): Promise<HrRequest> {
    const requestId = requestIdOf(req.type, req.workDate, req.personnelId, req.shift);
    return this.queue.run(requestId, () => {
      const existing = this.requests.get(requestId);
      let stored: HrRequest;
      if (!existing) {
        stored = { ...copy(req), requestId, createdAt: this.clock.now() };
      } else if (existing.type === 'OT' && existing.status === 'Từ chối') {
        stored = {
          ...copy(req),
          requestId,
          createdAt: existing.createdAt,
          status: 'Chờ duyệt',
          decidedBy: null,
          decidedAt: null,
        };
      } else {
        return Promise.resolve(copy(existing));
      }
      this.requests.set(requestId, stored);
      return Promise.resolve(copy(stored));
    });
  }

  get(requestId: string): Promise<HrRequest | null> {
    const r = this.requests.get(requestId);
    return Promise.resolve(r ? copy(r) : null);
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<HrRequest[]> {
    return Promise.resolve(
      [...this.requests.values()].filter((r) => inRange(r.workDate, from, to)).map(copy),
    );
  }

  mutate(requestId: string, fn: (current: HrRequest) => HrRequest): Promise<HrRequest> {
    return this.queue.run(requestId, () => {
      const current = this.requests.get(requestId);
      if (!current) throw new Error(`Không có đơn ${requestId}`);
      const next = fn(copy(current));
      if (next.requestId !== requestId) {
        throw new Error(`mutate(${requestId}) trả về đơn ${next.requestId}`);
      }
      this.requests.set(requestId, copy(next));
      return Promise.resolve(copy(next));
    });
  }
}

export class InMemoryAdjustmentLogRepo implements AdjustmentLogRepo {
  private readonly logs: AdjustmentLog[] = [];

  append(entries: Omit<AdjustmentLog, 'id'>[]): Promise<void> {
    for (const entry of entries) {
      this.logs.push({ ...copy(entry), id: `LOG-${this.logs.length + 1}` });
    }
    return Promise.resolve();
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<AdjustmentLog[]> {
    return Promise.resolve(this.logs.filter((l) => inRange(localDateOf(l.at), from, to)).map(copy));
  }
}

export class InMemoryBotStateRepo implements BotStateRepo {
  private readonly conversations = new Map<string, ConversationEntry>();
  private readonly cards = new Map<string, CardLogEntry>();

  constructor(private readonly clock: Clock) {}

  upsertConversation(entry: Omit<ConversationEntry, 'updatedAt'>): Promise<void> {
    this.conversations.set(entry.aadObjectId, { ...copy(entry), updatedAt: this.clock.now() });
    return Promise.resolve();
  }

  getConversation(aadObjectId: string): Promise<ConversationEntry | null> {
    const c = this.conversations.get(aadObjectId);
    return Promise.resolve(c ? copy(c) : null);
  }

  listConversations(): Promise<ConversationEntry[]> {
    return Promise.resolve([...this.conversations.values()].map(copy));
  }

  getCard(key: string): Promise<CardLogEntry | null> {
    const c = this.cards.get(key);
    return Promise.resolve(c ? copy(c) : null);
  }

  putCard(entry: Omit<CardLogEntry, 'updatedAt'>): Promise<void> {
    this.cards.set(entry.key, { ...copy(entry), updatedAt: this.clock.now() });
    return Promise.resolve();
  }

  listCards(workDate: LocalDate): Promise<CardLogEntry[]> {
    return Promise.resolve([...this.cards.values()].filter((c) => c.workDate === workDate).map(copy));
  }
}

/** `markSent`, `markFailed` giả lập flow Power Automate cập nhật item. */
export class InMemoryNotificationRepo implements NotificationRepo {
  private readonly items = new Map<string, NotificationEntry>();

  constructor(private readonly clock: Clock) {}

  enqueue(n: NewNotification): Promise<void> {
    if (!this.items.has(n.key)) {
      const now = this.clock.now();
      this.items.set(n.key, { ...copy(n), status: 'Chờ gửi', error: null, createdAt: now, updatedAt: now });
    }
    return Promise.resolve();
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<NotificationEntry[]> {
    return Promise.resolve([...this.items.values()].filter((n) => inRange(n.workDate, from, to)).map(copy));
  }

  markSent(key: string): void {
    this.flowUpdate(key, { status: 'Đã gửi', error: null });
  }

  markFailed(key: string, error: string): void {
    this.flowUpdate(key, { status: 'Lỗi', error });
  }

  private flowUpdate(key: string, patch: Pick<NotificationEntry, 'status' | 'error'>): void {
    const current = this.items.get(key);
    if (!current) throw new Error(`Không có thông báo ${key}`);
    this.items.set(key, { ...current, ...patch });
  }
}

export function createInMemoryRepos(clock: Clock) {
  return {
    employees: new InMemoryEmployeeRepo(),
    leaves: new InMemoryLeaveRepo(),
    holidays: new InMemoryHolidayRepo(),
    attendance: new InMemoryAttendanceRepo(),
    requests: new InMemoryRequestRepo(clock),
    logs: new InMemoryAdjustmentLogRepo(),
    botState: new InMemoryBotStateRepo(clock),
    notifications: new InMemoryNotificationRepo(clock),
  };
}

export type InMemoryRepos = ReturnType<typeof createInMemoryRepos>;
