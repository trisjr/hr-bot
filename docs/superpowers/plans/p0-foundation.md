# P0 Nền móng: Implementation Plan

> Cách thực thi do anh chọn lúc duyệt plan. Các bước dùng checkbox (`- [ ]`) để đánh dấu tiến độ.

**Goal:** Dựng khung dự án, contract (`src/shared/`), fake dùng chung và cấu hình để 5 teammate bắt đầu P1 song song, và chạy go/no-go cho bot trên Teams.

**Architecture:** `src/shared/` chứa kiểu dữ liệu của mọi list, interface ở mọi ranh giới module (ports), schema cấu hình, `Clock` và `KeyedQueue`. `src/shared/fakes/` chứa bản cài trong bộ nhớ của mọi port có I/O. Go/no-go là một spike tách riêng trong `scripts/spike/`, không nằm trong `src/bot/`.

**Tech Stack:** Node 24 LTS, pnpm, TypeScript 6.0 (strict; chưa lên 7 vì typescript-eslint 8.74 chỉ hỗ trợ TypeScript dưới 6.1), vitest, eslint + typescript-eslint, zod, date-fns v4 + `@date-fns/tz`, tsx. Spike dùng Microsoft Teams SDK (`@microsoft/teams.apps`, kiểm tra bản mới nhất lúc dựng).

**Spec:** [design](../specs/2026-11-25-hr-portal-design.md), [roadmap](2026-11-25-hr-portal-roadmap.md) (DoD P0 ở mục 4, DoD chung ở mục 3), [team-conventions](../../agents/team-conventions.md), [GLOSSARY.md](../../../GLOSSARY.md).

## Global Constraints

- Identifier trong code viết tiếng Anh theo GLOSSARY. Giá trị trạng thái dùng nguyên chuỗi lưu trên SharePoint (`'Đúng giờ'`, `'Chờ duyệt'`), không có lớp chuyển đổi.
- Cột Có/Không là cột Yes/No của SharePoint, trong code là `boolean`.
- Ngày làm việc là `LocalDate` (chuỗi `YYYY-MM-DD` theo `Asia/Ho_Chi_Minh`). Mốc giờ là `Date` (UTC).
- Code không gọi `new Date()` hay `Date.now()` để lấy giờ hiện tại, ngoại trừ `systemClock`. Giờ hiện tại đến qua `Clock` hoặc tham số `now`.
- Test chạy với `TZ=UTC` (đặt sẵn trong script `test`).
- Không có secret trong repo. Mọi biến môi trường đều có trong `.env.example`, không kèm giá trị bí mật.
- Commit một dòng: `<type>(<scope>): <summary>`, không có body, không có trailer.
- `Unit` là `string`, không viết cứng danh sách Unit.

## Review Focus

1. **Lệch ngày quanh nửa đêm giờ VN:** 2026-12-07T16:59Z là ngày 07/12, còn 2026-12-07T17:00Z đã là ngày 08/12 theo giờ VN. Test ở Task 2.
2. **Hàm `mutate` ném lỗi:** bản ghi giữ nguyên, và lượt `mutate` kế tiếp cùng RecordID vẫn chạy. Test ở Task 4 (`KeyedQueue`) và Task 7 (fake repo).
3. **Hàm biến đổi sửa thẳng object đầu vào:** fake phải trả bản sao, để test không xanh nhờ dùng chung object. Test ở Task 7.
4. **Biến môi trường để rỗng (`DEV_CLOCK_START=`)** được coi là không đặt, không phải ngày sai. Test ở Task 5.
5. **Khoảng ngày lấy cả hai đầu:** `listInRange('2026-12-01', '2026-12-31')` có cả ngày 01 và ngày 31. Test ở Task 7.

---

## Bảng interface → người cài → module dùng

| Interface (file) | Người cài | Module dùng |
| :--- | :--- | :--- |
| `Clock` (`ports/clock.ts`) | lead: `systemClock`, `createDevClock` | mọi module |
| `KeyedQueue` (`keyed-queue.ts`) | lead | `sharepoint-store`, fakes |
| `EmployeeRepo`, `LeaveRepo`, `HolidayRepo` (`ports/repos.ts`) | `sharepoint-store` | `teams-bot`, `reports-export`, jobs |
| `AttendanceRepo`, `RequestRepo` | `sharepoint-store` | `teams-bot`, `reports-export`, jobs |
| `AdjustmentLogRepo` | `sharepoint-store` | `teams-bot`, `reports-export`, jobs |
| `BotStateRepo` | `sharepoint-store` | `teams-bot`, `reports-export` (mục "Chưa cài bot"), jobs |
| `ExportStore` (`ports/export-store.ts`) | `sharepoint-store` | `reports-export` |
| `LogworkSource` (`ports/logwork.ts`) | `clickup-logwork` | `teams-bot`, jobs |
| `AttendanceRules` (`ports/attendance-rules.ts`) | `attendance-rules` | `teams-bot`, `reports-export`, jobs |
| `ReportBuilder` (`ports/reports.ts`) | `reports-export` | jobs |
| `ReportDatasetLoader` (`ports/reports.ts`) | `reports-export` (đọc qua các repo) | jobs |
| `MonthlyExporter` (`ports/reports.ts`) | `reports-export` (đọc qua repo, sinh Excel, lưu qua `ExportStore`) | jobs (chốt công tháng), `teams-bot` (`/xuatcong`) |
| `CardSender` (`ports/card-sender.ts`) | `teams-bot` | jobs, `teams-bot` |
| `RescanLeaves` (`ports/rescan.ts`, thêm ở P1) | lead (jobs) | `teams-bot` (`/xuatcong`) |
| Fake của mọi port có I/O (`fakes/`) | lead | mọi module (trong test) |

`AttendanceRules` và `ReportBuilder` là hàm thuần nên không có fake. `ReportDatasetLoader` cũng không có fake: test của jobs dùng bản thật chạy trên fake repo. Phần sinh Excel là chi tiết bên trong `MonthlyExporter`, không nằm trong contract.

## Bảng đối chiếu cột → trường

Cột nghiệp vụ nào ở design mục 6 cũng có đúng một trường. Cột `CreatedAt`/`UpdatedAt` (design mục 6 yêu cầu cho mọi list do bot ghi) có ở mọi list đó trên SharePoint, nhưng chỉ có trường khi code cần đọc; còn lại là cột chỉ ghi (`field: null` trong `src/data/schema.ts`), repo tự điền theo `Clock`. Các dòng "chỉ ghi" dưới đây ghi rõ điều đó (bổ sung sau nghiệm thu 26/11). Trường `id` không phải cột: đó là ID item do SharePoint cấp, chỉ có ở `Employee`, `Leave`, `Holiday` và `AdjustmentLog`. Các list còn lại dùng `Title` làm khóa, và repo tự quản lý ID item ở bên trong.

