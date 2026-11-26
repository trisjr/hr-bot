// SharePoint giả lập trong process, cùng chữ ký `fetch`. Chỉ dùng trong test và script test.
// Chỉ giả lập những route mà repo và provisioning dùng.
import type { LocalDate } from '../../shared/time.js';
import type { ColumnSpec, ListSpec } from '../schema.js';
import { GRAPH_BASE } from './graph-client.js';

export interface FakeGraphOptions {
  /** Hạt giống cho độ trễ ngẫu nhiên của từng request. */
  seed?: number;
  /** Số item tối đa mỗi trang (trang thật = min($top, pageSize)). */
  pageSize?: number;
  listViewThreshold?: number;
  /** Mã lỗi khi trùng giá trị ở cột unique (chưa xác minh trên site thật). */
  duplicateStatus?: 400 | 409;
  /** `false`: cột choice do Graph tạo chỉ giữ giá trị đầu tiên của mảng. */
  supportsMultiChoice?: boolean;
  /** `false`: PATCH cột `Title` bị từ chối. */
  supportsTitlePatch?: boolean;
  /** `false`: PATCH cột trả 200 nhưng không đổi gì. */
  appliesColumnPatch?: boolean;
  /** Múi giờ của site (phút so với UTC), dùng cho `hrEnterDate`. */
  siteUtcOffsetMinutes?: number;
}

export interface RecordedRequest {
  method: string;
  /** Pathname sau `/v1.0/` kèm query, đã decode. */
  path: string;
  /** Tên header viết thường. */
  headers: Record<string, string>;
  /** Body JSON đã parse; `undefined` khi không có hoặc là byte. */
  body: unknown;
  status: number;
}

interface RequestMatch {
  method?: string;
  pathIncludes?: string;
}

export interface FakeColumn {
  id: string;
  name: string;
  indexed: boolean;
  enforceUniqueValues: boolean;
  required: boolean;
  /** Facet kiểu (`{ text: {...} }`, `{ choice: {...} }`, ...). `null`: cột làm tay không có facet. */
  facet: Record<string, Record<string, unknown>> | null;
  multi: boolean;
}

interface FakeItem {
  id: string;
  guid: string;
  version: number;
  fields: Record<string, unknown>;
}

interface FakeFile {
  id: string;
  name: string;
  bytes: Uint8Array;
  webUrl: string;
}

interface FakeList {
  id: string;
  displayName: string;
  template: string;
  columns: FakeColumn[];
  items: Map<string, FakeItem>;
  nextItemId: number;
  driveId: string | null;
}

/** Giờ server giả: `Created`/`Modified` luôn khác `CreatedAt`/`UpdatedAt` của bot. */
export const FAKE_SERVER_TIME = '1999-12-31T00:00:00Z';

const DUPLICATE_MESSAGE =
  'The list item could not be added or updated because duplicate values were found in the following field(s) in the list: ';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

const empty = (status: number) => new Response(null, { status });
const error = (status: number, code: string, message: string) => json(status, { error: { code, message } });

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

function nonEmpty(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (!isEmpty(v)) out[k] = structuredClone(v);
  }
  return out;
}

function lowerHeaders(h: RequestInit['headers']): Record<string, string> {
  const out: Record<string, string> = {};
  new Headers(h).forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

type Term = { column: string; op: 'eq' | 'ne' | 'ge' | 'gt' | 'le' | 'lt'; value: string };

function parseFilter(filter: string): Term[] | null {
  const terms: Term[] = [];
  const re = /^fields\/(\w+) (eq|ne|ge|gt|le|lt) '((?:[^']|'')*)'/;
  let rest = filter.trim();
  for (;;) {
    const m = re.exec(rest);
    if (!m) return null;
    terms.push({ column: m[1]!, op: m[2] as Term['op'], value: m[3]!.replaceAll("''", "'") });
    rest = rest.slice(m[0].length);
    if (rest === '') return terms;
    const and = /^ and /i.exec(rest);
    if (!and) return null;
    rest = rest.slice(and[0].length);
  }
}

