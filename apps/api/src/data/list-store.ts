import { addDays, instantAt, parseLocalTime, type LocalDate } from '../shared/time.js';
import { decodeField, encodeField, isoSeconds } from './codecs.js';
import { GraphError, type GraphClient, type RetryPolicy } from './graph/graph-client.js';
import { columnOf, SCHEMA, type ListName, type ListSpec } from './schema.js';

export interface StoredItem {
  itemId: string;
  etag: string;
  /** Đã decode theo schema; khóa là tên cột, kể cả `Title`. */
  fields: Record<string, unknown>;
}

/** Vòng ghi "đọc → fn → ghi kèm If-Match" vượt `MAX_WRITE_ATTEMPTS`. */
export class ConcurrencyError extends Error {
  constructor(title: string) {
    super(`Ghi ${title} xung đột quá ${MAX_WRITE_ATTEMPTS} lần`);
    this.name = 'ConcurrencyError';
  }
}

export const MAX_WRITE_ATTEMPTS = 10;
const PAGE_SIZE = 500;
const MIDNIGHT = parseLocalTime('00:00');

/** Tra ID của các list một lần lúc khởi tạo. Thiếu list thì ném lỗi, nêu tên list. */
export async function resolveListIds(graph: GraphClient, siteId: string): Promise<Record<ListName, string>> {
  const lists = (await graph.listAll(`sites/${siteId}/lists?$select=id,displayName`)) as {
    id: string;
    displayName: string;
  }[];
  const ids: Partial<Record<ListName, string>> = {};
  const missing: string[] = [];
  for (const name of Object.keys(SCHEMA) as ListName[]) {
    const found = lists.find((l) => l.displayName === name);
    if (found) ids[name] = found.id;
    else missing.push(name);
  }
  if (missing.length > 0) throw new Error(`Site SharePoint thiếu list: ${missing.join(', ')}`);
  return ids as Record<ListName, string>;
}

export function odataString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** Model → cột theo `field` của schema (không gồm `Title`). */
export function fieldsFromModel(spec: ListSpec, model: object): Record<string, unknown> {
  const m = model as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const col of spec.columns) {
    if (col.field !== null && col.field in m) out[col.name] = m[col.field];
  }
  return out;
}

/** Cột → model theo `field` của schema (gồm `Title` nếu `title.field` khác null). */
export function modelFromFields(spec: ListSpec, fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (spec.title.field !== null) out[spec.title.field] = fields.Title ?? null;
  for (const col of spec.columns) {
    if (col.field !== null) out[col.field] = fields[col.name];
  }
  return out;
}

/** Item thô của Graph (giá trị đã encode, ví dụ dùng cho `FakeGraph.seedItems`). */
export function encodeFields(spec: ListSpec, fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fields)) {
    out[name] = name === 'Title' ? value : encodeField(columnOf(spec, name), value);
  }
  return out;
}

export class ListStore {
  constructor(
    private readonly graph: GraphClient,
    private readonly siteId: string,
    private readonly listId: string,
    readonly spec: ListSpec,
  ) {}

  private get itemsPath(): string {
    return `sites/${this.siteId}/lists/${this.listId}/items`;
  }

  async findByTitle(title: string): Promise<StoredItem | null> {
    const found = await this.query(`fields/Title eq ${odataString(title)}`);
    return found[0] ?? null;
  }

  /** Lọc `[from, to]` (lấy cả hai đầu) theo ngày giờ VN trên một cột ngày đã index. */
  queryDateRange(
    column: string,
    from: LocalDate,
    to: LocalDate,
    extra?: { column: string; eq: string },
  ): Promise<StoredItem[]> {
    const ge = isoSeconds(instantAt(from, MIDNIGHT));
    const lt = isoSeconds(instantAt(addDays(to, 1), MIDNIGHT));
    let filter = `fields/${column} ge ${odataString(ge)} and fields/${column} lt ${odataString(lt)}`;
    if (extra) filter += ` and fields/${extra.column} eq ${odataString(extra.eq)}`;
    return this.query(filter);
  }

  queryEq(column: string, value: string): Promise<StoredItem[]> {
    return this.query(`fields/${column} eq ${odataString(value)}`);
  }

  /** Liệt kê không lọc, theo trang. Chỉ dùng cho list nhỏ (`HR_Employees`). */
  async listAll(): Promise<StoredItem[]> {
    const raw = await this.graph.listAll(`${this.itemsPath}?$expand=fields&$top=${PAGE_SIZE}`);
    return raw.map((r) => this.toStored(r));
  }