**`HR_Employees` → `Employee`**

| Cột | Trường | Kiểu |
| :--- | :--- | :--- |
| `PersonnelID` | `personnelId` | `string` |
| `FullName` | `fullName` | `string` |
| `Email` | `email` | `string` |
| `Unit` | `unit` | `string \| null` |
| `Role` | `role` | `Role` |
| `ClickUpUserId` | `clickUpUserId` | `string \| null` |
| `AttendanceRequired` | `attendanceRequired` | `boolean` |
| `LogworkRequired` | `logworkRequired` | `boolean` |
| `Active` | `active` | `boolean` |
| `StartDate` | `startDate` | `LocalDate` |
| `EndDate` | `endDate` | `LocalDate \| null` |
| `UnitHistory` | `unitHistory` | `string \| null` |

**`HR_Leaves` → `Leave`**: `PersonnelID` → `personnelId: string`; `Date` → `date: LocalDate`; `Type` → `type: LeaveType`; `Half` → `half: LeaveHalf`.

**`HR_Holidays` → `Holiday`**: `Date` → `date: LocalDate`; `Name` → `name: string`.

**`HR_Attendance_Records` → `AttendanceRecord`**

| Cột | Trường | Kiểu |
| :--- | :--- | :--- |
| `Title` (RecordID) | `recordId` | `string` (`ATT-YYYYMMDD-<PersonnelID>`) |
| `WorkDate` | `workDate` | `LocalDate` |
| `PersonnelID` | `personnelId` | `string` |
| `FullName` | `fullName` | `string` |
| `Unit` | `unit` | `string \| null` |
| `InMorning` | `inMorning` | `Date \| null` |
| `OutMorning` | `outMorning` | `Date \| null` |
| `InAfternoon` | `inAfternoon` | `Date \| null` |
| `OutAfternoon` | `outAfternoon` | `Date \| null` |
| `Shift1Status` | `shift1Status` | `ShiftStatus \| null` |
| `Shift2Status` | `shift2Status` | `ShiftStatus \| null` |
| `DailyCode` | `dailyCode` | `string \| null` |
| `LateMinutes` | `lateMinutes` | `number` |
| `EarlyMinutes` | `earlyMinutes` | `number` |
| `ShortfallMinutes` | `shortfallMinutes` | `number` |
| `OTMinutes` | `otMinutes` | `number` |
| `IsCompensated` | `isCompensated` | `boolean` |
| `LogworkStatus` | `logworkStatus` | `LogworkStatus \| null` |
| `ClickUpTasks` | `clickUpTasks` | `string \| null` |
| `SourceAudit` | `sourceAudit` | `SourceAudit[]` |
| `Flags` | `flags` | `AttendanceFlag[]` |
| `CreatedAt`, `UpdatedAt` | — (chỉ ghi) | — |

**`HR_Requests` → `HrRequest`**

| Cột | Trường | Kiểu |
| :--- | :--- | :--- |
| `Title` (mã đơn) | `requestId` | `string` (`REQ-YYYYMMDD-<PersonnelID>-<Type>[-<Shift>]`) |
| `Type` | `type` | `RequestType` |
| `PersonnelID` | `personnelId` | `string` |
| `WorkDate` | `workDate` | `LocalDate` |
| `Shift` | `shift` | `ShiftName \| null` |
| `Reason` | `reason` | `string` |
| `Note` | `note` | `string \| null` |
| `PreNotified` | `preNotified` | `boolean` |
| `Status` | `status` | `RequestStatus` |
| `Approver` | `approver` | `string \| null` (PersonnelID; `null` với `LATE_NOTICE`) |
| `DecidedBy` | `decidedBy` | `string \| null` |
| `DecidedAt` | `decidedAt` | `Date \| null` |
| `SubmitDeadline` | `submitDeadline` | `Date \| null` |
| `OTStart` | `otStart` | `Date \| null` |
| `OTEnd` | `otEnd` | `Date \| null` |
| `CreatedAt` (cột riêng, ghi theo `Clock` của bot; sửa ở P1) | `createdAt` | `Date` |
| `UpdatedAt` | — (chỉ ghi) | — |

**`HR_Adjustment_Logs` → `AdjustmentLog`**

| Cột (tên mô tả ở design) | Trường | Kiểu |
| :--- | :--- | :--- |
| `At` (thời điểm) | `at` | `Date` |
| `Actor` (người thực hiện) | `actor` | `string` (PersonnelID hoặc `'BOT'`) |
| `Subject` (người bị áp dụng) | `subject` | `string` |
| `Source` (nguồn) | `source` | `AdjustmentSource` |
| `RecordID` | `recordId` | `string` |
| `Field` (trường bị đổi) | `field` | `string` (tên cột SharePoint) |
| `OldValue` | `oldValue` | `string \| null` |
| `NewValue` | `newValue` | `string \| null` |
| `Reason` (lý do) | `reason` | `string \| null` |
| `CreatedAt`, `UpdatedAt` | — (chỉ ghi) | — |

**`HR_Portal_State`** là 1 list chứa 2 loại item, phân biệt bằng cột `Kind`:

| Cột | `ConversationEntry` (`Kind = CONVERSATION`) | `CardLogEntry` (`Kind = CARD`) |
| :--- | :--- | :--- |
| `Title` | `CONV-<aadObjectId>` | `key` (`cardKey(...)`) |
| `AadObjectId` | `aadObjectId: string` | — |
| `UPN` | `upn: string` | — |
| `PersonnelID` | `personnelId: string \| null` | — |
| `ConversationId` | `conversationId: string` | `conversationId: string \| null` |
| `Payload` (JSON) | `reference: unknown` | `target: CardTarget`, `intent: CardIntent` (để gửi lại từ nhật ký) |
| `WorkDate` | — | `workDate: LocalDate` |
| `CardKind` | — | `cardKind: CardIntent['kind']` |
| `CardStatus` | — | `status: 'Đang gửi' \| 'Đã gửi' \| 'Lỗi'` |
| `ActivityId` | — | `activityId: string \| null` |
| `Error` | — | `error: string \| null` |
| `UpdatedAt` (cột riêng, ghi theo `Clock` của bot; sửa ở P1) | `updatedAt: Date` | `updatedAt: Date` |
| `CreatedAt` | — (chỉ ghi) | — (chỉ ghi) |

