# P1 `sharepoint-store`: Implementation Plan

> Lead duyệt plan rồi em mới code. Các bước dùng checkbox (`- [ ]`) để đánh dấu tiến độ.

**Goal:** Cài 7 repo và `ExportStore` trên Microsoft Graph, đúng hành vi của fake trong `src/shared/fakes/`. Không mất lượt bấm khi 25 lượt ghi chạy song song. Có script provisioning idempotent cho `HR-Portal-Dev`.

**Architecture:**
- Một bảng schema khai báo (`src/data/schema.ts`) là nguồn duy nhất cho tên cột, kiểu cột, index, unique, codec. Provisioning và repo đều đọc bảng này.
- `GraphClient` là lớp mỏng bọc `fetch`, lo token, giới hạn số request song song, và thử lại theo `Retry-After`.
- `ListStore` cài thao tác chung trên một list: đọc theo `Title`, truy vấn theo khoảng ngày, và vòng ghi "đọc → `fn` → ghi kèm `If-Match`".
- Mỗi repo là một lớp mỏng trên `ListStore`. Mọi test chạy trên `FakeGraph`, một bản giả lập SharePoint trong process có cùng chữ ký `fetch`.

**Tech Stack:** TypeScript, vitest, zod (validate item đọc về), `@azure/identity` (`ClientSecretCredential`), `fetch` của Node 24. Không dùng Graph SDK.

**Spec:**
- [design](../specs/2026-11-25-hr-portal-design.md): mục 3; mục 5 (Ghi đồng thời, Ghi log điều chỉnh, Thẻ không thiếu không trùng, Dữ liệu nền); mục 6 (toàn bộ, gồm Cột chung, Quy mô, Cột ngày); mục 14 (E1b).
- [roadmap](2026-11-25-hr-portal-roadmap.md) mục 5, phần `sharepoint-store`.
- [Quyết định vòng 1](p1-decisions.md): B1, B13, B14, C23, D7, D9, D10, G2.

## Global Constraints

- Chỉ sửa `src/data/` và `scripts/provision/`. Contract ở `src/shared/` coi như đã có các thay đổi D7, D9, D10:
  - `BotStateRepo.getConversation(aadObjectId)`;
  - comment của `mutate`: "lần gọi `fn` cuối cùng là bản bị thay";
  - comment của `ExportStore.save`: "trùng tên thì ném lỗi";
  - `createdAt` lấy từ cột `CreatedAt`, `updatedAt` lấy từ cột `UpdatedAt`.
- Dependency lead thêm: `@azure/identity`. Không thêm biến môi trường mới; dùng `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `SHAREPOINT_SITE_ID` đã có.
- Repo thật nhận `Clock` và ghi cột `CreatedAt`/`UpdatedAt` cho mọi list do bot ghi (`HR_Attendance_Records`, `HR_Requests`, `HR_Adjustment_Logs`, `HR_Portal_State`). Không đọc `Created`/`Modified`.
- **Không cache gì**, kể cả dữ liệu nền (G2). Riêng ID của list và drive được tra 1 lần lúc khởi tạo: đó là cấu hình, không phải dữ liệu.
- Truy vấn chỉ lọc trên cột đã index. Không bao giờ gửi `Prefer: HonorNonIndexedQueriesWarningMayFailRandomly`.
- Cột Date-only:
  - Ghi: `instantAt(date, '00:00')` theo giờ VN, quy ra UTC.
  - Đọc: `localDateOf(instant)`.
  - Lọc `[from, to]`: `ge instantAt(from,'00:00')` và `lt instantAt(addDays(to,1),'00:00')`.
- Thử lại:
  - Mọi request đều thử lại khi gặp 429.
  - Gặp 503 thì chỉ thử lại cho GET và cho các lần ghi có khóa (POST/PATCH theo `Title`).
  - `HR_Adjustment_Logs.append` không thử lại khi gặp 5xx hoặc timeout (B1).
  - Không request nào tự thử lại khi gặp timeout hay 5xx khác.
- Không import `src/shared/fakes/` trong code chạy thật. Code trong `src/data/` lấy giờ qua `Clock`, đúng luật eslint hiện có.
- Item HR nhập sai thì bỏ qua và gọi `warn(message)` được inject vào (C23). Không ném lỗi cả list.
- Test chạy với `TZ=UTC`, không gọi mạng thật. Script cần site thật nằm riêng và không chạy trong `pnpm test`.

## Review Focus

Năm tình huống dưới đây dễ hỏng nhất và chưa có ở DoD. Mỗi tình huống có test ở task sở hữu code.

1. **`fn` chạy lại sau 412 phải thấy dữ liệu mới.** Lần chạy lại nhận `current` của writer kia, và bản ghi cuối chứa cả hai thay đổi. Test `retries fn on 412 with the other writer's state` (Task 5).
2. **Xóa giá trị và trường vắng mặt.** Graph bỏ hẳn trường rỗng khỏi response. Đặt `inMorning` về `null` phải xóa thật trên SharePoint. Trường vắng mặt đọc thành `null`, `0`, `false` hoặc `[]` theo kiểu. Test `clearing a punch sends null and reads back null` (Task 5), `missing fields decode to defaults` (Task 1).
3. **Biên ngày quanh nửa đêm giờ VN.** `listInRange('2026-12-01','2026-12-31')` lấy item `2026-11-30T17:00Z` và `2026-12-30T17:00Z`, không lấy `2026-12-31T17:00Z`. Test `date-only range bounds at VN midnight` (Task 4).
4. **Phân trang và ngưỡng 5.000.** Kết quả nhiều trang được gom đủ. Mọi truy vấn của mọi repo đều qua được chế độ strict của FakeGraph: list vượt ngưỡng và lọc trên cột chưa index thì lỗi. Test `follows nextLink until exhausted` (Task 4), `every repo query passes strict threshold mode` (Task 11).
5. **`append` thử lại 429 nhưng không thử lại 503, và lỗi giữa chừng.** 429 thì thử lại, 503 thì ném lỗi ngay mà không gửi lại, các dòng trước đó vẫn còn. Test `append retries 429 but not 503` (Task 7).

## Bảng DoD → task và test

| Mục DoD (roadmap mục 5, `sharepoint-store`) | Task | Test |
| :--- | :--- | :--- |
| Có repo cho mọi list ở design mục 6, đúng interface, có test trên Graph giả lập | 5–10, 11 | `src/data/contract.test.ts` (cùng bộ test hành vi chạy trên fake in-memory và repo thật trên FakeGraph), cộng test riêng của từng repo |
| 25 lượt ghi song song, cùng 1 bản ghi và 25 bản ghi khác nhau, không mất và không ghi đè | 6 | `src/data/concurrency.test.ts`: `25 lượt vào 1 bản ghi qua 2 instance giữ đủ 25 marker (seed %i)`, `tranh nhau tạo mới và tranh nhau cập nhật đều được giải quyết`, `25 lượt vào 25 bản ghi khi bị 429 dồn dập (seed %i)`, `bỏ If-Match thì kịch bản 2 instance mất marker (chứng minh test bắt được lỗi thật)` |
| Tạo mới bị lỗi trùng `Title`; cập nhật bị lỗi 412; gặp 429 có `Retry-After` | 2, 4, 5 | `tạo mới bị trùng Title thì đọc lại rồi cập nhật (status 400)` và `(status 409)`, `412 thì chạy lại fn với dữ liệu của writer kia`, `chờ đúng số giây của Retry-After rồi thành công` |
| Mỗi dòng `HR_Adjustment_Logs` có đủ trường, gồm giá trị cũ và mới | 7 | `append ghi đủ 9 cột rồi đọc lại đúng` |
| Provisioning chạy 2 lần trên `HR-Portal-Dev` không lỗi; schema đủ, index và unique đúng *(cần E1b)* | 12 (code và test trên FakeGraph), 14 (chạy thật) | **Treo.** Trên FakeGraph: `chạy lần hai không ghi gì; schema đủ list, index và unique`, `--check báo lệch, trả 1 và không ghi gì`. Trên site thật: các bước ở Task 14 |
| Smoke test trên `HR-Portal-Dev`: tạo, đọc, cập nhật kèm ETag 1 bản ghi *(cần E1b)* | 13 (code và test trên FakeGraph), 14 (chạy thật) | **Treo.** Trên FakeGraph: `smoke chạy đạt trên FakeGraph và dọn sạch dữ liệu thử`. Trên site thật: Task 14 |