  async create(fields: Record<string, unknown>, retry: RetryPolicy = 'idempotent'): Promise<StoredItem> {
    const res = await this.graph.send({
      method: 'POST',
      path: this.itemsPath,
      body: { fields: this.encodeForWrite(fields, true) },
      retry,
    });
    return this.toStored(res.body);
  }

  async delete(itemId: string): Promise<void> {
    await this.graph.send({ method: 'DELETE', path: `${this.itemsPath}/${itemId}` });
  }

  /**
   * Vòng ghi theo `Title`: đọc → `fn(current)` → POST nếu chưa có, hoặc PATCH kèm `If-Match`.
   * POST lỗi mà đọc lại thấy item thì coi là trùng `Title` (không dựa vào mã lỗi) và quay lại vòng.
   * PATCH gặp 412 thì quay lại vòng. `fn` trả `null` nghĩa là không ghi gì.
   */
  async upsertByTitle(
    title: string,
    fn: (current: StoredItem | null) => Record<string, unknown> | null,
  ): Promise<StoredItem | null> {
    for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
      const current = await this.findByTitle(title);
      const next = fn(current);
      if (next === null) return current;

      if (current === null) {
        try {
          return await this.create({ ...next, Title: title });
        } catch (e) {
          if (!(e instanceof GraphError) || e.status === 429) throw e;
          if ((await this.findByTitle(title)) === null) throw e;
          continue;
        }
      }

      const changed = this.changed(current, next);
      if (changed.length === 0) return current;
      const patch = Object.fromEntries(changed.map((name) => [name, next[name]]));
      try {
        const res = await this.graph.send({
          method: 'PATCH',
          path: `${this.itemsPath}/${current.itemId}/fields`,
          body: this.encodeForWrite(patch, false),
          headers: { 'If-Match': current.etag },
        });
        const body = res.body as Record<string, unknown>;
        const etag = body['@odata.etag'];
        if (typeof etag !== 'string') throw new Error(`PATCH ${title} không trả @odata.etag`);
        return { itemId: current.itemId, etag, fields: this.decode(body) };
      } catch (e) {
        if (e instanceof GraphError && e.status === 412) continue;
        throw e;
      }
    }
    throw new ConcurrencyError(title);
  }

  /** Tên các cột trong `next` có giá trị khác `current` (so sau khi encode). */
  changed(current: StoredItem, next: Record<string, unknown>): string[] {
    return Object.keys(next).filter((name) => {
      if (name === 'Title') return next.Title !== current.fields.Title;
      const col = columnOf(this.spec, name);
      return JSON.stringify(encodeField(col, next[name])) !== JSON.stringify(encodeField(col, current.fields[name]));
    });
  }

  private async query(filter: string): Promise<StoredItem[]> {
    const raw = await this.graph.listAll(
      `${this.itemsPath}?$expand=fields&$filter=${encodeURIComponent(filter)}&$top=${PAGE_SIZE}`,
    );
    return raw.map((r) => this.toStored(r));
  }

  private encodeForWrite(fields: Record<string, unknown>, isCreate: boolean): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(encodeFields(this.spec, fields))) {
      // Tạo mới thì bỏ trường rỗng; cập nhật thì gửi null để xóa thật trên SharePoint.
      if (isCreate && (value === null || (Array.isArray(value) && value.length === 0))) continue;
      if (name !== 'Title' && columnOf(this.spec, name).type === 'multiChoice') {
        out[`${name}@odata.type`] = 'Collection(Edm.String)';
      }
      out[name] = value;
    }
    return out;
  }

  private decode(raw: Record<string, unknown>): Record<string, unknown> {
    const fields: Record<string, unknown> = { Title: typeof raw.Title === 'string' ? raw.Title : null };
    for (const col of this.spec.columns) fields[col.name] = decodeField(col, raw[col.name]);
    return fields;
  }

  private toStored(raw: unknown): StoredItem {
    const item = raw as { id?: unknown; '@odata.etag'?: unknown; fields?: Record<string, unknown> };
    if (typeof item.id !== 'string' || typeof item['@odata.etag'] !== 'string' || !item.fields) {
      throw new Error(`Item của ${this.spec.name} thiếu id, @odata.etag hoặc fields`);
    }
    return { itemId: item.id, etag: item['@odata.etag'], fields: this.decode(item.fields) };
  }
}