function facetFor(col: ColumnSpec): Record<string, Record<string, unknown>> {
  switch (col.type) {
    case 'text':
      return { text: { allowMultipleLines: false, maxLength: 255 } };
    case 'note':
    case 'json':
      return { text: { allowMultipleLines: true, textType: 'plain' } };
    case 'number':
      return { number: {} };
    case 'boolean':
      return { boolean: {} };
    case 'dateOnly':
      return { dateTime: { format: 'dateOnly' } };
    case 'dateTime':
      return { dateTime: { format: 'dateTime' } };
    case 'choice':
      return { choice: { choices: [...(col.choices ?? [])], displayAs: 'dropDownMenu' } };
    case 'multiChoice':
      return { choice: { choices: [...(col.choices ?? [])], displayAs: 'checkBoxes' } };
  }
}

const FACET_KEYS = ['text', 'number', 'boolean', 'dateTime', 'choice'] as const;

export class FakeGraph {
  readonly requests: RecordedRequest[] = [];
  private readonly lists = new Map<string, FakeList>();
  private readonly drives = new Map<string, Map<string, FakeFile>>();
  private readonly failures: { match: RequestMatch; status: number; retryAfter?: number; times: number }[] = [];
  private readonly hooks: { match: RequestMatch; hook: () => Promise<void> }[] = [];
  private readonly rand: () => number;
  private seq = 0;
  private readonly o: Required<FakeGraphOptions>;

  constructor(o: FakeGraphOptions = {}) {
    this.o = {
      seed: 1,
      pageSize: 100,
      listViewThreshold: 5000,
      duplicateStatus: 400,
      supportsMultiChoice: true,
      supportsTitlePatch: true,
      appliesColumnPatch: true,
      siteUtcOffsetMinutes: 420,
      ...o,
    };
    this.rand = mulberry32(this.o.seed);
  }

  // ---------- Điều khiển dành cho test ----------

  /** Request khớp kế tiếp nhận lỗi `status` mà không được xử lý (`times` lần). */
  failNext(match: RequestMatch, response: { status: number; retryAfter?: number }, times = 1): void {
    this.failures.push({ match, ...response, times });
  }

  /** Chạy `hook` ngay trước khi xử lý request khớp kế tiếp, một lần. */
  beforeNext(match: RequestMatch, hook: () => Promise<void>): void {
    this.hooks.push({ match, hook });
  }

  /** Tạo list và cột đúng như provisioning đã chạy xong. */
  installSchema(specs: Iterable<ListSpec>): void {
    for (const spec of specs) {
      const list = this.createList(spec.name, spec.template);
      if (spec.template === 'genericList') {
        const title = list.columns[0]!;
        title.indexed = spec.title.indexed;
        title.enforceUniqueValues = spec.title.unique;
        title.required = spec.title.required;
      }
      for (const col of spec.columns) {
        list.columns.push({
          id: this.nextId('col'),
          name: col.name,
          indexed: col.indexed ?? false,
          enforceUniqueValues: col.unique ?? false,
          required: col.required ?? false,
          // Cột multi-choice đọc về không có facet kiểu nào (giả định, xác minh ở smoke bước 11).
          facet: col.type === 'multiChoice' ? null : facetFor(col),
          multi: col.type === 'multiChoice',
        });
      }
    }
  }

  /** Giả lập HR nhập item trên giao diện: không kiểm tra gì, trường rỗng bị bỏ. */
  seedItems(listName: string, items: Record<string, unknown>[]): string[] {
    const list = this.listByName(listName);
    return items.map((fields) => this.insert(list, nonEmpty(fields)).id);
  }

