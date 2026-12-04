# Bỏ Entra và SharePoint (trước go-live 07/12) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Service chạy không cần App registration Entra và không cần SharePoint: dữ liệu trong SQLite, thông báo đẩy qua flow Power Automate bằng HTTP, đăng nhập bằng magic link gửi qua Teams.

**Architecture:** Các port repo trong `src/shared/ports/` giữ nguyên, viết bộ repo SQLite (`node:sqlite`) thay bộ repo SharePoint, nên domain, báo cáo, jobs không đổi. Thông báo vẫn đi qua `CardSender` → `NotificationSender` → bảng `notifications`; một dispatcher mới POST từng dòng sang flow, thử lại, ghi trạng thái. Đăng nhập là một `LoginService` (token băm, giới hạn tốc độ) cùng hai trang HTML do server dựng.

**Tech Stack:** Node >=24 (`node:sqlite`, `node:crypto`), TypeScript, Hono, Vitest, Power Automate (trigger HTTP, Premium).

**Spec:** [docs/superpowers/specs/2026-12-01-no-entra-sqlite-design.md](../specs/2026-12-01-no-entra-sqlite-design.md)

**Phạm vi (chốt 01/12/2026, giữ go-live 07/12):** làm bước 1 đến 3 của spec mục 13, script `import:hr`, script `login-link`, và gỡ Graph/Entra/SharePoint khỏi code (bắt buộc vì kiểu `Config` bỏ `entra`, `sharepoint`). **Làm sau go-live, plan riêng:** các trang quản trị trên site (spec mục 8: form nhân viên, nghỉ phép, ngày lễ), bảng `admin_audit`, tính lại công sau khi sửa nhân viên, `ADMIN_ALERT` cho lỗi sao lưu hoặc flow lỗi liên tiếp (trước mắt chỉ ghi log và hiện ở mục "Thông báo gửi lỗi" của báo cáo ngày). Trong thời gian đó HR nhờ người vận hành chạy `import:hr`.

## Global Constraints

