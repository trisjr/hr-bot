import type { AdjustmentLog } from '../shared/model/adjustment-log.js';
import type { Clock } from '../shared/ports/clock.js';
import type { AdjustmentLogRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';
import { fieldsFromModel, modelFromFields, type ListStore } from './list-store.js';

export class SharePointAdjustmentLogRepo implements AdjustmentLogRepo {
  constructor(
    private readonly store: ListStore,
    private readonly clock: Clock,
  ) {}

  /**
   * Ghi lần lượt từng dòng. Chỉ thử lại 429; 5xx hay timeout thì ném lỗi ngay (B1),
   * các dòng trước đó vẫn đã ghi.
   */
  async append(entries: Omit<AdjustmentLog, 'id'>[]): Promise<void> {
    for (const entry of entries) {
      const now = this.clock.now();
      await this.store.create(
        { ...fieldsFromModel(this.store.spec, entry), Title: entry.recordId, CreatedAt: now, UpdatedAt: now },
        'throttleOnly',
      );
    }
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<AdjustmentLog[]> {
    const items = await this.store.queryDateRange('At', from, to);
    return items.map((i) => ({ ...modelFromFields(this.store.spec, i.fields), id: i.itemId }) as unknown as AdjustmentLog);
  }
}
