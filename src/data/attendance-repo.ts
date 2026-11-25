import { KeyedQueue } from '../shared/keyed-queue.js';
import type { AttendanceRecord } from '../shared/model/attendance.js';
import type { Clock } from '../shared/ports/clock.js';
import type { AttendanceRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';
import { fieldsFromModel, modelFromFields, type ListStore, type StoredItem } from './list-store.js';

function toRecord(store: ListStore, item: StoredItem): AttendanceRecord {
  return modelFromFields(store.spec, item.fields) as unknown as AttendanceRecord;
}

export class SharePointAttendanceRepo implements AttendanceRepo {
  private readonly queue = new KeyedQueue();

  constructor(
    private readonly store: ListStore,
    private readonly clock: Clock,
  ) {}

  async get(recordId: string): Promise<AttendanceRecord | null> {
    const item = await this.store.findByTitle(recordId);
    return item ? toRecord(this.store, item) : null;
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<AttendanceRecord[]> {
    const items = await this.store.queryDateRange('WorkDate', from, to);
    return items.map((i) => toRecord(this.store, i));
  }

  mutate(recordId: string, fn: (current: AttendanceRecord | null) => AttendanceRecord): Promise<AttendanceRecord> {
    return this.queue.run(recordId, async () => {
      const stored = await this.store.upsertByTitle(recordId, (current) => {
        // Mỗi lần thử decode lại từ đầu, nên `fn` sửa thẳng `current` cũng không ảnh hưởng.
        const next = fn(current ? toRecord(this.store, current) : null);
        if (next.recordId !== recordId) {
          throw new Error(`mutate(${recordId}) trả về bản ghi ${next.recordId}`);
        }
        const fields = fieldsFromModel(this.store.spec, next);
        const now = this.clock.now();
        if (current === null) return { ...fields, CreatedAt: now, UpdatedAt: now };
        if (this.store.changed(current, fields).length === 0) return null;
        return { ...fields, UpdatedAt: now };
      });
      return toRecord(this.store, stored!);
    });
  }
}
