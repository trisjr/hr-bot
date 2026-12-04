# P1 `reports-export`: Implementation Plan

> Cách thực thi do anh chọn lúc duyệt plan. Các bước dùng checkbox (`- [ ]`) để đánh dấu tiến độ.

**Goal:** Sinh `ReportDocument` cho 6 báo cáo (ngày và tuần, mỗi loại cho Admin, Head, CEO), cài `ReportDatasetLoader`, và cài `MonthlyExporter` sinh file Excel 3 sheet. Tất cả chạy đúng trên fake repo.

**Architecture:** 3 tầng. `facts` gọi `AttendanceRules` cho từng nhân viên × ngày. `metrics/` là hàm đếm thuần trên `facts`. Mỗi báo cáo có một assembler gồm 2 hàm: `xData` (số liệu có kiểu) và `renderX` (dựng `ReportDocument`). Test bám lớp số liệu; nhãn nằm trong `labels.ts` để đổi chữ không làm vỡ test. Báo cáo và Excel không tự tính lại quy tắc công: ô từng ca, vi phạm, phút lũy kế, OT đều lấy từ `AttendanceRules`. Excel khai báo cột ở một chỗ (`src/export/columns.ts`).

**Tech Stack:** TypeScript, vitest, `exceljs` (lead thêm vào `package.json`; Task 16 kiểm API của bản đã cài), date-fns qua `src/shared/time.ts`.

**Spec:** [design](../specs/2026-11-25-hr-portal-design.md) (mục 6, 7, 11, 12 đã sửa theo quyết định vòng 1), [roadmap](2026-11-25-hr-portal-roadmap.md) (DoD `reports-export` ở mục 5), [spec gốc](../../requirements/HR-Portal-Dev-Spec-M365.md) mục 2.1–2.3 và 3.3, tổng hợp quyết định vòng 1 của lead ([p1-decisions.md](p1-decisions.md), các phần "Anh đã chốt", B, C, D, G, H).

## Global Constraints

- Identifier tiếng Anh theo GLOSSARY. Chuỗi hiển thị tiếng Việt, nhãn nằm trong `src/reports/labels.ts`; test import nhãn từ đó, không gõ lại chữ.
- Chữ ký ở mục D của lead (`shiftLateMinutes`, `describeDay`, `DayInput.holidays`, `taskCounts | null`) đã đóng băng. Plan viết theo các chữ ký này. Thiếu gì thì hỏi lead, không tự sửa `src/shared/`.
- Không có hàm nào gọi `new Date()` hay `Date.now()`. Giờ hiện tại là `ctx.now` hoặc tham số `now`. Tên file Excel lấy từ `now`.
- Builder là hàm thuần trên `ReportDataset`, không gọi repo. Chỉ `ReportDatasetLoader` gọi repo.
- Chỉ người có `AttendanceRequired = Có` vào tỷ lệ và số đếm nhân sự (design 11). Mẫu số 0 hiện `—`.
- Ngày của `createdAt`, `at` tính theo giờ VN (`localDateOf`), không theo UTC.
- Hiển thị: phần trăm một chữ số thập phân với dấu chấm (`60.0%`), ngày `DD/MM/YYYY`, giờ `HH:mm` giờ VN.
- Báo cáo không cắt danh sách. `teams-bot` lo giới hạn kích thước thẻ.
- `Unit` là `string` lấy từ dữ liệu, không viết cứng.
- Test chạy với `TZ=UTC`. Không có test skip.
- Commit một dòng `<type>(<scope>): <summary>`, không body, không trailer.
- Chỉ sửa `src/reports/`, `src/export/` và file plan này.

## Giả định mới (ngoài design, lead xem lại)

1. Mẫu số của Absence Rate cũng loại ca đang mở, giống Attendance Rate, để "ca đang mở" là một nhóm riêng.
2. Tử số Attendance Rate là ca có `shiftNStatus` là `Đúng giờ` hoặc `Muộn` (từ `computeDay`), không dùng `cell`, vì ca `Muộn` có `LATE_GRACE` đang chờ có `cell = 'Chờ'` nhưng vẫn là ca đã làm.
3. Báo cáo dựa vào hai điều của `describeDay`: ngày trước `GoLiveDate` và ngày ngoài `StartDate`–`EndDate` trả `cell = '—'`; mỗi vi phạm xuất hiện đúng một lần trong `shift.violations` và `dayViolations`. Task 18 kiểm bằng domain thật.
4. Người có `Active = Không` mà `EndDate = null` bị loại khỏi mọi số đếm, vì không biết nghỉ từ ngày nào, và hiện ở "Lỗi dữ liệu" (design 11 đã có mục này).
5. Báo cáo CEO tuần không có tên nhân viên (spec 2.3.3). Điểm nóng "Repeat Violator 2 tuần liên tiếp" hiện số người theo Unit, không hiện tên.
6. "Đã check-in" và "đã check-out" đếm theo người: đã check-in là có ít nhất một mốc In ở ca phải làm; chưa check-out là có ca đang mở đã có In mà chưa có Out; đã check-out là có mặt, không còn ca đang mở thiếu Out và mọi ca có In đều có Out.
7. Mục "trùng lặp dữ liệu" của báo cáo tuần Admin (spec 2.3.1) bỏ: `Title` unique nên không có bản ghi trùng người-ngày.
8. Ngày có `Chờ giải trình` ở ca đã đóng gọi là "thiếu dữ liệu". Ca `Ro` cũng đếm là vi phạm `MISSING_DATA` theo `describeDay`, nhưng không nằm trong danh sách "thiếu dữ liệu" của báo cáo ngày.
9. Xuất tháng dựng `facts` cho mọi ngày trong tháng, kể cả cuối tuần, để cộng OT. Ô cuối tuần từ `GoLiveDate` trở đi để trống; cuối tuần trước `GoLiveDate` ghi `—` (sửa sau nghiệm thu, xem "Sửa sau nghiệm thu P1").

## Review Focus

Năm tình huống dễ hỏng nhất mà chưa task nào chắc chắn kiểm:

1. **Ca `Chờ` vì `LATE_GRACE` đang chờ vẫn là ca đã làm.** Dùng `cell` để đếm thì Attendance Rate bị thấp oan. Test ở Task 5 (`attendanceRate: ca Muộn có LATE_GRACE chờ vẫn vào tử số`).
2. **Ranh giới giờ VN.** Đơn tạo lúc `2026-12-07T17:00:00Z` là ngày 08/12 theo giờ VN, và cùng một người ở 18:00 là "chưa check-out", sau 23:59 là "thiếu dữ liệu". Test ở Task 7 (`createdOnDate`) và Task 9.
3. **Người đổi Unit giữa tuần.** Mỗi ngày xếp theo `record.unit`; báo cáo Head không được lộ ngày của Unit khác. Test ở Task 4 (`scopeFacts`) và Task 10, Task 12 (kiểm JSON không chứa tên Unit khác).
4. **Cửa sổ dữ liệu và tuần giáp năm.** Đơn chờ từ ngày cũ, ngày lễ tới `date + 31`, 3 tuần cho điểm nóng, W53 2026 sang W01 2027. Test ở Task 1 (`weeklyWindow`, `isoWeekDates`) và Task 14.
5. **Excel: một mã mỗi ô, `—` khác ô trống, công bị trừ chỉ một lần.** Cột `KL` chỉ đếm ngày nghỉ KL thật; "Công bị trừ" là `monthlyDeduction(Σ shortfall)`; "Tổng công thực tế" chưa trừ. Test ở Task 15 và Task 16 (`mỗi ô Chi_Tiet_Thang có đúng một mã`).

## Bảng đối chiếu DoD `reports-export` → task và test

