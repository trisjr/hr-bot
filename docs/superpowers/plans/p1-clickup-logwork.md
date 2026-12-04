# P1 `clickup-logwork`: Implementation Plan

> Cách thực thi do anh chọn lúc duyệt plan. Các bước dùng checkbox (`- [ ]`) để đánh dấu tiến độ. Lead duyệt plan này rồi mới code.

**Goal:** Cài `LogworkSource` (`src/shared/ports/logwork.ts`) bằng ClickUp API v2: đọc logwork của 1 người trong 1 ngày (`Có` / `Không` / `Lỗi đọc`) và đếm dòng `Done` / `In Progress` của tuần, trong ngân sách 100 request/phút.

**Architecture:** Mọi thứ nằm trong `src/integrations/clickup/` và chỉ lộ ra `createClickUpLogworkSource` cùng `LogworkReadError`. Lõi là các hàm thuần, test không cần mạng: `classifyTaskName`, `parseDescription`, `readTaskForDate`, `mergeReadings`, `collectWeeklyLines`, `countLatest`. Phần I/O gồm `RequestScheduler` (semaphore cộng cửa sổ trượt 60 giây) và `ClickUpClient` (phân trang, thử lại, hạn chót). `createClickUpLogworkSource` ghép hai phần đó. `fetch` và `sleep` được inject, giờ đọc qua `Clock`.

**Tech Stack:** Node 24 (`fetch` có sẵn), TypeScript, vitest, zod (kiểm tra hình dạng phản hồi API), `src/shared/time.ts`. Không thêm dependency.

**Spec:** [design](../specs/2026-11-25-hr-portal-design.md) (mục 10, cộng mục 2, 8, 11, 14), [roadmap](2026-11-25-hr-portal-roadmap.md) (DoD `clickup-logwork` ở mục 5, DoD chung ở mục 3), [quyết định vòng 1](p1-decisions.md) (phần B, C, G), [team-conventions](../../agents/team-conventions.md), [GLOSSARY.md](../../../GLOSSARY.md).

## Global Constraints

- Kết quả đọc logwork theo thứ tự ưu tiên `Có` > `Lỗi đọc` > `Không` (gộp mọi task của người đó). Phân vân giữa `Không` và `Lỗi đọc` thì chọn `Lỗi đọc`. Ngoại lệ đã chốt (C15): không tìm thấy task nào, và mô tả rỗng, đều là `Không`.
- Module chỉ đọc: mọi request là `GET`. Token chỉ nằm trong header `Authorization`, không xuất hiện trong thông báo lỗi hay log.
- Không cache kết quả. Chỉ gộp các lời gọi trùng đang chạy dở, và không giữ promise đã xong hoặc đã lỗi.
- Code không gọi `new Date()` hay `Date.now()` (eslint cấm trong `src/**`). Giờ hiện tại đọc qua `Clock`, chờ bằng `sleep` được inject.
- Task thô, markdown và parser không ra khỏi thư mục này. Không sửa `src/shared/`, `package.json`, `.env.example` (không có biến môi trường mới: giới hạn tốc độ là tham số của factory, chưa đưa vào config cho tới khi E3 xác nhận gói ClickUp).
- Mặc định: tối đa 4 request đồng thời, 100 request/phút (scheduler dùng 90% làm biên), thử lại tối đa 3 lần cho 429, hạn chót tổng 20 giây cho `getDailyLogwork`.
- Tên người trong tên task (`<Tên>`) không dùng để khớp. Khóa là assignee.
- Dữ liệu mẫu: `synthetic-*.json` cho tới khi có E4; mẫu thật đặt tên `real-<mã project>-w<tuần>.json` và đã ẩn tên, email, link.
- Test chạy với `TZ=UTC`. Commit một dòng `<type>(<scope>): <summary>`.

## Review Focus

1. **Task `W01` của năm cũ còn giao cho người đó** khi hỏi ngày thuộc `W01` năm mới. Bộ khớp tên vẫn chọn task cũ, nhưng không được sinh dòng giả; ngày 2027-01-04 chỉ ra `Có` khi task `W01` 2027 có dòng. Test ở Task 3 (`readTaskForDate`) và Task 7 (ghép).
2. **Trang phân trang đúng 100 task:** phải xin trang kế và dừng ở trang rỗng; đừng kết luận "hết" khi trang đầy. Test ở Task 6.
3. **429 khi nhiều request đang chờ:** mọi request phải dừng tới mốc reset, rồi tiếp tục chứ không bắn đồng loạt vượt giới hạn đồng thời. Test ở Task 5.
4. **Lời gọi trùng đang chạy dở bị lỗi:** promise lỗi không được giữ lại, lần gọi sau (ví dụ nút `[Kiểm tra lại]`) phải đọc lại thật. Test ở Task 7.
5. **Hạn chót 20 giây tính cả thời gian xếp hàng:** 25 lượt đọc lúc 17:30 gặp 429 không được treo thẻ quá hạn chót; hết hạn trả `Lỗi đọc`. Test ở Task 5 (scheduler) và Task 6 (client).

## Cây file

```text
src/integrations/clickup/
  index.ts                 createClickUpLogworkSource, LogworkReadError, ClickUpLogworkOptions
  errors.ts                LogworkReadError
  week.ts                  mondayOfIsoWeek, updatedAfterOf
  task-name.ts             classifyTaskName
  parser.ts                parseDescription
  day-reading.ts           readTaskForDate, mergeReadings
  weekly-counts.ts         collectWeeklyLines, countLatest
  scheduler.ts             createRequestScheduler
  client.ts                createClickUpClient, RawTask
  logwork-source.ts        createClickUpLogworkSource
  smoke.ts                 script smoke test (tsx), cần E3
  virtual-time.ts          helper test: Clock + sleep chạy theo giờ ảo
  __fixtures__/            synthetic-*.json (và real-*.json khi có E4)
  *.test.ts                cạnh từng file nguồn
```

## Giả định cần kiểm chứng ở E3, E4

- Sửa mô tả task làm đổi `date_updated` (để lọc `date_updated_gt`). Sai thì đổi sang `date_created_gt` lùi 14 ngày ở `week.ts`.
- Nhiều `assignees[]` trong một truy vấn trả task của bất kỳ ai trong danh sách (OR).
- `markdown_description` có trong phản hồi danh sách khi có `include_markdown_description=true`, và có escape kiểu `\[`, `\-`.
- Công cụ sinh task đánh số tuần theo ISO-8601, tiêu đề Chủ nhật có dạng `Chủ nhật (YYYY-MM-DD)`, `CN` hoặc `Thứ 8`, và trạng thái viết `Done` / `In Progress`. Parser nhận cả ba dạng Chủ nhật và so trạng thái không phân biệt hoa thường; chỗ nào mẫu thật khác thì sửa parser và mục 10 của design.
- Tài khoản `hr-portal` thấy được list private, và gói ClickUp là 100 request/phút.

## Bảng đối chiếu DoD → task