## Cây file

```text
src/data/schema.ts                 khai báo 7 list + HR_Exports: cột, kiểu, index, unique, required, choices
src/data/codecs.ts                 codec theo kiểu cột; JSON có đánh dấu $date
src/data/graph/graph-client.ts     GraphClient, GraphError, thử lại, semaphore, phân trang
src/data/graph/token.ts            TokenProvider, createClientSecretTokenProvider
src/data/graph/fake-graph.ts       FakeGraph (chỉ dùng trong test và script test)
src/data/list-store.ts             ListStore: tra list, đọc theo Title, truy vấn, upsertByTitle
src/data/attendance-repo.ts        SharePointAttendanceRepo
src/data/request-repo.ts           SharePointRequestRepo
src/data/adjustment-log-repo.ts    SharePointAdjustmentLogRepo
src/data/reference-repos.ts        SharePointEmployeeRepo, SharePointLeaveRepo, SharePointHolidayRepo
src/data/bot-state-repo.ts         SharePointBotStateRepo
src/data/export-store.ts           SharePointExportStore
src/data/index.ts                  createSharePointRepos
src/data/testing/repo-contract.ts  bộ test hành vi dùng chung cho fake và repo thật
scripts/provision/provision.ts     CLI: provision | --check
scripts/provision/plan-schema.ts   hàm thuần: schema khai báo + schema đọc được → danh sách hành động
scripts/provision/smoke.ts         CLI smoke test trên site thật
scripts/provision/README.md        cách chạy trên site thật, các bước tay
```

Test đặt cạnh file nguồn (`*.test.ts`).

---

### Task 1: Schema và codec

**Files:**
- Create: `src/data/schema.ts`, `src/data/codecs.ts`, `src/data/schema.test.ts`, `src/data/codecs.test.ts`

**Interfaces:**
- Produces:
  - `type ColumnType = 'text' | 'note' | 'number' | 'boolean' | 'dateOnly' | 'dateTime' | 'choice' | 'multiChoice' | 'json'`
  - `interface ColumnSpec { name: string; field: string | null; type: ColumnType; choices?: readonly string[]; indexed?: boolean; unique?: boolean; required?: boolean }`. `field = null` nghĩa là cột chỉ để ghi, không ánh xạ vào trường của model (ví dụ `CreatedAt` của attendance, `Kind`).
  - `interface ListSpec { name: ListName; template: 'genericList' | 'documentLibrary'; title: { indexed: boolean; unique: boolean; required: boolean }; columns: readonly ColumnSpec[] }`
  - `type ListName = 'HR_Employees' | 'HR_Leaves' | 'HR_Holidays' | 'HR_Attendance_Records' | 'HR_Requests' | 'HR_Adjustment_Logs' | 'HR_Portal_State' | 'HR_Exports'`
  - `const SCHEMA: Record<ListName, ListSpec>`
  - `encodeField(col: ColumnSpec, value: unknown): unknown` (`null` vẫn giữ là `null` để xóa), `decodeField(col: ColumnSpec, raw: unknown): unknown` (`undefined` thành `null`/`0`/`false`/`[]`)
  - `encodeJson(value: unknown): string`, `decodeJson(text: string): unknown`, cùng `PAYLOAD_MAX_CHARS = 60_000`
- Index, unique và required theo design mục 6:
  - `HR_Attendance_Records`: `Title` (unique), `WorkDate`, `PersonnelID`.
  - `HR_Requests`: `Title` (unique), `WorkDate`, `PersonnelID`.
  - `HR_Adjustment_Logs`: `At`.
  - `HR_Leaves`: `Date`, `PersonnelID`. `HR_Holidays`: `Date`.
  - `HR_Portal_State`: `Title` (unique), `Kind`, `WorkDate`.
  - `HR_Employees`: `PersonnelID` và `Email` unique.
  - `Title` không bắt buộc ở 3 list HR nhập. `Unit` là `text`. `SourceAudit`, `Flags` là `multiChoice`. `Payload` là `json`. 4 list do bot ghi có thêm `CreatedAt` và `UpdatedAt`.

- [x] **Step 1:** Viết `schema.test.ts`:
  - `every P0 column maps to exactly one schema column`: với từng list, tập `field` khác `null` bằng đúng tập trường của model trong bảng cột → trường của P0, đã đổi `createdAt`/`updatedAt` theo D10. Danh sách trường kỳ vọng viết cứng trong test.
  - `indexes and unique match design section 6`: so với danh sách ở trên.
  - `every unique column is also indexed`.
  - `bot-written lists have CreatedAt and UpdatedAt`.
- [x] **Step 2:** Viết `codecs.test.ts`:
  - `dateOnly encodes VN midnight`: `encodeField(dateOnly,'2026-12-07')` → `'2026-12-06T17:00:00Z'`; decode `'2026-12-06T17:00:00Z'` → `'2026-12-07'`; decode `'2026-12-07T00:00:00Z'` (site để UTC) → `'2026-12-07'`.
  - `dateTime round-trips Date`.
  - `missing fields decode to defaults`: `undefined` → `null` (text, dateTime, choice), `0` (number), `false` (boolean), `[]` (multiChoice).
  - `multiChoice encodes as string array`.
  - `json round-trips every CardIntent variant`: với cả 8 biến thể, `decodeJson(encodeJson(x))` toEqual `x`, và `EXPLANATION.deadline` là `instanceof Date`.
  - `json leaves ISO-looking strings as strings`: `{ message: '2026-12-07T01:00:00Z' }` vẫn là chuỗi.
  - `json over PAYLOAD_MAX_CHARS throws`.
- [x] **Step 3:** Cài đặt. Thuật toán JSON:
  - Replacer kiểm tra `this[key] instanceof Date`, vì `toJSON` chạy trước replacer. Gặp `Date` thì trả `{ $date: iso }`.
  - Reviver gặp object có đúng một khóa `$date` thì trả `new Date(v.$date)`.
- [x] **Step 4:** Chạy `pnpm test src/data/schema.test.ts src/data/codecs.test.ts`. Kỳ vọng PASS.
- [x] **Step 5:** Commit `feat(data): add sharepoint schema and field codecs`.

### Task 2: Graph client

**Files:**
- Create: `src/data/graph/graph-client.ts`, `src/data/graph/token.ts`, `src/data/graph/graph-client.test.ts`

**Interfaces:**
- Produces:
  - `interface TokenProvider { getToken(): Promise<string> }`; `createClientSecretTokenProvider(entra: Config['entra']): TokenProvider`, dùng `ClientSecretCredential` với scope `https://graph.microsoft.com/.default`.
  - `type RetryPolicy = 'idempotent' | 'throttleOnly'`. `idempotent` thử lại 429 và 503; `throttleOnly` chỉ thử lại 429.
  - `interface GraphRequest { method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; path: string; body?: unknown; bytes?: Uint8Array; headers?: Record<string, string>; retry?: RetryPolicy }`. `retry` mặc định là `idempotent`.
  - `interface GraphResponse { status: number; headers: Headers; body: unknown }`
  - `class GraphError extends Error { status: number; code: string | null; body: unknown }`
  - `interface GraphClientOptions { fetch: typeof fetch; token: TokenProvider; clock: Clock; sleep: (ms: number) => Promise<void>; maxConcurrent?: number /* 6 */; maxAttempts?: number /* 5 */; timeoutMs?: number /* 30000 */ }`
  - `class GraphClient { constructor(o: GraphClientOptions); send(r: GraphRequest): Promise<GraphResponse>; listAll(path: string): Promise<unknown[]> }`. `send` ném `GraphError` khi status ≥ 400 (đã thử lại theo policy). `listAll` đi theo `@odata.nextLink`.
  - `retryDelayMs(headers: Headers, attempt: number, now: Date): number`. `Retry-After` là số giây hoặc HTTP-date. Thiếu header thì chờ 1, 2, 4, 8 giây.