- Node `>=24`; DB qua `node:sqlite` (`DatabaseSync`), WAL, `busy_timeout` 5000; không thêm thư viện native.
- Múi giờ nghiệp vụ `Asia/Ho_Chi_Minh`; `LocalDate` lưu text `YYYY-MM-DD`; thời điểm lưu text `toISOString()` (UTC); boolean lưu `0/1`; mảng và object lưu JSON text.
- Magic link: token 32 byte `base64url`, DB chỉ lưu SHA-256 hex; hết hạn **10 phút**; dùng **một lần**; mỗi email tối đa **3** yêu cầu trong **15 phút**; mỗi IP tối đa **200** yêu cầu cho email không hợp lệ (không phải nhân viên `Active` hay owner) trong **15 phút**, yêu cầu cho email hợp lệ không bị đếm theo IP; IP là phần tử **cuối** của `X-Forwarded-For`; `GET /auth/verify` không đổi dữ liệu và đặt `Referrer-Policy: same-origin` (không dùng `no-referrer`); mọi `POST` kiểm `Origin` bằng origin của `SITE_BASE_URL`; phản hồi của `POST /auth/request` luôn giống nhau.
- Phiên: cookie `hr_session`, ký bằng `SESSION_SECRET`, **7 ngày**; request có phiên hợp lệ đã cấp quá 24 giờ thì được cấp lại cookie 7 ngày (T8).
- Dispatcher: gửi qua **nhiều bản flow** (`NOTIFY_FLOW_URLS`, mỗi bản một connection Teams riêng, vì Flow bot chỉ gửi khoảng 25 tin mỗi 5 phút mỗi connection, đo ở T0), chia vòng tròn cho các bản đang không tạm dừng; tối đa **5** request song song (tổng mọi bản), mỗi lượt lấy tối đa **5** dòng đã tới hạn, tối đa **5** lần thử mỗi thông báo, lần sau cách lần trước **2, 4, 8, 16 phút** (`next_attempt_at`), chạy lại mỗi **60 giây**, timeout 30 giây mỗi request; header `X-HR-Secret`; body `{ key, recipient, kind, card }`; flow trả 200 là đã gửi; 202 là `Lỗi` ngay, không thử lại (flow thiếu bước `Response`); 429 là dừng gọi **riêng bản flow đó** tới mốc `Retry-After` (mặc định 60 giây), không tính lần thử, dòng đó được gửi qua bản khác ngay trong lượt; mọi bản đều tạm dừng thì lượt dừng; còn lại là lỗi thử lại được.
- Production không tự tạo DB: thiếu `<DATA_DIR>/hr-portal.db` thì không khởi động; chỉ `import:hr --apply` tạo file DB (development tự tạo).
- Sao lưu: mỗi ngày (giờ VN) một bản, giữ **30** bản, kèm thư mục `exports/`.
- Biến môi trường bỏ: `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `SHAREPOINT_SITE_ID`. Thêm: `DATA_DIR` (mặc định `./data`), `BACKUP_DIR` (mặc định `<DATA_DIR>/backups`), `NOTIFY_FLOW_URLS` (một hoặc nhiều URL cách nhau bằng dấu phẩy), `NOTIFY_FLOW_SECRET` (dùng chung cho mọi bản; bắt buộc ở production, được trống ở development).
- Comment và thông báo lỗi trong code viết tiếng Việt như phần còn lại của repo. Commit: một dòng `<type>(<scope>): <tóm tắt>`, không body, không trailer.
- Lệnh test: `cd apps/api && TZ=UTC pnpm exec vitest run <file>`; toàn bộ: `pnpm -r test`.

## Review Focus

Các điểm spec ngầm định nhưng không task nào bắt buộc nghĩ tới; mỗi dòng có test ở task ghi trong ngoặc.

1. Trình xem trước link của Teams mở `GET /auth/verify` rồi người dùng bấm lại: link vẫn dùng được đúng một lần, và lần thứ hai báo lỗi (T7, T8).
2. Email lạ, nhân viên không `Active`, và email bị chặn tốc độ nhận đúng cùng một phản hồi (T8).
3. Flow chết, trả 5xx hoặc timeout: thông báo thử lại tối đa 5 lần rồi `Lỗi`; link đăng nhập quá 10 phút không còn được gửi (T6).
4. Tải file xuất công: tên có `..` hoặc `/` bị từ chối; Member không tải được (T4, T8).
5. Khởi động lại giữa chừng: dòng `Chờ gửi` được gửi tiếp; bảng `login_tokens` không chứa token thô (link thô chỉ nằm ở `notifications.card` tới khi gửi xong hoặc hết hạn, tối đa 10 phút) (T6, T7, T13).
6. Cả văn phòng chung một IP: nhiều nhân viên xin link liên tiếp từ cùng IP đều nhận được (T7).
7. Dispatcher: một dòng lỗi chỉ được thử một lần mỗi lượt; 429 dừng đúng bản flow đó tới `Retry-After` kể cả khi có `kick`, các bản khác vẫn gửi; `kick` giữa lúc đang chạy không bị mất; flow chết dưới 30 phút không làm mất thông báo (T6).
8. Chưa đăng nhập: mọi trang chuyển sang `/dang-nhap`, không còn đường nào trỏ tới `/auth/login` (T8).

---

## File Structure

| File | Trách nhiệm |
| :--- | :--- |
| `src/data/sqlite/db.ts`, `migrations.ts`, `codec.ts` | Mở DB, giao dịch, migration, mã hóa ngày và JSON |
| `src/data/sqlite/*-repo.ts`, `export-store.ts`, `login-store.ts` | Một file một repo, cài port tương ứng |
| `src/data/sqlite/index.ts` | `createSqliteRepos` nối mọi repo |
| `src/data/sqlite/backup.ts` | Sao lưu hằng ngày |
| `src/shared/ports/app-repos.ts`, `outbox.ts`, `hr-writer.ts`, `login.ts` | Port mới |
| `src/shared/model/enums.ts` | Hằng enum chuyển ra khỏi `data/schema.ts` |
| `src/notify/flow-client.ts`, `dispatcher.ts` | Gọi flow và vòng gửi |
| `src/site/login-service.ts`, `login-app.ts`, `login-pages.ts`, `client-ip.ts` | Logic và HTTP của magic link |
| `src/data/import/csv.ts`, `hr-csv.ts`, `scripts/import-hr.ts`, `scripts/login-link.ts` | Công cụ vận hành |

---

### Task 0: Hướng dẫn dựng thử flow (làm ngay, owner chạy song song T1-T5)

Flow là việc ngoài code quyết định cả hướng làm: tenant có thể chặn trigger HTTP "Anyone" (DLP) hoặc app Workflows. Phải biết trước khi làm T6.

**Files:**
- Create: `docs/power-automate-flow.md`

- [x] **Step 1: Viết `docs/power-automate-flow.md`:** việc cần hỏi quản trị tenant trước (DLP của Power Platform cho phép trigger "When an HTTP request is received" với "Who can trigger: Anyone"; app Workflows được dùng trong Teams); các bước dựng flow từng màn hình: trigger HTTP với schema body `{ key, recipient, kind, card }`; điều kiện kiểm header `X-HR-Secret` (sai → `Response` 401); "Post card in a chat or channel" (Post as **Flow bot**, Post in **Chat with Flow bot**, Recipient = `recipient`, Adaptive Card = `card`); nhánh run-after has failed → `Response` 502 với body `{"error":"<lỗi>"}`; nhánh thành công → `Response` 200; **bắt buộc có bước `Response`** (thiếu thì trigger trả 202, service ghi `Lỗi` mà không gửi lại); URL trigger là bí mật. Kèm lệnh `curl` thử: (a) thẻ một nút `Action.OpenUrl` tới tài khoản của owner → 200 và tin đến; (b) recipient là email không tồn tại → 502; (c) sai secret → 401; (d) ghi độ trễ từ lúc gọi tới lúc tin đến.
- [x] **Step 2: Commit:** `git add docs/power-automate-flow.md && git commit -m "docs: hướng dẫn dựng thử flow Power Automate"`
- [ ] **Step 3: Báo anh Đức** gửi tài liệu cho owner. **Điểm dừng:** trước khi bắt đầu T6, owner phải xác nhận (a)-(c) chạy được. Bị DLP hoặc chính sách Teams chặn thì dừng và báo lại, không làm T6-T9.

---

### Task 1: Nền SQLite và migration

**Files:**
- Create: `apps/api/src/data/sqlite/db.ts`, `apps/api/src/data/sqlite/migrations.ts`, `apps/api/src/data/sqlite/codec.ts`
- Test: `apps/api/src/data/sqlite/db.test.ts`, `apps/api/src/data/sqlite/codec.test.ts`

**Interfaces:**
- Produces:
  - `openDatabase(file: string, opts?: { create?: boolean }): DatabaseSync` (`create` mặc định `true`; `create: false` mà file chưa có thì ném `Error` chứa "Chưa có cơ sở dữ liệu" và đường dẫn, không tạo file; `':memory:'` được phép; bật `journal_mode=WAL` và `busy_timeout=5000` cho file; `foreign_keys=ON`; gọi `migrate`).
  - `transaction<T>(db: DatabaseSync, fn: () => T): T` (`BEGIN IMMEDIATE`, `COMMIT`, `ROLLBACK` rồi ném lại lỗi; `fn` đồng bộ).
  - `MIGRATIONS: readonly string[]` (phần tử i là version i+1); `migrate(db): void`.
  - `codec.ts`: `iso(d: Date | null): string | null`, `fromIso(s: string | null): Date | null`, `bool(b: boolean): 0 | 1`, `encodeJson(v: unknown): string`, `decodeJson<T>(s: string): T` (`Date` trong JSON mã hóa thành `{"$date": iso}` và được khôi phục khi giải mã).

Migration 1 tạo các bảng sau (cột của bảng nghiệp vụ lấy từ trường của model tương ứng trong `src/shared/model/`, tên `snake_case`):

| Bảng | Khóa | Unique và chỉ mục |
| :--- | :--- | :--- |
| `employees` | `id INTEGER PRIMARY KEY AUTOINCREMENT` | unique `personnel_id`; unique `lower(email)` |
| `leaves` | `id INTEGER PK AUTOINCREMENT` | unique `(personnel_id, date, type, half)`; chỉ mục `date` |
| `holidays` | `id INTEGER PK AUTOINCREMENT` | unique `date` |
| `attendance_records` | `record_id TEXT PK` | chỉ mục `work_date`, `(personnel_id, work_date)` |
| `requests` | `request_id TEXT PK` | chỉ mục `work_date`, `status` |
| `adjustment_logs` | `id INTEGER PK AUTOINCREMENT` | chỉ mục `at` |
| `bot_state` | `key TEXT PK` (cột `target`, `intent` là JSON) | chỉ mục `work_date` |
| `notifications` | `key TEXT PK`; cột `recipient, kind, work_date, card (NULL được), status, error, attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at, created_at, updated_at` | chỉ mục `(status, next_attempt_at)`, `work_date` |
| `exports` | `file_name TEXT PK`; `created_at` | |
| `login_tokens` | `token_hash TEXT PK`; `email, expires_at, used_at (NULL được), created_at` | chỉ mục `email` |
| `login_attempts` | `id INTEGER PK AUTOINCREMENT`; `scope TEXT` (`'email'` hoặc `'ip'`), `key, at` | chỉ mục `(scope, key, at)` |
| `schema_version` | `version INTEGER PK`; `applied_at` | |

- [x] **Step 1: Viết test thất bại** trong `db.test.ts`: (a) `openDatabase(':memory:')` có đủ 12 bảng trên; (b) `migrate` chạy lần hai không đổi `MAX(version)` (bằng `MIGRATIONS.length`); (c) DB có `version = 99` thì `migrate` ném lỗi chứa "phiên bản mới hơn"; (d) DB file trong `mkdtempSync`: `PRAGMA journal_mode` trả `wal`, `PRAGMA busy_timeout` trả `5000`; (e) `transaction` ném lỗi giữa chừng thì dòng đã chèn biến mất và lỗi được ném lại; (f) `openDatabase(file, { create: false })` với file chưa có ném lỗi "Chưa có cơ sở dữ liệu" và file vẫn không tồn tại. `codec.test.ts`: vòng `encodeJson` → `decodeJson` giữ nguyên `Date` lồng sâu (`{ a: [{ deadline: new Date('2026-12-07T11:00:00Z') }] }`); `iso(null)` là `null`.
- [x] **Step 2: Chạy, xác nhận thất bại** (`Cannot find module`): `cd apps/api && TZ=UTC pnpm exec vitest run src/data/sqlite`.
- [x] **Step 3: Cài `db.ts`, `migrations.ts`, `codec.ts`** theo Interfaces. `migrate` áp từng migration chưa chạy trong một `transaction` riêng và ghi `schema_version`.
- [x] **Step 4: Chạy, xác nhận pass** (cùng lệnh).
- [x] **Step 5: Kiểm cảnh báo `node:sqlite` trên bản Node thật:** chạy `node --input-type=module -e "import('node:sqlite').then(()=>console.log(process.version))" 2>&1` và ghi bản Node cùng việc có hay không in `ExperimentalWarning` vào `docs/deploy.md` (mục Build). Có cảnh báo thì vẫn chạy được; nếu vận hành không chấp nhận thì đổi `openDatabase` sang `better-sqlite3` (một chỗ), nhưng không làm việc đó trong plan này.
- [x] **Step 6: Commit:** `git add apps/api/src/data/sqlite docs/deploy.md && git commit -m "feat(data): nền SQLite với migration và codec"`

---

### Task 2: Repo nhân viên, nghỉ phép, ngày lễ và bộ ghi HR

**Files:**
- Create: `apps/api/src/shared/model/enums.ts`, `apps/api/src/shared/ports/hr-writer.ts`, `apps/api/src/data/sqlite/reference-repos.ts`
- Modify: `apps/api/src/data/schema.ts` (import và re-export hằng từ `enums.ts`), `apps/api/src/reports/labels.ts` (import từ `enums.ts`), `apps/api/src/data/testing/repo-contract.ts`
- Test: `apps/api/src/data/sqlite/contract.test.ts`, `apps/api/src/data/sqlite/reference-repos.test.ts`

**Interfaces:**
- Consumes: `openDatabase`, `codec` (T1); `EmployeeRepo`, `LeaveRepo`, `HolidayRepo` từ `shared/ports/repos.ts`.
- Produces:
  - `enums.ts`: toàn bộ `export const` dạng mảng enum và `CARD_KIND_LABELS` hiện ở `data/schema.ts` dòng 48-91 (`ROLES`, `LEAVE_TYPES`, `LEAVE_HALVES`, `CARD_KINDS`, ...), chuyển nguyên văn.
  - `HrDataWriter`: `upsertEmployee(e: Omit<Employee,'id'>): Promise<Employee>` (theo `personnelId`: chưa có thì thêm, có rồi thì ghi đè mọi cột; email đã thuộc người khác thì ném `Error('Email đã thuộc về <personnelId>')`); `addLeave(l: Omit<Leave,'id'>): Promise<Leave>` (trùng `(personnelId,date,type,half)` thì trả bản đã có); `addHoliday(h: Omit<Holiday,'id'>): Promise<Holiday>` (trùng `date` thì cập nhật `name`); `removeLeave(k: Omit<Leave,'id'>): Promise<boolean>` (xóa dòng khớp đủ `(personnelId,date,type,half)`); `removeHoliday(date: LocalDate): Promise<boolean>` (cả hai trả `false` khi không có dòng nào để xóa).
  - `new SqliteEmployeeRepo(db)`, `new SqliteLeaveRepo(db)`, `new SqliteHolidayRepo(db)`, `new SqliteHrDataWriter(db)`; `id` là chuỗi của rowid.
  - `describeRepoContract(label, make, only?: ContractGroup[])` với `ContractGroup = 'reference'|'attendance'|'requests'|'logs'|'botState'|'notifications'|'exports'`; `ContractHarness.seedEmployees/seedLeaves/seedHolidays` và `markNotificationSent` trả `void | Promise<void>`.

- [x] **Step 1: Chuyển hằng enum** sang `enums.ts`, sửa `schema.ts` và `reports/labels.ts` import từ đó; chạy `pnpm -r typecheck` và `cd apps/api && TZ=UTC pnpm exec vitest run src/data src/reports`, kỳ vọng vẫn pass (chưa đổi hành vi).
- [x] **Step 2: Sửa `repo-contract.ts`:** thêm tham số `only` bao quanh từng `describe` theo nhóm; đổi kiểu `seed*` và `markNotificationSent` như trên; thêm `await` ở mọi chỗ gọi chúng. Chạy lại `src/data/contract.test.ts`, kỳ vọng pass.
- [x] **Step 3: Viết `contract.test.ts` cho SQLite** gọi `describeRepoContract('SQLite', make, ['reference'])`; `make` dựng DB `:memory:`, `FakeClock`, và các repo bằng constructor; `seedEmployees` dùng `writer.upsertEmployee` tuần tự. Viết `reference-repos.test.ts` cho `HrDataWriter`: upsert hai lần cùng `personnelId` không nhân đôi và ghi đè cột; email trùng người khác ném lỗi đúng câu; email so không phân biệt hoa thường (`A@Tenomad.com` trùng `a@tenomad.com`); `addLeave` hai lần cho một dòng; `addHoliday` đổi tên; `removeLeave`, `removeHoliday` xóa đúng dòng (dòng khác giữ nguyên), gọi lần hai trả `false`.
- [x] **Step 4: Chạy, xác nhận thất bại** (`SqliteEmployeeRepo` chưa có).
- [x] **Step 5: Cài `reference-repos.ts` và `hr-writer.ts`.** `list()` trả cả người không `Active`; `listInRange` lấy cả hai đầu; sắp theo `id` tăng.
- [x] **Step 6: Chạy `src/data/sqlite` và `src/data/contract.test.ts`, xác nhận pass.**
- [x] **Step 7: Commit:** `git add apps/api/src && git commit -m "feat(data): repo SQLite cho nhân viên, nghỉ phép, ngày lễ"`

---

### Task 3: Repo chấm công, đơn từ, nhật ký điều chỉnh

**Files:**
- Create: `apps/api/src/data/sqlite/attendance-repo.ts`, `request-repo.ts`, `adjustment-log-repo.ts`
- Modify: `apps/api/src/data/sqlite/contract.test.ts` (thêm nhóm `'attendance'`, `'requests'`, `'logs'` và dựng repo)
- Test: `apps/api/src/data/sqlite/concurrency.test.ts`

**Interfaces:**
- Consumes: `transaction`, `codec` (T1); `KeyedQueue` từ `shared/keyed-queue.ts`; `requestIdOf`, `recordIdOf`.
- Produces: `new SqliteAttendanceRepo(db)` (`AttendanceRepo`), `new SqliteRequestRepo(db, clock)` (`RequestRepo`), `new SqliteAdjustmentLogRepo(db)` (`AdjustmentLogRepo`).

- [x] **Step 1: Mở rộng `contract.test.ts`** với ba nhóm trên (bộ kiểm hợp đồng đã có là đặc tả hành vi; không viết thêm ca trùng lặp).
- [x] **Step 2: Viết `concurrency.test.ts`:** (a) 50 lần `attendance.mutate(id, c => ({...c ?? record, lateMinutes: (c?.lateMinutes ?? 0) + 1}))` song song trên một repo cho `lateMinutes = 50`; (b) `fn` ném lỗi thì bản ghi giữ nguyên và promise reject đúng lỗi đó; (c) `fn` trả bản ghi có `recordId` khác thì reject. (Không viết ca hai kết nối cùng file: `DatabaseSync` chạy đồng bộ trong một luồng nên hai kết nối không bao giờ tranh khóa, ca đó không chứng minh được gì; service chạy đúng một process.)
- [x] **Step 3: Chạy, xác nhận thất bại.**
- [x] **Step 4: Cài ba repo.** `mutate` chạy qua `KeyedQueue.run(key, ...)` và đọc → `fn` → ghi trong một `transaction`. `RequestRepo.create` làm đúng ngữ nghĩa trong `shared/ports/repos.ts` (trùng mã trả đơn có sẵn; đơn `OT` đang `Từ chối` thì ghi đè `Chờ duyệt`, `decidedBy` và `decidedAt` về `null`, giữ `createdAt` cũ). `AdjustmentLogRepo.listInRange` lọc theo ngày VN của `at`.
- [x] **Step 5: Chạy `src/data/sqlite`, xác nhận pass.**
- [x] **Step 6: Commit:** `git add apps/api/src/data/sqlite && git commit -m "feat(data): repo SQLite cho chấm công, đơn từ, nhật ký"`

---

### Task 4: Nhật ký thẻ, hàng đợi thông báo và file xuất công

**Files:**
- Create: `apps/api/src/shared/ports/outbox.ts`, `apps/api/src/data/sqlite/bot-state-repo.ts`, `notification-repo.ts`, `export-store.ts`
- Modify: `apps/api/src/shared/ports/export-store.ts` (thêm `ExportReader`), `apps/api/src/shared/fakes/in-memory-export-store.ts` (cài `ExportReader`), `apps/api/src/data/sqlite/contract.test.ts`
- Test: `apps/api/src/data/sqlite/outbox.test.ts`, `apps/api/src/data/sqlite/export-store.test.ts`

**Interfaces:**
- Consumes: `transaction`, `codec` (T1); `NotificationRepo`, `BotStateRepo`, `ExportStore`.
- Produces:
  - `NotificationOutbox` (`outbox.ts`): `enqueueLoginLink(n: { key: string; recipient: string; card: unknown }): Promise<void>` (`kind = 'LOGIN_LINK'`, `work_date` là ngày VN hiện tại); `listPending(limit: number, now: Date): Promise<PendingNotification[]>` với `PendingNotification = { key: string; recipient: string; kind: string; card: unknown; attempts: number; createdAt: Date }`, chỉ dòng `Chờ gửi` có `next_attempt_at <= now`, `LOGIN_LINK` trước rồi `created_at` tăng; `markSent(key: string): Promise<void>`; `markAttemptFailed(key: string, error: string, retryAt: Date | null): Promise<void>` (`attempts += 1`, ghi `error`; `retryAt = null` thì `status = 'Lỗi'`, ngược lại `next_attempt_at = retryAt`); `cancelPendingLoginLinks(recipient: string, reason: string): Promise<void>` (mọi `LOGIN_LINK` `Chờ gửi` của `recipient`, so không phân biệt hoa thường, thành `Lỗi` với `error = reason`). `enqueue` và `enqueueLoginLink` đặt `next_attempt_at = created_at`. `markSent` và mọi lần chuyển `LOGIN_LINK` sang `Lỗi` đặt `card = NULL`.
  - `ExportReader`: `read(fileName: string): Promise<Uint8Array | null>`.
  - `new SqliteBotStateRepo(db, clock)`, `new SqliteNotificationRepo(db, clock)` (cài `NotificationRepo` và `NotificationOutbox`; `listInRange` **loại** `LOGIN_LINK`), `new SqliteExportStore(db, dir: string, baseUrl: string, clock)` (cài `ExportStore` và `ExportReader`; `url` là `<baseUrl>/exports/<encodeURIComponent(fileName)>`).

- [x] **Step 1: Mở rộng `contract.test.ts`** với nhóm `'botState'`, `'notifications'`, `'exports'`; `readExport` đọc file trong `dir`; `markNotificationSent` gọi `markSent` (cần ép `enqueue` thành `Chờ gửi` trước, đã đúng trong ca hiện có).
- [x] **Step 2: Viết `outbox.test.ts`:** (a) `listPending` xếp `LOGIN_LINK` trước thông báo thường dù vào sau; (b) `markAttemptFailed(key,'x', t)` với `t` sau `now`: vẫn `Chờ gửi`, `attempts = 1`, không có trong `listPending(…, now)` và có lại trong `listPending(…, t)`; `markAttemptFailed(key,'y', null)`: `Lỗi`, `attempts = 2`, `error = 'y'`, không còn trong `listPending` ở mọi thời điểm; (c) `LOGIN_LINK` sau `markSent` có `card = NULL` (đọc thẳng bảng); (d) `listInRange` không trả `LOGIN_LINK`; (e) `enqueue` cùng `key` hai lần vẫn một dòng (đã có trong hợp đồng, kiểm thêm sau `markAttemptFailed` không bị đặt lại `attempts`); (f) `cancelPendingLoginLinks('A@x.com', 'r')`: `LOGIN_LINK` `Chờ gửi` của `a@x.com` thành `Lỗi` với `card = NULL`; `LOGIN_LINK` của email khác và thông báo thường của `a@x.com` giữ nguyên.
- [x] **Step 3: Viết `export-store.test.ts`** (dùng `mkdtempSync`): tên có `..`, `/`, `\` hoặc không khớp `^[A-Za-z0-9._-]+\.xlsx$` thì `save` và `read` ném lỗi, không tạo file ngoài `dir`; `save` trùng tên ném `ExportNameConflictError` và giữ file cũ; `read` file chưa có trả `null`; hai `save` song song cùng tên: đúng một cái thành công; file đã có sẵn trên đĩa mà bảng `exports` chưa có dòng: `save` ném `ExportNameConflictError` (không phải lỗi `EEXIST` thô), file cũ giữ nguyên, bảng không có dòng mới.
- [x] **Step 4: Chạy, xác nhận thất bại.**
- [x] **Step 5: Cài ba repo.** `SqliteExportStore.save` ghi file bằng cờ `'wx'` rồi chèn `exports` trong cùng `transaction` (chèn trước, ghi file sau, ghi file lỗi thì rollback; lỗi `EEXIST` đổi thành `ExportNameConflictError`). Nhật ký thẻ: `target` và `intent` qua `encodeJson`/`decodeJson`.
- [x] **Step 6: Chạy `src/data/sqlite` và `src/shared`, xác nhận pass.**
- [x] **Step 7: Commit:** `git add apps/api/src && git commit -m "feat(data): repo SQLite cho nhật ký thẻ, hàng đợi thông báo, file xuất"`

---

### Task 5: Factory, port tổng và sao lưu

**Files:**
- Create: `apps/api/src/shared/ports/app-repos.ts`, `apps/api/src/data/sqlite/index.ts`, `apps/api/src/data/sqlite/backup.ts`
- Modify: `apps/api/src/data/sqlite/contract.test.ts` (dùng factory, bỏ tham số `only`)
- Test: `apps/api/src/data/sqlite/backup.test.ts`

**Interfaces:**
- Consumes: mọi repo T2-T4.
- Produces:
  - `AppRepos`: `{ employees: EmployeeRepo; leaves: LeaveRepo; holidays: HolidayRepo; attendance: AttendanceRepo; requests: RequestRepo; logs: AdjustmentLogRepo; botState: BotStateRepo; notifications: NotificationRepo; exportStore: ExportStore }`.
  - `createSqliteRepos(o: { dbFile: string; exportsDir: string; baseUrl: string; clock: Clock; create?: boolean }): SqliteRepos` (`create` chuyển cho `openDatabase`) với `SqliteRepos = { db: DatabaseSync; repos: AppRepos; outbox: NotificationOutbox; writer: HrDataWriter; exportReader: ExportReader }` (tạo `exportsDir` nếu chưa có).
  - `backupDatabase(db: DatabaseSync, destFile: string): void` (`VACUUM INTO`).
  - `runBackup(o: { db: DatabaseSync; backupDir: string; exportsDir: string; now: Date; keep: number }): { file: string }`: file `<backupDir>/hr-portal-YYYYMMDD-HHmmss.db` (giờ VN), sao chép `exportsDir` sang `<backupDir>/exports` (không ghi đè), giữ `keep` bản `.db` mới nhất.
  - `startBackups(o: { db; backupDir; exportsDir; clock: Clock; logger: BotLogger; keep?: number; intervalMs?: number }): { stop(): void }`: chạy ngay khi gọi và mỗi `intervalMs` (mặc định 3_600_000); chỉ sao lưu khi chưa có file của ngày VN hiện tại; lỗi thì `logger.error` và không ném.

- [x] **Step 1: Viết `backup.test.ts`:** (a) `runBackup` cho file mở lại bằng `openDatabase` được và có đủ dữ liệu vừa ghi; (b) 31 lần `runBackup` ở 31 thời điểm khác nhau chỉ còn 30 file `.db`; (c) file trong `exportsDir` xuất hiện ở `<backupDir>/exports` và chạy lần hai không lỗi; (d) `startBackups` với `FakeClock`: gọi lần đầu tạo một file, gọi thêm trong cùng ngày VN không tạo thêm, sang ngày VN sau thì tạo thêm; (e) `runBackup` lỗi (thư mục đích là file) thì `startBackups` gọi `logger.error` và không ném.
- [x] **Step 2: Chạy, xác nhận thất bại.**
- [x] **Step 3: Cài `app-repos.ts`, `index.ts`, `backup.ts`.** Sửa `contract.test.ts`: harness dựng từ `createSqliteRepos` (`dbFile: ':memory:'`, `exportsDir` tạm), gọi `describeRepoContract('SQLite', make)` đủ nhóm.
- [x] **Step 4: Chạy `src/data`, xác nhận pass** (cả bộ hợp đồng chạy trên in-memory, SharePoint FakeGraph và SQLite).
- [x] **Step 5: Commit:** `git add apps/api/src && git commit -m "feat(data): createSqliteRepos và sao lưu hằng ngày"`

---

### Task 6: Dispatcher thông báo qua flow

**Files:**
- Create: `apps/api/src/notify/flow-client.ts`, `apps/api/src/notify/dispatcher.ts`
- Modify: `apps/api/src/notify/notification-sender.ts` (thêm `kick`)
- Test: `apps/api/src/notify/flow-client.test.ts`, `apps/api/src/notify/dispatcher.test.ts`, `apps/api/src/notify/notification-sender.test.ts`

**Interfaces:**
- Consumes: `NotificationOutbox`, `PendingNotification` (T4); `Clock`; `BotLogger` từ `bot/deps.ts`.
- Produces:
  - `FlowResult = { ok: true } | { ok: false; retryable: boolean; retryAfterMs: number | null; error: string }`; `FlowClient { post(n: { key: string; recipient: string; kind: string; card: unknown }): Promise<FlowResult> }`.
  - `createFlowClient(o: { url: string; secret: string; fetch?: typeof fetch; timeoutMs?: number }): FlowClient`: POST JSON với `X-HR-Secret`; 200 → ok; 202 → `{ ok: false, retryable: false, retryAfterMs: null, error: 'Flow trả 202: thiếu bước Response, không biết thẻ đã gửi chưa' }`; 429 → `retryable: true`, `retryAfterMs` từ `Retry-After` (giây hoặc HTTP-date) hoặc `null`; mọi trạng thái khác, timeout, lỗi mạng → `{ ok: false, retryable: true, retryAfterMs: null, error }` với `error` là mã trạng thái cộng tối đa 200 ký tự đầu của body; **secret và URL không bao giờ xuất hiện trong `error`** (thay mọi lần xuất hiện bằng `***`).
  - `createLogOnlyFlowClient(log: (message: string, meta?: object) => void): FlowClient` (luôn ok; dùng ở development khi không có URL).
  - `MAX_ATTEMPTS = 5`, `CONCURRENCY = 5`, `LOGIN_LINK_TTL_MS = 600_000`, `DEFAULT_PAUSE_MS = 60_000`; `retryDelayMs(attempts: number): number` = `2^attempts` phút (`attempts` là số lần đã thử, tính cả lần vừa lỗi: 1 → 2 phút, 2 → 4, 3 → 8, 4 → 16).
  - `createDispatcher(d: { outbox: NotificationOutbox; flows: FlowClient[]; clock: Clock; logger: BotLogger }): Dispatcher` (`flows` khác rỗng; mỗi bản có `pausedUntil` riêng) với `Dispatcher { drain(): Promise<{ sent: number; failed: number; deferred: boolean }>; kick(): void; start(intervalMs?: number): void; stop(): Promise<void> }`. `drain`: nếu mọi bản đều `now < pausedUntil` thì trả ngay `{ sent: 0, failed: 0, deferred: true }`, không gọi flow. Ngược lại lặp: `listPending(CONCURRENCY, now)`, gửi cả nhóm song song, mỗi dòng giao cho bản kế tiếp theo vòng tròn trong số bản đang không tạm dừng, chờ xong rồi lấy nhóm tiếp (nhóm nhỏ để `LOGIN_LINK` mới vào được gửi ở nhóm kế tiếp), tới khi không còn dòng tới hạn. Thành công → `markSent`. Lỗi `retryable` → `markAttemptFailed(key, error, attempts + 1 >= MAX_ATTEMPTS ? null : now + retryDelayMs(attempts + 1))`; vì `next_attempt_at` dời ra sau `now`, dòng lỗi không bị lấy lại trong cùng lượt. Lỗi không `retryable` (202) → `markAttemptFailed(key, error, null)`. `LOGIN_LINK` có tuổi > 10 phút → `markAttemptFailed(key, 'Hết hạn', null)` và không gọi flow. Gặp 429 → `pausedUntil` **của bản đó** `= now + (retryAfterMs ?? DEFAULT_PAUSE_MS)`, dòng bị 429 giữ nguyên `attempts` và `next_attempt_at` (được lấy lại ở nhóm kế tiếp, gửi qua bản khác); khi mọi bản đều tạm dừng thì dừng lượt, `deferred: true`, các dòng chưa gửi giữ nguyên `attempts`. Không chạy chồng: gọi khi đang chạy thì đặt cờ `again` và trả promise của lượt đang chạy; lượt đó xong mà `again` đã bật thì chạy thêm một lượt trước khi resolve (thông báo vào giữa lúc đang chạy không phải chờ chu kỳ 60 giây). `kick()` gọi `drain` không chờ và log lỗi. `start` mặc định 60_000 ms; `stop` chờ lượt đang chạy.
  - `NotificationSenderDeps.kick?: () => void`, gọi sau khi `enqueue` xong.

- [x] **Step 1: Viết `flow-client.test.ts`** với `fetch` giả: header `X-HR-Secret` và `Content-Type` đúng, body đúng bốn trường; 200 ok; 429 với `Retry-After: 7` → `retryAfterMs = 7000`; 502 với body `{"error":"Teams"}` → `error` chứa `502` và `Teams`; 202 → `retryable = false` và `error` nhắc "thiếu bước Response"; 502 và 401 → `retryable = true`; `fetch` ném `TimeoutError` → ok false, `retryable = true`; **`error` không chứa secret và URL** kể cả khi body flow echo lại chúng (body chứa đúng chuỗi secret: kết quả phải che thành `***`).
- [x] **Step 2: Viết `dispatcher.test.ts`** với `SqliteNotificationRepo` thật (`:memory:`) và `FlowClient` giả đếm song song: (a) 12 thông báo thường → đã gửi hết, số lần gọi song song tối đa đúng 5; (b) `LOGIN_LINK` vào sau cùng được gọi **đầu tiên**; (c) flow lỗi mãi: một `drain` chỉ gọi flow **một lần** cho dòng đó (`attempts = 1`); `drain` lại ngay không gọi flow; tiến `FakeClock` 2, 4, 8, 16 phút, mỗi mốc một `drain` gọi flow đúng một lần; sau lần thứ năm dòng là `Lỗi` với `attempts = 5`; tiến thêm 1 giờ, `drain` không gọi flow; (c2) flow lỗi 3 lần rồi trả ok: dòng thành `Đã gửi` khi tới mốc thứ tư; (d) `LOGIN_LINK` tạo cách đây 10 phút 1 ms (`FakeClock`) không gọi flow và thành `Lỗi` 'Hết hạn'; (e) một bản flow (`flows` dài 1) trả 429 kèm `retryAfterMs = 30_000` giữa chừng: `deferred = true`, các dòng còn lại vẫn `Chờ gửi` với `attempts` không đổi; `kick()` và `drain()` trong 30 giây sau không gọi flow; sau 30 giây `drain` gửi tiếp; 429 không có `Retry-After` thì dừng 60 giây; (e3) hai bản A, B: 10 thông báo, mỗi bản nhận 5 lời gọi; A trả 429 (`retryAfterMs = 30_000`) ở lần đầu: dòng đó vẫn `Đã gửi` qua B trong cùng `drain` với `attempts` 0 khi gửi, `deferred = false`, A không được gọi lại trong 30 giây, sau 30 giây A được gọi lại; cả A và B trả 429 → `deferred = true`; (e2) flow trả 202: dòng thành `Lỗi` ngay với `attempts = 1`, không bao giờ gọi lại; (f) hai `drain()` chồng nhau chỉ gọi flow một lần cho mỗi dòng; (f2) `enqueueLoginLink` trong lúc `drain` đang chờ flow (flow giả treo tới khi test thả), `kick()`, rồi thả flow: promise của lượt đó resolve sau khi link mới **đã** được gửi; (g) tạo lại dispatcher mới trên cùng DB (giả lập khởi động lại) vẫn gửi dòng `Chờ gửi` còn sót.
- [x] **Step 3: Sửa `notification-sender.test.ts`:** thêm ca `kick` được gọi đúng một lần sau mỗi `send` thành công và không gọi khi `enqueue` ném lỗi.
- [x] **Step 4: Chạy, xác nhận thất bại:** `cd apps/api && TZ=UTC pnpm exec vitest run src/notify`.
- [x] **Step 5: Cài `flow-client.ts`, `dispatcher.ts`, sửa `notification-sender.ts`.**
- [x] **Step 6: Chạy `src/notify`, xác nhận pass.**
- [x] **Step 7: Commit:** `git add apps/api/src/notify && git commit -m "feat(notify): dispatcher gửi thông báo qua flow Power Automate"`

---

### Task 7: LoginService và kho token

**Files:**
- Create: `apps/api/src/shared/ports/login.ts`, `apps/api/src/data/sqlite/login-store.ts`, `apps/api/src/site/login-service.ts`
- Modify: `apps/api/src/data/sqlite/index.ts` (`SqliteRepos.loginStore`), `apps/api/src/notify/notification-card.ts` (`loginLinkCard`)
- Test: `apps/api/src/data/sqlite/login-store.test.ts`, `apps/api/src/site/login-service.test.ts`

**Interfaces:**
- Consumes: `NotificationOutbox`, `EmployeeRepo`, `Clock`, `SqliteRepos`.
- Produces:
  - `LoginStore`: `replaceToken(email: string, tokenHash: string, expiresAt: Date, now: Date): Promise<void>` (xóa hoặc vô hiệu token chưa dùng của email rồi lưu token mới); `consume(tokenHash: string, now: Date): Promise<string | null>` (trong một giao dịch: khớp hash, chưa dùng, `expiresAt > now` thì đánh dấu đã dùng và trả email); `countAttempts(scope: 'email' | 'ip', key: string, since: Date): Promise<number>`; `recordAttempt(scope: 'email' | 'ip', key: string, at: Date): Promise<void>`; `prune(before: Date): Promise<void>` (xóa token có `created_at < before` và lượt có `at < before`).
  - `loginLinkCard(url: string): NotificationCard` (tiêu đề "Đăng nhập HR Portal", một dòng "Bấm nút bên dưới để đăng nhập. Link dùng được một lần và hết hạn sau 10 phút.", một nút `Action.OpenUrl` tên "Đăng nhập").
  - `LoginService`: `requestLink(i: { email: string; ip: string; returnTo?: string }): Promise<void>` (không bao giờ ném vì email sai hay bị chặn); `consume(token: string): Promise<string | null>` (email chuẩn hóa chữ thường, hoặc `null`); `issueLink(email: string, returnTo?: string): Promise<string | null>` (cho script vận hành: trả URL, không gửi Teams, không tính giới hạn; `null` nếu email không hợp lệ).
  - `createLoginService(d: { store: LoginStore; outbox: NotificationOutbox; employees: EmployeeRepo; clock: Clock; baseUrl: string; ownerEmail: string }): LoginService`. Hằng: `TOKEN_TTL_MS = 600_000`, `EMAIL_LIMIT = 3`, `IP_LIMIT = 200`, `WINDOW_MS = 900_000`, `PRUNE_AFTER_MS = 86_400_000`. Thứ tự trong `requestLink`: chuẩn hóa email (trim, chữ thường); hợp lệ là nhân viên `Active` hoặc `ownerEmail`; email **không** hợp lệ → `recordAttempt('ip', ip)` rồi thôi; IP đã có `>= IP_LIMIT` lượt `ip` trong cửa sổ → thôi (cả email hợp lệ); email đã có `>= EMAIL_LIMIT` lượt `email` trong cửa sổ → thôi; còn lại: `recordAttempt('email', email)`, `store.prune(now − PRUNE_AFTER_MS)`, `outbox.cancelPendingLoginLinks(email, 'Đã thay bằng link mới')`, `replaceToken`, `enqueueLoginLink`. Lượt hợp lệ **không** ghi lượt `ip`. `employees` truyền vào là repo gốc, không qua cache, để người vừa nạp bằng `import:hr` đăng nhập được ngay. Link: `<baseUrl>/auth/verify?token=<token>` kèm `&returnTo=<encodeURIComponent(safeReturnTo(returnTo))>` khi `returnTo` khác `/`. Khóa thông báo: `LOGIN-<randomUUID()>`.

- [x] **Step 1: Viết `login-store.test.ts`:** `consume` đúng một lần (lần hai `null`); `consume` token đúng ở `expiresAt` (`expiresAt > now` mới dùng được) trả `null`; `replaceToken` vô hiệu token cũ chưa dùng của cùng email nhưng không đụng email khác; `countAttempts` chỉ đếm bản ghi `at >= since` đúng `scope` và `key`; `prune(t)` xóa token và lượt trước `t`, giữ phần từ `t` trở đi.
- [x] **Step 2: Viết `login-service.test.ts`** (`FakeClock`, `:memory:`, nhân viên qua `writer`): (a) nhân viên `Active` → đúng một `LOGIN_LINK` trong `listPending` với `recipient` là email chuẩn hóa và `card` chứa URL có `token`; (b) **DB không chứa token thô**: `SELECT token_hash FROM login_tokens` khác token lấy từ URL, và token thô không xuất hiện ở bất kỳ cột nào của `login_tokens`; (c) email lạ, nhân viên `active=false`: không có thông báo, `requestLink` vẫn resolve; (d) `OWNER_EMAIL` không có trong `employees`: có thông báo; (e) email viết `'  A@Tenomad.com '` khớp `a@tenomad.com`; (f) yêu cầu thứ 4 của một email trong 15 phút: không thêm thông báo; sau 15 phút 1 ms lại gửi được; (g) **văn phòng chung IP:** 30 nhân viên khác nhau xin link từ cùng một IP trong 1 phút → đủ 30 thông báo; 200 email lạ từ một IP rồi một nhân viên từ chính IP đó → không có thông báo cho nhân viên đó; cùng nhân viên từ IP khác → có thông báo; (h) yêu cầu mới của cùng email vô hiệu token trước (`consume(token1)` là `null`, `consume(token2)` ra email); (i) `consume` lần hai `null`; sau 10 phút 1 ms `null`; chuỗi rác và chuỗi rỗng `null`; (j) `issueLink`: nhân viên `Active` trả URL dùng được, email lạ `null`, không tạo thông báo, không tăng bộ đếm; (k) `returnTo` `//evil.com` được thay bằng `/` trong link; (l) yêu cầu lần hai của cùng email khi lần một còn `Chờ gửi`: dòng `LOGIN_LINK` cũ thành `Lỗi` 'Đã thay bằng link mới', `listPending` chỉ còn dòng mới; (m) lượt và token cũ hơn 1 ngày bị xóa sau một `requestLink` hợp lệ.
- [x] **Step 3: Chạy, xác nhận thất bại.**
- [x] **Step 4: Cài `login.ts`, `login-store.ts`, `login-service.ts`, `loginLinkCard`; thêm `loginStore` vào `createSqliteRepos`.** Băm bằng `createHash('sha256')`; tra token theo khóa chính là hash nên không cần so sánh thời gian hằng số.
- [x] **Step 5: Chạy `src/data/sqlite`, `src/site/login-service.test.ts`, `src/notify`, xác nhận pass.**
- [x] **Step 6: Commit:** `git add apps/api/src && git commit -m "feat(site): LoginService magic link với token băm và giới hạn tốc độ"`

---

### Task 8: Route và trang đăng nhập; bỏ OIDC khỏi server

**Files:**
- Create: `apps/api/src/site/client-ip.ts`, `apps/api/src/site/login-pages.ts`, `apps/api/src/site/login-app.ts`
- Modify: `apps/api/src/server.ts`, `apps/api/src/api/app.ts`, `apps/api/src/site/web.ts` (chuyển hướng sang `/dang-nhap`, dòng 77 và comment dòng 47), `apps/api/src/site/session.ts` (phiên 7 ngày, gia hạn), `apps/web/PARITY.md` (dòng nói `/auth/login`), `apps/api/src/site/testing.ts`, `apps/api/scripts/dev-fake-app.ts`, `apps/web/src/api.ts`, `apps/web/src/api.test.ts`; các test gọi `createApi`/`createServer`/`testAuth`: `src/api/app.test.ts`, `src/api/actions.test.ts`, `src/api/reads.test.ts`, `src/server.test.ts`, `scripts/dev-fake.test.ts`, `tests/uat/uat-07-stress-25-nguoi.test.ts`
- Delete: `apps/api/src/site/auth.ts`, `apps/api/src/site/app.ts`, `apps/api/src/site/app.test.ts`
- Test: `apps/api/src/site/login-app.test.ts`, `apps/api/src/site/client-ip.test.ts`

**Interfaces:**
- Consumes: `LoginService` (T7); `startSession`, `endSession`, `safeReturnTo`, `SiteDeps`; `ExportReader` (T4).
- Produces:
  - `clientIp(c: Context): string`: nếu địa chỉ kết nối là `127.0.0.1` hoặc `::1` và có `X-Forwarded-For` thì lấy phần tử **cuối** (đã cắt khoảng trắng; Caddy thêm IP client vào cuối, phần đầu do client tự đặt được); ngược lại là địa chỉ kết nối; không có thông tin kết nối (test) thì `'unknown'`.
  - `createLoginApp(deps: SiteDeps, login: LoginService): Hono` với: `GET /dang-nhap` (form email, `returnTo` qua query đã `safeReturnTo`); `POST /auth/request` (form `email`, `returnTo`; sai `Origin` → 403; gọi `login.requestLink`; luôn trả cùng một trang 200 "Nếu email có trong hệ thống, link đăng nhập đã được gửi vào Teams."); `GET /auth/verify?token=` (trang có một nút; **không gọi store**; header `Cache-Control: no-store` và `Referrer-Policy: same-origin`; **không** dùng `no-referrer`, vì khi đó trình duyệt gửi `Origin: null` lúc POST form và `POST /auth/verify` trả 403); `POST /auth/verify` (sai `Origin` → 403; `login.consume` rỗng → 400 trang "Link không hợp lệ hoặc đã hết hạn."; đúng → `startSession` rồi 302 tới `safeReturnTo(returnTo)`); `POST /auth/logout` (như cũ nhưng chuyển về `/dang-nhap`). Trang do `login-pages.ts` dựng bằng HTML thuần, escape mọi giá trị chèn vào, không script.
  - `createExportsApp(deps: SiteDeps & { exportReader: ExportReader }): Hono` với `GET /exports/:name`: cần phiên; chỉ Admin hoặc owner (`viewer.isOwner`) → 200 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` kèm `Content-Disposition: attachment; filename="<name>"`; Member, Head, CEO → 403; không phiên → 302 `/dang-nhap?returnTo=<đường dẫn>`; tên sai định dạng `^[A-Za-z0-9._-]+\.xlsx$` hoặc không có file → 404. (Trong task này kiểu `SiteDeps` chưa có `exportReader`; T9 thêm vào `SiteDeps`.)
  - `createServer(deps: SiteDeps & { exportReader: ExportReader }, login: LoginService, opts: { distDir: string }): Hono` mount `createApi`, `createLoginApp`, `createExportsApp` rồi mới `createWeb`; `createApi(deps: SiteDeps): Hono<ApiEnv>` (bỏ tham số `auth` đã không dùng).
  - `stubLogin: LoginService` trong `site/testing.ts` (`requestLink` không làm gì, `consume` và `issueLink` trả `null`).
  - `session.ts`: `SESSION_SECONDS = 7 * 24 * 60 * 60`, `RENEW_AFTER_SECONDS = 24 * 60 * 60`; `readSessionAndRenew(c, site, clock): Promise<string | null>` đọc như `readSession`, và khi phiên hợp lệ có `hếtHạn − SESSION_SECONDS + RENEW_AFTER_SECONDS <= now` (đã cấp quá 24 giờ) thì gọi `startSession` cấp lại cookie 7 ngày. Middleware `/api/*`, `createWeb` và `createExportsApp` dùng hàm này thay `readSession`. Bỏ `OIDC_COOKIE`, `OIDC_SECONDS`.
  - `createWeb`: không phiên thì 302 `/dang-nhap?returnTo=<đường dẫn>` (thay `/auth/login`).

- [x] **Step 1: Viết `client-ip.test.ts`:** (a) kết nối `127.0.0.1` + `X-Forwarded-For: 1.2.3.4, 203.0.113.9` → `203.0.113.9` (phần tử cuối); (b) kết nối `198.51.100.4` + `X-Forwarded-For: 1.2.3.4` → `198.51.100.4` (không tin header từ ngoài); (c) không có thông tin kết nối → `'unknown'`.
- [x] **Step 2: Viết `login-app.test.ts`** (SQLite `:memory:`, `FakeClock`, hono `app.request`): (a) `GET /dang-nhap` 200 có ô email; (b) **cùng phản hồi:** `POST /auth/request` cho email nhân viên, email lạ, nhân viên không `Active` và email vượt giới hạn cho `status` và `text()` **bằng nhau từng ký tự**; chỉ email hợp lệ làm `listPending` có thêm một dòng; (c) `POST /auth/request` sai `Origin` → 403 và không có dòng mới; (d) **trình xem trước link:** `GET /auth/verify?token=T` hai lần, sau đó `POST /auth/verify` với `T` vẫn đăng nhập được (302, có `Set-Cookie: hr_session`); `POST` lần hai với cùng `T` → 400; (e) `POST /auth/verify` sai `Origin` → 403 và token chưa bị dùng; (f) token rác → 400 cùng nội dung với token hết hạn; (g) `returnTo=//evil.com` → `Location: /`; `returnTo=/duyet/REQ-1` → `Location: /duyet/REQ-1`; (h) giá trị `token` chứa `"><script>` được escape trong HTML; (i) `POST /auth/logout` → 302 `/dang-nhap` và xóa cookie; (j) **tải file xuất công:** Admin 200 đúng nội dung và `Content-Disposition`; owner 200; Member 403; không phiên 302; `/exports/..%2fhr-portal.db` và tên không đuôi `.xlsx` → 404; file không có → 404; (k) **gia hạn phiên:** cookie cấp 25 giờ trước, `GET /api/me` 200 và có `Set-Cookie: hr_session` mới với `Max-Age=604800`; cookie cấp 1 giờ trước thì không có `Set-Cookie`; cookie cấp 7 ngày 1 giây trước → 401; (l) `GET /duyet/REQ-1` không phiên → 302 `/dang-nhap?returnTo=%2Fduyet%2FREQ-1`; `GET /dang-nhap` không bị fallback SPA nuốt.
- [x] **Step 3: Chạy, xác nhận thất bại.**
- [x] **Step 4: Cài `client-ip.ts`, `login-pages.ts`, `login-app.ts`, `createExportsApp`; đổi chữ ký `createServer`, `createApi`; xóa `site/auth.ts`, `site/app.ts`, `site/app.test.ts`; thay `testAuth` trong `site/testing.ts` bằng `stubLogin`.** `createLoginApp` phải được mount trước `createWeb` để `/dang-nhap` không rơi vào fallback SPA.
- [x] **Step 5: Sửa các test gọi `createApi(deps, testAuth(...))` thành `createApi(deps)` và `createServer(deps, testAuth(...), opts)` thành `createServer({ ...deps, exportReader }, stubLogin, opts)`** (`exportReader` lấy từ `InMemoryExportStore` hoặc `createSqliteRepos` tùy test); sửa `scripts/dev-fake-app.ts` dùng `stubLogin` và bỏ `devAuth`. Web: `api.ts` chuyển hướng 401 sang `'/dang-nhap?returnTo=' + encodeURIComponent(...)`, sửa `api.test.ts` và dòng tương ứng trong `apps/web/PARITY.md`. Viết lại các ca `/auth/login`, `/auth/callback` trong `src/server.test.ts` (khoảng 8 ca: dòng 60-214, 323) theo `/dang-nhap`, `/auth/request`, `/auth/verify`. Sau bước này `rg -n "auth/login|auth/callback" apps --glob '!**/dist/**'` không in dòng nào.
- [x] **Step 6: Chạy:** `cd apps/api && TZ=UTC pnpm exec vitest run src/site src/api src/server.test.ts scripts/dev-fake.test.ts tests/uat/uat-07-stress-25-nguoi.test.ts` và `pnpm --filter @hr-portal/web test`; kỳ vọng pass. (`tsc` chưa xanh toàn cục tới hết T10 vì `main.ts` và Graph còn nối cũ.)
- [x] **Step 7: Commit:** `git add -A apps && git commit -m "feat(site): đăng nhập magic link và tải file xuất công, bỏ OIDC khỏi server"`

---

### Task 9: Nối service với SQLite, cấu hình mới, main.ts

**Files:**
- Modify: `apps/api/src/shared/config.ts`, `apps/api/src/shared/config.test.ts`, `apps/api/src/service.ts`, `apps/api/src/service.test.ts`, `apps/api/src/main.ts`, `apps/api/src/main.test.ts`, `apps/api/src/site/deps.ts`, `apps/api/.env.example`
- Test: `apps/api/src/service.test.ts`, `apps/api/src/shared/config.test.ts`

**Interfaces:**
- Consumes: `SqliteRepos`, `createDispatcher`, `createFlowClient`, `createLogOnlyFlowClient`, `createLoginService`, `startBackups`.
- Produces:
  - `Config`: bỏ `entra`, `sharepoint`; thêm `data: { dir: string; backupDir: string }` và `notify: { flowUrls: string[]; flowSecret: string | null }` (`NOTIFY_FLOW_URLS` tách theo dấu phẩy, bỏ phần tử rỗng). `DATA_DIR` mặc định `./data`; `BACKUP_DIR` mặc định `<DATA_DIR>/backups`. `APP_ENV=production` bắt buộc `NOTIFY_FLOW_URLS` (ít nhất một URL, mọi URL `https`) và `NOTIFY_FLOW_SECRET`; development được trống. `ENTRA_*` và `SHAREPOINT_SITE_ID` nếu còn trong môi trường thì bị bỏ qua, không lỗi.
  - `ServicePorts { repos: AppRepos; outbox: NotificationOutbox; loginStore: LoginStore; exportReader: ExportReader; flows: FlowClient[]; logwork?; clock?; logger? }`; `Service` thêm `dispatcher: Dispatcher` và `login: LoginService` (`login` dùng `ports.repos.employees`, không qua cache); `SiteDeps` thêm `exportReader: ExportReader`.
  - `buildService(config: Config, ports: ServicePorts): Promise<Service>` (không còn gọi `createSharePointRepos`; `NotificationSender` nhận `kick: () => dispatcher.kick()`).

- [x] **Step 1: Sửa `config.test.ts`:** bỏ ca và biến của Entra, SharePoint; thêm ca: production thiếu `NOTIFY_FLOW_URLS` hoặc `NOTIFY_FLOW_SECRET` thì `ConfigError` nêu đúng tên biến; production có một URL `http://...` trong danh sách thì lỗi; hai URL cách nhau dấu phẩy → `flowUrls` dài 2; development để trống hai biến vẫn nạp được với `flowUrls = []`, `flowSecret = null`; `BACKUP_DIR` mặc định theo `DATA_DIR`; còn `ENTRA_CLIENT_ID=x` trong env thì không lỗi.
- [x] **Step 2: Sửa `service.test.ts`:** thay `fakeSite` và `seedItems` bằng `createSqliteRepos({ dbFile: ':memory:', ... })` với nhân viên nạp qua `writer.upsertEmployee` (cùng dữ liệu `PEOPLE`), `flow` giả ghi lại lời gọi; giữ **mọi assertion** của hai ca hiện có (thông báo đúng giờ, nhật ký `CARD`, bản ghi chấm công đọc lại được), đọc lại qua `sqlite.repos` thay vì `createSharePointRepos`; thêm ca: sau giờ gửi thông báo, `dispatcher.drain()` POST đúng một lần cho mỗi dòng và dòng thành `Đã gửi` khi flow giả trả ok.
- [x] **Step 3: Chạy `src/shared/config.test.ts` và `src/service.test.ts`, xác nhận thất bại.**
- [x] **Step 4: Sửa `config.ts`, `service.ts`, `site/deps.ts`.**
- [x] **Step 5: Viết lại `main.ts`:** mở SQLite (`<DATA_DIR>/hr-portal.db`, `exports/` trong `DATA_DIR`; `create: config.appEnv === 'development'`; production chưa có file thì in "Chưa có cơ sở dữ liệu <đường dẫn>. Tạo bằng: pnpm --filter @hr-portal/api import:hr --employees <file> --apply" ra stderr và thoát mã 1), `flows` = một `createFlowClient` cho mỗi URL trong `NOTIFY_FLOW_URLS`, không có URL nào thì `[createLogOnlyFlowClient(...)]` (log "dev: không gọi flow"), `buildService`, `createServer(service.siteDeps, service.login, { distDir })`, `service.dispatcher.start()`, `startBackups(...)`; `shutdown`: ngừng nhận request, `dispatcher.stop()`, dừng backup, `jobs.stop()`, đóng DB. Sửa `main.test.ts`: kỳ vọng `stderr` chứa `APP_ENV` (không còn `ENTRA_TENANT_ID`); thêm ca `APP_ENV=production` đủ biến, `DATA_DIR` là thư mục tạm rỗng: thoát mã 1, `stderr` chứa `import:hr`, và không có file `hr-portal.db` nào được tạo.
- [x] **Step 6: Sửa `.env.example`:** bỏ khối Entra và `SHAREPOINT_SITE_ID`; thêm `DATA_DIR` (comment: production không tự tạo DB, tạo bằng `import:hr --apply`), `BACKUP_DIR`, `NOTIFY_FLOW_URLS` (comment: URL các bản flow, cách nhau dấu phẩy), `NOTIFY_FLOW_SECRET` kèm comment ngắn; sửa comment `OWNER_EMAIL` ("vào được site bằng magic link dù không có trong nhân viên").
- [x] **Step 7: Chạy:** `cd apps/api && TZ=UTC pnpm exec vitest run src/shared src/service.test.ts src/main.test.ts`, xác nhận pass. (`tsc` xanh toàn cục ở cuối T10.)
- [x] **Step 8: Commit:** `git add -A apps && git commit -m "feat(api): nối service với SQLite, cấu hình DATA_DIR và flow thông báo"`

---

### Task 10: Gỡ Graph, SharePoint, Entra khỏi code

**Files:**
- Delete: `apps/api/src/data/graph/`, `apps/api/src/data/list-store.ts` và `list-store.test.ts`, `apps/api/src/data/schema.ts` và `schema.test.ts`, `apps/api/src/data/codecs.ts` và `codecs.test.ts`, `apps/api/src/data/{adjustment-log,attendance,bot-state,notification,request}-repo.ts` và test tương ứng, `apps/api/src/data/{reference-repos,export-store}.ts` và test, `apps/api/src/data/index.ts` và `index.test.ts`, `apps/api/src/data/concurrency.test.ts`, `apps/api/src/data/testing/fake-site.ts`, `apps/api/scripts/provision/`, `apps/api/src/jobs/payload-size.test.ts`
- Modify: `apps/api/src/data/contract.test.ts` (bỏ nhánh SharePoint FakeGraph), `apps/api/scripts/stress/{testing,stress,run}.ts`, `apps/api/scripts/stress/stress.test.ts`, `apps/api/tests/uat/xuatcong-fake-site.ts` (đổi tên `xuatcong-sqlite.ts`), `apps/api/tests/uat/uat-16-xuat-cong.test.ts`, `apps/api/package.json`, `apps/api/tests/uat/README.md`
- Test: toàn repo

**Interfaces:**
- Consumes: `createSqliteRepos` (T5).
- Produces: `sqliteStressWorld(o: { seed: number }): Promise<{ instances: BotDeps[]; lines: string[] }>` trong `scripts/stress/testing.ts`: đúng **một** instance trên SQLite `:memory:`; giữ kiểu mảng `instances` để `stress.ts` (`runStress`, `runCrowd`, `runSameRecord`) không phải đổi. Không giả lập nhiều process: service chạy một process (spec mục 3).

- [x] **Step 1: Chuyển test và script còn dùng FakeGraph sang SQLite** (làm trước khi xóa):
  - `scripts/stress/testing.ts`: thay `fakeStressWorld` bằng `sqliteStressWorld`; `stress.test.ts` giữ assertion về kết quả (đủ 25 bản ghi, không lượt lỗi), **bỏ** assertion về số request Graph, `412`, `If-Match`, và bỏ các ca `instances: 2`, `wrapFetch` (giả lập nhiều process ghi qua ETag, không còn ý nghĩa); `runSameRecord` vẫn chạy trên một instance.
  - `scripts/stress/run.ts`: chạy trên file DB tạm trong `os.tmpdir()` (không còn site thật), in báo cáo như cũ, xóa file khi xong.
  - `tests/uat/xuatcong-fake-site.ts` → `xuatcong-sqlite.ts` (`xuatcongOnSqlite`): nạp dữ liệu mẫu qua `writer` và repo SQLite, bỏ phần đếm request Graph (`breakdown`); `uat-16` giữ nguyên các assertion về file Excel và thời gian `<= 15_000` ms, bỏ assertion về số request; cập nhật `tests/uat/README.md` (bỏ số đo Graph, ghi số đo thời gian mới).
  - `jobs/payload-size.test.ts`: xóa (giới hạn 60.000 ký tự của `Payload` không còn).
- [x] **Step 2: Chạy:** `cd apps/api && TZ=UTC pnpm exec vitest run scripts/stress tests/uat`, kỳ vọng pass (Graph còn song song).
- [x] **Step 3: Xóa các file ở mục Delete;** sửa `data/contract.test.ts` còn hai nhánh in-memory và SQLite; trong `package.json` bỏ `@azure/identity`, `openid-client` và script `provision` nếu có; chạy `pnpm install` để cập nhật lockfile.
- [x] **Step 4: Xác nhận không còn tham chiếu:** `rg -n "@azure/identity|openid-client|data/graph|data/schema|list-store|createSharePointRepos|createGraphClient|fake-site|\.entra|config\.sharepoint" apps/api/src apps/api/scripts apps/api/tests` **không in ra dòng nào**.
- [x] **Step 5: Chạy toàn bộ:** `pnpm -r typecheck && pnpm -r lint && pnpm -r test`, kỳ vọng exit 0.
- [x] **Step 6: Commit:** `git add -A && git commit -m "refactor(data): gỡ Graph, SharePoint và Entra khỏi code"`

---

### Task 11: Script `import:hr`

**Files:**
- Create: `apps/api/src/data/import/csv.ts`, `apps/api/src/data/import/hr-csv.ts`, `apps/api/scripts/import-hr.ts`
- Modify: `apps/api/package.json` (script `"import:hr": "node --env-file=.env --import tsx scripts/import-hr.ts"`)
- Test: `apps/api/src/data/import/csv.test.ts`, `apps/api/src/data/import/hr-csv.test.ts`

**Interfaces:**
- Consumes: `HrDataWriter` (T2), `ROLES`, `LEAVE_TYPES`, `LEAVE_HALVES` từ `enums.ts`.
- Produces:
  - `parseCsv(text: string): string[][]` (RFC 4180: dấu nháy kép, dấu phẩy và xuống dòng trong ô, `""` là một nháy; bỏ BOM; bỏ dòng trống cuối).
  - `parseEmployees(text: string): ParseResult<Omit<Employee,'id'>>`, `parseLeaves(text): ParseResult<Omit<Leave,'id'>>`, `parseHolidays(text): ParseResult<Omit<Holiday,'id'>>` với `ParseResult<T> = { rows: T[]; errors: string[] }` (`errors` dạng `"<số dòng>: <cột> <lý do>"`). Tiêu đề cột trùng tên cột của list SharePoint cũ: `PersonnelID, FullName, Email, Unit, Role, ClickUpUserId, AttendanceRequired, LogworkRequired, Active, StartDate, EndDate, UnitHistory`; `PersonnelID, Date, Type, Half`; `Date, Name`. Boolean nhận `true/false/có/không/1/0` không phân biệt hoa thường; ô boolean để trống là `true`; ngày `YYYY-MM-DD`; `EndDate` và `Unit` trống là `null`.
  - `parseHolidayDates(text: string): ParseResult<LocalDate>` (chỉ cần cột `Date`, dùng cho xóa ngày lễ).
  - `scripts/import-hr.ts`: `--employees <file>`, `--leaves <file>`, `--holidays <file>`, `--delete-leaves <file>` (cột như nghỉ phép), `--delete-holidays <file>` (cột `Date`) (cho phép chỉ một phần), `--apply`. Không `--apply` thì không mở DB. Không có `--apply` chỉ kiểm và in tóm tắt (số dòng, số lỗi). Có lỗi ở bất kỳ file nào thì in hết lỗi và thoát mã 1 **không ghi gì**. Đủ sạch và có `--apply` thì ghi bằng `HrDataWriter` (nhân viên trước, rồi nghỉ phép, ngày lễ, rồi xóa nghỉ phép, xóa ngày lễ), in số đã ghi và đã xóa; dòng xóa không tìm thấy chỉ in cảnh báo, không làm thoát mã lỗi. Chạy lại cùng file không nhân đôi dữ liệu.

- [x] **Step 1: Viết `csv.test.ts`:** ô có dấu phẩy, ô có `""`, ô có xuống dòng, BOM đầu file, CRLF, dòng trống cuối.
- [x] **Step 2: Viết `hr-csv.test.ts`:** file hợp lệ → đúng `rows` (một nhân viên đầy đủ cột, một nhân viên chỉ có cột bắt buộc → `attendanceRequired = true`, `endDate = null`); lỗi: `Role` lạ `"Boss"`, `Email` không có `@`, `StartDate` `07/12/2026`, thiếu `PersonnelID`, `Type` `X`, `Half` `Tối`, thiếu cột tiêu đề bắt buộc, trùng `PersonnelID` trong cùng file đều ra đúng một dòng lỗi nêu số dòng; nhiều lỗi thì liệt kê hết, không dừng ở lỗi đầu. `parseHolidayDates`: file chỉ có cột `Date` hợp lệ; ngày sai định dạng ra lỗi nêu số dòng.
- [x] **Step 3: Chạy, xác nhận thất bại.**
- [x] **Step 4: Cài `csv.ts`, `hr-csv.ts`, `import-hr.ts`.** `import-hr.ts` mở DB bằng `createSqliteRepos` theo `loadConfig` (cùng `DATA_DIR` với service) với `create: true`: đây là nơi duy nhất tạo DB ở production.
- [x] **Step 5: Kiểm tay:** tạo ba file CSV mẫu trong thư mục tạm; chạy không `--apply` (kỳ vọng in tóm tắt, DB không đổi), rồi `--apply` hai lần (kỳ vọng lần hai không thêm dòng); `--delete-leaves` với một dòng có và một dòng không có (kỳ vọng in 1 đã xóa và 1 cảnh báo); đếm dòng các bảng bằng một lệnh `node` dùng `node:sqlite`.
- [x] **Step 6: Commit:** `git add apps/api && git commit -m "feat(scripts): import:hr nạp nhân viên, nghỉ phép, ngày lễ từ CSV"`

---

### Task 12: Script `login-link` cho owner

**Files:**
- Create: `apps/api/scripts/login-link.ts`
- Modify: `apps/api/package.json` (script `"login-link": "node --env-file=.env --import tsx scripts/login-link.ts"`)
- Test: `apps/api/scripts/login-link.test.ts`

**Interfaces:**
- Consumes: `LoginService.issueLink` (T7), `createSqliteRepos`.
- Produces: `runLoginLink(argv: string[], d: { login: LoginService; out: (s: string) => void; err: (s: string) => void }): Promise<number>` (trả exit code): thiếu email → 2; email không hợp lệ (`issueLink` trả `null`) → 1 và in lý do ra `err`; ngược lại in URL ra `out` và trả 0. `main` của file dựng `LoginService` trên DB thật (`create: false`) rồi gọi `runLoginLink`.

- [x] **Step 1: Viết test:** nhân viên `Active` → mã 0 và `out` nhận URL bắt đầu bằng `<baseUrl>/auth/verify?token=`, token đó `login.consume` ra đúng email một lần; email lạ → mã 1, `out` rỗng; không đối số → mã 2.
- [x] **Step 2: Chạy, xác nhận thất bại.**
- [x] **Step 3: Cài `login-link.ts`.**
- [x] **Step 4: Chạy test, xác nhận pass.**
- [x] **Step 5: Commit:** `git add apps/api && git commit -m "feat(scripts): login-link cấp link đăng nhập cho owner khi flow lỗi"`

---

### Task 13: UAT tích hợp và stress trên SQLite

**Files:**
- Create: `apps/api/tests/uat/uat-17-magic-link.test.ts`
- Modify: `apps/api/tests/uat/uat-07-stress-25-nguoi.test.ts`, `apps/api/tests/uat/README.md`
- Test: `apps/api/tests/uat/`

**Interfaces:**
- Consumes: `createSqliteRepos`, `buildService`, `createServer`, `createFlowClient` (với máy chủ HTTP giả của Node làm flow).

- [x] **Step 1: Viết `uat-17-magic-link.test.ts`** (một máy chủ `http` giả đóng vai flow, ghi lại body và kiểm `X-HR-Secret`; service dựng bằng `buildService` trên SQLite): (1) Member gọi `POST /auth/request`; sau `dispatcher.drain()` flow nhận đúng một POST có `recipient` là email Member, `kind = 'LOGIN_LINK'`, `card.actions[0].url` là link `/auth/verify?token=...`; (2) `GET` link rồi `POST /auth/verify` → cookie `hr_session`; `GET /api/me` với cookie đó trả đúng nhân viên; (3) dùng lại link → 400; (4) flow tắt (đóng server): `drain` năm lần, trước mỗi lần tiến `FakeClock` qua mốc thử lại (2, 4, 8, 16 phút) → thông báo thường thành `Lỗi` và có mặt trong báo cáo ngày Admin ở mục "Thông báo gửi lỗi"; (5) **khởi động lại:** tạo `buildService` mới trên cùng file DB tạm sau khi bật lại flow, `drain` gửi tiếp dòng `Chờ gửi` còn sót (ca này dùng file DB tạm, không dùng `:memory:`).
- [x] **Step 2: Sửa `uat-07`** để 25 `POST /api/actions` song song chạy trên repo SQLite (qua `createSqliteRepos`) thay vì repo giả; giữ assertion "đúng 25 bản ghi, không lượt nào lỗi".
- [x] **Step 3: Chạy:** `cd apps/api && TZ=UTC pnpm exec vitest run tests/uat`, kỳ vọng cả 17 UAT pass; ghi thời gian đo `uat-07` và `uat-16` vào `tests/uat/README.md`.
- [x] **Step 4: Chạy toàn bộ:** `pnpm -r typecheck && pnpm -r lint && pnpm -r test`, kỳ vọng exit 0.
- [x] **Step 5: Commit:** `git add apps/api/tests && git commit -m "test(uat): magic link đầu cuối và stress 25 người trên SQLite"`

---

### Task 14: Tài liệu vận hành và hướng dẫn dựng flow

**Files:**
- Modify: `docs/power-automate-flow.md` (viết ở T0), `docs/deploy.md`, `README.md`

**Interfaces:** không có; đây là tài liệu.

- [ ] **Step 1: Hoàn thiện `docs/power-automate-flow.md`** theo kết quả owner chạy thử ở T0: độ trễ đo được, hành vi khi flow bị giới hạn tốc độ (bài (e), (f)), số bản flow đã dựng, cách đặt giới hạn đồng thời của trigger, và bảng mã trả về mà service hiểu (200 đã gửi; 202 thiếu `Response`, không gửi lại; 401 sai secret; 429 tạm dừng theo `Retry-After`; 502 lỗi Teams, thử lại).
- [x] **Step 2: Sửa `docs/deploy.md`:** bỏ Entra và redirect URI; bảng biến môi trường mới; `DATA_DIR` phải nằm trên đĩa bền và chỉ user `hrportal` đọc ghi; sao lưu hằng ngày vào `BACKUP_DIR` **và** việc sao chép ra ngoài VPS là bước vận hành bắt buộc trước go-live (nêu ví dụ `rclone` hoặc snapshot của nhà cung cấp); CSP `form-action 'self'` (bỏ `https://login.microsoftonline.com`); health check `GET /dang-nhap` trả 200 và `/api/me` chưa phiên vẫn 401; mục "Khi flow hoặc Teams lỗi": dùng `pnpm --filter @hr-portal/api login-link <email>` trên VPS; mục nạp dữ liệu lần đầu bằng `import:hr` với ba CSV mẫu (production chưa có DB thì service không khởi động; `import:hr --apply` là bước tạo DB); mục sửa dữ liệu trước khi có trang quản trị (`--delete-leaves`, `--delete-holidays`); phiên đăng nhập 7 ngày tự gia hạn, nhân viên nghỉ việc đặt `Active = false` là mất quyền ngay.
- [x] **Step 3: Sửa `README.md`:** bảng biến môi trường (bỏ hai dòng Entra, SharePoint; thêm bốn biến mới) và phần mô tả kiến trúc nếu còn nhắc SharePoint hoặc Entra.
- [x] **Step 4: Kiểm:** `rg -n "Entra|SharePoint|ENTRA_|SHAREPOINT_" README.md docs/deploy.md docs/power-automate-flow.md` chỉ còn những dòng nói rõ là đã bỏ hoặc đã thay.
- [x] **Step 5: Commit:** `git add docs README.md && git commit -m "docs: hướng dẫn dựng flow, triển khai và vận hành sau khi bỏ Entra và SharePoint"`

---

## Self-Review

- **Spec coverage:** mục 5 (lưu trữ, file xuất, sao lưu): T1-T5, T8 (tải file), T9 (`DATA_DIR`). Mục 6 (thông báo HTTP, thử lại, ưu tiên LOGIN_LINK): T4, T6. Mục 7 (magic link, token, giới hạn, lối thoát owner): T7, T8, T12. Mục 8: **chỉ phần nạp CSV** (T11); trang quản trị, `admin_audit` và tính lại công sau sửa nhân viên **cố ý để plan sau go-live** (đã chốt). Mục 9 (cấu hình): T9. Mục 10 (flow, tài liệu): T0 (dựng thử, điểm dừng trước T6), T14. Mục 11 (ảnh hưởng code): T8-T10. Mục 12 (rủi ro): sao lưu ngoài VPS ở T14; cảnh báo `node:sqlite` ở T1 step 5; `ADMIN_ALERT` cho lỗi sao lưu/flow **hoãn** (ghi ở phần Phạm vi). Mục 13: bước 0 là T0, bước 1-3 là T1-T9, bước 4 một phần là T11, bước 5 là T10 và T14.
- **Nhất quán kiểu:** `NotificationOutbox`, `PendingNotification` (T4) dùng nguyên văn ở T6, T7; `LoginStore`/`LoginService` (T7) ở T8, T9, T12; `SqliteRepos` (T5, thêm `loginStore` ở T7) ở T9, T11, T12; `createServer(deps, login, opts)` (T8) ở T9.
- **Tỷ lệ:** plan dài hơn spec vì mỗi task nêu test; thân hàm không viết ra, chỉ chữ ký và assertion.