| Mục DoD (roadmap mục 5, `clickup-logwork`) | Task | Test |
| :--- | :--- | :--- |
| 4 trường hợp `LogworkStatus` | Task 3 (hàm thuần), Task 7 (end-to-end qua `fetch` giả) | `day-reading.test.ts › mergeReadings › có dòng → Có`, `› có task nhưng không có dòng → Không`, `› task không đọc được → Lỗi đọc`, `› API lỗi → Lỗi đọc`; `logwork-source.test.ts › getDailyLogwork › 4 trường hợp` |
| Tuần giáp năm W52, W53, W01 | Task 1, 3, 7 | `week.test.ts › mondayOfIsoWeek`, `task-name.test.ts › W52 W53 W01`, `day-reading.test.ts › task W01 năm cũ không sinh dòng giả`, `logwork-source.test.ts › tuần giáp năm` |
| Số request đồng thời không vượt giới hạn; gặp 429 thì thử lại | Task 5, 6 | `scheduler.test.ts › không quá 4 request đồng thời`, `› không cửa sổ 60 giây nào quá 90 lượt`, `› 429 dừng mọi request`; `client.test.ts › 429 chờ tới mốc reset rồi thử lại` |
| Đếm `Done` và `In Progress` của tuần, sau khi gộp dòng trùng | Task 4 (hàm thuần), Task 7 (qua `getWeeklyTaskCounts`) | `weekly-counts.test.ts › countLatest`; `logwork-source.test.ts › getWeeklyTaskCounts › gộp dòng trùng, khóa gồm task` |
| Parser trên ≥3 task thật, ≥2 project *(cần E4)* | Task 9 (treo). Tới lúc có E4: parser và test chạy trên `synthetic-*` | `parser.test.ts › mẫu thật` (tham số hóa theo `real-*.json`) |
| Smoke test token thật, logwork hôm nay của 1 người *(cần E3)* | Task 8 (viết script), chạy khi có E3 (treo) | Chạy tay `smoke.ts`, ghi output vào "Kết quả DoD" |
| DoD chung (test, typecheck, lint, `TZ=UTC`, không skip, không secret) | Task 8 | `pnpm test`, `pnpm typecheck`, `pnpm lint` |

---

### Task 1: Lỗi, tuần ISO và tên task

**Files:**
- Create: `src/integrations/clickup/errors.ts`, `week.ts`, `task-name.ts` và test của `week.ts`, `task-name.ts`

**Interfaces:**
- Produces:
  - `type LogworkReadErrorKind = 'http' | 'timeout' | 'network' | 'shape' | 'invalid-input'`
  - `class LogworkReadError extends Error { constructor(kind: LogworkReadErrorKind, message: string, status?: number); readonly kind; readonly status: number | undefined }`
  - `mondayOfIsoWeek(week: IsoWeek): LocalDate`
  - `updatedAfterOf(week: IsoWeek): Date` (00:00 giờ VN của ngày trước Thứ 2 của tuần)
  - `type TaskNameMatch = { kind: 'match'; project: string; person: string } | { kind: 'near' } | { kind: 'none' }`
  - `classifyTaskName(name: string, weekNumber: number): TaskNameMatch`

- [ ] **Step 1:** Viết `week.test.ts`:
  - `mondayOfIsoWeek({ year: 2026, week: 48 })` → `'2026-11-23'`; `{ 2026, 52 }` → `'2026-12-21'`; `{ 2026, 53 }` → `'2026-12-28'`; `{ 2027, 1 }` → `'2027-01-04'`; `{ 2026, 1 }` → `'2025-12-29'`; `{ 2025, 52 }` → `'2025-12-22'`; `{ 2020, 53 }` → `'2020-12-28'`.
  - `updatedAfterOf({ year: 2026, week: 53 }).toISOString()` → `'2026-12-26T17:00:00.000Z'`; `{ 2027, 1 }` → `'2027-01-02T17:00:00.000Z'`.
- [ ] **Step 2:** Viết `task-name.test.ts`, tham số hóa:
  - `classifyTaskName('MS - TrisJr - W48 - Report', 48)` → `match` với `project: 'MS'`, `person: 'TrisJr'`. Tương tự `'... - W52 - Report'` với 52, `'... - W53 - Report'` với 53, `'... - W01 - Report'` với 1; `W05` khớp `5`.
  - Tên người có dấu cách và dấu gạch: `'PX - Nguyễn Văn A-B - W48 - Report'` → `match`.
  - Số tuần khác (`'MS - TrisJr - W47 - Report'`, hỏi 48) → `none`. Không có `Report` → `none`.
  - Gần giống mà không khớp mẫu chặt, đúng số tuần: `'MS - TrisJr - W48 - Report (copy)'`, `'MS TrisJr W48 Report'`, `'ms - trisjr - w48 - report'` → `near`. Số tuần khác thì vẫn `none`.
  - Khoảng trắng đầu, cuối tên được cắt trước khi khớp.
- [ ] **Step 3:** Cài đặt. `mondayOfIsoWeek`: Thứ 2 của W01 là Thứ 2 của tuần chứa ngày 4/1 của năm đó, cộng `7 × (week − 1)` ngày; dùng `dayOfWeek` và `addDays`. Khớp chặt theo mẫu `<Mã project> - <Tên> - W<1–2 chữ số> - Report`, phân biệt hoa thường; `near` là tên (không phân biệt hoa thường) chứa `report` và `w` kèm đúng số tuần.
- [ ] **Step 4:** Chạy `pnpm test src/integrations/clickup/week.test.ts src/integrations/clickup/task-name.test.ts`. Kỳ vọng PASS.
- [ ] **Step 5:** Commit `feat(clickup): add iso week and report task name helpers`.

### Task 2: Parser mô tả markdown

**Files:**
- Create: `src/integrations/clickup/parser.ts`, `parser.test.ts`, `__fixtures__/synthetic-ms-w48.json`, `synthetic-px-w48.json`, `synthetic-missing-status.json`, `synthetic-bad-no-headings.json`

**Interfaces:**
- Consumes: `LogworkLine`, `LocalDate`, `parseLocalDate`, `parseLocalTime`, `dayOfWeek`.
- Produces:
  - `interface ParsedDay { date: LocalDate; weekdayMismatch: boolean; lines: LogworkLine[]; unrecognized: string[] }`
  - `interface ParsedDescription { days: ParsedDay[]; invalidHeadings: string[] }`
  - `parseDescription(markdown: string): ParsedDescription` (mọi ngày trùng được gộp thành một `ParsedDay`; `status` là `''` khi dòng thiếu `(Status: ...)`)

Fixture là một task trong dạng JSON của ClickUp (`id`, `name`, `assignees: [{ id }]`, `markdown_description`, `date_updated`). Mẫu A (`synthetic-ms-w48.json`, task `9001`, `MS - TrisJr - W48 - Report`, assignee `1001`):

```text
### Thứ 2 (2026-11-23)
- [09:30] Dev — Login form (Status: In Progress)
- [11:00] Review — PR #12 (Status: Done)
  - https://github.com/org/repo/pull/12
- [15:20] Meeting — Sprint planning (Status: Done)
### Thứ 3 (2026-11-24)
- [10:00] Dev — Login form (Status: In Progress)
- [14:00] Dev — Logout API (Status: In Progress)
### Thứ 4 (2026-11-25)
- [09:00] Dev — Login form (Status: Done)
```