- [x] **Step 1:** Viết test với `fetch` giả theo kịch bản (chưa dùng FakeGraph):
  - `waits Retry-After seconds then succeeds`: 429 kèm `Retry-After: 2`, rồi 200 → `sleep` được gọi với `2000`, tổng 2 lần `fetch`.
  - `Retry-After as HTTP-date uses clock`.
  - `503 retried for idempotent, not for throttleOnly`: với `throttleOnly`, 503 ném `GraphError` sau đúng 1 lần `fetch`.
  - `gives up after maxAttempts with GraphError(429)`.
  - `500 and timeout are not retried`.
  - `never more than maxConcurrent requests in flight`: 20 request với `maxConcurrent = 6`, `fetch` giả đếm số request đang chạy, đỉnh bằng 6.
  - `sends bearer token and JSON body`.
  - `follows nextLink until exhausted`: 3 trang → đủ item theo thứ tự.
- [x] **Step 2:** Cài đặt. Timeout dùng `AbortSignal.timeout`. Semaphore viết tay (khoảng 15 dòng), không thêm dependency.
- [x] **Step 3:** Chạy `pnpm test src/data/graph/graph-client.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(data): add graph client with throttling retry`.

### Task 3: FakeGraph

**Files:**
- Create: `src/data/graph/fake-graph.ts`, `src/data/graph/fake-graph.test.ts`

**Interfaces:**
- Produces:
  - `interface FakeGraphOptions { seed?: number; pageSize?: number /* 100 */; listViewThreshold?: number /* 5000 */; duplicateStatus?: 400 | 409 /* 400 */; supportsMultiChoice?: boolean /* true */; supportsTitlePatch?: boolean /* true */; siteUtcOffsetMinutes?: number /* 420 */ }`
  - `class FakeGraph { constructor(o?: FakeGraphOptions); fetch: typeof fetch; requests: { method: string; path: string; headers: Record<string,string> }[]; failNext(match: { method?: string; pathIncludes?: string }, response: { status: number; retryAfter?: number }, times?: number): void; beforeNext(match: { method?: string; pathIncludes?: string }, hook: () => Promise<void>): void /* chạy hook ngay trước khi xử lý request khớp, một lần */; seedItems(list: string, fields: Record<string, unknown>[]): void; hrEnterDate(date: LocalDate): string /* giá trị UI ghi theo múi giờ của site */ }`
- Phạm vi giả lập: chỉ những route mà repo và provisioning dùng.
  - `sites/{id}/lists`: GET, lọc theo `displayName`; POST.
  - `lists/{id}/columns`: GET, POST, PATCH.
  - `lists/{id}/items?$expand=fields&$filter&$top`: GET, phân trang qua `nextLink`.
  - `lists/{id}/items`: POST.
  - `items/{id}`: GET. `items/{id}/fields`: PATCH với `If-Match`.
  - `lists/{id}/drive`: GET. `drives/{id}/root:/{name}:/content?@microsoft.graph.conflictBehavior=fail`: PUT.
- Hành vi:
  - ETag dạng `"{guid},{version}"`, version tăng sau mỗi lần ghi. Sai ETag thì 412.
  - Trùng giá trị ở cột unique thì trả `duplicateStatus`, body chứa "duplicate values".
  - `$filter` chỉ nhận tập con: `fields/X eq|ge|gt|le|lt '…'` nối bằng `and`.
  - Lọc trên cột chưa index thì 400. Lọc không có cột index nào khi list vượt `listViewThreshold` thì 500, thông báo "exceeds the list view threshold".
  - Trường `null` hoặc rỗng không xuất hiện trong response.
  - Mỗi request chờ một số tick ngẫu nhiên theo `seed` **lúc vừa tới**, trước khi được xử lý. Nhờ vậy GET và PATCH của các client xen nhau. Trong một request thì "kiểm ETag rồi ghi" và "kiểm unique rồi thêm" chạy liền, không có `await` ở giữa, giống SharePoint.
  - Cột multi-choice làm tay: định nghĩa cột đọc về **không có facet kiểu nào**, đúng như ghi chú ở trang `columnDefinition`. Khi `supportsMultiChoice: false`, cột do Graph tạo chỉ giữ giá trị đầu tiên của mảng.
  - Hook của `beforeNext` bị gỡ ra trước khi chạy, nên request do chính hook gửi không kích hoạt lại hook.

- [x] **Step 1:** Viết test cho fake:
  - `enforces unique Title with duplicateStatus`.
  - `PATCH with stale If-Match returns 412 and does not write`.
  - `two concurrent PATCHes with one ETag: one 200, one 412`.
  - `two concurrent POSTs with one Title: one created, one duplicate`.
  - `filter on non-indexed column returns 400`.
  - `strict threshold rejects unindexed listing over threshold`.
  - `null fields are omitted from responses`.
  - `failNext injects 429 with Retry-After once`.
  - `beforeNext runs the hook once before the matching request`.
  - `upload with conflictBehavior=fail returns 409 on existing name`.
- [x] **Step 2:** Cài đặt.
- [x] **Step 3:** Chạy `pnpm test src/data/graph/fake-graph.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `test(data): add in-process fake graph for sharepoint lists`.

### Task 4: `ListStore`

**Files:**
- Create: `src/data/list-store.ts`, `src/data/list-store.test.ts`

**Interfaces:**
- Produces:
  - `interface StoredItem { itemId: string; etag: string; fields: Record<string, unknown> /* đã decode */ }`
  - `class ConcurrencyError extends Error` (vòng ghi vượt `MAX_WRITE_ATTEMPTS = 10`)
  - `resolveListIds(graph: GraphClient, siteId: string): Promise<Record<ListName, string>>`. Thiếu list thì ném lỗi, nêu tên list.
  - `class ListStore { constructor(graph: GraphClient, siteId: string, listId: string, spec: ListSpec); findByTitle(title: string): Promise<StoredItem | null>; queryDateRange(column: string, from: LocalDate, to: LocalDate, extra?: { column: string; eq: string }): Promise<StoredItem[]>; queryEq(column: string, value: string): Promise<StoredItem[]>; listAll(): Promise<StoredItem[]>; create(fields: Record<string, unknown>, retry?: RetryPolicy): Promise<StoredItem>; upsertByTitle(title: string, fn: (current: StoredItem | null) => Record<string, unknown> | null): Promise<StoredItem> }`. `fn` trả `null` nghĩa là không ghi gì.
- Thuật toán `upsertByTitle` (tối đa `MAX_WRITE_ATTEMPTS` vòng):
  1. `current = findByTitle(title)`, rồi `next = fn(current)`. Nếu `next === null` thì trả `current`.
  2. Nếu `current === null` thì POST. Lỗi bất kỳ ≥ 400 khác 429 thì `findByTitle` lại. Thấy item thì coi là trùng `Title` và quay lại bước 1; không thấy thì ném lỗi gốc. Cách này không phụ thuộc mã lỗi trùng.
  3. Nếu không, PATCH `items/{itemId}/fields`, chỉ gửi các cột khác `current`, kèm `If-Match: current.etag`. Gặp 412 thì quay lại bước 1.

- [x] **Step 1:** Viết test trên FakeGraph:
  - `resolveListIds fails naming the missing list`.
  - `date-only range bounds at VN midnight` (Review Focus 3).
  - `follows nextLink until exhausted` với `pageSize = 3` và 10 item (Review Focus 4).
  - `duplicate Title on create re-reads and updates (status 400 and 409)`: chạy với cả `duplicateStatus` 400 và 409. `beforeNext({ method: 'POST' }, seed item cùng Title)` → POST bị trùng, store đọc lại rồi PATCH lên item đã có; cuối cùng chỉ có 1 item, mang giá trị của `fn` áp lên item đã seed.
  - `PATCH sends only changed columns and always If-Match`: đọc `requests`, mọi PATCH đều có header `If-Match`.
  - `fn returning null makes no write`.
  - `gives up with ConcurrencyError after 10 conflicting attempts`.
- [x] **Step 2:** Cài đặt.
- [x] **Step 3:** Chạy `pnpm test src/data/list-store.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(data): add list store with etag write loop`.

### Task 5: `SharePointAttendanceRepo`

**Files:**
- Create: `src/data/attendance-repo.ts`, `src/data/attendance-repo.test.ts`, `src/data/testing/repo-contract.ts`, `src/data/contract.test.ts`

**Interfaces:**
- Consumes: `AttendanceRepo` (`src/shared/ports/repos.ts`), `KeyedQueue`, `Clock`.
- Produces:
  - `class SharePointAttendanceRepo implements AttendanceRepo { constructor(store: ListStore, clock: Clock) }`
  - `mutate` = `queue.run(recordId, () => store.upsertByTitle(recordId, …))`:
    - Mỗi lần thử, decode `current` rồi gọi `fn`.
    - `fn` trả `recordId` khác thì ném lỗi.
    - Bản ghi không đổi thì trả `null` (không ghi).
    - Ghi kèm `UpdatedAt = clock.now()`, và `CreatedAt` khi tạo mới.
  - `listInRange` lọc trên `WorkDate`. `get` đọc theo `Title`.
  - `describeAttendanceRepoContract(make: () => Promise<AttendanceRepo>)` và các hàm tương tự cho 6 repo còn lại, trong `testing/repo-contract.ts`. Các hàm này chứa đúng các ca test của `in-memory-repos.test.ts` nhưng chỉ dùng API của port.

- [x] **Step 1:** Viết `repo-contract.ts` cho attendance: ghi rồi đọc lại đúng, kể cả `Date` và mảng; `listInRange` lấy cả hai đầu; `fn` ném lỗi thì bản ghi giữ nguyên và lượt sau vẫn chạy; `fn` sửa thẳng `current` không ảnh hưởng; RecordID khác thì bị từ chối.
- [x] **Step 2:** `contract.test.ts` chạy bộ test này 2 lần: trên `createInMemoryRepos` và trên `createSharePointRepos(FakeGraph)` (Task 11). Trong lúc chờ Task 11, dựng tạm repo trực tiếp.
- [x] **Step 3:** Viết `attendance-repo.test.ts`:
  - `retries fn on 412 with the other writer's state` (Review Focus 1): `beforeNext({ method: 'PATCH' }, () => repoB.mutate(... inAfternoon ...))`, tức là B ghi sau khi A đọc và trước khi PATCH của A tới. Lần gọi `fn` thứ 2 của A nhận `current.inAfternoon` khác `null`; bản ghi cuối có cả `inMorning` của A lẫn `inAfternoon` của B.
  - `clearing a punch sends null and reads back null` (Review Focus 2).
  - `writes CreatedAt once and UpdatedAt from clock`: tua `FakeClock`, `CreatedAt` giữ nguyên, `UpdatedAt` đổi.
  - `unit snapshot is not rewritten`: `fn` giữ `unit` cũ thì không có PATCH cho `Unit`.