**`HR_Exports`** là thư viện file, không có kiểu dữ liệu. Truy cập qua `ExportStore`.

---

## File Structure

```text
package.json, pnpm-lock.yaml, tsconfig.json, eslint.config.js, vitest.config.ts
.nvmrc, .gitignore, .env.example
src/main.ts                         nạp cấu hình, dừng nếu sai (lead)
src/shared/time.ts                  LocalDate, giờ VN, tuần ISO
src/shared/keyed-queue.ts           hàng đợi tuần tự theo khóa
src/shared/clock.ts                 systemClock, createDevClock
src/shared/config.ts                schema zod, loadConfig, ConfigError
src/shared/model/employee.ts        Employee, Role
src/shared/model/leave.ts           Leave, Holiday
src/shared/model/attendance.ts      AttendanceRecord, recordIdOf
src/shared/model/request.ts         HrRequest, requestIdOf
src/shared/model/adjustment-log.ts  AdjustmentLog
src/shared/model/bot-state.ts       ConversationEntry, CardLogEntry
src/shared/ports/clock.ts           Clock
src/shared/ports/repos.ts           7 repo
src/shared/ports/export-store.ts    ExportStore
src/shared/ports/logwork.ts         LogworkSource
src/shared/ports/attendance-rules.ts AttendanceRules
src/shared/ports/reports.ts         ReportBuilder, ReportDatasetLoader, MonthlyExporter, ReportDocument
src/shared/ports/card-sender.ts     CardSender, CardIntent, CardTarget, cardKey
src/shared/fakes/                   fake-clock.ts, in-memory-repos.ts, in-memory-export-store.ts,
                                    fake-logwork-source.ts, recording-card-sender.ts,
                                    recording-monthly-exporter.ts
src/{domain,data,bot,cards,integrations/clickup,reports,export,jobs}/.gitkeep
scripts/provision/.gitkeep, scripts/stress/.gitkeep, tests/uat/.gitkeep
scripts/spike/go-no-go.ts           spike go/no-go (lead)
```

Test đặt cạnh file nguồn, dạng `*.test.ts`.

---

### Task 1: Khung dự án

**Files:**
- Create: `package.json`, `tsconfig.json`, `eslint.config.js`, `vitest.config.ts`, `.nvmrc`, `.gitignore`, `.env.example`, các `.gitkeep` ở cây thư mục trên, `src/shared/smoke.test.ts`

**Interfaces:**
- Produces: 3 lệnh `pnpm test` (`TZ=UTC vitest run`), `pnpm typecheck` (`tsc --noEmit`), `pnpm lint` (`eslint .`).

- [ ] **Step 1:** `package.json` có `"type": "module"`, `engines.node: ">=24"`, và 3 script ở trên. `.nvmrc` = `24`. Dev deps: `typescript`, `vitest`, `eslint`, `typescript-eslint`, `@eslint/js`, `tsx`, `@types/node`. Deps: `zod`, `date-fns`, `@date-fns/tz`.
- [ ] **Step 2:** `tsconfig.json` bật `strict`, `noUncheckedIndexedAccess`, `module`/`moduleResolution` = `NodeNext`, `target` = `ES2024`, `include`: `src`, `scripts`. eslint dùng `tseslint.configs.recommendedTypeChecked`, dùng `no-restricted-syntax` để cấm `NewExpression[callee.name='Date'][arguments.length=0]` và `Date.now()` trong `src/**`, trừ `src/shared/clock.ts`.
- [ ] **Step 3:** `.gitignore` gồm `node_modules`, `dist`, `.env`, `.spike/`. `.env.example` tạm có `APP_ENV=development`. Task 5 sẽ điền đủ.
- [ ] **Step 4:** Viết `src/shared/smoke.test.ts`: `expect(process.env.TZ).toBe('UTC')`.
- [ ] **Step 5:** Chạy `pnpm install && pnpm test && pnpm typecheck && pnpm lint`. Kỳ vọng cả 3 lệnh đều sạch.
- [ ] **Step 6:** Commit `chore(repo): scaffold typescript project with test, typecheck, lint`.

### Task 2: Thời gian

**Files:**
- Create: `src/shared/time.ts`, `src/shared/time.test.ts`

**Interfaces:**
- Produces:
  - `BUSINESS_TZ = 'Asia/Ho_Chi_Minh'`
  - `type LocalDate = string & { readonly __brand: 'LocalDate' }`, `type LocalTime = string & { readonly __brand: 'LocalTime' }` (`HH:MM`)
  - `parseLocalDate(s: string): LocalDate` (ném lỗi nếu không phải ngày hợp lệ dạng `YYYY-MM-DD`), `parseLocalTime(s: string): LocalTime`
  - `localDateOf(instant: Date): LocalDate`
  - `instantAt(date: LocalDate, time: LocalTime): Date` (giờ VN → UTC)
  - `addDays(date: LocalDate, n: number): LocalDate`
  - `dayOfWeek(date: LocalDate): 1|2|3|4|5|6|7` (1 = Thứ 2, 7 = CN)
  - `isoWeekOf(date: LocalDate): { year: number; week: number }`
  - `type IsoWeek = { year: number; week: number }`

- [ ] **Step 1:** Viết test:
  - `localDateOf(new Date('2026-12-07T16:59:00Z'))` → `'2026-12-07'`; `localDateOf(new Date('2026-12-07T17:00:00Z'))` → `'2026-12-08'`.
  - `instantAt('2026-12-07', '08:00').toISOString()` → `'2026-12-07T01:00:00.000Z'`.
  - `addDays('2026-12-31', 1)` → `'2027-01-01'`.
  - `dayOfWeek('2026-12-07')` → `1`; `dayOfWeek('2026-12-06')` → `7`.
  - `isoWeekOf('2026-12-31')` → `{ year: 2026, week: 53 }`; `isoWeekOf('2027-01-04')` → `{ year: 2027, week: 1 }`; `isoWeekOf('2021-01-03')` → `{ year: 2020, week: 53 }`.
  - `parseLocalDate('2026-02-30')` ném lỗi; `parseLocalTime('8:00')` ném lỗi.
- [ ] **Step 2:** Cài bằng `TZDate` của `@date-fns/tz` cùng `getISOWeek`/`getISOWeekYear` của date-fns.
- [ ] **Step 3:** Chạy `pnpm test src/shared/time.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(shared): add local date and business timezone helpers`.

### Task 3: Kiểu dữ liệu các list

**Files:**
- Create: `src/shared/model/*.ts` (6 file), `src/shared/model/ids.test.ts`