Mẫu B (`synthetic-px-w48.json`, task `9002`, `PX - TrisJr - W48 - Report`, assignee `1001`) khác kiểu viết: tiêu đề `**Thứ 2 (2026-11-23)**`, dòng không có bullet, ký tự bị escape (`\[10:00\] Dev — Login form \(Status: In Progress\)`, `\[14:00\] QA — Smoke test \(Status: Done\)`), và `**Thứ 3 (2026-11-24)**` không có dòng nào. `synthetic-missing-status.json`: task `9010`, `MS - Alice - W48 - Report`, assignee `1002`, một dòng `[09:00] Dev — Fix bug` không có `(Status: ...)`. `synthetic-bad-no-headings.json`: task `9012`, assignee `1004`, mô tả `Hôm nay làm vài việc`.

- [ ] **Step 1:** Viết `parser.test.ts`:
  - Mẫu A: 3 ngày; `days[0].date` `'2026-11-23'` với 3 dòng đúng giờ, hạng mục, nội dung, trạng thái (`{ time: '09:30', category: 'Dev', content: 'Login form', status: 'In Progress' }`); dòng con `https://github.com/...` không thành dòng và không vào `unrecognized`; mọi `weekdayMismatch` là `false`.
  - Mẫu B cho cùng kết quả cấu trúc: 2 dòng ngày 2026-11-23, ngày 2026-11-24 có 0 dòng và `unrecognized` rỗng.
  - Dòng con có dạng giống dòng chính (`  - [10:30] Dev — Nested (Status: Done)` thụt sâu hơn dòng cha) bị bỏ qua.
  - Thiếu status: dòng vẫn có, `status` là `''`.
  - Dòng cấp cao nhất có `[HH:MM]` nhưng không có ` — ` (`- [09:00] Dev Fix bug`) vào `unrecognized` của ngày. Dòng chữ tự do cấp cao nhất (`Ghi chú linh tinh`) cũng vào `unrecognized`. Giờ sai (`[25:00]`) vào `unrecognized`.
  - Tiêu đề `Thứ 3 (2026-11-25)` (25/11/2026 là Thứ 4): `weekdayMismatch` là `true`. Tiêu đề `Thứ 3 (2026-02-30)` vào `invalidHeadings`.
  - Ba dạng Chủ nhật: `Chủ nhật (2026-11-29)`, `CN (2026-11-29)`, `Thứ 8 (2026-11-29)` đều là ngày 2026-11-29 và `weekdayMismatch` là `false`.
  - Hai tiêu đề cùng ngày gộp lại: dòng của cả hai nằm trong một `ParsedDay`.
  - Gạch ngang dài `–` (en dash) giữa hạng mục và nội dung cũng được nhận; hạng mục chứa gạch nối thường (`Bug-fix — Lỗi login`) tách đúng ở dấu ` — ` đầu tiên.
  - `synthetic-bad-no-headings.json`: `days` rỗng; mô tả rỗng `''` hoặc toàn khoảng trắng: `days` rỗng, `invalidHeadings` rỗng.
  - `it.each` đọc mọi `real-*.json` trong `__fixtures__/` (rỗng cho tới khi có E4) và kiểm: không ném lỗi, `invalidHeadings` rỗng, mọi tiêu đề ngày có `weekdayMismatch === false`, ít nhất 1 dòng có `status` khác `''`.
- [ ] **Step 2:** Tạo 4 fixture ở trên.
- [ ] **Step 3:** Cài đặt theo từng dòng. Gỡ escape `\` trước ký tự markdown (`[ ] ( ) - * # _`), nhận tiền tố `#`, `**`, `-`, `*` cho tiêu đề và dòng chính. Dòng con là dòng thụt vào sâu hơn dòng cha gần nhất hoặc bullet lồng: bỏ qua. Dòng cấp cao nhất không nhận ra: gom vào `unrecognized` của ngày hiện tại; trước tiêu đề đầu tiên thì bỏ.
- [ ] **Step 4:** Chạy `pnpm test src/integrations/clickup/parser.test.ts`. Kỳ vọng PASS.
- [ ] **Step 5:** Commit `feat(clickup): add logwork description parser`.

### Task 3: Đọc một task theo ngày và gộp kết quả

**Files:**
- Create: `src/integrations/clickup/day-reading.ts`, `day-reading.test.ts`, `__fixtures__/synthetic-bad-weekday.json`, `synthetic-bad-near-name.json`, `synthetic-empty.json`, `synthetic-no-markdown-field.json`, `synthetic-ms-w01-2026.json`, `synthetic-ms-w01-2027.json`, `synthetic-ms-w52.json`, `synthetic-ms-w53.json`

**Interfaces:**
- Consumes: `parseDescription`, `LogworkReadError`, `DailyLogwork`.
- Produces:
  - `type TaskReading = { kind: 'lines'; lines: LogworkLine[] } | { kind: 'none' } | { kind: 'unreadable'; reason: string }`
  - `readTaskForDate(markdown: string | null | undefined, date: LocalDate): TaskReading` (`undefined` là trường vắng mặt, khác `null` và `''`)
  - `mergeReadings(readings: { taskId: string; reading: TaskReading }[], failure: LogworkReadError | null): DailyLogwork`

Fixture mới (đều assignee `1001` trừ khi ghi khác, mẫu A là kiểu viết):
- `synthetic-bad-weekday.json`: task `9011`, `MS - Bob - W48 - Report`, assignee `1003`, tiêu đề `Thứ 3 (2026-11-25)` kèm 1 dòng.
- `synthetic-bad-near-name.json`: task `9013`, `MS - Carol - W48 - Report (copy)`, assignee `1005`, nội dung hợp lệ.
- `synthetic-empty.json`: task `9014`, `MS - Dan - W48 - Report`, assignee `1006`, `markdown_description: ""`.
- `synthetic-no-markdown-field.json`: task `9015`, `MS - Eve - W48 - Report`, assignee `1007`, không có trường `markdown_description`.
- `synthetic-ms-w01-2026.json`: task `9020`, `MS - TrisJr - W01 - Report`, tiêu đề `Thứ 2 (2025-12-29)` và `Thứ 5 (2026-01-01)`, mỗi ngày 1 dòng.
- `synthetic-ms-w01-2027.json`: task `9021`, `MS - TrisJr - W01 - Report`, `Thứ 2 (2027-01-04)` kèm `[09:00] Dev — New year setup (Status: Done)`.
- `synthetic-ms-w52.json`: task `9040`, `MS - TrisJr - W52 - Report`, `Thứ 2 (2026-12-21)` kèm 1 dòng.
- `synthetic-ms-w53.json`: task `9030`, `MS - TrisJr - W53 - Report`, `Thứ 2 (2026-12-28)` kèm 1 dòng, `Thứ 6 (2027-01-01)` kèm `[16:00] Dev — Year-end release (Status: Done)`.