  /** Giá trị cột Date-only khi HR gõ ngày `date` trên giao diện, theo múi giờ của site. */
  hrEnterDate(date: LocalDate): string {
    const [y, m, d] = date.split('-').map(Number);
    const ms = Date.UTC(y!, m! - 1, d) - this.o.siteUtcOffsetMinutes * 60_000;
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  itemsOf(listName: string): Record<string, unknown>[] {
    return [...this.listByName(listName).items.values()].map((i) => ({ ...nonEmpty(i.fields), id: i.id }));
  }

  /** Sửa thẳng một item, như HR sửa trên giao diện (không qua ETag). */
  editItem(listName: string, itemId: string, patch: Record<string, unknown>): void {
    const item = this.listByName(listName).items.get(itemId);
    if (!item) throw new Error(`Không có item ${itemId}`);
    Object.assign(item.fields, patch);
    item.version++;
  }

  filesOf(listName: string): Map<string, Uint8Array> {
    const driveId = this.listByName(listName).driveId;
    const files = driveId ? this.drives.get(driveId) : undefined;
    return new Map([...(files ?? new Map<string, FakeFile>()).values()].map((f) => [f.name, f.bytes.slice()]));
  }

  hasList(listName: string): boolean {
    return [...this.lists.values()].some((l) => l.displayName === listName);
  }

  /** Định nghĩa cột (sửa được, để giả lập lệch schema). */
  column(listName: string, name: string): FakeColumn {
    const col = this.listByName(listName).columns.find((c) => c.name === name);
    if (!col) throw new Error(`List ${listName} không có cột ${name}`);
    return col;
  }

  removeColumn(listName: string, name: string): void {
    const list = this.listByName(listName);
    list.columns = list.columns.filter((c) => c.name !== name);
  }

  /** Chủ site tạo tay cột Choice "Allow multiple selections": Graph đọc về không có facet kiểu. */
  addHandMadeMultiChoice(listName: string, name: string): void {
    this.removeColumn(listName, name);
    this.listByName(listName).columns.push({
      id: this.nextId('col'),
      name,
      indexed: false,
      enforceUniqueValues: false,
      required: false,
      facet: null,
      multi: true,
    });
  }

  // ---------- fetch ----------

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = lowerHeaders(init?.headers);
    const display = decodeURIComponent(url.pathname.replace(/^\/v1\.0\//, '') + url.search);

    // Độ trễ ngẫu nhiên lúc vừa tới, để GET và PATCH của các client xen nhau.
    const ticks = Math.floor(this.rand() * 4);
    for (let i = 0; i < ticks; i++) await tick();

    const hookAt = this.hooks.findIndex((h) => this.matches(h.match, method, display));
    if (hookAt >= 0) {
      const [h] = this.hooks.splice(hookAt, 1);
      await h!.hook();
    }

    let res: Response;
    const failure = this.failures.find((f) => this.matches(f.match, method, display));
    if (failure) {
      if (--failure.times <= 0) this.failures.splice(this.failures.indexOf(failure), 1);
      const extra: Record<string, string> = failure.retryAfter === undefined ? {} : { 'Retry-After': String(failure.retryAfter) };
      const code = failure.status === 429 ? 'tooManyRequests' : 'serviceNotAvailable';
      res = json(failure.status, { error: { code, message: 'Lỗi do test bơm vào' } }, extra);
    } else {
      // Xử lý đồng bộ, không có await ở giữa: "kiểm ETag rồi ghi" chạy liền như SharePoint.
      res = this.handle(method, url, headers, init?.body);
    }
    const body: unknown = typeof init?.body === 'string' && init.body !== '' ? JSON.parse(init.body) : undefined;
    this.requests.push({ method, path: display, headers, body, status: res.status });
    return res;
  };

  private matches(m: RequestMatch, method: string, path: string): boolean {
    return (m.method === undefined || m.method === method) && (m.pathIncludes === undefined || path.includes(m.pathIncludes));
  }

  private handle(method: string, url: URL, headers: Record<string, string>, rawBody: unknown): Response {
    const segs = url.pathname
      .replace(/^\/v1\.0\//, '')
      .split('/')
      .map((s) => decodeURIComponent(s));
    let body: unknown = undefined;
    if (typeof rawBody === 'string' && rawBody !== '') body = JSON.parse(rawBody);

    // drives/{driveId}/root:/{name}:/content
    if (segs[0] === 'drives') {
      const files = this.drives.get(segs[1] ?? '');
      if (!files) return error(404, 'itemNotFound', 'Drive không tồn tại');
      const upload = /\/root:\/(.+):\/content$/.exec(url.pathname);
      if (method === 'PUT' && upload) {
        return this.upload(files, segs[1]!, decodeURIComponent(upload[1]!), url, rawBody);
      }
      if (method === 'DELETE' && segs[2] === 'items' && segs[3]) {
        for (const [name, f] of files) {
          if (f.id === segs[3]) {
            files.delete(name);
            return empty(204);
          }
        }
        return error(404, 'itemNotFound', 'File không tồn tại');
      }
      // drives/{driveId}/root:/{name}: xóa theo đường dẫn.
      const byPath = /\/root:\/([^:]+)$/.exec(url.pathname);
      if (method === 'DELETE' && byPath) {
        const name = decodeURIComponent(byPath[1]!);
        if (!files.delete(name)) return error(404, 'itemNotFound', 'File không tồn tại');
        return empty(204);
      }
      return error(400, 'invalidRequest', `Route không hỗ trợ: ${method} ${url.pathname}`);
    }

    if (segs[0] !== 'sites' || segs[2] !== 'lists') {
      return error(400, 'invalidRequest', `Route không hỗ trợ: ${method} ${url.pathname}`);
    }
    if (segs.length === 3) {
      if (method === 'GET') return json(200, { value: [...this.lists.values()].map((l) => this.listJson(l)) });
      if (method === 'POST') return this.postList(body);
    }
    const list = this.lists.get(segs[3] ?? '');
    if (!list) return error(404, 'itemNotFound', 'List does not exist.');
    const sub = segs[4];

    if (sub === 'drive' && method === 'GET') {
      return list.driveId ? json(200, { id: list.driveId }) : error(404, 'itemNotFound', 'Không phải thư viện');
    }
    if (sub === 'columns') {
      if (segs.length === 5 && method === 'GET') return json(200, { value: list.columns.map((c) => this.columnJson(c)) });
      if (segs.length === 5 && method === 'POST') return this.postColumn(list, body);
      if (segs.length === 6 && method === 'PATCH') return this.patchColumn(list, segs[5]!, body);
    }
    if (sub === 'items') {
      if (segs.length === 5 && method === 'GET') return this.queryItems(list, url);
      if (segs.length === 5 && method === 'POST') return this.postItem(list, body);
      const item = list.items.get(segs[5] ?? '');
      if (!item) return error(404, 'itemNotFound', 'Item does not exist.');
      if (segs.length === 6 && method === 'GET') return json(200, this.itemJson(item));
      if (segs.length === 6 && method === 'DELETE') {
        list.items.delete(item.id);
        return empty(204);
      }
      if (segs.length === 7 && segs[6] === 'fields' && method === 'PATCH') {
        return this.patchItem(list, item, headers['if-match'], body);
      }
    }
    return error(400, 'invalidRequest', `Route không hỗ trợ: ${method} ${url.pathname}`);
  }

  // ---------- list và cột ----------

  private nextId(prefix: string): string {
    return `${prefix}-${++this.seq}`;
  }

  private listByName(name: string): FakeList {
    const list = [...this.lists.values()].find((l) => l.displayName === name);
    if (!list) throw new Error(`Không có list ${name}`);
    return list;
  }

  private createList(displayName: string, template: string): FakeList {
    const list: FakeList = {
      id: this.nextId('list'),
      displayName,
      template,
      columns: [],
      items: new Map(),
      nextItemId: 1,
      driveId: null,
    };
    if (template === 'documentLibrary') {
      list.driveId = this.nextId('drive');
      this.drives.set(list.driveId, new Map());
    } else {
      list.columns.push({
        id: this.nextId('col'),
        name: 'Title',
        indexed: false,
        enforceUniqueValues: false,
        required: true,
        facet: { text: { allowMultipleLines: false, maxLength: 255 } },
        multi: false,
      });
    }
    this.lists.set(list.id, list);
    return list;
  }

  private listJson(l: FakeList) {
    return { id: l.id, displayName: l.displayName, name: l.displayName, list: { template: l.template } };
  }

  private columnJson(c: FakeColumn) {
    return {
      id: c.id,
      name: c.name,
      displayName: c.name,
      indexed: c.indexed,
      enforceUniqueValues: c.enforceUniqueValues,
      required: c.required,
      hidden: false,
      ...(c.facet ? structuredClone(c.facet) : {}),
    };
  }

  private postList(body: unknown): Response {
    const b = body as { displayName?: string; list?: { template?: string } } | undefined;
    if (!b?.displayName) return error(400, 'invalidRequest', 'Thiếu displayName');
    if (this.hasList(b.displayName)) return error(409, 'nameAlreadyExists', 'List đã tồn tại');
    const list = this.createList(b.displayName, b.list?.template ?? 'genericList');
    return json(201, this.listJson(list));
  }

  private postColumn(list: FakeList, body: unknown): Response {
    const b = (body ?? {}) as Record<string, unknown>;
    const name = b.name;
    if (typeof name !== 'string' || name === '') return error(400, 'invalidRequest', 'Thiếu name');
    if (list.columns.some((c) => c.name === name)) return error(409, 'nameAlreadyExists', 'Cột đã tồn tại');
    const keys = FACET_KEYS.filter((k) => k in b);
    if (keys.length !== 1) return error(400, 'invalidRequest', 'Cần đúng một facet kiểu');
    const key = keys[0]!;
    const facet = { [key]: structuredClone(b[key] as Record<string, unknown>) };
    const indexed = b.indexed === true;
    const unique = b.enforceUniqueValues === true;
    if (unique && !indexed) return error(400, 'invalidRequest', 'Enforce unique values cần index');
    const multi = key === 'choice' && facet.choice!.displayAs === 'checkBoxes' && this.o.supportsMultiChoice;
    const col: FakeColumn = {
      id: this.nextId('col'),
      name,
      indexed,
      enforceUniqueValues: unique,
      required: b.required === true,
      facet: multi ? null : facet,
      multi,
    };
    list.columns.push(col);
    return json(201, this.columnJson(col));
  }

  private patchColumn(list: FakeList, colId: string, body: unknown): Response {
    const col = list.columns.find((c) => c.id === colId);
    if (!col) return error(404, 'itemNotFound', 'Cột không tồn tại');
    if (col.name === 'Title' && !this.o.supportsTitlePatch) {
      return error(400, 'invalidRequest', 'Không sửa được cột Title qua Graph');
    }
    if (!this.o.appliesColumnPatch) return json(200, this.columnJson(col));
    const b = (body ?? {}) as Record<string, unknown>;
    const indexed = typeof b.indexed === 'boolean' ? b.indexed : col.indexed;
    const unique = typeof b.enforceUniqueValues === 'boolean' ? b.enforceUniqueValues : col.enforceUniqueValues;
    if (unique && !indexed) return error(400, 'invalidRequest', 'Enforce unique values cần index');
    if (unique && !col.enforceUniqueValues) {
      const seen = new Set<string>();
      for (const item of list.items.values()) {
        const v = item.fields[col.name];
        if (isEmpty(v)) continue;
        const k = String(v).toLowerCase();
        if (seen.has(k)) return error(400, 'invalidRequest', 'Cột đang có giá trị trùng');
        seen.add(k);
      }
    }
    col.indexed = indexed;
    col.enforceUniqueValues = unique;
    if (typeof b.required === 'boolean') col.required = b.required;
    if (b.choice !== undefined) {
      if (!col.facet?.choice) return error(400, 'invalidRequest', 'Cột không phải choice');
      col.facet.choice = { ...col.facet.choice, ...(b.choice as Record<string, unknown>) };
    }
    return json(200, this.columnJson(col));
  }

  // ---------- item ----------

  private etag(item: FakeItem): string {
    return `"${item.guid},${item.version}"`;
  }

  private itemJson(item: FakeItem) {
    const etag = this.etag(item);
    return {
      id: item.id,
      '@odata.etag': etag,
      createdDateTime: FAKE_SERVER_TIME,
      lastModifiedDateTime: FAKE_SERVER_TIME,
      fields: { ...nonEmpty(item.fields), id: item.id, '@odata.etag': etag },
    };
  }

  private insert(list: FakeList, fields: Record<string, unknown>): FakeItem {
    const id = String(list.nextItemId++);
    const item: FakeItem = {
      id,
      guid: `00000000-0000-4000-8000-${String(this.seq++).padStart(12, '0')}`,
      version: 1,
      fields: { Created: FAKE_SERVER_TIME, Modified: FAKE_SERVER_TIME, ...fields },
    };
    list.items.set(id, item);
    return item;
  }

  /** Chuẩn hóa trường gửi lên; trả `Response` lỗi nếu không hợp lệ. */
  private normalize(list: FakeList, raw: unknown): Record<string, unknown> | Response {
    if (typeof raw !== 'object' || raw === null) return error(400, 'invalidRequest', 'Thiếu fields');
    const input = raw as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (key.endsWith('@odata.type')) continue;
      const col = list.columns.find((c) => c.name === key);
      if (!col) return error(400, 'invalidRequest', `Field '${key}' is not recognized`);
      if (Array.isArray(value)) {
        if (input[`${key}@odata.type`] !== 'Collection(Edm.String)') {
          return error(400, 'invalidRequest', `A value without a type name was found for '${key}'`);
        }
        out[key] = col.multi ? value.map(String) : value.length > 0 ? String(value[0]) : null;
      } else {
        out[key] = value;
      }
    }
    return out;
  }

  private duplicateOf(list: FakeList, fields: Record<string, unknown>, self: FakeItem | null): string | null {
    for (const col of list.columns) {
      if (!col.enforceUniqueValues) continue;
      const v = fields[col.name];
      if (isEmpty(v)) continue;
      const key = String(v).toLowerCase();
      for (const other of list.items.values()) {
        if (other === self) continue;
        const ov = other.fields[col.name];
        if (!isEmpty(ov) && String(ov).toLowerCase() === key) return col.name;
      }
    }
    return null;
  }

  private duplicate(column: string): Response {
    const code = this.o.duplicateStatus === 409 ? 'nameAlreadyExists' : 'invalidRequest';
    return error(this.o.duplicateStatus, code, `${DUPLICATE_MESSAGE}[${column}].`);
  }

  private postItem(list: FakeList, body: unknown): Response {
    const normalized = this.normalize(list, (body as { fields?: unknown } | undefined)?.fields);
    if (normalized instanceof Response) return normalized;
    const fields = nonEmpty(normalized);
    for (const col of list.columns) {
      if (col.required && isEmpty(fields[col.name])) {
        return error(400, 'invalidRequest', `Field '${col.name}' is required`);
      }
    }
    const dup = this.duplicateOf(list, fields, null);
    if (dup) return this.duplicate(dup);
    return json(201, this.itemJson(this.insert(list, fields)));
  }

  private patchItem(list: FakeList, item: FakeItem, ifMatch: string | undefined, body: unknown): Response {
    // Không có If-Match thì ghi vô điều kiện, như SharePoint.
    if (ifMatch !== undefined && ifMatch !== '*' && ifMatch !== this.etag(item)) {
      return error(412, 'preconditionFailed', 'ETag does not match');
    }
    const normalized = this.normalize(list, body);
    if (normalized instanceof Response) return normalized;
    const next = { ...item.fields };
    for (const [k, v] of Object.entries(normalized)) {
      if (isEmpty(v)) delete next[k];
      else next[k] = v;
    }
    const dup = this.duplicateOf(list, next, item);
    if (dup) return this.duplicate(dup);
    item.fields = next;
    item.version++;
    return json(200, { ...nonEmpty(item.fields), id: item.id, '@odata.etag': this.etag(item) });
  }

  private compare(col: FakeColumn, actual: unknown, term: Term): boolean {
    if (isEmpty(actual)) return term.op === 'ne';
    let a: number | string;
    let b: number | string;
    if (col.facet?.dateTime) {
      a = Date.parse(String(actual));
      b = Date.parse(term.value);
    } else if (col.facet?.number) {
      a = Number(actual);
      b = Number(term.value);
    } else {
      a = String(actual);
      b = term.value;
    }
    switch (term.op) {
      case 'eq':
        return a === b;
      case 'ne':
        return a !== b;
      case 'ge':
        return a >= b;
      case 'gt':
        return a > b;
      case 'le':
        return a <= b;
      case 'lt':
        return a < b;
    }
  }

  private queryItems(list: FakeList, url: URL): Response {
    const filter = url.searchParams.get('$filter');
    let items = [...list.items.values()].sort((x, y) => Number(x.id) - Number(y.id));
    if (filter !== null) {
      const terms = parseFilter(filter);
      if (!terms) return error(400, 'invalidRequest', `Filter không hỗ trợ: ${filter}`);
      const resolved: { col: FakeColumn; term: Term }[] = [];
      for (const term of terms) {
        const col = list.columns.find((c) => c.name === term.column);
        if (!col) return error(400, 'invalidRequest', `Field '${term.column}' is not recognized`);
        if (!col.indexed) {
          return error(
            400,
            'invalidRequest',
            `Field '${term.column}' cannot be referenced in filter or orderby as it is not indexed.`,
          );
        }
        resolved.push({ col, term });
      }
      items = items.filter((i) => resolved.every(({ col, term }) => this.compare(col, i.fields[col.name], term)));
      if (list.items.size > this.o.listViewThreshold && items.length > this.o.listViewThreshold) {
        return error(500, 'generalException', 'The attempted operation is prohibited because it exceeds the list view threshold.');
      }
    }
    const top = Number(url.searchParams.get('$top') ?? this.o.pageSize);
    const page = Math.min(top, this.o.pageSize);
    const offset = Number(url.searchParams.get('$skiptoken') ?? 0);
    const slice = items.slice(offset, offset + page);
    const body: Record<string, unknown> = { value: slice.map((i) => this.itemJson(i)) };
    if (offset + page < items.length) {
      const next = new URL(url.href);
      next.searchParams.set('$skiptoken', String(offset + page));
      body['@odata.nextLink'] = `${GRAPH_BASE}${next.pathname.replace(/^\/v1\.0/, '')}${next.search}`;
    }
    return json(200, body);
  }

  // ---------- file ----------

  private upload(files: Map<string, FakeFile>, driveId: string, name: string, url: URL, rawBody: unknown): Response {
    const conflict = url.searchParams.get('@microsoft.graph.conflictBehavior');
    if (conflict === 'fail' && files.has(name)) {
      return error(409, 'nameAlreadyExists', 'The specified item name already exists.');
    }
    const bytes = rawBody instanceof Uint8Array ? rawBody.slice() : new Uint8Array();
    const file: FakeFile = {
      id: this.nextId('file'),
      name,
      bytes,
      webUrl: `https://fake.sharepoint.com/sites/HR-Bot-Dev/${driveId}/${encodeURIComponent(name)}`,
    };
    files.set(name, file);
    return json(201, { id: file.id, name, size: bytes.length, webUrl: file.webUrl });
  }
}