| Mục DoD (roadmap mục 5) | Task | Test |
| :--- | :--- | :--- |
| Hàm sinh dữ liệu cho đủ 6 báo cáo | 9, 10, 12, 13 | `createReportBuilder: daily và weekly trả đúng báo cáo theo audience` (13) |
| Admin ngày: 10 nhóm cộng "Chưa cài bot", "Lỗi dữ liệu" (UAT #12) | 8, 9 | `adminDaily: dataset 7 người có đủ 10 nhóm và 2 mục thêm` |
| CEO ngày: 7 chỉ số theo design 11 (UAT #14) | 10 | `ceoDaily: 7 chỉ số đúng giá trị của ma trận` |
| Head ngày: đơn chờ của Unit, không có `LATE_GRACE` (UAT #13) | 7, 10 | `headDaily: đơn chờ chỉ có approver là Head của Unit, không có LATE_GRACE` |
| 18:00 tách "chưa check-out" khỏi "thiếu dữ liệu" | 9 | `adminDaily 18:00: chưa check-out không nằm trong thiếu dữ liệu`, `adminDaily 00:00 hôm sau: cùng người chuyển sang thiếu dữ liệu` |
| Người nghỉ phép vào mục Nghỉ phép (UAT #10) | 9 | `adminDaily: người nghỉ cả ngày không có bản ghi vẫn vào mục Nghỉ phép` |
| Test từng tỷ lệ: nghỉ nửa ngày, `AttendanceRequired = Không`, ca `Chờ` | 5 | `attendanceRate: ma trận 6 người cho 6/10`, `attendanceRate: AttendanceRequired = Không không vào mẫu số`, `onTimeRate: 6/8`, `absenceRate: 4/11` |
| Phạm vi dữ liệu: báo cáo Head chỉ chứa Unit của Head | 4, 10, 12 | `scopeFacts Head: chỉ fact có unit của Head`, `headDaily: JSON không chứa tên hay mã của Unit khác`, `headWeekly: JSON không chứa tên hay mã của Unit khác` |
| Mỗi quy tắc điểm nóng có test; tuần đầu "chưa có dữ liệu so sánh" | 11, 13 | `hotspots: Unit On-time giảm 2 tuần liên tiếp`, `hotspots: Head để đơn chờ quá 24 giờ`, `hotspots: Repeat Violator 2 tuần liên tiếp`, `ceoWeekly: tuần đầu hiện chưa có dữ liệu so sánh` |
| `ReportDatasetLoader`: đủ dữ liệu trong khoảng, lấy cả hai đầu, không có dữ liệu ngoài khoảng | 14 | `loader: lấy cả hai đầu và bỏ ngày ngoài khoảng ở mọi list có ngày` |
| `MonthlyExporter`: lưu vào `ExportStore`, link đúng, chạy lại sinh file mới từ dữ liệu hiện tại | 17 | `exporter: file lưu vào store, url khớp`, `exporter: chạy lại sau khi HR sửa nghỉ phép ra file thứ hai khác nội dung` |
| Excel đọc lại được, đủ 3 sheet, một mã mỗi ô, `—` trước go-live | 16 | `workbook: đọc lại đủ 3 sheet đúng tên`, `workbook: mỗi ô Chi_Tiet_Thang có đúng một mã`, `workbook: ngày trước GoLiveDate ghi —` |
| Tên và thứ tự cột khớp file HR *(cần E5)* | 15 | Treo. Hiện đặt theo `columns.ts`; khi có E5 chỉ sửa file này. `columns: thứ tự cột là nguồn duy nhất của cả ba sheet` kiểm không nơi nào khác khai báo tiêu đề cột |

### Admin ngày: 10 nhóm → nguồn → test (Task 9)

| Nhóm | Nguồn trong `ReportDataset` | Test (tên bắt đầu bằng `adminDaily:`) |
| :--- | :--- | :--- |
| 1 Active Personnel | `employees` qua `isEligible` | `activeCount bằng số người AttendanceRequired = Có còn trong hạn` |
| 2 Check-in | `facts` (`hasIn`) | `check-in đếm theo người, người chưa có bản ghi là chưa check-in` |
| 3 Check-out | `facts` (ca đang mở, `hasOut`) | `check-out: người còn ca đang mở thiếu Out là chưa check-out` |
| 4 Đúng giờ | `facts.lateMinutes` | `đúng giờ: 6 trên 8 lượt In` |
| 5 Đi muộn | `facts` + `requests` (`LATE_NOTICE`, `preNotified`) | `đi muộn: kèm số phút, cờ báo trước và graced` |
| 6 Nghỉ phép | `facts` (ca P, Ô, KL) | `người nghỉ cả ngày không có bản ghi vẫn vào mục Nghỉ phép` |
| 7 Thiếu dữ liệu | `facts` (ca `Chờ giải trình`) + `records` | `18:00 chưa check-out không nằm trong thiếu dữ liệu`, `00:00 hôm sau chuyển sang thiếu dữ liệu` |
| 8 Giải trình | `requests` theo ngày VN của `createdAt` | `giải trình: đơn tạo 17:00Z tính là ngày kế tiếp` |
| 9 Ngoại lệ | `logs` + `records` + `employees` | `ngoại lệ: chấm hộ đếm theo recordId, không theo dòng log` |
| 10 Xử lý | các nhóm trên + `rules.explanationDeadline` | `xử lý: hạn giải trình Thứ 6 là 10:00 Thứ 2` |
| Chưa cài bot, Lỗi dữ liệu | `conversations`, `records`, `employees` | `10 nhóm và 2 mục thêm đều có mặt` (tổng hợp) |

### CEO ngày: 7 chỉ số → nguồn → test (Task 10)

| Chỉ số | Nguồn | Test (`ceoDaily: 7 chỉ số đúng giá trị của ma trận` kiểm từng dòng) |
| :--- | :--- | :--- |
| 1 Personnel | `employees` qua `isEligible` | 6 người (CEO không tính) |
| 2 Attendance Rate | `attendanceRate(facts)` | `60.0%` |
| 3 On-time Rate | `onTimeRate(facts)` | `75.0%` |
| 4 Absence | ca P, Ô, KL, Ro | `4 ca (3 người)` |
| 5 Exceptions | tổng vi phạm từ `describeDay` | bằng số dòng `violationsOf` |
| 6 Chờ Head | `requests` `Chờ duyệt`, `approver` role Head, nhóm theo Unit người nộp | `Mountain: 1, Ocean: 1` |
| 7 Chờ Admin | `requests` `Chờ duyệt`, `approver` role Admin | 1 |

## Cây file

```text
src/reports/
  labels.ts            weeks.ts            window.ts          format.ts
  facts.ts             scope.ts
  metrics/rates.ts     metrics/violations.ts   metrics/pending.ts   metrics/data-errors.ts
  metrics/trend.ts     metrics/ranking.ts      metrics/hotspots.ts  metrics/personnel.ts
  daily/admin.ts       daily/head.ts           daily/ceo.ts
  weekly/admin.ts      weekly/head.ts          weekly/ceo.ts
  report-builder.ts    dataset-loader.ts       index.ts
  testing/scripted-rules.ts   testing/fixtures.ts     (chỉ dùng trong test)
  *.test.ts            cạnh từng file
src/export/
  columns.ts           month-rows.ts      workbook.ts
  file-name.ts         monthly-exporter.ts    index.ts
  *.test.ts
```

Mọi test có `.test.ts` cạnh file nguồn. Task nào ghi "test" mà không ghi đường dẫn thì test nằm ở file `.test.ts` cạnh file nguồn của task đó.

---

### Task 1: Khung: nhãn, định dạng, tuần, cửa sổ dữ liệu

**Files:**
- Create: `src/reports/labels.ts`, `format.ts`, `weeks.ts`, `window.ts` và test của `format`, `weeks`, `window`

**Interfaces:**
- Produces:
  - `formatPercent(value: number | null): string` (`0.6` → `60.0%`, `null` → `—`); `formatDate(d: LocalDate): string` (`DD/MM/YYYY`); `formatDateTime(at: Date): string` (`DD/MM/YYYY HH:mm` giờ VN).
  - `isoWeekDates(week: IsoWeek): LocalDate[]` (thứ 2 đến thứ 6); `previousWeek(week: IsoWeek): IsoWeek`; `weekdaysBetween(from: LocalDate, to: LocalDate): LocalDate[]`.
  - `dailyWindow(date: LocalDate): { from: LocalDate; to: LocalDate }` = [ngày đầu của tháng trước, `date + 31`]. Lý do: đơn chờ từ ngày cũ và ngày lễ cho hạn giải trình.
  - `weeklyWindow(week: IsoWeek): { from; to }` = [`min`(thứ 2 của tuần −2, ngày đầu của tháng trước thứ 6), chủ nhật của tuần + 31].
  - `monthlyWindow(month: { year: number; month: number }, now: Date): { from; to }` = [ngày đầu tháng, `max`(cuối tháng + 31, ngày VN của `now`)]. Phần sau cuối tháng để lấy log duyệt muộn và ngày lễ.
  - `labels.ts`: hằng nhãn và heading của 6 báo cáo, nhóm theo báo cáo (`LABELS.adminDaily.lateDetails`, ...).

- [ ] **Step 1:** Viết test:
  - `isoWeekDates: W53 2026 là 2026-12-28 đến 2027-01-01 (thứ 2–thứ 6)`.
  - `previousWeek: W01 2027 → W53 2026, W50 2026 → W49 2026`.
  - `weekdaysBetween: bỏ thứ 7 và CN, lấy cả hai đầu` (2026-12-04 đến 2026-12-08 ra 04, 07, 08).
  - `dailyWindow: 2026-12-07 → [2026-11-01, 2027-01-07]`.
  - `weeklyWindow: W50 2026 → [2026-11-01, 2027-01-13], phủ 2 tuần trước`.
  - `monthlyWindow: 12/2026 xuất ngày 2027-01-04 → [2026-12-01, 2027-01-31]`.
  - `format: 0.6 → "60.0%", null → "—", 2026-12-07 → "07/12/2026"`.
- [ ] **Step 2:** Cài đặt. Dùng `addDays`, `dayOfWeek`, `isoWeekOf` của `src/shared/time.ts`. Thuật toán `isoWeekDates`: thứ 2 của tuần 1 là thứ 2 của tuần chứa ngày 4/1.
- [ ] **Step 3:** `pnpm test src/reports`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(reports): add labels, formatting, iso week and window helpers`.

### Task 2: Test helper: rules giả có kịch bản và dataset mẫu

**Files:**
- Create: `src/reports/testing/scripted-rules.ts`, `src/reports/testing/fixtures.ts` và test của hai file

**Interfaces:**
- Produces:
  - `scriptedRules(resolve?: (input: DayInput) => ScriptedDay | undefined): AttendanceRules`. `ScriptedDay = { shifts: [ShiftScript, ShiftScript]; shortfall?: number; ot?: number; otDayType?: OtDayType | null; compensated?: boolean; dayViolations?: Violation[] }`, `ShiftScript = { status: ShiftStatus | null; cell: ShiftCell; graced?: boolean; violations?: Violation[] }`. Mặc định: thứ 2–6 là `Đúng giờ`/`X` hai ca; cuối tuần không có ca (`cell = null`). `computeDay` và `describeDay` cùng đọc một kịch bản.
  - Các hàm còn lại của `scriptedRules`: `shiftLateMinutes` làm theo design 7 (phút tính từ đầu ca, về 0 nếu không quá `onTimeWindowMinutes`); `monthlyDeduction` = `round_half_up(tổng / 120) × 0.25`; `explanationDeadline` = 10:00 ngày làm việc kế tiếp; `isWorkingDay`, `classifyOtDay` theo thứ trong tuần và danh sách ngày lễ; `isGraceEligible` luôn `true`; `logworkStatusOf` luôn `'Không áp dụng'`. Đây là bản giả để cô lập báo cáo, không phải bản cài thật.
  - `fixtures.ts`: `makeEmployee(over)`, `makeRecord(personnelId, date, over)`, `makeRequest(over)`, `makeDataset(over): ReportDataset`, `SHIFTS: ShiftConfig`, và `world()`: 7 người (An, Bình Mountain; Chi Head Mountain; Dũng Member Ocean; Em Head Ocean; Giang Admin; Hoa CEO có `attendanceRequired = false`) với `GoLiveDate = 2026-12-07`.

- [ ] **Step 1:** Viết test: `scriptedRules: mặc định thứ 2–6 là X/X và cuối tuần không có ca`; `scriptedRules.shiftLateMinutes: 08:15 → 0, 08:20 → 20, 13:50 → 20`; `scriptedRules.monthlyDeduction: 59 → 0, 60 → 0.25, 179 → 0.25, 180 → 0.5`; `makeDataset: ghép đúng employees, records, requests theo tham số`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** `pnpm test src/reports/testing`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `test(reports): add scripted rules and dataset fixtures`.

### Task 3: `facts`: nhân viên × ngày

**Files:**
- Create: `src/reports/facts.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface ShiftFact { shift: ShiftName; status: ShiftStatus | null; cell: ShiftCell; hasIn: boolean; hasOut: boolean; lateMinutes: number; earlyMinutes: number; graced: boolean; violations: Violation[] }
  export interface DayFact { personnelId: string; fullName: string; role: Role; unit: string | null; date: LocalDate; eligible: boolean; shifts: [ShiftFact, ShiftFact]; dayViolations: Violation[]; shortfallMinutes: number; otMinutes: number; otDayType: OtDayType | null; isCompensated: boolean; logworkStatus: LogworkStatus | null; sourceAudit: SourceAudit[]; requests: HrRequest[] }
  export interface FactsInput { dataset: ReportDataset; dates: LocalDate[]; ctx: ReportContext; rules: AttendanceRules; shifts: ShiftConfig }
  export interface PersonRef { personnelId: string; fullName: string; unit: string | null }
  export function isEligible(e: Employee, date: LocalDate): boolean;
  export function buildFacts(input: FactsInput): DayFact[];
  ```
  - `status` từ `computeDay`; `cell`, `graced`, `violations`, `earlyMinutes`, `otDayType` từ `describeDay`; `lateMinutes` từ `shiftLateMinutes` của mốc In (0 khi chưa có In); `unit` = `record?.unit ?? employee.unit`.
  - `buildFacts` chỉ bỏ người `AttendanceRequired = Không` và người `Active = Không` mà `EndDate = null`. Ngoài `StartDate`–`EndDate` vẫn có fact, với `eligible = false` và `cell = '—'` do `describeDay` trả.
  - Mỗi lần gọi rules, `DayInput.holidays` là ngày lễ của dataset trong [`date`, `date + 31`]; `leaves` và `requests` chỉ của người đó, ngày đó.

- [ ] **Step 1:** Viết test:
  - `buildFacts: người AttendanceRequired = Không không có fact` (Hoa).
  - `buildFacts: người không có bản ghi vẫn có fact với record = null`.
  - `buildFacts: Unit theo record.unit, ngày không có bản ghi theo Employee.unit`.
  - `buildFacts: Active = Không mà EndDate = null bị loại`.
  - `buildFacts: rules nhận đúng đơn, nghỉ phép của người đó ngày đó và ngày lễ trong [ngày, ngày + 31]` (dùng `scriptedRules` có hàm `resolve` ghi lại `input`; ngày lễ 2027-01-07 có, 2027-01-08 không, với `date = 2026-12-07`).
  - `buildFacts: lateMinutes là shiftLateMinutes của mốc In, 0 khi chưa có In` (In sáng 08:20 → 20).
  - `isEligible: StartDate và EndDate lấy cả hai đầu`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** `pnpm test src/reports/facts.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(reports): build per-employee per-day facts from attendance rules`.

### Task 4: `scope`: phạm vi theo người nhận

**Files:**
- Create: `src/reports/scope.ts` và test

**Interfaces:**
- Produces: `scopeFacts(audience: ReportAudience, facts: DayFact[]): DayFact[]`. Admin và CEO giữ toàn bộ; Head chỉ giữ fact có `unit === audience.unit`. Đây là nơi duy nhất lọc theo người nhận.

- [ ] **Step 1:** Viết test:
  - `scopeFacts Head: chỉ fact có unit của Head`.
  - `scopeFacts: người đổi Unit thứ Tư có đúng 2 ngày ở Unit cũ và 3 ngày ở Unit mới` (tuần 2026-12-07; `record.unit` Mountain thứ 2–3, Ocean thứ 4–6).
  - `scopeFacts Admin và CEO: giữ toàn bộ`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/scope.test.ts`, PASS.
- [ ] **Step 4:** Commit `feat(reports): scope facts by audience`.

### Task 5: Tỷ lệ

**Files:**
- Create: `src/reports/metrics/rates.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface RateValue { numerator: number; denominator: number; value: number | null }
  export function attendanceRate(facts: DayFact[]): RateValue & { openShifts: number };
  export function onTimeRate(facts: DayFact[]): RateValue;
  export function absenceRate(facts: DayFact[]): RateValue;
  ```
  - Attendance: tử số là ca có `status` `Đúng giờ` hoặc `Muộn`; mẫu số là ca có `cell !== '—'` và không đang mở, trừ ca `Nghỉ phép (P)`, `Nghỉ ốm (Ô)`, `Nghỉ lễ (L)`. `KL`, `Vắng (Ro)`, `Chờ giải trình` ở trong mẫu số. Ca đang mở (`status = null`, `cell = null`) chỉ vào `openShifts`.
  - On-time: mọi ca có `hasIn` và `cell !== '—'`; đúng giờ là `lateMinutes = 0`.
  - Absence: tử số là ca P, KL, Ô, Ro; mẫu số là ca có `cell !== '—'`, trừ L và trừ ca đang mở.
  - `value = null` khi mẫu số 0.

**Ma trận kiểm** (thứ 3 2026-12-08, `now` 18:00 VN):

| Người | Sáng | Chiều |
| :--- | :--- | :--- |
| An | `Đúng giờ`, In 08:05 | `Đúng giờ`, In 13:30 |
| Bình | `Nghỉ phép (P)` | `Đúng giờ`, In 13:40 |
| Chi | `Vắng (Ro)`, In 08:20 | `Đúng giờ`, In 13:30 |
| Dũng | `Đúng giờ`, In 08:00 | đang mở, In 13:31, chưa Out |
| Em | `Chờ giải trình`, chưa In | `Muộn`, In 13:50, có đơn `LATE_GRACE` chờ (`cell = 'Chờ'`) |
| Giang (Admin) | `Nghỉ không lương (KL)` | `Nghỉ không lương (KL)` |
| Hoa (CEO) | `AttendanceRequired = Không`, kịch bản X/X | |

Giá trị: Attendance 6/10, đang mở 1; On-time 6/8; Absence 4/11.

- [ ] **Step 1:** Viết test:
  - `attendanceRate: ma trận 6 người cho 6/10 = 60.0%, 1 ca đang mở`.
  - `attendanceRate: ca Muộn có LATE_GRACE chờ vẫn vào tử số` (Em chiều).
  - `attendanceRate: AttendanceRequired = Không không vào mẫu số` (thêm Hoa vào dữ liệu: vẫn 6/10).
  - `attendanceRate: ngày trước GoLiveDate không vào tử số và mẫu số` (mọi `cell = '—'` cho 2026-12-04: `denominator = 0`).
  - `attendanceRate: mẫu số 0 cho value null và formatPercent ra "—"`.
  - `onTimeRate: 6/8 = 75.0%, tính cả ca chưa có Out` (Dũng chiều, Em chiều).
  - `absenceRate: 4/11 = 36.4%, KL vào tử số, ca đang mở ra khỏi mẫu số`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/metrics/rates.test.ts`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add attendance, on-time and absence rates`.

### Task 6: Vi phạm, Repeat Violator, danh sách đi muộn

**Files:**
- Create: `src/reports/metrics/violations.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface ViolationItem { personnelId: string; fullName: string; unit: string | null; date: LocalDate; shift: ShiftName | null; kind: Violation }
  export function violationsOf(facts: DayFact[]): ViolationItem[];
  export function repeatViolators(facts: DayFact[], min?: number): { personnelId: string; fullName: string; unit: string | null; count: number }[]; // min mặc định 2
  export interface LateItem { personnelId: string; fullName: string; shift: ShiftName; lateMinutes: number; preNotified: boolean; graced: boolean }
  export function lateItems(facts: DayFact[]): LateItem[];
  ```
  - `preNotified`: người đó có `LATE_NOTICE` (hoặc `LATE_GRACE` có `preNotified`) cho ngày đó; đọc từ `fact.requests`.

- [ ] **Step 1:** Viết test:
  - `violationsOf: gom vi phạm của từng ca và của ngày, mỗi vi phạm một dòng` (Chi: ca sáng `LATE_NOT_GRACED`; Dũng: ngày `NO_LOGWORK`; Em: ca sáng `MISSING_DATA` → 3 dòng).
  - `repeatViolators: 2 vi phạm là Repeat Violator, 1 thì không` (Chi thứ 2 `LATE_NOT_GRACED`, thứ 4 `EARLY_LEAVE` → có, `count = 2`; Bình 1 → không).
  - `lateItems: kèm số phút, cờ báo trước và graced` (An muộn 15 phút ca sáng có `LATE_NOTICE`: `lateMinutes = 15`, `preNotified = true`, `graced = false`).
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/metrics/violations.test.ts`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add violations, repeat violators and late items`.

### Task 7: Đơn chờ duyệt

**Files:**
- Create: `src/reports/metrics/pending.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface PendingItem { request: HrRequest; requesterName: string; requesterUnit: string | null; approverRole: Role | null }
  export function pendingApprovals(dataset: ReportDataset): PendingItem[]; // Chờ duyệt, bỏ LATE_NOTICE, cũ trước
  export function pendingFor(audience: ReportAudience, items: PendingItem[]): PendingItem[];
  export function pendingOverHours(items: PendingItem[], now: Date, hours: number): PendingItem[];
  export function createdOnDate(request: HrRequest): LocalDate; // ngày VN của createdAt
  ```
  - `pendingFor`: Admin lấy đơn có `approverRole` là Admin hoặc Head (Admin duyệt thay, design 9); Head lấy đơn có `approverRole = Head` và Head đó thuộc `audience.unit`; CEO lấy tất cả (chỉ để đếm).
  - Phân vai theo `Employee.role` của `request.approver`.

- [ ] **Step 1:** Viết test:
  - `pendingApprovals: chỉ Chờ duyệt, bỏ LATE_NOTICE`.
  - `pendingApprovals: đơn có workDate ngày trước vẫn có mặt`.
  - `pendingFor Head: chỉ đơn có approver là Head của Unit, không có LATE_GRACE` (`LATE_GRACE` có approver Admin bị loại).
  - `pendingFor Admin: gồm đơn chờ Admin và chờ Head, bỏ đơn chờ CEO`.
  - `pendingOverHours: đúng 24 giờ chưa tính, 24 giờ 1 phút tính` (biên theo `now`).
  - `createdOnDate: 2026-12-07T17:00:00Z là 2026-12-08`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/metrics/pending.test.ts`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add pending approval metrics`.

### Task 8: Lỗi dữ liệu và chưa cài bot

**Files:**
- Create: `src/reports/metrics/data-errors.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export type DataErrorKind = 'PUNCH_ORDER' | 'UPN_UNMATCHED' | 'UNIT_HEAD_COUNT' | 'UNIT_MISSING' | 'INACTIVE_NO_END_DATE' | 'LEAVE_OVERLAP';
  export interface DataError { kind: DataErrorKind; text: string }
  export function dataErrors(dataset: ReportDataset, date: LocalDate, rules: AttendanceRules): DataError[];
  export function notInstalled(dataset: ReportDataset): { personnelId: string; fullName: string; attendanceRequired: boolean }[];
  ```
  - `PUNCH_ORDER`: ngày làm việc so cặp (`inMorning`, `outMorning`) và (`inAfternoon`, `outAfternoon`); ngày không phải ngày làm việc (OT) so (`inMorning`, `outAfternoon`). Out sớm hơn In, hoặc có Out không có In.
  - `UPN_UNMATCHED`: `conversations` có `personnelId = null`. `UNIT_HEAD_COUNT`: Unit (lấy từ `employees`) không có đúng 1 Head `Active`. `UNIT_MISSING`: Member hoặc Head không có `Unit`. `INACTIVE_NO_END_DATE`. `LEAVE_OVERLAP`: hai dòng nghỉ trùng một ca của cùng người, cùng ngày (design 7).
  - `notInstalled`: mọi người `Active` chưa có `ConversationEntry` với `personnelId` khớp.

- [ ] **Step 1:** Viết test, mỗi loại một test: `dataErrors: Out sáng sớm hơn In sáng`; `dataErrors: Out chiều không có In chiều`; `dataErrors: bản ghi OT cuối tuần so inMorning với outAfternoon và không báo sai`; `dataErrors: UPN không khớp (personnelId null)`; `dataErrors: Unit có 0 Head và Unit có 2 Head`; `dataErrors: Member không có Unit`; `dataErrors: Active = Không mà EndDate = null`; `dataErrors: hai dòng nghỉ trùng ca`; `notInstalled: gồm CEO, kèm cờ attendanceRequired`; `notInstalled: người có conversation không có trong danh sách`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/metrics/data-errors.test.ts`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add data error and not-installed checks`.

### Task 9: Báo cáo ngày cho Admin

**Files:**
- Create: `src/reports/daily/admin.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface ReportInput { audience: ReportAudience; dataset: ReportDataset; ctx: ReportContext; rules: AttendanceRules; shifts: ShiftConfig }
  export interface AdminDailyData {
    date: LocalDate; activeCount: number;
    checkIn: { done: number; notYet: PersonRef[] }; checkOut: { done: number; notYet: PersonRef[] };
    openShifts: number; onTime: RateValue; late: LateItem[]; leaves: { person: PersonRef; type: 'P' | 'Ô' | 'KL'; half: string }[];
    missing: { person: PersonRef; missingPunches: string[] }[];
    audit: { sent: number; pending: number; approved: number; rejected: number };
    exceptions: { proxyCases: number; autoFillCases: number; dataErrors: number };
    pending: PendingItem[]; actionItems: string[]; dataErrors: DataError[]; notInstalled: ReturnType<typeof notInstalled>;
  }
  export function adminDailyData(input: ReportInput, date: LocalDate): AdminDailyData;
  export function renderAdminDaily(data: AdminDailyData): ReportDocument;
  ```
  - `facts` cho đúng `date`. Check-in, check-out và "thiếu dữ liệu" theo giả định 6 và 8. `missingPunches` suy từ các mốc `null` của `record` ở ca `Chờ giải trình`.
  - Giải trình: đơn `LATE_GRACE`, `MISSING_PUNCH`, `NO_LOGWORK` có `createdOnDate = date`, nhóm theo `status`. `OT` chỉ vào danh sách chờ duyệt.
  - Ngoại lệ: `logs` của ngày `date` (giờ VN) nguồn `ADMIN_PROXY` và `Tự điền`, đếm theo `recordId`.
  - Xử lý: mỗi ca thiếu dữ liệu một dòng kèm hạn `rules.explanationDeadline(date, holidays)`; mỗi đơn chờ Admin một dòng; mỗi lỗi dữ liệu một dòng.
  - Danh sách đơn chờ dùng `pendingFor({ role: 'Admin' }, ...)`; `approvalRequestId` là `requestId` của từng đơn.

- [ ] **Step 1:** Viết test với `world()` và dữ liệu thứ 3 2026-12-08 (`now` 11:00Z là 18:00 VN):
  - `adminDaily: dataset 7 người có đủ 10 nhóm và 2 mục thêm` (mọi heading trong `LABELS.adminDaily` có mặt trong `renderAdminDaily`).
  - `adminDaily: activeCount bằng số người AttendanceRequired = Có còn trong hạn` (6, không có Hoa).
  - `adminDaily: check-in đếm theo người, người chưa có bản ghi là chưa check-in`.
  - `adminDaily: check-out: người còn ca đang mở thiếu Out là chưa check-out` (Dũng).
  - `adminDaily: đúng giờ 6 trên 8 lượt In`.
  - `adminDaily: đi muộn kèm số phút, cờ báo trước và graced`.
  - `adminDaily: người nghỉ cả ngày không có bản ghi vẫn vào mục Nghỉ phép` (UAT #10; Giang nghỉ KL không có `record`).
  - `adminDaily 18:00: chưa check-out không nằm trong thiếu dữ liệu` (Dũng ở "chưa check-out", không ở `missing`).
  - `adminDaily 00:00 hôm sau: cùng người chuyển sang thiếu dữ liệu` (`now` = 2026-12-08T17:00:00Z, kịch bản Dũng chiều `Chờ giải trình`; `date` vẫn 2026-12-08).
  - `adminDaily: đơn tạo 17:00Z tính vào ngày kế tiếp` (đơn `createdAt = 2026-12-07T17:00:00Z` có mặt ở `date = 2026-12-08`, không có ở `date = 2026-12-07`).
  - `adminDaily: chấm hộ đếm theo recordId, không theo dòng log` (3 dòng log cùng `recordId` ra `proxyCases = 1`).
  - `adminDaily: hạn giải trình Thứ 6 là 10:00 Thứ 2` (`date = 2026-12-11`, hạn `2026-12-14T03:00Z`).
  - `adminDaily: đơn chờ Head có approvalRequestId` (và đơn chờ CEO không có trong danh sách).
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/daily/admin.test.ts`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add admin daily report`.

### Task 10: Báo cáo ngày cho Head và CEO

**Files:**
- Create: `src/reports/daily/head.ts`, `src/reports/daily/ceo.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface HeadDailyData { date: LocalDate; unit: string; members: number; present: number; checkIn: { done: number; notYet: PersonRef[] }; checkOut: { done: number; notYet: PersonRef[] }; late: LateItem[]; absent: { person: PersonRef; reason: string }[]; pending: PendingItem[]; exceptions: string[] }
  export function headDailyData(input: ReportInput, date: LocalDate): HeadDailyData; // input.audience.role === 'Head'
  export function renderHeadDaily(data: HeadDailyData): ReportDocument;
  export interface CeoDailyData { date: LocalDate; personnel: number; attendance: RateValue & { openShifts: number }; onTime: RateValue; absence: { shifts: number; people: number }; exceptions: number; pendingHead: { total: number; byUnit: Record<string, number> }; pendingAdmin: number }
  export function ceoDailyData(input: ReportInput, date: LocalDate): CeoDailyData;
  export function renderCeoDaily(data: CeoDailyData): ReportDocument;
  ```
  - Head: dùng `scopeFacts` rồi `pendingFor`. "Vắng mặt" gồm người nghỉ và người chưa có dữ liệu điểm danh. "Ngoại lệ" là các ca làm bù và ca `Chờ` của Unit.
  - CEO: không có tên nhân viên. Exceptions là số dòng của `violationsOf` trong ngày.

- [ ] **Step 1:** Viết test:
  - `headDaily: chỉ chứa người Mountain` (members 3: An, Bình, Chi).
  - `headDaily: JSON không chứa tên hay mã của Unit khác` (không có `Dũng`, `TNM004`, `Em`, `TNM005`, `Ocean`).
  - `headDaily: đơn chờ chỉ có approver là Head của Unit, không có LATE_GRACE` (UAT #13; mỗi item có `approvalRequestId`).
  - `headDaily: Unit không có thành viên hiện emptyText`.
  - `ceoDaily: 7 chỉ số đúng giá trị của ma trận`: personnel 6; Attendance `60.0%`; On-time `75.0%`; Absence 4 ca, 3 người; Exceptions bằng số dòng `violationsOf`; Chờ Head `Mountain: 1, Ocean: 1`; Chờ Admin 1.
  - `ceoDaily: không chứa tên nhân viên` (JSON không có `fullName` nào của `world()`).
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/daily`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add head and ceo daily reports`.

### Task 11: Chỉ số của báo cáo tuần: xu hướng, xếp hạng, điểm nóng, biến động nhân sự

**Files:**
- Create: `src/reports/metrics/trend.ts`, `ranking.ts`, `hotspots.ts`, `personnel.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export function weekHasData(facts: DayFact[]): boolean; // có ít nhất 1 ca cell !== '—'
  export function complianceTrend(thisWeek: DayFact[], prevWeek: DayFact[]): 'Cải thiện' | 'Đi xuống' | 'Ổn định' | null; // null: tuần trước chưa có dữ liệu
  export interface UnitRank { unit: string; rank: number; attendance: RateValue; onTime: RateValue; tasksDone: number | null; tasksInProgress: number | null }
  export function rankUnits(facts: DayFact[], employees: Employee[], taskCounts: WeeklyTaskCounts | null): UnitRank[];
  export interface Hotspot { rule: 'UNIT_ON_TIME_DECLINING' | 'HEAD_PENDING_OVER_24H' | 'REPEAT_VIOLATOR_2_WEEKS'; unit: string | null; people: number; text: string; suggestion: string }
  export function findHotspots(i: { weeks: [DayFact[], DayFact[], DayFact[]]; pending: PendingItem[]; now: Date }): Hotspot[]; // weeks: tuần −2, −1, hiện tại
  export interface PersonnelChange { joined: PersonRef[]; left: PersonRef[]; transferred: { person: PersonRef; from: string | null; to: string | null }[] }
  export function personnelChanges(facts: DayFact[], employees: Employee[], weekDates: LocalDate[]): PersonnelChange;
  ```
  - `complianceTrend`: so On-time Rate đã làm tròn 1 chữ số; chênh dưới 0,5 điểm là `Ổn định`.
  - `rankUnits`: bỏ người không có Unit; xếp Attendance giảm dần rồi On-time giảm dần, `value = null` xuống cuối; đồng hạng cùng số hạng (1, 1, 3). `tasksDone` và `tasksInProgress` cộng theo `Employee.unit` của người có `clickUpUserId`; `taskCounts = null` thì `null`.
  - `findHotspots`: đúng 3 quy tắc: On-time của Unit giảm chặt qua cả 3 tuần (cả 3 tuần phải có dữ liệu); đơn `Chờ duyệt` có `approverRole = Head` quá 24 giờ kể từ `createdAt`; người có Repeat Violator ở cả tuần hiện tại và tuần −1. Quy tắc 3 chỉ ghi số người theo Unit, không ghi tên (giả định 5).
  - `personnelChanges`: `joined`/`left` theo `StartDate`/`EndDate` trong tuần; `transferred` khi `record.unit` của cùng một người khác nhau giữa các ngày của tuần.

- [ ] **Step 1:** Viết test:
  - `weekHasData: tuần chỉ có ngày trước go-live là false`.
  - `complianceTrend: tuần trước chưa có dữ liệu trả null`.
  - `complianceTrend: chênh 0.4 điểm là Ổn định, 0.5 điểm là Cải thiện, -0.5 điểm là Đi xuống` (95.0 so 94.6; 95.0 so 94.5; 94.5 so 95.0).
  - `rankUnits: xếp theo Attendance rồi On-time, đồng hạng cùng số hạng` (Attendance 98.2, 96.0, 96.0 với On-time 92.0, 92.0 → hạng 1, 2, 2? cụ thể: Mountain 98.2/94.5; Pixel 96.0/92.0; Moon 96.0/92.0; Ocean 90.5/84.0 → 1, 2, 2, 4).
  - `rankUnits: người không có Unit vào tỷ lệ toàn công ty nhưng không vào xếp hạng Unit`.
  - `rankUnits: Unit có mẫu số 0 xuống cuối và hiện —`.
  - `rankUnits: số task cộng theo Unit, taskCounts null cho null`.
  - `hotspots: Unit On-time giảm 2 tuần liên tiếp` (95.0, 90.0, 85.0 có; 95.0, 90.0, 90.0 không; tuần −2 chưa có dữ liệu không).
  - `hotspots: Head để đơn chờ quá 24 giờ` (23h59 không; 24h01 có; approver Admin không; `LATE_NOTICE` không).
  - `hotspots: Repeat Violator 2 tuần liên tiếp` (2 ở tuần hiện tại và 3 ở tuần −1 có; 2 và 1 không; tuần hiện tại và tuần −2 không).
  - `personnelChanges: vào làm, nghỉ việc và chuyển Unit trong tuần`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/metrics`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add weekly trend, ranking, hotspot and personnel metrics`.

### Task 12: Báo cáo tuần cho Admin và Head

**Files:**
- Create: `src/reports/weekly/admin.ts`, `src/reports/weekly/head.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface WeeklyInput extends ReportInput { week: IsoWeek; taskCounts: WeeklyTaskCounts | null }
  export interface AdminWeeklyData { week: IsoWeek; activeCount: number; changes: PersonnelChange; checkIns: number; checkOuts: number; fullDays: number; missingShifts: number; late: number; early: number; shortfallMinutes: number; leaves: { P: number; KL: number; Ô: number }; missing: ViolationItem[]; audit: { approved: number; rejected: number; pending: number }; adjustments: { cases: number; byActor: Record<string, number> }; backlog: PendingItem[]; repeatViolators: ReturnType<typeof repeatViolators> }
  export function adminWeeklyData(input: WeeklyInput): AdminWeeklyData;
  export function renderAdminWeekly(data: AdminWeeklyData): ReportDocument;
  export interface HeadWeeklyData { week: IsoWeek; unit: string; members: number; attendance: RateValue; onTime: RateValue; perMember: { person: PersonRef; late: number; early: number }[]; leaves: { P: number; KL: number; Ô: number }; exceptions: ViolationItem[]; audit: { approved: number; rejected: number; pending: number }; repeatViolators: ReturnType<typeof repeatViolators>; tasks: { done: number; inProgress: number } | null; actionItems: string[] }
  export function headWeeklyData(input: WeeklyInput): HeadWeeklyData;
  export function renderHeadWeekly(data: HeadWeeklyData): ReportDocument;
  ```
  - Ngày của báo cáo là thứ 2–6 của `week`, tới hết ngày VN của `ctx.now`. Số ngày nghỉ = số ca × 0.5. Lượt muộn dùng `lateMinutes > 0`; về sớm dùng `earlyMinutes > 0`; phút thiếu hụt là Σ `shortfallMinutes`.
  - Giải trình: đơn có `workDate` trong tuần. Điều chỉnh: `logs` nguồn `ADMIN_PROXY` trong tuần, đếm theo `recordId`. Tồn đọng: đơn chờ và ca `Chờ giải trình` tới ngày báo cáo.
  - Head: mọi số liệu theo `scopeFacts`; Repeat Violator chỉ đếm vi phạm của ngày thuộc Unit đó. `tasks` null khi `taskCounts = null`.

- [ ] **Step 1:** Viết test (tuần W50 2026, `now` thứ 6 2026-12-11T11:15Z là 18:15 VN):
  - `adminWeekly: Σ phút thiếu hụt, lượt muộn và về sớm toàn công ty`.
  - `adminWeekly: Repeat Violator có tên, đếm theo sự kiện` (Chi 2 vi phạm).
  - `adminWeekly: số ngày nghỉ theo loại bằng số ca nhân 0.5` (Bình nghỉ P sáng: `P = 0.5`).
  - `adminWeekly: biến động nhân sự gồm vào làm, nghỉ việc, chuyển Unit`.
  - `adminWeekly: chấm hộ đếm theo recordId, kèm người thực hiện`.
  - `headWeekly: chỉ chứa Unit của Head` (members, perMember).
  - `headWeekly: JSON không chứa tên hay mã của Unit khác`.
  - `headWeekly: người đổi Unit chỉ có các ngày thuộc Unit này trong Repeat Violator` (Chi-like: 1 vi phạm ở mỗi Unit thì không là Repeat Violator ở Unit nào).
  - `headWeekly: taskCounts null cho tasks null`, và `headWeekly: tasks cộng theo Unit`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/weekly`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add admin and head weekly reports`.

### Task 13: Báo cáo tuần cho CEO và `createReportBuilder`

**Files:**
- Create: `src/reports/weekly/ceo.ts`, `src/reports/report-builder.ts`, `src/reports/index.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface CeoWeeklyData { week: IsoWeek; personnel: number; changes: { joined: number; left: number; transferred: number }; attendance: RateValue; onTime: RateValue; absence: RateValue; exceptions: number; trend: ReturnType<typeof complianceTrend>; pendingApproval: { head: number; admin: number }; ranking: UnitRank[]; outstanding: string[]; hotspots: Hotspot[]; tasksAvailable: boolean }
  export function ceoWeeklyData(input: WeeklyInput): CeoWeeklyData;
  export function renderCeoWeekly(data: CeoWeeklyData): ReportDocument;
  export interface ReportBuilderDeps { rules: AttendanceRules; shifts: ShiftConfig }
  export function createReportBuilder(deps: ReportBuilderDeps): ReportBuilder;
  ```
  - `ceoWeeklyData` dựng `facts` cho 3 tuần (tuần −2, −1, hiện tại) từ `dataset`; `trend = null` thì render dòng `LABELS.ceoWeekly.noComparison` ("chưa có dữ liệu so sánh"). `taskCounts = null` thì cột task và dòng ClickUp hiện `LABELS.ceoWeekly.clickUpUnavailable`, không hiện 0.
  - `createReportBuilder.daily` và `.weekly` chọn assembler theo `audience.role` rồi gọi `renderX(xData(...))`.
  - `index.ts` xuất `createReportBuilder`, `createReportDatasetLoader`, `dailyWindow`, `weeklyWindow`, `monthlyWindow`.

- [ ] **Step 1:** Viết test:
  - `ceoWeekly: tuần đầu hiện chưa có dữ liệu so sánh` (W50 2026: `trend = null`, không có hotspot On-time).
  - `ceoWeekly: tuần thứ hai có xu hướng, chưa có hotspot On-time giảm` (W51: `trend` khác null, hotspots không có `UNIT_ON_TIME_DECLINING`).
  - `ceoWeekly: bảng xếp hạng 4 Unit, task Done chỉ hiển thị` (đổi `taskCounts` không đổi thứ hạng).
  - `ceoWeekly: taskCounts null hiện không đọc được ClickUp, không hiện 0`.
  - `ceoWeekly: không chứa tên nhân viên`.
  - `ceoWeekly: tuần W01 2027 so với W53 2026 giáp năm` (xu hướng so đúng tuần liền trước).
  - `createReportBuilder: daily và weekly trả đúng báo cáo theo audience` (6 tổ hợp, tiêu đề khác nhau, mỗi báo cáo có ít nhất một section).
  - `createReportBuilder: Head có Unit lạ trả báo cáo rỗng có emptyText, không ném lỗi`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports`, PASS cả thư mục.
- [ ] **Step 4:** Commit `feat(reports): add ceo weekly report and report builder factory`.

### Task 14: `ReportDatasetLoader`

**Files:**
- Create: `src/reports/dataset-loader.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export interface LoaderRepos { employees: EmployeeRepo; leaves: LeaveRepo; holidays: HolidayRepo; attendance: AttendanceRepo; requests: RequestRepo; logs: AdjustmentLogRepo; botState: BotStateRepo }
  export function createReportDatasetLoader(repos: LoaderRepos): ReportDatasetLoader;
  ```
  - Đọc song song (`Promise.all`); `employees` và `conversations` không lọc ngày. Một repo reject thì `load` reject, không trả dataset thiếu.

- [ ] **Step 1:** Viết test trên `createInMemoryRepos(new FakeClock(...))`:
  - `loader: lấy cả hai đầu và bỏ ngày ngoài khoảng ở mọi list có ngày`: gieo dữ liệu tại `from − 1`, `from`, `to`, `to + 1` cho `leaves`, `holidays`, `attendance`, `requests` (`workDate`) và `logs` (ngày VN của `at`; thử `at = 2026-12-07T16:59:00Z` và `17:00:00Z`); dataset có đúng 2 bản mỗi list.
  - `loader: dataset mang đúng from và to`.
  - `loader: employees gồm cả người không Active và conversations không lọc`.
  - `loader: một repo lỗi thì load reject`.
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/reports/dataset-loader.test.ts`, PASS.
- [ ] **Step 4:** Commit `feat(reports): add report dataset loader`.

### Task 15: Excel: định nghĩa cột và dữ liệu từng dòng

**Files:**
- Create: `src/export/columns.ts`, `src/export/month-rows.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export const SHEET_NAMES = { summary: 'Tong_Hop_Cong', detail: 'Chi_Tiet_Thang', log: 'Nhat_Ky_Dieu_Chinh' } as const;
  export interface ColumnDef<Row> { key: string; header: string; width: number; numFmt?: string; value(row: Row): string | number | null }
  export const SUMMARY_COLUMNS: ColumnDef<SummaryRow>[];   // tên và thứ tự cột duy nhất
  export function detailColumns(daysInMonth: number): ColumnDef<DetailRow>[];  // 3 cột định danh rồi 2 cột Sáng/Chiều mỗi ngày
  export const LOG_COLUMNS: ColumnDef<AdjustmentLog>[];
  export const REQUEST_COLUMNS: ColumnDef<HrRequest>[];
  export interface SummaryRow { personnelId: string; fullName: string; unit: string | null; totalWork: number; x: number; p: number; sick: number; kl: number; l: number; ro: number; lateCount: number; shortfallMinutes: number; deduction: number; compensatedCount: number; otWeekdayHours: number; otWeekendHours: number; otHolidayHours: number }
  export interface DetailRow { personnelId: string; fullName: string; unit: string | null; cells: Record<string, ExcelCell> }  // khóa "01-S", "01-C"
  export type ExcelCell = { code: 'X' | 'P' | 'Ô' | 'KL' | 'L' | 'Ro' | 'Chờ' | '—' | null; weekend: boolean };
  export interface MonthRows { summary: SummaryRow[]; detail: DetailRow[]; pendingShifts: { person: string; date: LocalDate; shift: ShiftName }[]; logs: AdjustmentLog[]; requests: HrRequest[]; daysInMonth: number }
  export function buildMonthRows(i: { dataset: ReportDataset; month: { year: number; month: number }; now: Date; rules: AttendanceRules; shifts: ShiftConfig; goLiveDate: LocalDate }): MonthRows;
  ```
  - Người có dòng: `AttendanceRequired = Có`, không thuộc loại `Active = Không` mà `EndDate = null`, và còn hạn ít nhất một ngày trong tháng. Sắp theo Unit (không Unit xuống cuối) rồi `PersonnelID`.
  - Ô lấy từ `cell` của `describeDay`, qua `buildFacts` cho mọi ngày của tháng. Cuối tuần: `code = null`, `weekend = true`. Ngày làm việc có `cell = null`: ngày sau hôm nay (giờ VN của `now`) để trống, hôm nay hoặc trước đó ghi `Chờ`.
  - Tổng hợp: `x`, `p`, `sick`, `kl`, `l`, `ro` = số ca có ô đó × 0.5. Cột `kl` chỉ là ô `KL` từ nghỉ phép thật. `totalWork = x`, chưa trừ. `shortfallMinutes` = Σ `shortfallMinutes` cả tháng; `deduction = rules.monthlyDeduction(shortfallMinutes)` (một lần, cột riêng). `lateCount` = số ca `lateMinutes > 0`. `compensatedCount` = số ngày `isCompensated`. OT giờ = Σ `otMinutes` ÷ 60 theo `otDayType`.
  - `pendingShifts`: mọi ca có ô `Chờ`.
  - `logs` lọc theo ngày của `recordId` (`ATT-YYYYMMDD-...`) nằm trong tháng, không theo `at`; `requests` lọc theo `workDate` trong tháng.

- [ ] **Step 1:** Viết test:
  - `columns: thứ tự cột là nguồn duy nhất của cả ba sheet` (mọi `ColumnDef` có `key` duy nhất; `detailColumns(31)` có 3 + 62 cột, `detailColumns(28)` có 3 + 56).
  - `monthRows: tháng 12/2026 gồm đúng người còn hạn và sắp theo Unit, PersonnelID` (người nghỉ việc 15/12 vẫn có dòng; `AttendanceRequired = Không` không có).
  - `monthRows: nửa ngày phép ra 0.5 P và 0.5 X` (Bình thứ 3: sáng P, chiều X).
  - `monthRows: KL chỉ đếm nghỉ KL thật, công bị trừ nằm cột riêng và chỉ tính một lần` (Σ shortfall 130 phút: `deduction = 0.25`, `kl` không đổi, `totalWork` không giảm).
  - `monthRows: ngày trước GoLiveDate và ngoài StartDate–EndDate ghi —`.
  - `monthRows: cuối tuần trống và đánh dấu weekend; ngày chưa tới trống; ca mở hôm nay ghi Chờ`.
  - `monthRows: ca LATE_GRACE chờ ghi Chờ và liệt kê trong pendingShifts` (ô lấy từ `describeDay`, không tự suy).
  - `monthRows: OT tách 3 loại ngày, đổi phút ra giờ` (90 phút ngày thường ra 1.5).
  - `monthRows: log lọc theo ngày của recordId` (log `at = 2027-01-03` cho `ATT-20261231-...` có; cho `ATT-20270102-...` không; log `at = 2026-12-05` cho `ATT-20261205-...` có).
  - `monthRows: tháng 28 ngày có 28 cặp cột` (02/2027).
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/export`, PASS.
- [ ] **Step 4:** Commit `feat(export): add excel column definitions and month rows`.

### Task 16: Excel: ghi workbook bằng `exceljs`

**Files:**
- Create: `src/export/workbook.ts`, `src/export/exceljs-api.test.ts`, `src/export/workbook.test.ts`

**Interfaces:**
- Produces: `writeWorkbook(rows: MonthRows, month: { year: number; month: number }): Promise<Uint8Array>`.
  - Sheet 1 `Tong_Hop_Cong`: hàng tiêu đề, mỗi người một dòng; số công ở dạng số (định dạng `0.0`); bên dưới là khối "Ca chờ xử lý" liệt kê `pendingShifts`.
  - Sheet 2 `Chi_Tiet_Thang`: mỗi người một dòng; ô `Chờ` nền vàng `FFFFF2CC`; ô cuối tuần nền xám `FFE7E6E6`; ô `—` giữ nguyên chữ `—`.
  - Sheet 3 `Nhat_Ky_Dieu_Chinh`: khối `HR_Adjustment_Logs` rồi một dòng trống rồi khối `HR_Requests`, mỗi khối có tiêu đề cột từ `LOG_COLUMNS`, `REQUEST_COLUMNS`.

- [ ] **Step 1:** Kiểm API của bản `exceljs` đã cài, trước khi viết `workbook.ts`:
  - Chạy `pnpm ls exceljs`, ghi phiên bản vào phần Kết quả DoD.
  - Viết `exceljs-api.test.ts`: `exceljs: ghi rồi đọc lại tên sheet, giá trị ô, màu nền và định dạng số` (tạo workbook, `addWorksheet`, gán `cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } }`, `numFmt = '0.0'`; `await workbook.xlsx.writeBuffer()`; chuyển thành `Uint8Array`; `new ExcelJS.Workbook().xlsx.load(buffer)`; kiểm các giá trị trên). Test này xác nhận kiểu trả về của `writeBuffer`, cách import ESM (`import ExcelJS from 'exceljs'`), và `load` nhận `Uint8Array` hay cần `Buffer`. Nếu khác điều đã giả định thì sửa Interfaces của task này trước.
- [ ] **Step 2:** Viết `workbook.test.ts` trên `MonthRows` dựng từ `buildMonthRows`:
  - `workbook: đọc lại đủ 3 sheet đúng tên`.
  - `workbook: số dòng Tong_Hop_Cong bằng số người cộng dòng tiêu đề và khối Ca chờ`.
  - `workbook: mỗi ô Chi_Tiet_Thang có đúng một mã` (mọi ô ngày thuộc tập `X`, `P`, `Ô`, `KL`, `L`, `Ro`, `Chờ`, `—` hoặc trống; không ô nào chứa `+` hay `0.5`).
  - `workbook: ngày trước GoLiveDate ghi —` (2026-12-04 của người trong `world()`).
  - `workbook: ô Chờ có nền vàng, ô cuối tuần có nền xám`.
  - `workbook: ô mẫu Tong_Hop_Cong` (Bình `p = 0.5`, `x`, `deduction` khớp `MonthRows`).
  - `workbook: Nhat_Ky_Dieu_Chinh có đủ dòng log và dòng đơn của tháng`.
- [ ] **Step 3:** Cài đặt. **Step 4:** `pnpm test src/export`, PASS.
- [ ] **Step 5:** Commit `feat(export): write monthly timesheet workbook with exceljs`.

### Task 17: `MonthlyExporter`

**Files:**
- Create: `src/export/file-name.ts`, `src/export/monthly-exporter.ts`, `src/export/index.ts` và test

**Interfaces:**
- Produces:
  ```ts
  export function exportFileName(month: { year: number; month: number }, now: Date): string; // BangCong_2026-12_20270104-103000.xlsx (giờ VN)
  export interface MonthlyExporterDeps { loader: ReportDatasetLoader; rules: AttendanceRules; shifts: ShiftConfig; goLiveDate: LocalDate; store: ExportStore }
  export function createMonthlyExporter(deps: MonthlyExporterDeps): MonthlyExporter;
  ```
  - Luồng: `monthlyWindow` → `loader.load` → `buildMonthRows` → `writeWorkbook` → `store.save(exportFileName(...), bytes)` → trả `{ fileName, url }` với `url` do `store` trả. Không bắt lỗi của `store` (trùng tên thì ném lỗi, design 12).

- [ ] **Step 1:** Viết test trên fake repo, `InMemoryExportStore` và `createReportDatasetLoader`:
  - `exportFileName: 2027-01-04T03:30:00Z cho 12/2026 ra BangCong_2026-12_20270104-103000.xlsx`.
  - `exporter: file lưu vào store, url khớp` (`store.files` có đúng `fileName`; `url = memory://HR_Exports/<fileName>`; đọc lại bằng `exceljs` có 3 sheet).
  - `exporter: chạy lại sau khi HR sửa nghỉ phép ra file thứ hai khác nội dung` (`scriptedRules` với `resolve` đổi ô thành `P` khi `input.leaves` có dòng; lần 1 `now` 10:30:00, HR gọi `repos.leaves.seed`, lần 2 `now` 10:35:00; `store.files.size = 2`; ô tương ứng đổi từ `X` sang `P`).
  - `exporter: đơn duyệt muộn sau cuối tháng vẫn vào Nhat_Ky_Dieu_Chinh` (log `at` sang tháng sau cho bản ghi của tháng).
  - `exporter: store ném lỗi trùng tên thì exporter ném lại` (store giả ném `Error('trùng tên')`).
- [ ] **Step 2:** Cài đặt. **Step 3:** `pnpm test src/export`, PASS.
- [ ] **Step 4:** Commit `feat(export): add monthly exporter`.

### Task 18: Kiểm bằng domain thật và kiểm toàn bộ

**Files:**
- Create: `src/reports/domain-integration.test.ts`
- Modify: không

**Interfaces:**
- Consumes: bản cài thật của `AttendanceRules` trong `src/domain/` (tên hàm tạo theo `src/domain/index.ts` của `attendance-rules`). Chưa có thì Step 1 để treo và ghi vào báo cáo cuối, không đánh dấu xong.

- [ ] **Step 1:** Viết test dùng rules thật trên dữ liệu một tuần:
  - `domain thật: ngày trước GoLiveDate và ngoài StartDate–EndDate có cell —` (kiểm giả định 3).
  - `domain thật: mỗi vi phạm xuất hiện đúng một lần giữa shift.violations và dayViolations`.
  - `domain thật: ca Muộn có LATE_GRACE chờ có cell Chờ nhưng status Muộn` (kiểm giả định 2).
  - `domain thật: tổng mã theo ca bằng dailyCode của computeDay` (so `x`, `p` của `buildMonthRows` với phần tách của `dailyCode`, mọi ngày làm việc của tuần).
  - `domain thật: Σ shortfallMinutes trong tháng đưa vào monthlyDeduction cho đúng bậc 59, 60, 179, 180`.
- [ ] **Step 2:** Chạy toàn bộ:
  - `pnpm test` kỳ vọng mọi file PASS.
  - `TZ=America/Los_Angeles pnpm vitest run src/reports src/export` kỳ vọng PASS (không phụ thuộc múi giờ máy).
  - `pnpm typecheck` và `pnpm lint` không báo lỗi.
  - `grep -rnE "new Date\(\)|Date\.now\(" src/reports src/export` không ra dòng nào.
  - `grep -rnE "\.(skip|todo|only)\(" src/reports src/export` không ra dòng nào.
- [ ] **Step 3:** Điền "Kết quả DoD" ở cuối file này.
- [ ] **Step 4:** Commit `test(reports): verify reports and export against the real domain`.

---

## Kết quả DoD

Nhánh `reports-export-p1`, cắt từ `b8560b4`. Tiến độ theo danh sách commit (một commit mỗi task, như các bước commit của plan); các ô checkbox của từng bước ở trên không đánh dấu riêng. Test của mọi module chạy với `TZ=UTC` (`pnpm test`) và chạy lại với `TZ=America/Los_Angeles pnpm vitest run src/reports src/export`: đều xanh.

Trạng thái sau các lần sửa nghiệm thu P1 (mục "Sửa sau nghiệm thu P1" ở dưới): các bảng dưới đã cập nhật theo hiện trạng. Số liệu `pnpm test` toàn repo (100 file, 912 test) và hai lần chạy `TZ` ở trên là của lần nghiệm thu đầu; lần sửa gần nhất chỉ chạy lại được `TZ=UTC vitest run src/export src/reports` trong worktree không có `exceljs`: 21 file, 162 test xanh, còn 3 file (`workbook.test.ts`, `monthly-exporter.test.ts`, `exceljs-api.test.ts`) không nạp được vì thiếu gói `exceljs`. Cần chạy lại `pnpm test`, `pnpm typecheck`, `pnpm lint` ở môi trường đủ gói trước khi ghép.

### DoD `reports-export` (roadmap mục 5)

| Mục DoD | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Hàm sinh dữ liệu cho đủ 6 báo cáo | Đạt | `createReportBuilder` (`src/reports/report-builder.ts`). Test `createReportBuilder: daily và weekly trả đúng báo cáo theo audience` (6 tiêu đề khác nhau, mỗi báo cáo có section) và `Head có Unit lạ trả báo cáo rỗng có emptyText, không ném lỗi` |
| Admin ngày: 10 nhóm cộng "Chưa cài bot", "Lỗi dữ liệu" (UAT #12) | Đạt | `adminDaily: dataset 7 người có đủ 10 nhóm và 2 mục thêm` (13 heading trong `LABELS.adminDaily.headings` đều có mặt) cùng test từng nhóm trong `src/reports/daily/admin.test.ts`. Nhóm Ngoại lệ đếm theo `RecordID` gồm chấm công hộ, điều chỉnh công (log `Giải trình duyệt`), tự điền và lỗi dữ liệu; danh sách đơn chờ có cả đơn không có người duyệt |
| CEO ngày: 7 chỉ số (UAT #14) | Đạt | `ceoDaily: 7 chỉ số đúng giá trị của ma trận` (personnel 6, Attendance 60.0%, On-time 75.0%, Absence 4 ca 3 người, Exceptions 2, Chờ Head `Mountain: 1, Ocean: 1`, Chờ Admin 1), `ceoDaily: đơn không có người duyệt được đếm vào Chờ Admin, không vào Chờ Head`, `ceoDaily: nhãn đơn chờ Admin là "Chờ Admin", không dùng "HR" (design 13 #11)` và `ceoDaily: không chứa tên nhân viên` |
| Head ngày: đơn chờ của Unit, không có `LATE_GRACE` (UAT #13) | Đạt | `headDaily: đơn chờ chỉ có approver là Head của Unit, không có LATE_GRACE`; `pendingFor Head: chỉ đơn có approver là Head của Unit, không có LATE_GRACE`. Mỗi đơn có `approvalRequestId` |
| 18:00 tách "chưa check-out" khỏi "thiếu dữ liệu" | Đạt | `adminDaily 18:00: chưa check-out không nằm trong thiếu dữ liệu`; `adminDaily 00:00 hôm sau: cùng người chuyển sang thiếu dữ liệu` |
| Người nghỉ phép vào mục Nghỉ phép (UAT #10) | Đạt | `adminDaily: người nghỉ cả ngày không có bản ghi vẫn vào mục Nghỉ phép` (Trịnh Công Thắng nghỉ KL, không có `record`) |
| Test từng tỷ lệ: nghỉ nửa ngày, `AttendanceRequired = Không`, ca `Chờ` | Đạt | `src/reports/metrics/rates.test.ts`: ma trận 6/10, 6/8, 4/11; `ca Muộn có LATE_GRACE chờ vẫn vào tử số`; `AttendanceRequired = Không không vào mẫu số`; `nghỉ nửa ngày chỉ bỏ ca nghỉ`; `mẫu số 0 cho value null và formatPercent ra "—"` |
| Phạm vi dữ liệu: báo cáo Head chỉ chứa Unit của Head | Đạt | `scopeFacts Head: chỉ fact có unit của Head`; `scopeFacts: người đổi Unit thứ Tư có đúng 2 ngày ở Unit cũ và 3 ngày ở Unit mới`; `headDaily: JSON không chứa tên hay mã của Unit khác`; `headWeekly: JSON không chứa tên hay mã của Unit khác`; `headWeekly: người đổi Unit chỉ có các ngày thuộc Unit này trong Repeat Violator` |
| Mỗi quy tắc điểm nóng có test; tuần đầu "chưa có dữ liệu so sánh" | Đạt | `hotspots: Unit On-time giảm 2 tuần liên tiếp`, `hotspots: Head để đơn chờ quá 24 giờ`, `hotspots: Repeat Violator 2 tuần liên tiếp`; `ceoWeekly: tuần đầu hiện chưa có dữ liệu so sánh`; `ceoWeekly: tuần thứ hai có xu hướng, chưa có hotspot On-time giảm`; `ceoWeekly: tuần W01 2027 so với W53 2026 giáp năm` |
| `ReportDatasetLoader`: đủ dữ liệu, lấy cả hai đầu, không có dữ liệu ngoài khoảng | Đạt | `loader: lấy cả hai đầu và bỏ ngày ngoài khoảng ở mọi list có ngày` (leaves, holidays, attendance, requests, logs; log thử đúng ranh giới 16:59Z và 17:00Z) trên `createInMemoryRepos`; `loader: một repo lỗi thì load reject` |
| `MonthlyExporter`: lưu vào `ExportStore`, link đúng, chạy lại ra file mới từ dữ liệu hiện tại | Đạt | `exporter: file lưu vào store, url khớp`; `exporter: chạy lại sau khi HR sửa nghỉ phép ra file thứ hai khác nội dung` (ô đổi `X` sang `P`, bản cũ giữ nguyên); `exporter: store ném lỗi trùng tên thì exporter ném lại` |
| File Excel đọc lại được, đủ 3 sheet, một mã mỗi ô, `—` trước go-live | Đạt | `src/export/workbook.test.ts`: `đọc lại đủ 3 sheet đúng tên`, `mỗi ô Chi_Tiet_Thang có đúng một mã`, `ngày trước GoLiveDate ghi —` (kể cả Thứ 7 và CN trước go-live, ô tô xám; cuối tuần từ go-live trở đi trống), `ô Chờ có nền vàng, ô cuối tuần có nền xám`, `ô mẫu Tong_Hop_Cong`, `Nhat_Ky_Dieu_Chinh có đủ dòng log và dòng đơn của tháng`. Phần logic có test riêng không cần `exceljs`: `src/export/month-rows.test.ts` › `monthRows: cuối tuần trước GoLiveDate ghi — và vẫn đánh dấu weekend` (13 test của file này xanh). `workbook.test.ts` chưa chạy được ở worktree thiếu `exceljs` |
| Tên và thứ tự cột khớp file bảng công HR *(cần E5)* | Treo (cần E5) | Chưa có file của HR. Tên và thứ tự cột khai báo một nơi trong `src/export/columns.ts`; `columns: thứ tự cột là nguồn duy nhất của cả ba sheet` và `workbook.ts không khai báo lại tiêu đề cột nào` kiểm không nơi nào khác khai báo. Khi có E5 chỉ sửa `columns.ts` (và `month-rows.ts` nếu E5 đổi cách tính cột `KL` hoặc công bị trừ) |

### DoD chung (roadmap mục 3)

| Mục | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| `pnpm test`, `pnpm typecheck`, `pnpm lint` chạy sạch | Đạt trong worktree | `pnpm test`: 100 file, 912 test xanh (sau khi fast-forward lên `c3104a5`, gồm test của mọi module đã ghép). `pnpm typecheck` và `pnpm lint` không báo lỗi. Chưa chạy trên bản clone mới: để lead kiểm |
| Test xanh với `TZ=UTC` | Đạt | `pnpm test` chạy với `TZ=UTC`; chạy thêm `TZ=America/Los_Angeles`: `src/reports` và `src/export` 24 file, 167 test xanh |
| Không có test skip | Đạt | `grep -rnE "\.(skip\|todo\|only)\(" src/reports src/export` không ra dòng nào |
| Không có secret; biến môi trường mới có trong `.env.example` | Đạt | Module không đọc biến môi trường và không thêm biến mới |
| Chỗ code làm khác design thì design đã sửa cho khớp | Đạt | Các giả định 1–9 của plan được lead duyệt trong `p1-decisions.md` mục J ("`reports-export` giả định 1–9"); chính design chỉ ghi đầy đủ sau lần sửa nghiệm thu này: giả định 1, 2, 3, 4, 5, 6, 8, 9 và các giả định khi code (mốc OT, ca đã đóng thiếu mốc) nằm ở design mục 11 và 12; giả định 7 ở design mục 13 #18. Điểm lệch số 7 bên dưới đã cập nhật ở design mục 12 (cuối tuần trước go-live ghi `—`). Các điểm lệch còn lại là chi tiết cài đặt (tên trường, vị trí file), không đổi hành vi nên không ghi vào design |
| Plan có phần "Kết quả DoD" | Đạt | Phần này |

### Task 18: kiểm bằng domain thật (Đạt)

Sau khi lead ghép 5 nhánh (`c3104a5`), `src/reports/domain-integration.test.ts` dùng `attendanceRules` thật từ `src/domain/index.ts` thay cho `scriptedRules`. 5 test đầu, tên đúng plan, đều xanh ngay lần chạy đầu, không phải sửa code ở `src/reports`, `src/export` hay `src/domain`. Sau nghiệm thu P1 file có thêm 4 test (xem "Sửa sau nghiệm thu P1"), tổng 9 test chạy trên domain thật:

1. `domain thật: ngày trước GoLiveDate và ngoài StartDate–EndDate có cell —` (giả định 3): ngày trước go-live, trước `StartDate`, sau `EndDate` đều `—`; `EndDate` và `GoLiveDate` lấy cả hai đầu; Attendance Rate của ngày trước go-live là 0/0.
2. `domain thật: mỗi vi phạm xuất hiện đúng một lần giữa shift.violations và dayViolations` (giả định 3): 5 vi phạm (`LATE_NOT_GRACED`, `EARLY_LEAVE`, `MISSING_DATA` ở ca `Chờ giải trình`, `MISSING_DATA` ở ca `Vắng (Ro)`, `NO_LOGWORK`), mỗi cái đúng một dòng, không trùng; `Lỗi đọc` không thành vi phạm. Assert `describeDay` thật đặt `MISSING_DATA` vào `shift.violations` của cả ca `Chờ giải trình` lẫn `Ro` (`src/domain/evaluate-day.ts`), điều mà `SHIFT.missing` và các mục "thiếu dữ liệu" của báo cáo tuần dựa vào.
3. `domain thật: ca Muộn có LATE_GRACE chờ có cell Chờ nhưng status Muộn` (giả định 2): ca vẫn vào tử số Attendance Rate (2/2); Excel ghi `Chờ` và liệt kê trong `pendingShifts`.
4. `domain thật: tổng mã theo ca bằng dailyCode của computeDay`: với nghỉ nửa ngày P, Ô cả ngày, KL một ca, ca `Ro`, ca `Chờ giải trình`, ngày lễ, `x`, `p`, `sick`, `kl`, `l`, `ro` của `buildMonthRows` bằng số ca tách từ `dailyCode` của `computeDay` cho mọi ngày làm việc tới hôm nay. Lưu ý cố ý: ca `Muộn` đang chờ ân hạn có `dailyCode` là `X` nhưng Excel ghi `Chờ` (không tính `X`, design 12), nên kịch bản này không có ca đó; đây là khác biệt theo thiết kế, đã kiểm ở test 3.
5. `domain thật: Σ shortfallMinutes trong tháng đưa vào monthlyDeduction cho đúng bậc 59, 60, 179, 180`: tổng 59, 60, 179, 180 phút (về sớm cộng dồn nhiều ngày) cho `deduction` 0, 0.25, 0.25, 0.5, và bằng `attendanceRules.monthlyDeduction`.

Các bước còn lại của Task 18 đã chạy: `pnpm test`, chạy lại với `TZ=America/Los_Angeles`, `pnpm typecheck`, `pnpm lint`, `grep -rnE "new Date\(\)|Date\.now\(" src/reports src/export` (không ra dòng nào; cũng được lint `no-restricted-syntax` chặn), `grep` skip/todo/only (không ra dòng nào).

### Kết quả kiểm API `exceljs` (Task 16 Step 1)

- Phiên bản cài: `exceljs@4.4.0` (`pnpm ls exceljs`).
- `import ExcelJS from 'exceljs'` chạy được ở ESM và qua typecheck NodeNext.
- `workbook.xlsx.writeBuffer()` trả `Buffer` của Node nhưng kiểu khai báo là `ArrayBuffer`: `writeWorkbook` đổi bằng `new Uint8Array(await writeBuffer())`, nên `ExportStore.save(fileName, Uint8Array)` nhận đúng.
- `workbook.xlsx.load` nhận `Buffer`, không nhận `Uint8Array` trực tiếp theo kiểu: test đọc lại dùng `Buffer.from(bytes) as unknown as ExcelJS.Buffer` (kiểu `ExcelJS.Buffer` của exceljs khai báo xung đột với `Buffer` của Node).
- Ô không có nền khi đọc lại vẫn trả `{ type: 'pattern', pattern: 'none' }`, không phải `undefined`.

### Điểm lệch so với plan (cho lead)

1. `scriptedRules` mặc định trả `—` trước `GoLiveDate`, ngoài `StartDate`–`EndDate`, và với người `AttendanceRequired = Không`, thay vì X/X mọi ngày làm việc. Đúng với `describeDay` thật (contract) và để các test go-live không phải viết kịch bản cho từng ngày cũ.
2. `ReportInput` và `WeeklyInput` nằm ở `src/reports/input.ts`, không ở `daily/admin.ts`.
3. `Hotspot.people` đổi tên thành `count`, vì quy tắc 2 đếm đơn, không đếm người.
4. `PendingItem` thêm `approverUnit` (Unit của người được giao duyệt). `pendingFor` Head cần trường này để chỉ lấy đơn có approver là Head của đúng Unit.
5. `weekHasData` coi ca có mã thật mới là có dữ liệu (`cell` không phải `—` và không phải `null`), chặt hơn plan (`cell !== '—'`).
6. Ví dụ "muộn 15 phút" của plan sửa thành 20 phút trong test: theo `shiftLateMinutes` thì 08:15 vẫn đúng giờ.
7. Excel: từ `GoLiveDate` trở đi, ô cuối tuần luôn trống (kể cả khi `describeDay` trả mã) và ngày sau hôm nay luôn trống (kể cả khi `describeDay` trả mã), để khớp "cuối tuần để trống, ngày chưa tới để trống" mà không phụ thuộc cách domain trả `cell` cho ngày tương lai. Ngày trước `GoLiveDate` luôn ghi `—`, kể cả cuối tuần (sửa sau nghiệm thu; bản đầu để trống cuối tuần trước go-live, lệch DoD "ngày trước GoLiveDate ghi —").
8. Số liệu thêm vào cấu trúc: `ShiftScript.earlyMinutes` (test helper), `PENDING_BLOCK` trong `columns.ts` (tên và tiêu đề khối "Ca chờ xử lý").
9. Task 3 và Task 4 là hai commit riêng như plan. Task 18 được làm sau khi lead ghép nhánh: commit `test(reports): verify reports and export against the real domain` đúng như plan.

### Giả định mới khi code (ngoài 9 giả định của plan)

1. Ngày không làm việc (cuối tuần, ngày lễ): mốc trong `record` là mốc OT (In ở `inMorning`, Out ở `outAfternoon`, quyết định G1), nên `buildFacts` đặt `hasIn = false`, `hasOut = false`, `lateMinutes = 0` cho mọi ca của ngày đó (hỏi `rules.isWorkingDay`). Nếu không, In OT trễ hơn 08:15 bị đếm là đi muộn và vào mẫu số On-time Rate. Test: `buildFacts: mốc OT ở ngày không làm việc không tính là check-in ca`, `monthRows: mốc OT cuối tuần không tính là đi muộn`.
2. Đơn chờ của báo cáo Head khớp theo Unit của người được giao duyệt (`approverUnit`), vì `ReportAudience` không mang `personnelId` của Head.
3. Ca đã đóng mà thiếu mốc và đang `Chờ giải trình` (kể cả thiếu Out chiều sau 23:59) nằm ngoài cả "đã check-out" lẫn "chưa check-out" của báo cáo ngày; nó thuộc mục "thiếu dữ liệu". Ca `Ro` không nằm trong mục này mà ở mục Vắng, dù `describeDay` cũng gắn `MISSING_DATA` cho ca đó (giả định 8).
4. "Chờ Head" của CEO ngày nhóm theo `Employee.unit` hiện tại của người nộp đơn, không theo `record.unit`.

### Sửa sau nghiệm thu P1

Đã sửa theo kết quả nghiệm thu P1 (commit `4327cc1` và các sửa tiếp theo), không đổi chữ ký trong `src/shared/`:

1. **Điều chỉnh công** (`4327cc1`): nhóm Ngoại lệ của báo cáo ngày Admin thêm `adjustCases`, đếm theo `RecordID` các log `Giải trình duyệt` (đơn giải trình được duyệt và sửa mốc giờ) trong ngày VN của `At`, tách khỏi chấm hộ (`ADMIN_PROXY`) và tự điền (`Tự điền`). Test: `adminDaily: điều chỉnh công đếm log Giải trình duyệt theo recordId, tách khỏi chấm hộ và tự điền`.
2. **Đơn không có người duyệt** (`4327cc1`): `waitsForAdmin` (`src/reports/metrics/pending.ts`) coi đơn có `Approver` trống hoặc không tìm thấy trong `HR_Employees` là đơn chờ Admin (design 9 "không có ai phù hợp thì báo Admin"). Đơn đó vào danh sách đơn chờ và "Cần xử lý ngay" của Admin ngày, vào "Chờ Admin" của CEO ngày và tuần, không vào "Chờ Head". Test: `adminDaily: đơn không có người duyệt vào danh sách chờ và Cần xử lý ngay của Admin`, `ceoDaily: đơn không có người duyệt được đếm vào Chờ Admin, không vào Chờ Head`, `ceoWeekly: đơn không có người duyệt được đếm vào Chờ Admin`, `đơn không có người duyệt (approver trống hoặc không tìm thấy) là đơn chờ Admin` (`pending.test.ts`).
3. **Fixture Chương** (`src/reports/testing/matrix.ts`, `4327cc1`): ca sáng của Đặng Minh Chương là `Vắng (Ro)` trong ngày chưa quá hạn giải trình, chỉ xảy ra khi đơn `MISSING_PUNCH` của ca đó bị từ chối. Fixture thêm đơn `MISSING_PUNCH` `Từ chối` và bỏ `outMorning` để ma trận khớp `attendanceRules` thật; số kỳ vọng của ma trận (Attendance 6/10, On-time 6/8, Absence 4/11) không đổi.
4. **Test trên domain thật** (`4327cc1`, `src/reports/domain-integration.test.ts`, thêm 4 test): `domain thật: ma trận của test báo cáo ngày khớp ca và ô với attendanceRules thật`; và nhóm `báo cáo ngày 18:00 chạy trên domain thật` gồm `Admin 18:00: chưa check-out tách khỏi thiếu dữ liệu, các chỉ số đúng`, `Admin 24:00: ca chiều đã đóng nên Khánh chuyển từ chưa check-out sang thiếu dữ liệu`, `CEO 18:00: Attendance, On-time, Absence, ngoại lệ và hàng chờ`.
5. **Excel trước go-live** (`src/export/month-rows.ts`): ngày trước `GoLiveDate` luôn ghi `—`, kể cả Thứ 7 và CN, và ô vẫn đánh dấu `weekend` (tô xám). Trước đó cuối tuần trước go-live bị để trống, lệch DoD. Từ `GoLiveDate` trở đi cuối tuần vẫn trống. Design mục 12 đã sửa cho khớp. Test: `monthRows: cuối tuần trước GoLiveDate ghi — và vẫn đánh dấu weekend` (`month-rows.test.ts`, chạy được) và `workbook: ngày trước GoLiveDate ghi —` mở rộng kiểm 05/12 và 06/12 (`workbook.test.ts`, chưa chạy được ở worktree thiếu `exceljs`).
6. **Nhãn "Chờ Admin"** (`src/reports/labels.ts`): `LABELS.ceoDaily.metric.pendingAdmin` đổi từ "Chờ HR xử lý" thành "Chờ Admin" cho khớp design 13 #11. Test: `ceoDaily: nhãn đơn chờ Admin là "Chờ Admin", không dùng "HR" (design 13 #11)`.
7. **Design**: mục 11 ghi thêm các giả định 1, 2, 3, 4, 5, 6, 8, 9 của plan và hai giả định khi code (mốc OT, ca `Chờ giải trình` so với `Ro`); mục 12 ghi cuối tuần trước go-live và việc duyệt mọi ngày trong tháng để cộng OT.

### Việc cần lead

- (Đã xong ở `7abf9e3`) `InMemoryExportStore.save` từng ghi đè khi trùng tên; lead đã sửa thành reject bằng `ExportNameConflictError`. `MonthlyExporter` ném lại mọi lỗi của store, kể cả lỗi này.
- Hai lần xuất cùng giây cho cùng tháng sẽ trùng tên file (`exportFileName` chỉ chính xác tới giây). Với store thật, lần thứ hai bị reject theo contract. Job chốt công và `/xuatcong` nên báo lỗi cho người gọi thay vì thử lại ngay.
- Chữ ký contract không cần đổi: thiếu số liệu nào cũng đã lấy được từ `AttendanceRules` hiện có.
- E5: khi có file bảng công của HR, sửa `src/export/columns.ts`. Nếu E5 quy định cột `KL` và công bị trừ khác với tạm thời (design 12), sửa thêm phần tổng hợp trong `src/export/month-rows.ts`.