- [ ] **Step 1:** Viết `day-reading.test.ts`, mỗi test nêu tên và assertion:
  - `readTaskForDate` › `có dòng cho ngày`: mẫu A, `'2026-11-23'` → `lines` 3 dòng đúng thứ tự.
  - `› có tiêu đề ngày nhưng không có dòng`: mẫu B, `'2026-11-24'` → `none`. Ngày không có tiêu đề (`'2026-11-26'`) trên mẫu A → `none`.
  - `› mô tả rỗng → none`: `synthetic-empty` mọi ngày; `null` và `''` đều `none`.
  - `› thiếu trường markdown_description → unreadable` (đọc ra `undefined`).
  - `› mô tả không có tiêu đề ngày → unreadable`: `synthetic-bad-no-headings`.
  - `› tiêu đề lệch thứ`: `synthetic-bad-weekday`, ngày `'2026-11-25'` (trùng ngày ghi) → `unreadable`; `'2026-11-24'` (trùng thứ) → `unreadable`; `'2026-11-26'` → `none`.
  - `› tiêu đề ngày không tồn tại → unreadable`.
  - `› ngày có dòng không nhận ra và không có dòng hợp lệ → unreadable`; có cả dòng hợp lệ lẫn dòng lạ → `lines` (chỉ dòng hợp lệ).
  - `› dòng thiếu status vẫn là dòng`: `synthetic-missing-status`, `'2026-11-23'` → `lines` 1 dòng, `status: ''`.
  - `› task W01 năm cũ không sinh dòng giả`: `synthetic-ms-w01-2026` hỏi `'2027-01-04'` → `none`; hỏi `'2025-12-29'` và `'2026-01-01'` → `lines` 1 dòng.
  - `› W52, W53`: `synthetic-ms-w52` hỏi `'2026-12-21'` → `lines`; `synthetic-ms-w53` hỏi `'2027-01-01'` → `lines` 1 dòng (16:00), hỏi `'2026-12-31'` → `none`.
- [ ] **Step 2:** Viết `mergeReadings`:
  - `› có dòng → Có`: một task `lines` 2 dòng, một task `none` → `{ status: 'Có', lines: [2 dòng], error: null }`.
  - `› gộp nhiều project theo giờ`: hai task cùng ngày `2026-11-23` có 3 và 2 dòng → `Có`, 5 dòng giờ `09:30, 10:00, 11:00, 14:00, 15:20` (cùng giờ thì giữ thứ tự đầu vào).
  - `› có task nhưng không có dòng → Không`: `[none, none]`, `failure: null` → `{ status: 'Không', lines: [], error: null }`. Danh sách rỗng, `failure: null` → `Không` (không có task).
  - `› task không đọc được → Lỗi đọc`: `[none, unreadable]` → `status: 'Lỗi đọc'`, `lines: []`, `error` nêu mã task và lý do.
  - `› API lỗi → Lỗi đọc`: `[]` với `failure` `http 500` → `Lỗi đọc`, `error` chứa `500`.
  - `› ưu tiên Có trên Lỗi đọc`: `[lines, unreadable]` và `failure` khác null → vẫn `Có`.
- [ ] **Step 3:** Tạo 8 fixture mới. Cài đặt hai hàm. `readTaskForDate`: `undefined` là `unreadable`; rỗng là `none`; không có tiêu đề nào (cả `invalidHeadings`) là `unreadable`; tiêu đề lệch thứ là đáng ngờ khi ngày của nó, hoặc thứ của nó, trùng ngày hỏi → `unreadable`; ngày hỏi có `lines` thì `lines`, còn lại có `unrecognized` hoặc `invalidHeadings` thì `unreadable`, còn lại `none`.
- [ ] **Step 4:** Chạy `pnpm test src/integrations/clickup/day-reading.test.ts`. Kỳ vọng PASS.
- [ ] **Step 5:** Commit `feat(clickup): add per-day reading and result merging`.

### Task 4: Đếm dòng của tuần

**Files:**
- Create: `src/integrations/clickup/weekly-counts.ts`, `weekly-counts.test.ts`

**Interfaces:**
- Consumes: `parseDescription`, `isoWeekOf`, `IsoWeek`.
- Produces:
  - `interface WeeklyLine { taskId: string; date: LocalDate; line: LogworkLine }`
  - `collectWeeklyLines(taskId: string, markdown: string, week: IsoWeek): WeeklyLine[]` (chỉ dòng có ngày tiêu đề thuộc đúng tuần ISO `week`, kể cả năm)
  - `countLatest(lines: WeeklyLine[]): { done: number; inProgress: number }`

- [ ] **Step 1:** Viết `weekly-counts.test.ts`:
  - `collectWeeklyLines › chỉ lấy ngày thuộc tuần`: mẫu A với `{ 2026, 48 }` → 6 dòng; với `{ 2026, 49 }` → rỗng; `synthetic-ms-w53` với `{ 2026, 53 }` → 2 dòng, gồm dòng ngày `2027-01-01`; với `{ 2027, 1 }` → rỗng; `synthetic-ms-w01-2026` với `{ 2026, 1 }` → 2 dòng (`2025-12-29`, `2026-01-01`), với `{ 2027, 1 }` → rỗng.
  - `countLatest › gộp trùng, lấy mới nhất`: mẫu A cả tuần → `{ done: 3, inProgress: 1 }` (`Login form` đổi từ `In Progress` sang `Done` ngày 25/11; `PR #12`, `Sprint planning` Done; `Logout API` In Progress).
  - `› khóa gồm task`: mẫu A cộng mẫu B (cùng `Dev — Login form`, taskId khác) → `{ done: 4, inProgress: 2 }` (B: `Login form` In Progress, `Smoke test` Done).
  - `› mới nhất theo (ngày, giờ), không theo thứ tự trong tài liệu`: đảo thứ tự mảng đầu vào cho cùng kết quả; cùng ngày và giờ thì dòng đứng sau thắng.
  - `› so sánh trạng thái không phân biệt hoa thường`: `done`, `DONE`, `in  progress` được đếm; `Blocked` hoặc `Review` không được đếm.
  - `› dòng thiếu status không ghi đè trạng thái đã biết`: `Done` ngày 23 rồi dòng cùng khóa không status ngày 24 → vẫn `done: 1`. Khóa chỉ có dòng không status → không đếm.
  - `› rỗng → { done: 0, inProgress: 0 }`.
- [ ] **Step 2:** Cài đặt. Khóa gộp: `taskId`, hạng mục và nội dung đã bỏ khoảng trắng thừa (NFC, giữ hoa thường). Bỏ các dòng `status === ''` khỏi việc xác định "mới nhất", trừ khi cả khóa không có status nào.
- [ ] **Step 3:** Chạy `pnpm test src/integrations/clickup/weekly-counts.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(clickup): add weekly line counting`.

### Task 5: Bộ lập lịch request

**Files:**
- Create: `src/integrations/clickup/virtual-time.ts`, `scheduler.ts`, `scheduler.test.ts`

**Interfaces:**
- Consumes: `Clock`, `FakeClock`.
- Produces:
  - `createVirtualTime(start: Date): { clock: Clock; sleep(ms: number): Promise<void>; run<T>(p: Promise<T>): Promise<T> }` (test helper). `sleep` đăng ký một mốc giờ ảo; `run` lặp: xả microtask, tua tới mốc sớm nhất, cho tới khi `p` xong.
  - `interface SchedulerOptions { clock: Clock; sleep: (ms: number) => Promise<void>; maxConcurrent?: number; rateLimitPerMinute?: number }` (mặc định 4 và 100)
  - `interface RequestScheduler { run<T>(job: () => Promise<T>, opts?: { deadlineAt?: number }): Promise<T>; pauseUntil(resumeAtMs: number): void }`
  - `createRequestScheduler(opts: SchedulerOptions): RequestScheduler`

