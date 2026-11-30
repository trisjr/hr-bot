import type { NewNotification, NotificationEntry } from '../shared/model/notification.js';
import type { Clock } from '../shared/ports/clock.js';
import type { NotificationRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';
import { fieldsFromModel, modelFromFields, type ListStore, type StoredItem } from './list-store.js';

/** `HR_Notifications`: service chỉ tạo item; `Status` và `Error` sau đó do flow ghi. */
export class SharePointNotificationRepo implements NotificationRepo {
  constructor(
    private readonly store: ListStore,
    private readonly clock: Clock,
  ) {}

  async enqueue(n: NewNotification): Promise<void> {
    await this.store.upsertByTitle(n.key, (current) => {
      if (current !== null) return null;
      const now = this.clock.now();
      return { ...fieldsFromModel(this.store.spec, { ...n, status: 'Chờ gửi' }), CreatedAt: now, UpdatedAt: now };
    });
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<NotificationEntry[]> {
    const items = await this.store.queryDateRange('WorkDate', from, to);
    return items.map((i) => this.toEntry(i));
  }

  private toEntry(item: StoredItem): NotificationEntry {
    return modelFromFields(this.store.spec, item.fields) as unknown as NotificationEntry;
  }
}