- [x] **Step 4:** Cài đặt.
- [x] **Step 5:** Chạy `pnpm test src/data/attendance-repo.test.ts src/data/contract.test.ts`. Kỳ vọng PASS.
- [x] **Step 6:** Commit `feat(data): add sharepoint attendance repo`.

### Task 6: Test 25 lượt ghi song song

**Files:**
- Create: `src/data/concurrency.test.ts`

**Interfaces:**
- Consumes: `SharePointAttendanceRepo`, `FakeGraph` có `seed` cố định.

- [x] **Step 1:** Viết test:
  - `25 writes to one record across 2 repo instances keep all 25 markers`:
    - 2 instance repo (2 `KeyedQueue` riêng) dùng chung 1 FakeGraph, tức là xếp hàng trong bộ nhớ không che được xung đột.
    - Chạy 25 lượt `mutate` cùng RecordID, lượt `i` vào instance `i % 2`. Mỗi lượt thêm marker `M<i>` vào `clickUpTasks` (dòng mới) và cộng `lateMinutes += 1`.
    - Kỳ vọng: bản ghi cuối có đủ 25 marker khác nhau, `lateMinutes = 25`, và list chỉ có 1 item.
    - Chạy với 5 giá trị `seed` (`test.each`).
  - `forced create race and 412 both resolve`: test cố định, không phụ thuộc seed. Dùng `beforeNext` làm rào: lượt đầu của A và B cùng thấy `null` rồi cùng POST (một bên bị trùng), sau đó A và B cùng đọc một ETag rồi cùng PATCH (một bên nhận 412). Kỳ vọng: `requests` có đúng 1 lần tạo bị trùng và ít nhất 1 lần 412, và bản ghi cuối có marker của cả hai.
  - `25 writes to one record in one instance stay serialized`: 1 instance, kỳ vọng như test đầu, và không có 412 nào.
  - `25 writes to 25 records under 429 bursts`: 25 RecordID khác nhau, `failNext` bơm 429 kèm `Retry-After: 1` cho 10 request. Kỳ vọng: đủ 25 item, mỗi item đúng `personnelId` và đúng mốc của mình. Chạy với 5 `seed`.
  - `without If-Match the 2-instance test loses markers`: bọc `fake.fetch` để xóa header `If-Match` khỏi mọi PATCH, rồi chạy kịch bản 2 instance với `seed` cố định. Kỳ vọng thiếu ít nhất 1 marker. Test này chứng minh test chính bắt được lỗi thật (DoD "test phải đỏ khi bỏ `If-Match`") và chạy thường trực.
- [x] **Step 2:** Chạy `pnpm test src/data/concurrency.test.ts`. Kỳ vọng PASS.
- [x] **Step 3:** Commit `test(data): prove 25 concurrent attendance writes lose nothing`.

### Task 7: `SharePointAdjustmentLogRepo`

**Files:**
- Create: `src/data/adjustment-log-repo.ts`, `src/data/adjustment-log-repo.test.ts`

**Interfaces:**
- Produces: `class SharePointAdjustmentLogRepo implements AdjustmentLogRepo { constructor(store: ListStore, clock: Clock) }`.
  - `append` POST lần lượt từng dòng với `retry: 'throttleOnly'`, `Title = recordId`, cộng `CreatedAt` và `UpdatedAt`.
  - Lỗi ở dòng thứ k thì ném lỗi; các dòng trước k vẫn đã ghi.
  - `listInRange` lọc trên `At`, biên theo giờ VN.

- [x] **Step 1:** Thêm phần log vào `repo-contract.ts`: lọc theo ngày giờ VN của `at`, `2026-12-07T16:59Z` nằm trong ngày 07/12, `17:00Z` thì không.
- [x] **Step 2:** Viết test:
  - `append writes all 9 columns and reads them back`: một entry có đủ `at`, `actor`, `subject`, `source`, `recordId`, `field`, `oldValue`, `newValue`, `reason`; một entry có `oldValue = null` và `reason = null`. Đọc lại toEqual (trừ `id`).
  - `append retries 429 but not 503` (Review Focus 5): bơm 429 một lần vào POST thứ nhất thì dòng vẫn được ghi; bơm 503 vào POST thứ 2 trong 3 dòng thì `append` reject, chỉ có dòng 1 được ghi, và trong `requests` có đúng 1 POST cho dòng 2.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy `pnpm test src/data/adjustment-log-repo.test.ts src/data/contract.test.ts`. Kỳ vọng PASS.
- [x] **Step 5:** Commit `feat(data): add sharepoint adjustment log repo`.

### Task 8: `SharePointRequestRepo`

**Files:**
- Create: `src/data/request-repo.ts`, `src/data/request-repo.test.ts`

**Interfaces:**
- Produces: `class SharePointRequestRepo implements RequestRepo { constructor(store: ListStore, clock: Clock) }`.
  - `create` = `queue.run(requestId, upsertByTitle)` với `fn`:
    - chưa có → bản mới, `CreatedAt = clock.now()`;
    - có và là `OT` ở trạng thái `Từ chối` → ghi đè theo contract, giữ `CreatedAt`;
    - còn lại → `null` (trả đơn đã có).
  - `mutate`: đơn không tồn tại thì reject.
  - `listInRange` lọc trên `WorkDate`.