Thuật toán: hàng đợi FIFO. Một job được bắt đầu khi số job đang chạy dưới `maxConcurrent`, đã qua mốc `pauseUntil`, và số lần bắt đầu trong 60 giây gần nhất dưới `floor(0.9 × rateLimitPerMinute)`. Chưa được thì chờ tới mốc sớm nhất có thể (mốc cũ nhất trong cửa sổ cộng 60.000 ms, hoặc `pauseUntil`) rồi kiểm lại. Nếu mốc đó vượt `deadlineAt` thì job bị từ chối với `LogworkReadError('timeout', ...)` mà không chạy. Job lỗi vẫn trả chỗ đồng thời.

- [ ] **Step 1:** Viết `scheduler.test.ts` (giờ ảo, mỗi job ghi mốc bắt đầu):
  - `không quá 4 request đồng thời`: 30 job, mỗi job `sleep(100)`; số job đang chạy tối đa đo được là đúng 4; cả 30 job xong.
  - `không cửa sổ 60 giây nào quá 90 lượt`: 250 job tức thời với `rateLimitPerMinute: 100`; với mọi mốc bắt đầu `t`, số job bắt đầu trong `[t, t + 60.000)` không quá 90; tổng thời gian ảo ít nhất 120 giây.
  - `ưu tiên theo thứ tự vào hàng`: job vào trước bắt đầu trước.
  - `pauseUntil dừng mọi request`: 10 job đang chờ, gọi `pauseUntil(now + 30.000)` → không job nào bắt đầu trước mốc đó; tại mốc đó số job đồng thời vẫn không quá 4.
  - `job lỗi trả chỗ`: job đầu reject; 5 job sau vẫn chạy xong.
  - `hạn chót tính cả thời gian xếp hàng`: `pauseUntil(now + 30.000)` rồi `run(job, { deadlineAt: now + 20.000 })` → reject `kind: 'timeout'`, job chưa được gọi lần nào.
- [ ] **Step 2:** Cài đặt `virtual-time.ts` và `scheduler.ts` theo thuật toán trên.
- [ ] **Step 3:** Chạy `pnpm test src/integrations/clickup/scheduler.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(clickup): add request scheduler with concurrency and rate limit`.

### Task 6: Client ClickUp

**Files:**
- Create: `src/integrations/clickup/client.ts`, `client.test.ts`

**Interfaces:**
- Consumes: `RequestScheduler`, `Clock`, `LogworkReadError`, zod.
- Produces:
  - `interface RawTask { id: string; name: string; assignees: { id: string }[]; markdown_description?: string | null }` (zod chuẩn hóa `assignees[].id` số hoặc chuỗi thành chuỗi)
  - `interface ClickUpClientOptions { apiToken: string; teamId: string; fetch: typeof fetch; clock: Clock; sleep: (ms: number) => Promise<void>; scheduler: RequestScheduler; baseUrl?: string; maxRetries?: number }` (`baseUrl` mặc định `https://api.clickup.com/api/v2`, `maxRetries` mặc định 3)
  - `interface ListTasksResult { tasks: RawTask[]; failure: LogworkReadError | null }`
  - `interface ClickUpClient { listAssignedTasks(query: { assigneeIds: string[]; updatedAfter: Date; deadlineAt: number }): Promise<ListTasksResult> }` (không bao giờ reject: lỗi nằm ở `failure`, kèm các task đã lấy được)
  - `createClickUpClient(opts: ClickUpClientOptions): ClickUpClient`

Chính sách: mỗi request đi qua `scheduler.run`. `429`: chờ tới `X-RateLimit-Reset` (Unix giây, tối đa 65 giây) và gọi `scheduler.pauseUntil`; thiếu header thì lùi 2, 4, 8 giây; tối đa `maxRetries` lần. `5xx` và lỗi mạng: thử lại 2 lần, lùi 1 giây rồi 2 giây. `401`, `403` và 4xx khác: không thử lại. Phản hồi sai hình dạng: `shape`. Mốc chờ vượt `deadlineAt`: `timeout`. Tối đa 20 trang mỗi truy vấn.

- [ ] **Step 1:** Viết `client.test.ts` với `fetch` giả trả `Response` và giờ ảo:
  - `gửi đúng request`: mọi lượt là `GET`, đường dẫn `/api/v2/team/T1/task`, có `assignees[]=1001` (lặp lại cho nhiều id), `include_closed=true`, `subtasks=true`, `include_markdown_description=true`, `order_by=updated`, `date_updated_gt` bằng mili giây của `updatedAfter`, `page=0`; header `Authorization` đúng bằng token (không có `Bearer`).
  - `không lộ token`: mọi `failure.message` trong các test lỗi dưới đây không chứa token.
  - `phân trang`: trang 0 đủ 100 task, trang 1 đủ 100, trang 2 có 3 → 203 task, 3 request, `page=0,1,2`.
  - `trang đầy đúng 100 rồi rỗng`: trang 0 đủ 100, trang 1 `[]` → 100 task, 2 request, `failure: null`.
  - `quá 20 trang`: trang nào cũng đủ 100 → `failure.kind === 'shape'`, 20 request, giữ các task đã lấy.
  - `429 chờ tới mốc reset rồi thử lại`: lần 1 trả 429 kèm `X-RateLimit-Reset` = giờ ảo hiện tại cộng 10 giây (Unix giây), lần 2 trả 200 → thành công; thời gian ảo trôi ít nhất 10 giây; 2 request.
  - `429 không có header`: các lần chờ ghi lại là 2s, 4s, 8s; 4 lần 429 liên tiếp (1 + 3 lần thử) → `failure` `kind: 'http'`, `status: 429`, tổng 4 request.
  - `5xx`: 500, 500, 200 → thành công, 3 request; 500 ba lần → `failure` `kind: 'http'`, `status: 500`, 3 request. Lỗi mạng (`TypeError`) cũng thử lại, hết lần thì `kind: 'network'`.
  - `401 không thử lại`: 1 request, `failure.status === 401`.
  - `phản hồi sai hình dạng`: JSON không có `tasks` → `kind: 'shape'`; body không phải JSON → `kind: 'shape'`.
  - `lỗi giữa chừng giữ kết quả một phần`: trang 0 đủ 100, trang 1 trả 500 ba lần → `tasks` 100 và `failure` khác null.
  - `hạn chót`: `deadlineAt = now + 20.000`, lần 1 trả 429 với reset sau 30 giây → `failure.kind === 'timeout'`, chỉ 1 request, thời gian ảo chưa trôi quá 20 giây.
  - `trường markdown_description vắng mặt`: `RawTask.markdown_description` là `undefined`; `null` giữ `null`.
- [ ] **Step 2:** Cài đặt theo chính sách trên.
- [ ] **Step 3:** Chạy `pnpm test src/integrations/clickup/client.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(clickup): add read-only clickup client with paging and retry`.

### Task 7: Ghép `LogworkSource`