**Interfaces:**
- Consumes: `LocalDate` (Task 2).
- Produces: đúng các trường trong "Bảng đối chiếu cột → trường". `Employee`, `Leave`, `Holiday` và `AdjustmentLog` có thêm `id: string`. Kèm theo các kiểu sau:
  - `Role = 'Member' | 'Head' | 'Admin' | 'CEO'`
  - `LeaveType = 'P' | 'Ô' | 'KL'`, `LeaveHalf = 'Cả ngày' | 'Sáng' | 'Chiều'`
  - `ShiftName = 'Sáng' | 'Chiều'`
  - `ShiftStatus = 'Đúng giờ' | 'Muộn' | 'Nghỉ phép (P)' | 'Nghỉ ốm (Ô)' | 'Nghỉ không lương (KL)' | 'Nghỉ lễ (L)' | 'Vắng (Ro)' | 'Chờ giải trình'`
  - `SourceAudit = 'Tự bấm Teams' | 'Tự điền' | 'Giải trình duyệt' | 'ADMIN_PROXY'`
  - `LogworkStatus = 'Có' | 'Không' | 'Đã giải trình' | 'Lỗi đọc' | 'Không áp dụng'`
  - `AttendanceFlag = 'AUTO_OUT_MORNING'`
  - `RequestType = 'LATE_GRACE' | 'MISSING_PUNCH' | 'NO_LOGWORK' | 'OT' | 'LATE_NOTICE'`
  - `RequestStatus = 'Chờ duyệt' | 'Đã duyệt' | 'Từ chối' | 'Quá hạn' | 'Đã ghi nhận'`
  - `AdjustmentSource = 'ADMIN_PROXY' | 'Giải trình duyệt' | 'Tự điền'`
  - `BOT_ACTOR = 'BOT'`
  - `NewHrRequest = Omit<HrRequest, 'requestId' | 'createdAt'>`
  - `recordIdOf(date: LocalDate, personnelId: string): string`
  - `requestIdOf(type: RequestType, date: LocalDate, personnelId: string, shift: ShiftName | null): string`
  - `DailyCode` để kiểu `string`. Định dạng (`X`, `0.5X+0.5P`, ...) do `attendance-rules` quyết theo design mục 6.

- [ ] **Step 1:** Viết test:
  - `recordIdOf('2026-12-07', 'TNM001')` → `'ATT-20261207-TNM001'`.
  - `requestIdOf('MISSING_PUNCH', '2026-12-07', 'TNM001', 'Chiều')` → `'REQ-20261207-TNM001-MISSING_PUNCH-Chiều'`.
  - `requestIdOf('NO_LOGWORK', '2026-12-07', 'TNM001', null)` → `'REQ-20261207-TNM001-NO_LOGWORK'`.