- [x] **Step 1:** Thêm phần requests vào `repo-contract.ts`: create trùng trả đơn đã có; mở lại đơn OT; đơn `NO_LOGWORK` bị từ chối thì create lại vẫn trả đơn cũ; mutate đơn không tồn tại thì reject.
- [x] **Step 2:** Viết test:
  - `concurrent create from 2 instances yields one request`.
  - `createdAt comes from CreatedAt column, not Created`: FakeGraph đặt `Created` khác `CreatedAt`, đọc ra phải là `CreatedAt`.
  - `mutate uses If-Match and survives 412`.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy `pnpm test src/data/request-repo.test.ts src/data/contract.test.ts`. Kỳ vọng PASS.
- [x] **Step 5:** Commit `feat(data): add sharepoint request repo`.

### Task 9: Repo dữ liệu nền

**Files:**
- Create: `src/data/reference-repos.ts`, `src/data/reference-repos.test.ts`

**Interfaces:**
- Produces: `SharePointEmployeeRepo`, `SharePointLeaveRepo`, `SharePointHolidayRepo`, đều theo dạng `constructor(store: ListStore, warn: (message: string) => void)`. Mỗi item được validate bằng zod sau khi decode; item sai thì bỏ qua và gọi `warn` (C23).

- [x] **Step 1:** Thêm phần employees, leaves, holidays vào `repo-contract.ts`: đọc lại đúng dữ liệu đã seed; `listInRange` lấy cả hai đầu. Phía fake seed bằng `seed`, phía thật bằng `FakeGraph.seedItems`. Contract nhận một hàm `seed` để hai phía dùng chung.
- [x] **Step 2:** Viết test:
  - `skips invalid employee rows and warns`: 3 dòng, một dòng thiếu `PersonnelID`, một dòng `Role = 'HR'` → `list()` trả 1 người, `warn` được gọi 2 lần, mỗi lần có item ID.
  - `returns inactive employees too`.
  - `HR-entered dates read back as the typed date`: seed bằng `hrEnterDate('2026-12-07')` với `siteUtcOffsetMinutes` là 420 và 0 → đọc ra `'2026-12-07'` ở cả hai trường hợp.
  - `empty Unit and EndDate decode to null`.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy `pnpm test src/data/reference-repos.test.ts src/data/contract.test.ts`. Kỳ vọng PASS.
- [x] **Step 5:** Commit `feat(data): add sharepoint employee, leave, holiday repos`.

### Task 10: `SharePointBotStateRepo` và `SharePointExportStore`

**Files:**
- Create: `src/data/bot-state-repo.ts`, `src/data/export-store.ts` và test của từng file

**Interfaces:**
- Produces:
  - `class SharePointBotStateRepo implements BotStateRepo { constructor(store: ListStore, clock: Clock) }`
    - `upsertConversation`/`putCard` = `queue.run(Title, upsertByTitle)`, với `Title` là `CONV-<aadObjectId>` hoặc `key`, ghi `Kind` tương ứng.
    - `getConversation`/`getCard` đọc theo `Title`.
    - `listConversations` = `queryEq('Kind','CONVERSATION')`.
    - `listCards(workDate)` = `queryDateRange('WorkDate', d, d, { column: 'Kind', eq: 'CARD' })`.
    - `Payload` dùng codec `json`.
  - `class SharePointExportStore implements ExportStore { constructor(graph: GraphClient, siteId: string, exportsListId: string) }`
    - `save` lấy drive của `HR_Exports`, rồi PUT nội dung với `conflictBehavior=fail`.
    - 409 thì ném `ExportNameConflictError(fileName)`.
    - Trả `{ url: driveItem.webUrl }`.

- [x] **Step 1:** Thêm phần bot state vào `repo-contract.ts`: `putCard` cùng key ghi đè; `upsertConversation` theo `aadObjectId`; `getConversation` trả entry hoặc `null` (D7); `listCards` chỉ trả thẻ của ngày đó.
- [x] **Step 2:** Viết test:
  - `card intent Date fields survive SharePoint round-trip`: `putCard` với intent `EXPLANATION` → `getCard(...).intent.deadline` là `instanceof Date` và đúng giá trị.
  - `listConversations does not return CARD items`.
  - `updatedAt comes from UpdatedAt and clock`.
  - `save returns webUrl and stores bytes`.
  - `save with existing name throws ExportNameConflictError and keeps old file`.
- [x] **Step 3:** Cài đặt.
- [x] **Step 4:** Chạy `pnpm test src/data/bot-state-repo.test.ts src/data/export-store.test.ts src/data/contract.test.ts`. Kỳ vọng PASS.
- [x] **Step 5:** Commit `feat(data): add sharepoint bot state repo and export store`.

### Task 11: `createSharePointRepos`

**Files:**
- Create: `src/data/index.ts`, `src/data/index.test.ts`
- Modify: `src/data/contract.test.ts` (dùng factory thay cho repo dựng tạm)

**Interfaces:**
- Produces:
  - `interface SharePointDeps { graph: GraphClient; siteId: string; clock: Clock; warn: (message: string) => void }`
  - `createSharePointRepos(d: SharePointDeps): Promise<{ employees: EmployeeRepo; leaves: LeaveRepo; holidays: HolidayRepo; attendance: AttendanceRepo; requests: RequestRepo; logs: AdjustmentLogRepo; botState: BotStateRepo; exportStore: ExportStore }>`. Hàm gọi `resolveListIds` một lần; site thiếu list thì reject, để service không khởi động.
  - `createGraphClient(config: Config, clock: Clock): GraphClient` (dùng `fetch` thật, `setTimeout` cho `sleep`).

- [x] **Step 1:** Viết test:
  - `rejects when a list is missing`.
  - `every repo query passes strict threshold mode` (Review Focus 4): FakeGraph với `listViewThreshold = 20`, seed 30 item cho mỗi list, rồi gọi mọi hàm đọc của mọi repo. Kỳ vọng không lỗi; `employees.list()` đi qua phân trang.