**Files:**
- Create: `src/integrations/clickup/logwork-source.ts`, `logwork-source.test.ts`, `index.ts`

**Interfaces:**
- Consumes: mọi module ở Task 1–6, `LogworkSource`.
- Produces:
  - `interface ClickUpLogworkOptions { apiToken: string; teamId: string; clock: Clock; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; rateLimitPerMinute?: number; maxConcurrent?: number; deadlineMs?: number; weeklyDeadlineMs?: number; onWarning?: (message: string) => void }` (mặc định: `fetch` toàn cục, `setTimeout`, 100, 4, 20.000, 60.000, không làm gì)
  - `createClickUpLogworkSource(opts: ClickUpLogworkOptions): LogworkSource`
  - `index.ts` xuất `createClickUpLogworkSource`, `LogworkReadError` và `ClickUpLogworkOptions`.

Luồng `getDailyLogwork(id, date)`: `id` không khớp `^\d+$` thì trả `Lỗi đọc` (`invalid-input`) mà không gọi API. Tuần là `isoWeekOf(date)`. Một truy vấn `listAssignedTasks({ assigneeIds: [id], updatedAfter: updatedAfterOf(week), ... })`. Mỗi task: `classifyTaskName(name, week.week)`; `match` thì `readTaskForDate`; `near` thì `unreadable`; `none` thì bỏ. Rồi `mergeReadings`. Lời gọi cùng `id` và `date` đang chạy dở dùng chung một promise, và khóa bị xóa khi promise xong hoặc lỗi.

Luồng `getWeeklyTaskCounts(ids, week)`: một truy vấn theo lô cho mọi id hợp lệ; id không hợp lệ bị bỏ và gọi `onWarning`. Mỗi task khớp tên chặt và có assignee trong danh sách thì `collectWeeklyLines`, đếm bằng `countLatest` cho từng assignee được hỏi. Task `near` hoặc không đọc được bị bỏ, gọi `onWarning`. Có `failure` thì reject bằng `LogworkReadError`. Mọi id hỏi đều có mặt trong kết quả (mặc định `{ done: 0, inProgress: 0 }`).

- [ ] **Step 1:** Viết `logwork-source.test.ts`, `fetch` giả trả các fixture `synthetic-*` trong `{ tasks: [...] }` theo assignee:
  - `getDailyLogwork › 4 trường hợp`:
    - `1001`, `'2026-11-23'` (task `9001` và `9002`) → `status: 'Có'`, 5 dòng giờ `09:30, 10:00, 11:00, 14:00, 15:20`, `error: null`.
    - `1001`, `'2026-11-26'` (cả hai task đọc được, không có tiêu đề ngày) → `{ status: 'Không', lines: [], error: null }`.
    - `1003`, `'2026-11-25'` (`synthetic-bad-weekday`) → `Lỗi đọc`, `error` khác null.
    - `fetch` trả 500 ba lần → `Lỗi đọc`, `error` chứa `500`.
  - `› không có task nào → Không`: `fetch` trả `{ tasks: [] }`.
  - `› task gần giống tên → Lỗi đọc`: `1005` (`synthetic-bad-near-name`).
  - `› mô tả rỗng → Không`: `1006`. `› thiếu trường markdown_description → Lỗi đọc`: `1007`.
  - `› clickUpUserId rỗng hoặc không phải số → Lỗi đọc, không gọi fetch`: `''` và `'abc'`.
  - `› tuần giáp năm`:
    - `'2026-12-21'` (W52, task `9040`) → `Có`, 1 dòng.
    - `'2026-12-28'` với chỉ task W52 → `Không` (tên W52 không khớp tuần 53).
    - `'2027-01-01'` (task `9030`) → `Có`, 1 dòng `16:00`, và truy vấn có `date_updated_gt` bằng `Date.parse('2026-12-26T17:00:00Z')`.
    - `'2027-01-04'` với task `9020` và `9021` cùng được trả về → `Có`, đúng 1 dòng `09:00` của task `9021`; chỉ với `9020` → `Không`.
    - `'2025-12-29'` với task `9020` → `Có`, 1 dòng.
  - `› gộp lời gọi trùng đang chạy dở`: hai lời gọi `getDailyLogwork('1001', '2026-11-23')` cùng lúc chỉ tạo 1 lượt `fetch`; sau khi cả hai xong, lời gọi thứ ba tạo lượt `fetch` mới (không cache).
  - `› lời gọi lỗi không bị giữ lại`: lần 1 `fetch` lỗi mạng ba lần → `Lỗi đọc`; lần 2 ngay sau đó (đã sửa `fetch`) → `Có`.
  - `› hạn chót 20 giây`: `fetch` luôn 429 với reset sau 60 giây → kết quả `Lỗi đọc` khi giờ ảo trôi chưa quá 20 giây kể từ lúc gọi; 25 lời gọi cùng lúc cũng đều xong trong hạn chót.
  - `getWeeklyTaskCounts › gộp dòng trùng, khóa gồm task`: `['1001']`, `{ 2026, 48 }` → `{ '1001': { done: 4, inProgress: 2 } }`.
  - `› id không có task → 0`: `['1001', '9999']` → `'9999'` là `{ done: 0, inProgress: 0 }`; chỉ 1 lượt `fetch` cho cả lô.
  - `› tuần giáp năm`: `['1001']`, `{ 2026, 53 }` (task `9030`) → `{ done: 1, inProgress: 0 }`; `{ 2027, 1 }` với task `9020` (dòng thuộc `2026-W01`) → `{ done: 0, inProgress: 0 }`.
  - `› API lỗi → reject`: `await expect(...).rejects.toBeInstanceOf(LogworkReadError)`.
  - `› id không hợp lệ bị bỏ`: `['abc']` → `{ abc: { done: 0, inProgress: 0 } }`, `onWarning` được gọi, không gọi `fetch`.
  - `› task không đọc được bị bỏ và cảnh báo`: `1004` (`synthetic-bad-no-headings`) → `{ done: 0, inProgress: 0 }`, `onWarning` được gọi.
- [ ] **Step 2:** Cài đặt `createClickUpLogworkSource` và `index.ts` theo luồng trên.
- [ ] **Step 3:** Chạy `pnpm test src/integrations/clickup`. Kỳ vọng mọi test của thư mục PASS.
- [ ] **Step 4:** Commit `feat(clickup): add logwork source composing client, parser and counts`.

### Task 8: Smoke script và DoD chung

**Files:**
- Create: `src/integrations/clickup/smoke.ts`

**Interfaces:**
- Consumes: `createClickUpLogworkSource`, `systemClock` (`src/shared/clock.ts`), `localDateOf`.
- Produces: script `pnpm tsx src/integrations/clickup/smoke.ts <clickUpUserId> [YYYY-MM-DD]` đọc `CLICKUP_API_TOKEN` và `CLICKUP_TEAM_ID` từ môi trường, in `status`, số dòng, `error` và các dòng logwork của ngày (mặc định hôm nay). Không in token.