- [ ] **Step 2:** Viết các kiểu và 2 hàm. Đối chiếu từng dòng của bảng cột → trường: không thiếu trường, không thừa trường.
- [ ] **Step 3:** Chạy `pnpm test src/shared/model && pnpm typecheck`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(shared): add data types for all sharepoint lists`.

### Task 4: Interface ở mọi ranh giới và `KeyedQueue`

**Files:**
- Create: `src/shared/keyed-queue.ts`, `src/shared/keyed-queue.test.ts`, `src/shared/ports/*.ts` (7 file), `src/shared/ports/card-sender.test.ts`

**Interfaces:**
- Consumes: Task 2 và Task 3.
- Produces:
  - `class KeyedQueue { run<T>(key: string, task: () => Promise<T>): Promise<T> }`: cùng khóa thì chạy tuần tự, khác khóa thì chạy song song; task lỗi không chặn task sau; khóa rỗi thì xóa khỏi map.
  - `ports/clock.ts`: `interface Clock { now(): Date }`.
  - `ports/repos.ts`. Mọi hàm đều trả `Promise`. Khoảng ngày lấy cả 2 đầu.
    - `EmployeeRepo { list(): Promise<Employee[]> }` (trả cả người không `Active`)
    - `LeaveRepo { listInRange(from: LocalDate, to: LocalDate): Promise<Leave[]> }`
    - `HolidayRepo { listInRange(from, to): Promise<Holiday[]> }`
    - `AttendanceRepo { get(recordId): Promise<AttendanceRecord | null>; listInRange(from, to): Promise<AttendanceRecord[]>; mutate(recordId: string, fn: (current: AttendanceRecord | null) => AttendanceRecord): Promise<AttendanceRecord> }`. Comment trên `mutate`: `fn` phải thuần và có thể bị gọi lại nhiều lần khi thử lại; không được sửa `current`.
    - `RequestRepo { create(req: NewHrRequest): Promise<HrRequest>; get(requestId); listInRange(from, to); mutate(requestId, fn: (current: HrRequest) => HrRequest): Promise<HrRequest> }`. `create` trùng mã đơn thì trả đơn đã có, không ném lỗi. Ngoại lệ: đơn đã có là `OT` ở trạng thái `Từ chối` thì ghi đè bằng dữ liệu mới, với `status = 'Chờ duyệt'`, `decidedBy = null`, `decidedAt = null` (design mục 9).
    - `AdjustmentLogRepo { append(entries: Omit<AdjustmentLog, 'id'>[]): Promise<void>; listInRange(from, to): Promise<AdjustmentLog[]> }` (lọc theo ngày của `at` tính theo giờ VN)
    - `BotStateRepo { upsertConversation(e: Omit<ConversationEntry, 'updatedAt'>): Promise<void>; listConversations(): Promise<ConversationEntry[]>; getCard(key): Promise<CardLogEntry | null>; putCard(e: Omit<CardLogEntry, 'updatedAt'>): Promise<void>; listCards(workDate: LocalDate): Promise<CardLogEntry[]> }`
  - `ports/export-store.ts`: `ExportStore { save(fileName: string, content: Uint8Array): Promise<{ url: string }> }`.
  - `ports/logwork.ts`:
    - `LogworkLine { time: LocalTime; category: string; content: string; status: string }`
    - `DailyLogwork = { status: 'Có' | 'Không' | 'Lỗi đọc'; lines: LogworkLine[]; error: string | null }`
    - `LogworkSource { getDailyLogwork(clickUpUserId: string, date: LocalDate): Promise<DailyLogwork>; getWeeklyTaskCounts(clickUpUserIds: string[], week: IsoWeek): Promise<Record<string, { done: number; inProgress: number }>> }`
  - `ports/attendance-rules.ts`:
    - `ShiftConfig { morning: { start: LocalTime; end: LocalTime }; afternoon: { start: LocalTime; end: LocalTime }; onTimeWindowMinutes: number }`
    - `DayInput { now: Date; workDate: LocalDate; goLiveDate: LocalDate; employee: Employee; record: AttendanceRecord | null; leaves: Leave[]; holiday: Holiday | null; requests: HrRequest[]; shifts: ShiftConfig }` (`leaves` và `requests` chỉ của người đó, ngày đó)
    - `DayResult = Pick<AttendanceRecord, 'shift1Status' | 'shift2Status' | 'dailyCode' | 'lateMinutes' | 'earlyMinutes' | 'shortfallMinutes' | 'otMinutes' | 'isCompensated'>`
    - `GraceCheckInput { lateMinutes: number; hasReason: boolean; weekRequests: HrRequest[]; excludeRequestId: string | null }`
    - `OtDayType = 'Ngày thường' | 'Cuối tuần' | 'Ngày lễ'`
    - `AttendanceRules { computeDay(i: DayInput): DayResult; monthlyDeduction(totalShortfallMinutes: number): number; explanationDeadline(workDate: LocalDate, holidays: LocalDate[]): Date; isGraceEligible(i: GraceCheckInput): boolean; isWorkingDay(date: LocalDate, holidays: LocalDate[]): boolean; classifyOtDay(date: LocalDate, holidays: LocalDate[]): OtDayType }`
  - `ports/reports.ts`:
    - `ReportDocument { title: string; sections: ReportSection[] }`
    - `ReportSection = { kind: 'metrics'; heading: string; items: { label: string; value: string }[] } | { kind: 'list'; heading: string; emptyText: string; items: { text: string; approvalRequestId: string | null }[] } | { kind: 'table'; heading: string; columns: string[]; rows: string[][] }`
    - `ReportAudience = { role: 'Admin' } | { role: 'Head'; unit: string } | { role: 'CEO' }`
    - `ReportDataset { from: LocalDate; to: LocalDate; employees: Employee[]; records: AttendanceRecord[]; leaves: Leave[]; holidays: Holiday[]; requests: HrRequest[]; logs: AdjustmentLog[]; conversations: ConversationEntry[] }`
    - `ReportContext { now: Date; goLiveDate: LocalDate }`
    - `ReportBuilder { daily(a: ReportAudience, d: ReportDataset, date: LocalDate, ctx: ReportContext): ReportDocument; weekly(a: ReportAudience, d: ReportDataset, week: IsoWeek, ctx: ReportContext, taskCounts: Record<string, { done: number; inProgress: number }>): ReportDocument }`. Với `weekly`, `d` phải phủ cả tuần đang báo cáo và 2 tuần liền trước, vì quy tắc điểm nóng cần so "2 tuần liên tiếp". Phần nào rơi vào trước `goLiveDate` thì báo cáo coi là chưa có dữ liệu.
    - `ReportDatasetLoader { load(from: LocalDate, to: LocalDate): Promise<ReportDataset> }`
    - `MonthlyExporter { export(month: { year: number; month: number }, now: Date): Promise<{ fileName: string; url: string }> }`
  - `ports/card-sender.ts`:
    - `CardTarget = { kind: 'person'; personnelId: string } | { kind: 'conversation'; conversationId: string }`
    - `CardIntent` (mọi biến thể đều có `workDate: LocalDate`):
      - `{ kind: 'CHECK_IN'; shift: ShiftName }`
      - `{ kind: 'CHECK_OUT'; shift: ShiftName; logwork: DailyLogwork | null }`
      - `{ kind: 'OT_PUNCH'; punch: 'In' | 'Out'; requestId: string }`
      - `{ kind: 'EXPLANATION'; requestType: 'MISSING_PUNCH' | 'NO_LOGWORK'; shift: ShiftName | null; deadline: Date }`
      - `{ kind: 'APPROVAL'; requestId: string }`
      - `{ kind: 'REPORT'; period: 'Ngày' | 'Tuần'; audience: ReportAudience; document: ReportDocument }`
      - `{ kind: 'EXPORT_READY'; month: string; url: string }`
      - `{ kind: 'ADMIN_ALERT'; alertId: string; message: string }`
    - `SentCard { conversationId: string; activityId: string }`
    - `CardSender { send(target: CardTarget, intent: CardIntent): Promise<SentCard>; update(sent: SentCard, intent: CardIntent): Promise<void> }`. `send` ném lỗi khi không gửi được, kể cả khi người đó chưa có conversation reference.
    - `cardKey(target: CardTarget, intent: CardIntent): string` có dạng `CARD-<workDate>-<kind>[-<phân biệt>]-<personnelId | conversationId>`. Phần phân biệt lần lượt là: `shift` (CHECK_IN, CHECK_OUT), `punch`+`requestId` (OT_PUNCH), `requestType`+`shift` (EXPLANATION), `requestId` (APPROVAL), `period`+`audience.role`+`unit` (REPORT), `month` (EXPORT_READY), `alertId` (ADMIN_ALERT).

- [ ] **Step 1:** Viết `keyed-queue.test.ts`:
  - 25 task cùng khóa, mỗi task đọc biến đếm, `await` 1 tick rồi ghi biến đếm + 1. Kết quả cuối là 25.
  - Hai khóa khác nhau chạy song song: task khóa B xong trước khi task khóa A (đang chờ một promise chưa resolve) được giải phóng.
  - Task đầu ném lỗi thì `run` reject với lỗi đó, và task sau cùng khóa vẫn chạy.
- [ ] **Step 2:** Viết `card-sender.test.ts`:
  - `cardKey(person('TNM001'), { kind: 'CHECK_IN', workDate: '2026-12-07', shift: 'Sáng' })` → `'CARD-2026-12-07-CHECK_IN-Sáng-TNM001'`.
  - CHECK_IN `Sáng` và `Chiều` cho ra 2 khóa khác nhau. Cùng intent nhưng khác người cũng cho ra 2 khóa khác nhau.
  - REPORT của Head Unit `Ocean` khác REPORT của Head Unit `Pixel`.
- [ ] **Step 3:** Cài `KeyedQueue`, `cardKey` và viết các file port.
- [ ] **Step 4:** Chạy `pnpm test src/shared && pnpm typecheck && pnpm lint`. Kỳ vọng PASS.
- [ ] **Step 5:** Commit `feat(shared): add module boundary interfaces and keyed queue`.

### Task 5: Cấu hình và dừng khi khởi động sai

**Files:**
- Create: `src/shared/config.ts`, `src/shared/config.test.ts`, `src/main.ts`, `src/main.test.ts`
- Modify: `.env.example`

**Interfaces:**
- Consumes: `LocalDate`, `LocalTime`, `ShiftConfig`.
- Produces:
  - `Config { appEnv: 'development' | 'production'; port: number; goLiveDate: LocalDate; shifts: ShiftConfig; reports: { adminConversationId: string; ceoConversationId: string | null }; entra: { tenantId: string; clientId: string; clientSecret: string }; sharepoint: { siteId: string }; clickup: { apiToken: string; teamId: string }; devClockStart: Date | null }`
  - `class ConfigError extends Error { variables: string[] }`
  - `loadConfig(env: Record<string, string | undefined>): Config`

| Biến | Bắt buộc | Mặc định / định dạng |
| :--- | :--- | :--- |
| `APP_ENV` | có | `development` \| `production` |
| `PORT` | không | `3978` |
| `GO_LIVE_DATE` | có | `YYYY-MM-DD` |
| `SHIFT_MORNING_START`, `SHIFT_MORNING_END`, `SHIFT_AFTERNOON_START`, `SHIFT_AFTERNOON_END` | không | `08:00`, `12:00`, `13:30`, `17:30` |
| `ON_TIME_WINDOW_MINUTES` | không | `15` |
| `ADMIN_REPORT_CONVERSATION_ID` | có | |
| `CEO_REPORT_CONVERSATION_ID` | không | |
| `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` | có | |
| `SHAREPOINT_SITE_ID` | có | |
| `CLICKUP_API_TOKEN`, `CLICKUP_TEAM_ID` | có | |
| `DEV_CLOCK_START` | không | ISO có offset, ví dụ `2026-12-07T07:55:00+07:00` |

- [ ] **Step 1:** Viết `config.test.ts`, dùng một env hợp lệ mẫu làm gốc:
  - Env hợp lệ thì `loadConfig` trả `shifts.morning.start === '08:00'` và `devClockStart === null`.
  - Thiếu `ENTRA_CLIENT_SECRET` và `GO_LIVE_DATE` thì ném `ConfigError`. `variables` chứa đủ cả 2 tên, và `message` có cả 2 tên.
  - `SHIFT_MORNING_START=8h` thì `variables` là `['SHIFT_MORNING_START']`.
  - Các mốc ca không theo thứ tự tăng dần (`SHIFT_MORNING_END=14:00`) thì `variables` chứa `SHIFT_MORNING_END`.
  - `APP_ENV=production` mà có `DEV_CLOCK_START` thì `variables` là `['DEV_CLOCK_START']`.
  - `DEV_CLOCK_START=` (chuỗi rỗng) thì `devClockStart === null`.
- [ ] **Step 2:** Viết `main.test.ts`: chạy `tsx src/main.ts` bằng `child_process` với env chỉ có `PATH`. Kỳ vọng exit code 1, và stderr chứa `ENTRA_TENANT_ID`.
- [ ] **Step 3:** Cài `loadConfig` bằng zod. Gom mọi lỗi lại rồi ném một lần, mỗi lỗi map về tên biến. `src/main.ts`: gọi `loadConfig(process.env)`; nếu gặp `ConfigError` thì in `message` ra stderr và `process.exit(1)`; nếu không thì log `config ok (APP_ENV=...)`. Ở P0, main không mở server.
- [ ] **Step 4:** Điền mọi biến của bảng vào `.env.example`, giá trị mẫu không phải secret.
- [ ] **Step 5:** Chạy `pnpm test src/shared/config.test.ts src/main.test.ts`. Kỳ vọng PASS.
- [ ] **Step 6:** Commit `feat(shared): add config schema with fail-fast startup`.

### Task 6: Clock

**Files:**
- Create: `src/shared/clock.ts`, `src/shared/fakes/fake-clock.ts`, `src/shared/clock.test.ts`, `src/shared/fakes/fake-clock.test.ts`

**Interfaces:**
- Consumes: `Clock`.
- Produces:
  - `systemClock: Clock`
  - `createDevClock(start: Date, real?: Clock): Clock`: `now()` = `start + (real.now() − mốc real lúc tạo)`.
  - `clockFromConfig(c: Config): Clock`
  - `class FakeClock implements Clock { constructor(start: Date); set(d: Date): void; advance(ms: number): void }`

- [ ] **Step 1:** Viết test:
  - `FakeClock`: `set` rồi `now()` trả đúng giờ đã đặt; `advance(90_000)` cộng đúng 90 giây; giá trị `now()` trả về là bản sao, sửa nó không làm đổi clock.
  - `createDevClock(start, fakeReal)`: tua `fakeReal` 5 phút thì dev clock = `start` + 5 phút.
  - `clockFromConfig` với `devClockStart` khác null thì trả dev clock, với null thì trả `systemClock`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/shared/clock.test.ts src/shared/fakes/fake-clock.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(shared): add system, dev and fake clocks`.

### Task 7: Fake repo và `ExportStore`

**Files:**
- Create: `src/shared/fakes/in-memory-repos.ts`, `src/shared/fakes/in-memory-export-store.ts` và test của từng file

**Interfaces:**
- Consumes: các port ở Task 4, `KeyedQueue`, `Clock`.
- Produces:
  - `createInMemoryRepos(clock: Clock): { employees: InMemoryEmployeeRepo; leaves: InMemoryLeaveRepo; holidays: InMemoryHolidayRepo; attendance: InMemoryAttendanceRepo; requests: InMemoryRequestRepo; logs: InMemoryAdjustmentLogRepo; botState: InMemoryBotStateRepo }`
  - Mỗi repo dữ liệu nền (`employees`, `leaves`, `holidays`) có thêm `seed(items: Omit<T, 'id'>[]): void`, `remove(id: string): void` và `update(id, patch)`, để giả lập HR sửa SharePoint.
  - `InMemoryExportStore implements ExportStore { files: Map<string, Uint8Array> }`, trả `url = 'memory://HR_Exports/<fileName>'`.

- [ ] **Step 1:** Viết test cho từng repo:
  - Ghi rồi đọc lại đúng dữ liệu, kể cả trường `Date` và mảng.
  - `listInRange` lấy cả ngày đầu và ngày cuối, bỏ ngày ngoài khoảng.
  - Sửa object vừa đọc được hoặc object đã truyền vào thì dữ liệu lưu không đổi.
  - `attendance.mutate`: 25 lượt chạy song song trên cùng RecordID, mỗi lượt cộng `lateMinutes` thêm 1, kết quả cuối là 25; 25 lượt trên 25 RecordID khác nhau tạo đủ 25 bản ghi.
  - `fn` ném lỗi thì `mutate` reject, bản ghi giữ nguyên, và lượt `mutate` kế tiếp vẫn chạy.
  - `requests.create` 2 lần cùng loại, cùng người, cùng ngày, cùng ca thì chỉ có 1 đơn, và lần thứ 2 trả đúng đơn đó.
  - Đơn `OT` đã bị `Từ chối`, gọi `create` lại với `otEnd` mới thì đơn trở về `Chờ duyệt`, mang `otEnd` mới, và `decidedBy` thành `null`. Đơn `NO_LOGWORK` đã bị `Từ chối` thì `create` lại vẫn trả đơn cũ ở trạng thái `Từ chối`.
  - `logs.listInRange('2026-12-07', '2026-12-07')` có log lúc `2026-12-07T16:59Z` và không có log lúc `2026-12-07T17:00Z`.
  - `botState.putCard` 2 lần cùng `key` thì chỉ có 1 entry, mang trạng thái mới nhất.
  - `ExportStore.save` trả `url` và lưu đúng nội dung.
- [ ] **Step 2:** Cài đặt. Lưu bằng `Map`, sao chép bằng `structuredClone` cả khi đọc lẫn khi ghi, và `mutate` chạy qua `KeyedQueue`. `updatedAt` và `createdAt` lấy từ `clock`.
- [ ] **Step 3:** Chạy `pnpm test src/shared/fakes`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(shared): add in-memory repos and export store fakes`.

### Task 8: Fake ClickUp và `CardSender` ghi lại

**Files:**
- Create: `src/shared/fakes/fake-logwork-source.ts`, `src/shared/fakes/recording-card-sender.ts`, `src/shared/fakes/recording-monthly-exporter.ts` và test của từng file

**Interfaces:**
- Consumes: `LogworkSource`, `CardSender`, `Clock`.
- Produces:
  - `FakeLogworkSource implements LogworkSource { setDaily(userId, date, result: DailyLogwork): void; setWeekly(week: IsoWeek, counts): void; calls: { method: string; args: unknown[] }[] }`. Mặc định trả `{ status: 'Không', lines: [], error: null }`.
  - `RecordingCardSender implements CardSender { constructor(clock: Clock); sent: { target: CardTarget; intent: CardIntent; at: Date; sentCard: SentCard }[]; updated: { sent: SentCard; intent: CardIntent; at: Date }[]; failFor(target: CardTarget, error?: Error): void }`
  - `RecordingMonthlyExporter implements MonthlyExporter { calls: { month; now }[] }`, trả `url = 'memory://HR_Exports/BangCong_<YYYY-MM>.xlsx'`.

- [ ] **Step 1:** Viết test (thêm 1 test cho `RecordingMonthlyExporter`: ghi lại lượt gọi và trả url theo tháng):
  - `FakeLogworkSource` trả kết quả đã đặt; ngày chưa đặt thì trả mặc định `Không`; `calls` ghi đủ từng lần gọi.
  - `RecordingCardSender`: `send` ghi đúng người nhận, đúng intent, đúng `at = clock.now()`, và mỗi lần trả một `activityId` khác nhau; `update` ghi vào `updated`; sau `failFor(target)`, `send` tới người đó reject và không ghi vào `sent`, còn người khác vẫn gửi được.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/shared/fakes`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(shared): add logwork source and card sender fakes`.

### Task 9: Go/no-go *(cần E1a)*

**Files:**
- Create: `scripts/spike/go-no-go.ts`, `scripts/spike/README.md`

Spike chạy thủ công và không có unit test. Bằng chứng ghi vào "Kết quả DoD".

- [ ] **Step 1:** Cài `@microsoft/teams.apps` (và gói phụ cần cho Adaptive Card) bản mới nhất. Ghi số phiên bản vào README, và đối chiếu tên API với tài liệu của đúng bản đó.
- [ ] **Step 2:** Viết spike:
  - Nhận sự kiện cài app thì ghi conversation reference ra `.spike/conversations.json`.
  - Có route `POST /spike/send` gửi chủ động 1 thẻ có nút `Action.Execute` với verb `ping` tới mọi conversation đã lưu.
  - Bấm `ping` thì trả thẻ mới có dòng "Đã nhận lúc <giờ>".
  - Đọc `ENTRA_*` từ env.
- [ ] **Step 3:** README ghi các bước thủ công:
  - `devtunnel` với tunnel cố định.
  - Đăng ký bot và app "HR Portal (Dev)" trong Developer Portal, messaging endpoint trỏ về tunnel.
  - Cài app cho 1 tài khoản dev, gọi `/spike/send`, rồi bấm nút.
- [ ] **Step 4:** Chạy thử và chụp lại bằng chứng cho 3 điều: reference đã được lưu, thẻ đã đến, thẻ đổi nội dung sau khi bấm. Nếu thất bại thì ghi lỗi, báo anh để xin E8, rồi làm lại với Azure Bot F0.
- [ ] **Step 5:** Commit `chore(spike): add teams go/no-go spike`.

### Task 10: Kết quả DoD

- [x] **Step 1:** Clone repo vào thư mục tạm, chạy `pnpm install && pnpm test && pnpm typecheck && pnpm lint`, và dán output vào mục dưới.
- [x] **Step 2:** Chạy `git grep -nE "(secret|token|password)\s*[:=]\s*['\"][^'\"]+"` và xác nhận không có secret nào trong repo.
- [x] **Step 3:** Điền "Kết quả DoD", rồi commit `docs(plan): record p0 dod results`.

---

## Câu hỏi chuyển cho P1

| Câu hỏi | Ai trả lời trong plan P1 |
| :--- | :--- |
| Head đang nghỉ thì Admin có được duyệt thay không | `teams-bot` |
| Có nhiều Admin thì `Approver` của đơn `LATE_GRACE` và đơn của Head là ai | `teams-bot` |
| `/chamcongho` sửa nhiều mốc một lúc thì ghi 1 dòng log hay mỗi mốc 1 dòng (DoD `teams-bot` ghi "đúng 1 dòng") | `teams-bot` |
| Nhân viên đổi Unit giữa tuần thì báo cáo tuần xếp người đó vào Unit nào | `reports-export` |
| Cột Date-only của SharePoint có thể lệch ngày do múi giờ của site | `sharepoint-store` |
| Đơn `LATE_GRACE` vẫn chờ duyệt lúc 23:59 thì lượt "Làm bù" được xử lý thế nào | `attendance-rules` |
| Ghi bản ghi chấm công rồi ghi log là 2 lần ghi riêng; process chết ở giữa thì mất dòng log | `sharepoint-store` |
| `CardLogEntry.intent` lưu dạng JSON trong `Payload`, nên các trường `Date` (ví dụ `EXPLANATION.deadline`) đọc lại từ SharePoint sẽ là chuỗi, trong khi fake vẫn giữ `Date`. Repo thật phải khôi phục `Date` khi đọc | `sharepoint-store` |

## Kết quả DoD

Kiểm tra ngày 25/11/2026 ở commit `dc4931f`, trên bản clone mới (`git clone` rồi `pnpm install --frozen-lockfile`), chạy bằng Node 26.11.1. Chưa chạy lại bằng Node 24 như `.nvmrc`.

**DoD chung (roadmap mục 3)**
- [x] **Đạt.** Test, typecheck, lint sạch trên repo vừa clone. `pnpm test` cho `Test Files 14 passed (14)`, `Tests 56 passed (56)`; `pnpm typecheck` và `pnpm lint` không báo lỗi.
- [x] **Đạt.** Test xanh với `TZ=UTC`: script `test` đặt sẵn `TZ=UTC`, có `src/shared/smoke.test.ts` kiểm tra. `time.test.ts` cũng đã chạy xanh với `TZ=America/Los_Angeles`.
- [x] **Đạt.** Không có test bị skip: `grep -rnE "\.(skip|todo|only)\(" src scripts tests` không ra dòng nào.
- [x] **Đạt.** Không có secret: `git grep` theo mẫu ở Task 10 không ra dòng nào. Mọi biến trong `src/shared/config.ts` và spike đều có trong `.env.example`.
- [x] **Đạt.** Design đã sửa ở mọi chỗ code làm khác:
  - Mục 5: hàng đợi và `mutate`, nhật ký thẻ, polling.
  - Mục 6: `SourceAudit` multi-choice, `ShortfallMinutes` theo ngày, OT cuối tuần, các cột `DecidedBy`/`OTStart`/`OTEnd`/`RecordID`, `HR_Portal_State` theo `Kind`, định danh người, role và Unit.
  - Mục 7: "lần đầu trong tuần", đơn `LATE_GRACE` đang chờ.
  - Mục 9: Unit không đủ Head, `/baomuon`, mã đơn trùng.
  - Mục 10: ranh giới module ClickUp.
  - Mục 11: tỷ lệ theo Unit, "Lỗi dữ liệu", nơi nhận báo cáo.
  - Mục 13: điểm lệch 10–13.

**DoD P0 (roadmap mục 4)**
- [x] **Đạt.** Khung dự án Node.js/TypeScript (Task 1). Cây thư mục theo `team-conventions.md` (có `.gitkeep`).
- [x] **Đạt.** Kiểu dữ liệu cho mọi list ở `src/shared/model/`, đúng "Bảng đối chiếu cột → trường" ở trên.
- [x] **Đạt.** Interface cho mọi ranh giới ở `src/shared/ports/`: repo của 7 list và `ExportStore`, `LogworkSource`, `AttendanceRules` (đủ 5 nhóm hàm domain), `ReportBuilder`, `ReportDatasetLoader`, `MonthlyExporter` (sinh và lưu Excel), `CardSender`, `Clock`.
- [x] **Đạt.** Bảng interface → người cài → module dùng (ở trên); interface nào cũng có người cài.
- [x] **Đạt.** Fake dùng chung ở `src/shared/fakes/`, mỗi fake có file test riêng:
  - Repo trong bộ nhớ cho 7 list, có test đọc lại đúng và 25 lượt ghi song song.
  - `FakeLogworkSource`.
  - `FakeClock` (đặt giờ, tua giờ).
  - `RecordingCardSender` (người nhận, thẻ, thời điểm).
  - `InMemoryExportStore`, `RecordingMonthlyExporter`.
- [x] **Đạt.** Schema cấu hình ở `src/shared/config.ts`, gồm `GoLiveDate`, giờ ca, nơi nhận báo cáo, Graph/Entra, ClickUp, `DEV_CLOCK_START` (bị từ chối khi `APP_ENV=production`). Chạy `tsx src/main.ts` khi thiếu env thì exit code 1 và liệt kê từng tên biến bắt buộc, có test `src/main.test.ts`.
- [x] **Đạt.** Cách phát hiện HR sửa `HR_Leaves`/`HR_Holidays` đã ghi vào design mục 5: polling khoảng 5 phút, so cả danh sách để bắt được item bị xóa, và quét lại trước các mốc 18:00, 18:15, chốt tháng, `/xuatcong`.
- [ ] **Treo *(cần E1a)*.** Go/no-go: spike `scripts/spike/go-no-go.ts` (Teams SDK 2.2.1) đã typecheck và khởi động được ở local (nghe cổng 3978, route gửi thẻ ở 3979 trả `{}` khi chưa có conversation nào). Chưa chạy được trên Teams vì chưa có E1a, chưa có App registration, và máy chưa cài `devtunnel`. Các bước chạy thật nằm trong `scripts/spike/README.md`.

**Sửa sau nghiệm thu (26/11/2026, nhánh `worktree-feat+phase-2`)**
- `DEV_CLOCK_START` có dạng đúng nhưng ngày giờ không có thật (25:00, 30/02, phút 60, offset +15:00) nay bị từ chối khi khởi động, báo đúng tên biến. Test `DEV_CLOCK_START không có thật bị từ chối` (4 ca) đỏ trên code cũ, xanh sau khi sửa (`9e745d7`).
- Bảng đối chiếu cột → trường bổ sung cột chỉ ghi `CreatedAt`/`UpdatedAt` của 4 list do bot ghi; câu "cột nào cũng có đúng một trường" sửa thành "cột nghiệp vụ".
- Test riêng của repo trong bộ nhớ: đọc lại so `toEqual` đủ mọi trường cho mọi repo (có `requests.get`); test hàng đợi nay đỏ khi bỏ `KeyedQueue` (`afb2440`).
- Toàn repo (node_modules cũ, thiếu `exceljs` và `@azure/identity`): `TZ=UTC vitest run` 922/922 test xanh, 7 file không nạp được vì thiếu 2 gói đó; 4 file của `src/data`/`scripts/provision` chạy được với stub `@azure/identity`: 129/129 xanh. Typecheck và lint sạch ngoài các lỗi do thiếu 2 gói. **Chưa chạy được trên bản clone sạch** vì `pnpm install --frozen-lockfile` (pnpm 12.11.2) bị chặn theo `minimumReleaseAge`.
