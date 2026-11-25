import { KeyedQueue } from '../shared/keyed-queue.js';
import { requestIdOf, type HrRequest, type NewHrRequest } from '../shared/model/request.js';
import type { Clock } from '../shared/ports/clock.js';
import type { RequestRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';
import { fieldsFromModel, modelFromFields, type ListStore, type StoredItem } from './list-store.js';

export class SharePointRequestRepo implements RequestRepo {
  private readonly queue = new KeyedQueue();

  constructor(
    private readonly store: ListStore,
    private readonly clock: Clock,
  ) {}

  private toRequest(item: StoredItem): HrRequest {
    const req = modelFromFields(this.store.spec, item.fields) as unknown as HrRequest;
    // SharePoint không lưu chuỗi rỗng (đọc về thành null), nhưng `reason` là `string`.
    return { ...req, reason: req.reason ?? '' };
  }

  create(req: NewHrRequest): Promise<HrRequest> {
    const requestId = requestIdOf(req.type, req.workDate, req.personnelId, req.shift);
    return this.queue.run(requestId, async () => {
      const stored = await this.store.upsertByTitle(requestId, (current) => {
        const now = this.clock.now();
        if (current === null) {
          return { ...fieldsFromModel(this.store.spec, req), CreatedAt: now, UpdatedAt: now };
        }
        const existing = this.toRequest(current);
        if (existing.type === 'OT' && existing.status === 'Từ chối') {
          // Mở lại đơn OT bị từ chối: giữ `CreatedAt` cũ.
          const reopened = { ...req, status: 'Chờ duyệt', decidedBy: null, decidedAt: null };
          return { ...fieldsFromModel(this.store.spec, reopened), UpdatedAt: now };
        }
        return null;
      });
      return this.toRequest(stored!);
    });
  }

  async get(requestId: string): Promise<HrRequest | null> {
    const item = await this.store.findByTitle(requestId);
    return item ? this.toRequest(item) : null;
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<HrRequest[]> {
    const items = await this.store.queryDateRange('WorkDate', from, to);
    return items.map((i) => this.toRequest(i));
  }

  mutate(requestId: string, fn: (current: HrRequest) => HrRequest): Promise<HrRequest> {
    return this.queue.run(requestId, async () => {
      const stored = await this.store.upsertByTitle(requestId, (current) => {
        if (current === null) throw new Error(`Không có đơn ${requestId}`);
        const next = fn(this.toRequest(current));
        if (next.requestId !== requestId) {
          throw new Error(`mutate(${requestId}) trả về đơn ${next.requestId}`);
        }
        const fields = fieldsFromModel(this.store.spec, next);
        if (this.store.changed(current, fields).length === 0) return null;
        return { ...fields, UpdatedAt: this.clock.now() };
      });
      return this.toRequest(stored!);
    });
  }
}