- [ ] **Step 1:** Viết script. Thiếu biến môi trường thì in tên biến thiếu và thoát với mã 1.
- [ ] **Step 2:** Chạy `pnpm test`, `pnpm typecheck`, `pnpm lint`. Kỳ vọng cả ba sạch; đọc output, không có test bị skip (`grep -rnE "\.(skip|todo|only)\(" src/integrations/clickup` không ra dòng nào), không có secret (`git grep -nE "(secret|token|password)\s*[:=]\s*['\"][^'\"]+" -- src/integrations/clickup`).
- [ ] **Step 3:** *(cần E3, treo)* Chạy script với token thật và `ClickUpUserId` của 1 người có logwork hôm nay. Kỳ vọng `status: Có` và các dòng khớp những gì người đó thấy trên ClickUp. Ghi lệnh và output (đã bỏ tên) vào "Kết quả DoD". Cũng ghi kết quả kiểm chứng các giả định ở mục "Giả định cần kiểm chứng".
- [ ] **Step 4:** Commit `chore(clickup): add smoke script for logwork source`.

### Task 9: Mẫu thật *(cần E4, treo)*

**Files:**
- Create: `src/integrations/clickup/__fixtures__/real-<mã project>-w<tuần>.json` (3–5 file từ ít nhất 2 project)

- [ ] **Step 1:** Nhận JSON thô từ API (không phải bản copy từ giao diện) và danh sách ánh xạ ẩn danh. Ẩn tên người, email, link PR và nội dung nhạy cảm nhưng giữ nguyên cấu trúc, escape và số tuần. Thêm trường `expected` vào từng file (định dạng ở đầu `real-fixtures.test.ts`), điền tay sau khi đối chiếu với giao diện ClickUp.
- [ ] **Step 2:** Chạy `pnpm test src/integrations/clickup/real-fixtures.test.ts`. Kỳ vọng test `TREO` biến mất và các test của từng file `real-*` PASS (đủ 3 file, 2 project). Test đỏ thì sửa parser (Task 2) và mục 10 của design, rồi chạy lại toàn thư mục.
- [ ] **Step 3:** Đối chiếu với mục "Giả định cần kiểm chứng": kiểu tiêu đề Chủ nhật, dạng trạng thái, đánh số tuần. Ghi các điểm lệch vào "Kết quả DoD".
- [ ] **Step 4:** Commit `test(clickup): add real logwork task fixtures`.

---

## Kết quả DoD

Nhánh `clickup-logwork-p1` (cắt từ `b8560b4`). Số mẫu dữ liệu: **0 mẫu thật, 12 mẫu `synthetic-`** (`ls src/integrations/clickup/__fixtures__`). Mẫu `synthetic-` không thay được mẫu thật trong DoD.

Lệnh đã chạy ở cuối (worktree của `clickup-logwork`, sau commit cuối):

- Sau đợt sửa nghiệm thu P1 (ghi chú con, mẫu thật, hạn chót trong hàng): `TZ=UTC vitest run src/integrations/clickup`: 9 file, 125 test, tất cả PASS. Bản `pnpm test` toàn repo (22 file, 166 test) là số của lần chạy trước, chưa chạy lại ở đợt này vì worktree dùng `node_modules` thiếu `exceljs` và `@azure/identity`.
- `tsc --noEmit`: không có lỗi ở `src/integrations/clickup` (chỉ còn lỗi thiếu 2 gói trên ở `src/data`, `src/export`). `eslint src/integrations/clickup`: sạch.
- `grep -rnE "\.(skip|todo|only)\(" src/integrations/clickup`: không ra dòng nào.
- Soát secret (không phân biệt hoa thường): chỉ có 2 token giả trong test (`pk_test` ở `logwork-source.test.ts`, `pk_secret_token_123` ở `client.test.ts`). Không có token thật.

### DoD của `clickup-logwork` (roadmap mục 5)

| # | Mục DoD | Trạng thái | Bằng chứng |
| :--- | :--- | :--- | :--- |
| 1 | Test cho cả 4 trường hợp `LogworkStatus` | **Đạt** | `day-reading.test.ts › mergeReadings › có dòng → Có`, `› có task nhưng không có dòng → Không; không có task → Không`, `› task không đọc được → Lỗi đọc`, `› API lỗi → Lỗi đọc`, `› ưu tiên Có trên Lỗi đọc`; end-to-end qua `fetch` giả: `logwork-source.test.ts › getDailyLogwork › 4 trường hợp: Có, Không, Lỗi đọc (định dạng), Lỗi đọc (API)`, cùng `› task gần giống tên → Lỗi đọc`, `› mô tả rỗng → Không; thiếu trường markdown_description → Lỗi đọc` |
| 2 | Test cho tuần giáp năm W52, W53, W01 | **Đạt** | `week.test.ts › mondayOfIsoWeek` (2026-W52, W53, 2027-W01, 2026-W01), `› updatedAfterOf`; `task-name.test.ts › khớp ... (W52 W53 W01)`; `day-reading.test.ts › task W01 năm cũ không sinh dòng giả`, `› W52, W53`; `weekly-counts.test.ts › tuần giáp năm: W53 và W01`; `logwork-source.test.ts › getDailyLogwork › tuần giáp năm` (5 test) và `getWeeklyTaskCounts › tuần giáp năm` |
| 3 | Test: số request đồng thời không vượt giới hạn, gặp 429 thì thử lại | **Đạt** | `scheduler.test.ts › không quá 4 request đồng thời` (30 job, đo được đúng 4), `› không cửa sổ 60 giây nào quá 90 lượt` (250 job, tổng giờ ảo ≥ 120 giây), `› pauseUntil dừng mọi request`, `› hạn chót tính cả thời gian xếp hàng` (job đầu hàng), `› job xếp hàng sau job đang chạy bị từ chối đúng lúc hết hạn, không đợi tới lượt` và `› job hết hạn ở giữa hàng bị từ chối đúng lúc hết hạn, job trước và sau vẫn chạy` (kiểm mốc giờ từ chối đúng 20 giây; hai test này đỏ trên scheduler cũ, vốn chỉ kiểm job đầu hàng nên job đứng sau chỉ bị từ chối khi tới lượt; bản trước ghi bằng chứng hạn chót ở đây là chưa đủ); `client.test.ts › 429 chờ tới mốc reset rồi thử lại`, `› 429 không có header: chờ 2s, 4s, 8s rồi bỏ cuộc sau 4 request`, `› hạn chót: 429 hẹn reset ...`, `› hạn chót bó cả request đang chạy dở`; `logwork-source.test.ts › 25 lời gọi lúc 17:30 gặp 429 đều xong trong hạn chót` (không quá 4 lượt `fetch` thật) |
| 4 | Test đếm `Done` và `In Progress` của tuần sau khi gộp dòng trùng | **Đạt** | `weekly-counts.test.ts › countLatest › gộp trùng, lấy mới nhất` (`done 3, inProgress 1`), `› khóa gồm task` (`done 4, inProgress 2`), `› mới nhất theo (ngày, giờ)...`, `› so sánh trạng thái không phân biệt hoa thường`, `› dòng thiếu status không ghi đè...`; qua `getWeeklyTaskCounts`: `logwork-source.test.ts › getWeeklyTaskCounts › gộp dòng trùng, khóa gồm task` |
| 5 | Test parser trên ít nhất 3 task thật, từ ít nhất 2 project *(cần E4)* | **Treo** | Chưa có mẫu thật (0 file `real-*.json`). `real-fixtures.test.ts` hiện chỉ chạy một test ghi rõ lý do treo (`TREO (cần E4)`), không phải test rỗng im lặng. Khi có `real-*.json` thì nó đòi ít nhất 3 file từ ít nhất 2 project, rồi với từng file so `classifyTaskName`, `parseDescription` (không còn dòng, tiêu đề không đọc được) và `getDailyLogwork` cả 7 ngày của tuần (và `getWeeklyTaskCounts` nếu có) với trường `expected` đặt trong chính file mẫu (hướng dẫn ở đầu test). Đã thử logic này với 3 file tạm dựng từ mẫu `synthetic-` (xóa sau khi thử), không thay cho mẫu thật. Parser hiện chạy trên 12 mẫu `synthetic-` (kể cả mẫu viết kiểu escape). Task 9 để treo |
| 6 | Smoke test với token thật, đọc logwork hôm nay của 1 người *(cần E3)* | **Treo** | Script `smoke.ts` đã viết và chạy thử: thiếu biến môi trường thì in tên biến thiếu và thoát mã 1 (đã xác nhận). Chưa chạy với token thật, chưa gọi ClickUp thật. Task 8 bước 3 để treo |