- [x] **Step 2:** Cài đặt; chuyển `contract.test.ts` sang dùng factory.
- [x] **Step 3:** Chạy `pnpm test src/data`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(data): add sharepoint repos factory`.

### Task 12: Script provisioning

**Files:**
- Create: `scripts/provision/plan-schema.ts`, `scripts/provision/provision.ts`, `scripts/provision/provision.test.ts`, `scripts/provision/README.md`

**Interfaces:**
- Produces:
  - `type ProvisionAction = { kind: 'createList'; list: ListName } | { kind: 'createColumn'; list: ListName; column: ColumnSpec } | { kind: 'patchColumn'; list: ListName; column: string; patch: { indexed?: boolean; enforceUniqueValues?: boolean; required?: boolean; choices?: string[] } } | { kind: 'manual'; list: ListName; column: string; instruction: string } | { kind: 'typeMismatch'; list: ListName; column: string; expected: ColumnType; actual: string }`
  - `planSchema(desired: typeof SCHEMA, actual: ActualSchema): ProvisionAction[]` (hàm thuần; không bao giờ sinh hành động xóa)
  - `readActualSchema(graph, siteId): Promise<ActualSchema>`
  - `runProvision(o: { graph: GraphClient; siteId: string; check: boolean; out: (line: string) => void }): Promise<0 | 1 | 2>`. 0 = khớp schema; 1 = `--check` thấy lệch hoặc gặp `typeMismatch`; 2 = còn bước phải làm tay.
  - CLI: `tsx scripts/provision/provision.ts [--check]`. Script tự đọc 4 biến `ENTRA_*` và `SHAREPOINT_SITE_ID` bằng một schema zod nhỏ, không gọi `loadConfig`.
- Multi-choice và `Title`:
  - Graph v1.0 không có cờ nào cho biết cột có chọn được nhiều giá trị hay không. Vì vậy script kiểm tra cột `multiChoice` **bằng hành vi**, không bằng định nghĩa cột:
    - tạo 1 item probe (`Title = PROVISION-PROBE`);
    - ghi 2 giá trị vào cột đó rồi đọc lại;
    - xóa item probe.

    Đọc lại đủ 2 giá trị thì cột đạt. Cột không có facet kiểu nào (cột làm tay) thì không bị coi là `typeMismatch`; kết quả chỉ dựa vào probe.
  - Cột chưa có thì tạo bằng Graph (`choice`, `displayAs: 'checkBoxes'`), rồi probe. Probe không đạt thì sinh `manual`. Hướng dẫn gồm: **xóa cột single-choice mà script vừa tạo**, rồi tạo lại đúng tên với "Allow multiple selections". Script không tự xóa cột, nên bước xóa do chủ site làm.
  - PATCH `Title` bị từ chối cũng sinh `manual`.
  - Lần chạy sau, cột đã đúng thì không còn `manual`.

- [x] **Step 1:** Viết test:
  - `planSchema on empty site creates every list and column`.
  - `second run makes no writes`: chạy `runProvision` 2 lần trên cùng FakeGraph; lần 2 trả 0 và `requests` của lần 2 chỉ có GET.
  - `fixes drift by patching index and unique`: xóa index `WorkDate` trong fake, chạy lại, có đúng 1 PATCH.
  - `adds missing choices without removing extra ones`.
  - `--check reports drift and exits 1 without writing`.
  - `type mismatch is reported, not altered`.
  - `multi-choice unsupported stops with manual instruction and exit 2`: `supportsMultiChoice: false` → trả 2, output có tên cột `SourceAudit` và `Flags` cùng bước xóa rồi tạo lại.
  - `hand-made multi-choice column without type facet passes`: giả lập chủ site đã tạo tay (cột không có facet) → chạy lại trả 0, không có `typeMismatch`, và item probe đã bị xóa.
  - `Title patch unsupported yields manual step`.
- [x] **Step 2:** Cài đặt. README ghi cách chạy, role cần có (`fullcontrol` lúc provisioning), và từng bước làm tay.
- [x] **Step 3:** Chạy `pnpm test scripts/provision/provision.test.ts && pnpm typecheck && pnpm lint`. Kỳ vọng sạch.
- [x] **Step 4:** Commit `feat(provision): add idempotent sharepoint provisioning script`.

### Task 13: Smoke test

**Files:**
- Create: `scripts/provision/smoke.ts`, `scripts/provision/smoke.test.ts`

**Interfaces:**
- Produces: `runSmoke(o: { graph: GraphClient; siteId: string; clock: Clock; out: (line: string) => void }): Promise<SmokeReport>`, với `SmokeReport = { ok: boolean; steps: { name: string; ok: boolean; detail: string }[] }`. CLI: `tsx scripts/provision/smoke.ts`.
- Các bước. Dùng ngày `2000-01-01`, không dùng năm 1900, vì với năm 1900, `instantAt('1900-01-01','00:00')` ra `1899-12-31T16:53:30Z` (múi giờ lịch sử +07:06:30), không phải +07:00. Dùng RecordID `ATT-20000101-SMOKE` và key `CARD-2000-01-01-CHECK_IN-Chiều-SMOKE`, có dấu tiếng Việt như khóa thật:
  1. `mutate` tạo bản ghi, `get` đọc lại khớp từng trường.
  2. `mutate` cập nhật; có PATCH kèm `If-Match`.
  3. PATCH bằng ETag cũ → 412.
  4. POST trùng `Title` → in ra status và body thật.
  5. In giá trị thô của `WorkDate` vừa ghi.
  6. `attendance.listInRange('2000-01-01','2000-01-01')` trả đúng bản ghi smoke. Đây là `$filter` theo khoảng ngày thật trên site.
  7. Ghi rồi đọc `SourceAudit` có 2 giá trị.
  8. `putCard` với `deadline` rồi `getCard`. `listCards('2000-01-01')` có thẻ đó, `listConversations()` không có. Đây là `$filter` theo `Kind` và `WorkDate` thật.
  9. `exportStore.save('SMOKE-20000101.xlsx', 3 byte)` trả `webUrl`. Gọi lại cùng tên thì ném `ExportNameConflictError`.
  10. Đọc 1 item `HR_Holidays` do người nhập tay, nếu có, và in giá trị thô cùng ngày đọc được.
  11. In định nghĩa cột `SourceAudit` mà Graph trả về, để ghi lại cách Graph mô tả cột multi-choice làm tay.
  12. Xóa các item và file smoke vừa tạo.

- [x] **Step 1:** Viết `smoke passes against FakeGraph`: mọi bước `ok`, và sau khi chạy không còn item hay file smoke nào.
- [x] **Step 2:** Cài đặt.
- [x] **Step 3:** Chạy `pnpm test scripts/provision/smoke.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(provision): add sharepoint smoke test script`.

### Task 14: Chạy trên `HR-Portal-Dev` *(cần E1b)*

Treo cho tới khi IT đã consent, cấp `Sites.Selected` role `fullcontrol` trên `HR-Portal-Dev`, và đặt Regional Settings là UTC+07:00.

- [ ] **Step 1:** Điền `.env` (không commit). Chạy `tsx scripts/provision/provision.ts`.
  - Trả 2 thì nhờ chủ site làm các bước `manual` trong README, rồi chạy lại.
  - Kỳ vọng cuối cùng: trả 0.
- [ ] **Step 2:** Chạy lại `tsx scripts/provision/provision.ts`. Kỳ vọng trả 0 và log chỉ có GET.
- [ ] **Step 3:** Chạy `tsx scripts/provision/provision.ts --check`. Kỳ vọng trả 0, in ra đủ list và cột, `WorkDate`/`PersonnelID` đã index, `Title` đã unique.
- [ ] **Step 4:** Nhờ HR nhập 1 ngày lễ thử trên giao diện. Chạy `tsx scripts/provision/smoke.ts`. Kỳ vọng mọi bước `ok`. Ghi lại:
  - status và body thật của lỗi trùng `Title`;
  - giá trị thô của cột Date-only;
  - ngày đọc được từ item HR nhập;
  - định nghĩa cột multi-choice mà Graph trả về.

  Nếu lỗi trùng không phải 400 thì đổi `duplicateStatus` mặc định của FakeGraph cho khớp.
- [ ] **Step 5:** IT hạ role về `write`. Chạy lại smoke. Kỳ vọng vẫn `ok`, tức là lúc chạy thật không cần `fullcontrol`.
- [ ] **Step 6:** Ghi bằng chứng (output, link item) vào Kết quả DoD. Sai khác nào so với FakeGraph thì sửa fake và test tương ứng.

### Task 15: Kiểm tra cuối

- [x] **Step 1:** Chạy `pnpm test && pnpm typecheck && pnpm lint`. Kỳ vọng sạch.
- [x] **Step 2:** Chạy `grep -rnE "\.(skip|todo|only)\(" src/data scripts/provision`. Kỳ vọng không ra dòng nào.
- [x] **Step 3:** Chạy `grep -rn "HonorNonIndexedQueries" src/data`. Kỳ vọng không ra dòng nào.
- [x] **Step 4:** Điền phần Kết quả DoD.

---

## Giả định

- Mã lỗi khi trùng `Title` chưa xác minh (có thể là 400 hoặc 409). Code nhận ra trùng bằng cách đọc lại, không dựa vào mã lỗi, và FakeGraph được test với cả hai mã.
- `If-Match` dùng `@odata.etag` của listItem đọc qua `GET items/{id}?$expand=fields`. Xác minh ở Task 14 bước 3 của smoke.
- Ghi multi-choice qua Graph cần chú thích `"<Cột>@odata.type": "Collection(Edm.String)"`. Xác minh ở bước 6 của smoke.
- `Payload` tối đa `PAYLOAD_MAX_CHARS = 60_000` ký tự, để dưới giới hạn khoảng 63.999 ký tự của cột Multiple lines of text. `REPORT` lớn hơn thì `putCard` ném lỗi, để không ghi nửa chừng.
- Một truy vấn theo khoảng ngày phải trả về dưới 5.000 item. Các khoảng đang dùng (tối đa khoảng 2 tháng) cho dưới 1.200 item ở `HR_Attendance_Records`.
- `AdjustmentLogRepo.listInRange` lọc theo `At` như contract. Sheet `Nhat_Ky_Dieu_Chinh` cần lọc theo ngày của RecordID (design mục 12), nên `reports-export` phải gọi với khoảng `At` rộng hơn (từ đầu tháng tới hiện tại) rồi tự lọc.
- `HR_Exports` dùng drive của chính thư viện đó; file nằm ở thư mục gốc.
- Lần ghi đã vào SharePoint nhưng response trả 429/503 rồi được thử lại: POST trùng thì bị coi là trùng `Title`, PATCH thì nhận 412. Cả hai trường hợp đều đọc lại và chạy `fn` trên chính kết quả của mình. Với `fn` đặt giá trị tuyệt đối (ghi mốc giờ) thì không sao. Với `fn` cộng dồn thì bị cộng 2 lần. Hai mã này thường có nghĩa là request bị từ chối trước khi xử lý, nên em chấp nhận rủi ro này. Nơi gọi nên viết `fn` dạng đặt giá trị.
- Mặc định của cột Yes/No gửi qua Graph là `defaultValue: { value: '1' }` (SharePoint lưu Yes/No là `1`/`0`). Chưa xác minh Graph nhận `'1'` hay `'true'`; smoke không kiểm, phải kiểm tay trên site thật (bước 3 của "Việc còn phải chạy trên `HR-Portal-Dev`").
- Tên test viết tiếng Việt, thống nhất với `src/shared/` (lead chốt ở `p1-decisions.md` phần J). Bảng DoD ở trên dùng tên thật; tên tiếng Anh trong các task và Review Focus giữ nguyên để tra cứu.

## Kết quả DoD

Nhánh `sharepoint-store-p1`, cắt từ `b8560b4`. Lệnh chạy trong worktree sau `pnpm install --frozen-lockfile`:

- `pnpm test`: 30 file, 179 test, tất cả đạt. Riêng `src/data` và `scripts/provision`: 16 file, 123 test. Cùng phần này chạy với `TZ=America/Los_Angeles` và `TZ=Asia/Ho_Chi_Minh` cũng đạt.
- `pnpm typecheck`: không lỗi.
- `pnpm lint`: không lỗi.
- `grep -rnE "\.(skip|todo|only)\(" src/data scripts/provision`: không ra dòng nào.
- `grep -rn "HonorNonIndexedQueries" src/data`: không ra dòng nào.

Mọi bằng chứng bên dưới chạy trên FakeGraph. Chưa có lệnh nào gọi Graph thật.

### Roadmap mục 5, `sharepoint-store`

| Mục DoD | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Repo cho mọi list ở design mục 6, đúng interface, có test trên Graph giả lập | **Đạt** (trên FakeGraph) | `src/data/contract.test.ts` chạy cùng một bộ test hành vi (`src/data/testing/repo-contract.ts`, 20 ca) trên fake in-memory và trên `createSharePointRepos` qua FakeGraph. Gồm 7 repo và `ExportStore` (`save trả url và lưu đúng nội dung`, `save trùng tên thì reject ExportNameConflictError và giữ file cũ`); `export-store.test.ts` kiểm thêm phần riêng của SharePoint (`webUrl`, drive chỉ tra một lần). `index.test.ts` > `mọi truy vấn của mọi repo qua được chế độ ngưỡng nghiêm ngặt` kiểm rằng chỉ `HR_Employees` được liệt kê không lọc |
| 25 lượt ghi song song, cùng 1 bản ghi và 25 bản ghi khác nhau, không mất, không ghi đè | **Đạt** (trên FakeGraph) | `concurrency.test.ts`, 13 test: 2 instance (hàng đợi và GraphClient riêng) × 5 seed, mỗi seed khẳng định có xung đột thật (trùng `Title` hoặc 412) và đủ 25 marker; ca ép tranh tạo mới rồi tranh cập nhật (đúng 1 POST trùng, ≥1 lần 412); 25 bản ghi khác nhau dưới 10 lần 429 × 5 seed; ca đối chứng bỏ `If-Match` thì mất marker |
| Tạo mới bị lỗi trùng `Title`; cập nhật bị lỗi 412; gặp 429 có `Retry-After` | **Đạt** (trên FakeGraph) | `list-store.test.ts` > `tạo mới bị trùng Title thì đọc lại rồi cập nhật (status 400)` và `(status 409)`; `attendance-repo.test.ts` > `412 thì chạy lại fn với dữ liệu của writer kia`; `request-repo.test.ts` > `mutate kèm If-Match và vượt qua 412`; `graph-client.test.ts` > `chờ đúng số giây của Retry-After rồi thành công`, `Retry-After dạng HTTP-date tính theo clock` |
| Mỗi dòng `HR_Adjustment_Logs` có đủ trường, gồm giá trị cũ và mới | **Đạt** (trên FakeGraph) | `adjustment-log-repo.test.ts` > `append ghi đủ 9 cột rồi đọc lại đúng` (kể cả `oldValue = null`, `reason = null`), `append thử lại 429 nhưng không thử lại 503` |
| Provisioning chạy 2 lần trên `HR-Portal-Dev` không lỗi; schema đủ, index và unique đúng *(cần E1b)* | **Treo** (chờ E1b) | Code và test trên FakeGraph xong: `provision.test.ts`, 11 test, gồm `chạy lần hai không ghi gì; schema đủ list, index và unique` và `Graph nhận PATCH cột mà không áp dụng thì báo chưa áp dụng và trả 1`. Phần chạy thật là Task 14 bước 1–3 |
| Smoke test trên `HR-Portal-Dev`: tạo, đọc, cập nhật kèm ETag 1 bản ghi *(cần E1b)* | **Treo** (chờ E1b) | `smoke.test.ts` > `smoke chạy đạt trên FakeGraph và dọn sạch dữ liệu thử` (12 bước đều đạt), `smoke báo lỗi khi Title chưa bật unique`. Phần chạy thật là Task 14 bước 4–6 |

### Roadmap mục 3, DoD chung

| Mục DoD | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Test, typecheck, lint chạy sạch | **Đạt** | Output ở đầu mục này |
| Test vẫn xanh với `TZ=UTC` | **Đạt** | Script `test` đặt sẵn `TZ=UTC`; thêm 2 múi giờ khác ở trên |
| Không có test bị skip mà không ghi lý do | **Đạt** | `grep` không ra dòng nào |
| Không có secret; biến môi trường mới có trong `.env.example` | **Đạt** | Không thêm biến mới. Script đọc `ENTRA_*` và `SHAREPOINT_SITE_ID` đã có |
| Code làm khác design thì design đã được sửa | **Đạt** | Cả 4 điểm đã có trong design mục 6: cột bắt buộc ở 3 list HR nhập, cột DateTime ghi tới giây, `HR_Adjustment_Logs.Title` chứa RecordID, cột multi-choice không có facet kiểu thì coi là đạt (lead ghi, xem `p1-decisions.md` mục K). Đợt bổ sung 26/11 thêm mặc định `Có` cho 3 cột Yes/No của `HR_Employees` và ghi vào design mục 6, đoạn "Ai phải chấm công, ai phải logwork" |
| Plan có phần "Kết quả DoD" kèm bằng chứng | **Đạt** | Mục này |

### Câu hỏi P0 chuyển cho `sharepoint-store`

| Câu hỏi (plan P0, "Câu hỏi chuyển cho P1") | Trả lời |
| :--- | :--- |
| Cột Date-only của SharePoint có thể lệch ngày do múi giờ của site | Bot ghi ngày là 00:00 giờ VN quy ra UTC và đọc bằng cách quy ngược về ngày giờ VN; lọc `[from, to]` bằng `ge` 00:00 của `from` và `lt` 00:00 của ngày sau `to` (Global Constraints ở trên). Site phải đặt Regional Settings UTC+07:00 để ngày HR gõ khớp ngày bot đọc (design mục 6, đoạn "Cột ngày (Date-only)"; `p1-decisions.md` E1b). Test: `codecs.test.ts` > `dateOnly ghi thành 00:00 giờ VN`, `list-store.test.ts` > `biên khoảng ngày Date-only ở nửa đêm giờ VN`. Smoke bước đọc ngày HR nhập tay xác nhận trên site thật (cần E1b) |
| Ghi bản ghi chấm công rồi ghi log là 2 lần ghi riêng; process chết ở giữa thì mất dòng log | Chấp nhận: công không sai, chỉ mất dòng log. Repo không tự ghi log; nơi gọi gọi `logs.append` ngay sau `mutate`, `append` không thử lại khi gặp 5xx hoặc timeout để không sinh log trùng, lỗi thì gửi `ADMIN_ALERT` (design mục 5, "Ghi log điều chỉnh"; `p1-decisions.md` B1, G3). Test: `adjustment-log-repo.test.ts` > `append thử lại 429 nhưng không thử lại 503` |
| `CardLogEntry.intent` lưu JSON trong `Payload`, trường `Date` đọc lại là chuỗi | Repo thật khôi phục `Date` khi đọc `Payload`. Test: `codecs.test.ts` > `json giữ nguyên mọi biến thể CardIntent`, `bot-state-repo.test.ts` > `trường Date trong intent của thẻ giữ nguyên sau khi qua SharePoint` |

### Bổ sung sau nghiệm thu (26/11/2026)

Sửa các mục còn mở sau nghiệm thu P0/P1 (roadmap mục 4 và 5):

- Test riêng của repo trong bộ nhớ (`src/shared/fakes/in-memory-repos.test.ts`): đọc lại bằng `toEqual` đủ mọi trường cho leaves, holidays, attendance `listInRange`, requests (`create`, `get`, `listInRange`, `mutate`), logs, thẻ và conversation. Test 25 lượt song song cũ vẫn xanh khi bỏ hàng đợi, vì `fn` là hàm đồng bộ và thân `mutate` không có `await`, nên lượt gọi từ ngoài không chen được giữa lúc đọc và lúc ghi. Đã thay bằng `lượt mutate gọi trong lúc fn của lượt khác cùng bản ghi đang chạy thì chờ lượt đó ghi xong`: `fn` của lượt đầu gọi thêm 24 lượt cùng RecordID. Đã thử thay `this.queue.run(recordId, …)` bằng `(async () => …)()`: đúng test này đỏ (`expected 1 to be 25`), rồi khôi phục.
- `provision.ts`: lần đọc lại cuối coi mọi thay đổi còn lại (trừ lỗi kiểu và cột `Title` đã thành bước làm tay) là `CHƯA ÁP DỤNG`, trả 1 và không in "Schema khớp". FakeGraph có thêm tùy chọn `appliesColumnPatch: false`.
- Cột Yes/No `AttendanceRequired`, `LogworkRequired`, `Active` tạo với `defaultValue: { value: '1' }` (`ColumnSpec.defaultValue`). Chỉ áp lúc tạo cột: script không sửa mặc định của cột đã có. Test `cột Yes/No của HR_Employees tạo với mặc định Có, cột Yes/No khác không có mặc định`.
- `ExportStore` vào bộ test contract chung (fake in-memory nay reject khi trùng tên).

Lệnh chạy trong worktree `feat+phase-2`, không chạy được `pnpm install`. `node_modules` dùng chung thiếu `@azure/identity` và `exceljs`, nên 4 file test import `src/data/index.ts` (`provision.test.ts`, `smoke.test.ts`, `contract.test.ts`, `index.test.ts`) không nạp được với config gốc. Để chạy chúng, em dùng một config vitest tạm ngoài repo, trỏ `@azure/identity` sang một stub (các test này không gọi tới token thật):

- `TZ=UTC vitest run --config <config tạm> src/data scripts/provision src/shared`: 29 file, 191 test, tất cả đạt.
- Cùng lệnh với config gốc: 25 file, 136 test đạt; 4 file trên không nạp được vì thiếu `@azure/identity`.
- `tsc --noEmit`: chỉ còn lỗi do thiếu `@azure/identity` và `exceljs`.
- `eslint src/data scripts/provision src/shared/fakes`: chỉ còn 7 lỗi ở `src/data/graph/token.ts`, đều do thiếu `@azure/identity`.
- `grep -rnE "\.(skip|todo|only)\(" src/data scripts/provision src/shared/fakes`: không ra dòng nào.

Cần chạy lại `pnpm test`, `pnpm typecheck`, `pnpm lint` trên bản cài đủ dependency trước khi ghép.

### Lệch so với plan

- **Quy tắc ngưỡng của FakeGraph** (Task 3): liệt kê không lọc thì được phép, theo trang (SharePoint thật cho phép). Lọc trên cột chưa index thì luôn 400. Lọc trên cột đã index mà ra quá `listViewThreshold` item thì 500. Test `strict threshold rejects unindexed listing over threshold` đổi thành `list vượt ngưỡng: lọc trả quá ngưỡng thì lỗi, lọc hẹp và liệt kê không lọc thì được`. Bù lại, test ngưỡng ở Task 11 kiểm rằng chỉ `HR_Employees` được liệt kê không lọc.
- **Probe cột multi-choice** (Task 12): plan muốn vừa "kết quả chỉ dựa vào probe", vừa "lần chạy thứ hai chỉ có GET". Hai điều này mâu thuẫn, nên em chọn:
  - cột không có facet kiểu thì coi là multi-choice làm tay, đạt, không probe;
  - chỉ probe cột vừa tạo trong lần chạy đó, hoặc cột còn facet `choice`.

  FakeGraph mô phỏng cột multi-choice đọc về không có facet. Hệ quả: ý "item probe đã bị xóa" trong test cột làm tay đúng một cách hiển nhiên, vì không có probe nào chạy. `--check` báo cột multi-choice còn facet `choice` là `CHƯA KIỂM` (mã 1). Smoke bước 11 sẽ xác nhận giả định này trên site thật.
- **Chữ ký mở rộng** (chỉ trong `src/data/`):
  - `ListSpec.title` có thêm `field`;
  - `ListStore.upsertByTitle` trả `StoredItem | null`;
  - thêm `ListStore.delete` và `ListStore.changed`;
  - `RecordedRequest` của FakeGraph có thêm `body` và `status`;
  - FakeGraph có thêm các helper `installSchema`, `itemsOf`, `filesOf`, `column`, `removeColumn`, `addHandMadeMultiChoice`, `editItem`, `hasList`;
  - thêm route DELETE item, DELETE file theo id và theo đường dẫn;
  - thêm `src/data/testing/fake-site.ts`.
- **Chuỗi rỗng:** `encodeField` ghi `''` thành `null`, vì SharePoint không phân biệt hai giá trị này. `HrRequest.reason` đọc về `null` thì trả `''`, cho khớp kiểu `string` và fake in-memory (test contract `lý do để trống đọc lại là chuỗi rỗng`).
- **Smoke bước 7** thêm việc xóa giá trị bằng `null` và `[]`. Bước 8 kiểm `listConversations` bằng truy vấn `Kind = CONVERSATION`.
- **Lệnh chạy script:** dùng `node --env-file=.env --import tsx …` theo cách của `scripts/spike`, thay cho `tsx …`.

### Việc còn phải chạy trên `HR-Portal-Dev` (Task 14, cần E1b)

1. IT consent `Sites.Selected`, cấp role `fullcontrol` trên `HR-Portal-Dev`, đặt Regional Settings là UTC+07:00.
2. Chạy `provision.ts` tới khi trả 0 (làm các bước `LÀM TAY` trong `scripts/provision/README.md` nếu có). Chạy lại thì phải trả 0 và chỉ có GET. Chạy `--check` thì phải trả 0, với từng list in đủ số cột, index và unique.
3. Nhờ HR nhập 1 ngày lễ thử. Chạy `smoke.ts` và ghi lại:
   - status và body của lỗi trùng `Title`;
   - giá trị thô của cột Date-only;
   - ngày đọc từ item HR nhập;
   - định nghĩa cột `SourceAudit`;
   - DateTime có giữ mili giây không;
   - `PATCH …/fields` có trả `@odata.etag` không;
   - `null` và `[]` có xóa được giá trị không;
   - tên nội bộ của các cột `Name`, `Type`, `Date` có giữ đúng không.

   Kiểm tay thêm (smoke không in): 3 cột Yes/No của `HR_Employees` có mặc định `Yes` trong List settings, và item thêm trên giao diện mà không đụng tới các cột này thì cả ba là `Yes`.
4. IT hạ role về `write`, chạy lại smoke.
5. Sai khác nào so với FakeGraph thì sửa fake và test tương ứng.

