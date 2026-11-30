import { z } from 'zod';
import type { NewNotification, NotificationEntry } from '../shared/model/notification.js';
import type { Clock } from '../shared/ports/clock.js';
import type { NotificationRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';
import { fieldsFromModel, modelFromFields, type ListStore } from './list-store.js';
import type { Warn } from './reference-repos.js';
import { CARD_KINDS } from './schema.js';

// Cột `Kind` là Text, ai cũng sửa được trên giao diện: item sai loại thì bỏ và gọi `warn` (C23).
const kindSchema = z.enum(CARD_KINDS);

/** `HR_Notifications`: service chỉ tạo item; `Status` và `Error` sau đó do flow ghi. */
export class SharePointNotificationRepo implements NotificationRepo {
  constructor(
    private readonly store: ListStore,
    private readonly clock: Clock,
    private readonly warn: Warn,
  ) {}

  async enqueue(n: NewNotification): Promise<void> {
    await this.store.upsertByTitle(n.key, (current) => {
      if (current !== null) return null;
      const now = this.clock.now();
      return { ...fieldsFromModel(this.store.spec, { ...n, status: 'Chờ gửi' }), CreatedAt: now, UpdatedAt: now };
    });
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<NotificationEntry[]> {
    const out: NotificationEntry[] = [];
    for (const item of await this.store.queryDateRange('WorkDate', from, to)) {
      const entry = modelFromFields(this.store.spec, item.fields) as unknown as NotificationEntry;
      if (kindSchema.safeParse(entry.kind).success) {
        out.push(entry);
      } else {
        this.warn(`${this.store.spec.name} item ${item.itemId} bị bỏ qua: kind: ${String(entry.kind)} không hợp lệ`);
      }
    }
    return out;
  }
}