### DoD chung (roadmap mục 3)

| Mục | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Test, typecheck, lint sạch | **Đạt** (trên worktree này; chưa thử trên repo vừa clone) | Output ở trên |
| Test xanh với `TZ=UTC` | **Đạt** | `pnpm test` chạy `TZ=UTC vitest run` |
| Không có test skip | **Đạt** | grep `.skip/.todo/.only` không ra dòng nào |
| Không có secret; biến môi trường mới có trong `.env.example` | **Đạt** | Chỉ có token giả trong test. Không thêm biến môi trường mới (`CLICKUP_API_TOKEN`, `CLICKUP_TEAM_ID` đã có sẵn trong `.env.example`) |
| Chỗ code làm khác design thì design đã sửa cho khớp | **Đạt** | Bản trước ghi "chưa làm, chuyển lead" là khai sai: lead đã ghi cả ba chỗ vào design mục 10 (hạn chót 20 giây cho đọc ngày và 60 giây cho đếm tuần, tính cả hàng đợi và request đang chạy; bộ lọc `date_updated` lùi 1 ngày trước Thứ 2 của tuần, đánh dấu là giả định chờ E3/E4; task gần giống tên chỉ tính khi chứa `report` và đúng `W<số tuần>`, nhận cả `_`). Hai lần sửa sau nghiệm thu cũng đã ghi vào mục 10: tiêu đề viết lạ (`Thứ Tư (2026-11-25)`, `Thứ 4 - 2026-11-25`) là tiêu đề không hợp lệ, kết thúc ngày và ra `Lỗi đọc` nếu ngày không có dòng; ghi chú con thụt sâu hơn dòng chính có `Thứ <số>` kèm ngày thì không xét là tiêu đề; job xếp hàng bị từ chối đúng lúc hết hạn dù đứng sau job khác |
| Plan có "Kết quả DoD" | **Đạt** | Phần này |

### Chỗ lệch so với plan và giả định mới

- `ParsedDay` có thêm `claimedWeekdays: number[]` (plan không có): cần để biết tiêu đề lệch thứ đang nhận là thứ nào, phục vụ quy tắc "ngày hoặc thứ trùng ngày hỏi thì `Lỗi đọc`".
- Thêm `fixtures.ts` (helper test đọc fixture) ngoài cây file của plan.
- `synthetic-ms-w53.json` đổi dòng Thứ 2 thành `Year-end release (Status: In Progress)`, cùng khóa với dòng Thứ 6 `Done`, để test plan `getWeeklyTaskCounts › tuần giáp năm` ra `{ done: 1, inProgress: 0 }` (plan viết kỳ vọng này nhưng nội dung fixture ban đầu cho ra `done: 2`).
- Parser nhận cả tiêu đề có tiền tố bullet (`- **Thứ 2 (...)**`, `* Thứ 3 (...)`), theo Step 3 của Task 2.
- 429: scheduler được dừng ngay trong job, trước khi nhả chỗ đồng thời, và dừng cả khi lời gọi hiện tại đã hết hạn chót (phát hiện nhờ soát: nếu dừng sau khi nhả chỗ thì các request xếp hàng vẫn bắn ra). Request đang chạy dở cũng bị bó bởi hạn chót (hủy qua `AbortController`, trả `timeout`).
- `smoke.ts` gọi `process.exit` ở cuối, vì bộ đếm hạn chót còn treo không được giữ tiến trình sống.
- Lỗi tên task có `_` thay dấu cách (`MS_TrisJr_W48_Report`) được coi là `near`, tức `Lỗi đọc`.
- Tiêu đề viết lạ (`Thứ Tư (2026-11-25)`, `Thứ 4 - 2026-11-25`): `parser.ts` coi là tiêu đề không hợp lệ (`invalidHeadings`), kết thúc ngày đang đọc, và ngày không có dòng nào thì ra `Lỗi đọc` thay vì `Không` (commit `04879b0`). Lần sửa đó làm dòng con thụt lề như `  - Thứ 2 tuần sau 2026-12-01 họp review` cũng bị coi là tiêu đề lạ và cả ngày ra `Lỗi đọc`. Đã sửa: dòng thụt sâu hơn dòng chính của ngày đang đọc thì không xét là tiêu đề viết lạ (`parser.test.ts › ghi chú con thụt sâu hơn dòng chính...`, `day-reading.test.ts › ghi chú con có "Thứ" và ngày...`); ở mức thụt lề của tiêu đề hoặc dòng chính, hoặc khi ngày chưa có dòng chính nào, vẫn là tiêu đề lạ. Dạng đúng `Thứ N (...)` vẫn là tiêu đề ở mọi mức thụt lề (ghi chú con kiểu `  - Thứ 2 (tuần sau)` còn ra `Lỗi đọc`, thiên về an toàn).
- `scheduler.ts`: hạn chót giờ được kiểm cho mọi job trong hàng, có hẹn giờ đánh thức đúng mốc `deadlineAt`; từ chối khi `now >= deadlineAt` (trước là `>`). Job đứng đầu hàng mà biết chắc không kịp bắt đầu trước hạn vẫn bị từ chối sớm.
- Test mẫu thật chuyển từ `parser.test.ts` sang `real-fixtures.test.ts`; `FixtureTask` có thêm trường `expected` (`fixtures.ts`).
- Task 2 đã ghi bằng Bash heredoc ở lần đầu (trước khi có `EnterWorktree`); từ sau đó chỉ dùng Edit/Write.
- Chưa kiểm chứng (chờ E3, E4): `date_updated` đổi khi sửa mô tả; nhiều `assignees[]` là OR; `markdown_description` có trong danh sách và có escape; công cụ sinh task đánh số tuần ISO và tiêu đề Chủ nhật; trạng thái viết `Done` / `In Progress`; tài khoản `hr-portal` thấy được list private; gói ClickUp 100 request/phút.
- Không có yêu cầu đổi contract `src/shared/`.
