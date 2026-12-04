# P2 Tích hợp: Plan

> Nguồn DoD duy nhất: [roadmap](2026-11-25-hr-portal-roadmap.md) mục 6 (DoD chung ở mục 3). File này chỉ nói *làm thế nào* và ghi kết quả. Không định nghĩa DoD riêng.

**Goal:** Ghép 5 module P1 thành một service chạy theo lịch trong ngày (`src/jobs/`), viết 16 file UAT và script stress test, và chạy trọn một ngày trên `HR-Portal-Dev`.

**Spec:** [design](../specs/2026-11-25-hr-portal-design.md) mục 5, 8, 11, 12 · [p1-decisions](p1-decisions.md) · [p0-p1-acceptance](p0-p1-acceptance.md) · [team-conventions](../../agents/team-conventions.md) · [GLOSSARY](../../../GLOSSARY.md).

## 1. Hai giai đoạn

| Giai đoạn | Chạy khi nào | Việc |
| :--- | :--- | :--- |
| **A** | Ngay, trên fake | `src/jobs/`, ghép `src/main.ts`, 16 file `tests/uat/`, `scripts/stress/` chạy được trên Graph giả, mọi DoD P2 không cần môi trường thật |
| **B** | Chỉ khi anh xác nhận đã có **E1a** (go/no-go đạt), **E1b** (`Sites.Selected` trên `HR-Portal-Dev`), **E3** (token ClickUp) | Chạy trọn 1 ngày trên `HR-Portal-Dev`; stress test trên site thật; các mục treo của P1 (provisioning 2 lần, smoke SharePoint, smoke ClickUp) |

Tiền đề (đã chạy ngày 29/11/2026 trên HEAD `d45d89b`, Node 26.11.1, pnpm 12.11.2):

- `pnpm install --frozen-lockfile` ban đầu thoát mã 1 (`ERR_PNPM_IGNORED_BUILDS`, `esbuild@0.28.2`; không phải `minimumReleaseAge`). Đã khai báo `allowBuilds: esbuild: false` trong `pnpm-workspace.yaml` (commit `27d2fc7`); cài sạch từ `node_modules` trống thoát mã 0.
- `TZ=UTC pnpm test`: 101 file, 992 test xanh (gồm 5 file, 31 test của `src/export` cần `exceljs`). `pnpm typecheck` và `pnpm lint` sạch.

## 2. Quyết định của lead

| # | Quyết định | Lý do |
| :--- | :--- | :--- |
| Q1 | Ngưỡng `/xuatcong` (UAT #16): **15 giây** cho 25 người × 1 tháng, từ lúc nhận lệnh tới lúc có link, kể cả quét lại `HR_Leaves`/`HR_Holidays`. Giai đoạn A đo bằng đồng hồ thật trên fake (chỉ chứng minh phần tính và ghi Excel không chậm), **đếm số request Graph** của một lần `/xuatcong` trên `fake-site` để dự báo cho giai đoạn B; giai đoạn B đo với SharePoint thật, cùng ngưỡng | Giữ đề xuất của roadmap; đo CPU trên bộ nhớ không đủ để tin con số |
| Q2 | Job và gửi bù dùng **một cơ chế**: `tick()` chạy mọi *slot* có `at ≤ now < until` mà process này chưa chạy. Process mới có `ran` rỗng nên lần `tick()` đầu chính là gửi bù. **Nhịp `tick` ≤ 30 giây** | Test được bằng `FakeClock` + `tick()`. Nhịp 30 giây là cơ sở của "đúng giờ" |
| Q3 | Giờ slot suy từ `config.shifts` (`CHECK_IN_AM` = đầu ca sáng, `CHECK_OUT_AM` = cuối ca sáng, `CHECK_IN_PM` = đầu ca chiều, `CHECK_OUT_PM` = cuối ca chiều) và các hằng số design (18:00, 18:15, 23:59, 10:00, 10:30) trong `src/jobs/schedule.ts` | Design mục 8; khớp `src/bot/windows.ts`. Test với bộ ca khác |
| Q4 | Chống trùng thẻ dựa vào nhật ký `CARD` (`cardKey` + `BotStateRepo.listCards(workDate)`), **chỉ đúng khi `deps.cards` là `LoggingCardSender`** (nó ghi nhật ký; `RecordingCardSender` thì không). `LoggingCardSender` bọc ngoài `TeamsCardSender`. `ran` chỉ để khỏi lặp việc trong process | Design mục 5. Mọi test của jobs và UAT dựng `LoggingCardSender(RecordingCardSender, botState)` qua `createHarness` |
| Q5 | Xử lý theo trạng thái nhật ký: `Đã gửi` → bỏ qua; vắng → gửi; `Đang gửi` → gửi lại **chỉ ở `bootstrap` hoặc khi `updatedAt` đã quá 2 phút** (handler duyệt OT có thể đang gửi dở cùng lúc); `Lỗi` → Q22 | Design mục 5. Tránh trùng thẻ do tick chen vào lượt gửi đang chạy |
| Q6 | Slot **đánh dấu `ran` khi chạy xong không ném lỗi**. Lỗi gửi từng thẻ không phải lỗi slot (gom và báo Admin). Lỗi hạ tầng (đọc repo, ClickUp) làm slot thử lại ở `tick` sau, tối đa 5 lần rồi dừng và báo Admin. Mỗi slot có hạn 5 phút; quá hạn tính là lỗi và không chặn slot sau (việc chạy dở idempotent nhờ nhật ký thẻ) | Một lần Graph treo không được làm mất mọi slot sau, kể cả `ADMIN_ALERT` |
| Q7 | *(Đã cập nhật 30/11/2026 theo quyết định 4A)* `tick` và `rescanLeaves` dùng **hai hàng đợi riêng** (`'jobs'` và `'rescan'`): mọi lượt `rescanner.rescan(...)` (từ `rescanLeaves`, `tick`, `bootstrap`) tuần tự trên `'rescan'`, nhưng `rescanLeaves` không bị chặn bởi các slot dài của `tick` (tối đa 5 phút). Quét lỗi thì **giữ snapshot cũ**, không coi là rỗng; `rescanLeaves` reject để `/xuatcong` báo lỗi cho người gọi | `/xuatcong` cần đảm bảo ngưỡng ≤ 15 giây (D8); snapshot vẫn được bảo vệ tuần tự mà không treo theo slot gửi thẻ/ClickUp của `tick` |
| Q8 | Báo lỗi gửi thẻ: **một `ADMIN_ALERT` gộp cho mỗi lần chạy slot**, `alertId` có băm danh sách người lỗi | Tránh 5 người thiếu app làm 5 cảnh báo lúc 08:00; băm để lỗi mới ở lần chạy sau không bị khóa trùng `cardKey`. Khởi động lại không báo lặp cùng một lỗi |
| Q9 | Khi `bootstrap` mà một slot thẻ của hôm nay đã **quá `until`** và nhật ký thiếu thẻ `Đã gửi` của người phải nhận (kể cả báo cáo), gửi 1 `ADMIN_ALERT` gộp "đã lỡ khung" | Tiêu chí thất bại "không nhận thẻ mà không ai biết": bot chết cả buổi sáng thì không còn gì để gửi bù, nhưng Admin phải biết |
| Q10 | Người nhận thẻ chấm công: `Active`, `AttendanceRequired = Có`, trong `StartDate`–`EndDate`, ngày ≥ `GoLiveDate`, ngày làm việc, và bỏ ca đang nghỉ (`P`, `Ô`, `KL`; `Half` = Cả ngày, hoặc đúng ca). Thẻ Check-out gửi cho mọi người nhận ca đó, kể cả người chưa check-in hoặc được chấm hộ (design mục 8 không có điều kiện khác) | Design mục 8 + mục 7. `Active` do jobs xét vì domain không xét |
| Q11 | **Cache** (`cache.ts`): `EmployeeRepo`, `HolidayRepo`, `LeaveRepo`, `BotStateRepo.getConversation`/`listConversations`. Phủ `[đầu tháng trước, hôm nay + 62]`; truy vấn vượt khoảng phủ thì **đọc repo gốc**, không trả thiếu (`/xuatcong` tháng cũ, `weeklyWindow`, `dailyWindow`). `upsertConversation` ghi xuyên, và **ghi xuyên thắng `refresh`** đang chạy dở. `refresh` lỗi thì giữ cache cũ, không thay bằng rỗng. `refresh` chạy ở **đầu mỗi slot** (HR thêm người lúc 07:58 vẫn nhận thẻ 08:00), ở đầu mỗi vòng 5 phút và ở `bootstrap` (`main.ts` chờ `refresh` đầu tiên xong rồi mới mở cổng bot) | Design mục 5, p1-decisions G2. `HR_Requests` và `HR_Attendance_Records` luôn đọc thẳng |
| Q12 | Làm mới bản ghi (`refresh.ts`) **đọc hàng loạt**: một lần `attendance.listInRange`, `requests.listInRange`, `leaves`, `holidays` cho cả khoảng, tính `computeDay` trong bộ nhớ, chỉ `mutate` bản ghi mới hoặc có trường tính toán đổi; không gọi `loadDayContext` từng bản ghi. Bản ghi chỉ tạo mới khi ngày ≤ hôm nay, ≥ `GoLiveDate`, là ngày làm việc và đã tới giờ vào ca sáng; ngày không làm việc chỉ làm mới bản ghi OT đã có | Tránh hàng nghìn lượt Graph mỗi lần khởi động (25 người × 2 tháng × 3 lượt đọc) |
| Q13 | `bootstrap` = `refresh` cache → phát hiện lỡ khung (Q9) → `tick()` (gửi bù thẻ trước, thẻ không phụ thuộc bản ghi) → tính lại toàn bộ khoảng ngày còn mở | Graph chậm không được làm thẻ gửi bù trễ thêm |
| Q14 | Ngày lễ đổi tại H thì tính lại mọi người cho các ngày từ `H − 31` tới `H` (giao với khoảng đã tới và ≥ `GoLiveDate`), vì hạn giải trình của các ngày đó nhìn trong cửa sổ `workDate + 31` (G5). Quét `HR_Holidays` tới `hôm nay + 31`. `at` của `MONTH_CLOSE` tính lại ở mỗi `tick` từ ngày lễ hiện tại | Tết dài hơn 7 ngày; ngày lễ tháng sau đổi hạn của ngày cuối tháng |
| Q15 | `MONTH_CLOSE`: `workDate` của `EXPORT_READY` **ghim bằng ngày chốt** (không phải "hôm nay"); **tra nhật ký trước khi export** (`Đã gửi` thì bỏ qua, để khởi động lại không sinh thêm file `HR_Exports`); `ExportNameConflictError` thì báo Admin, không thử lại ngay (p1-decisions J); **bỏ qua tháng nằm trọn trước `GoLiveDate`** (chốt 01/12/2026 sẽ ra file toàn `—`) | Tránh file thừa, thẻ trùng và file vô nghĩa |
| Q16 | OT cuối tuần, ngày lễ: `OT_IN` chạy tại `OTStart`, `OT_OUT` tại `OTEnd`, **chỉ cho đơn `Đã duyệt` có `decidedAt ≤ OTEnd`** (duyệt sau `OTEnd` thì không có mốc, OT = 0: design mục 7). Thẻ In có thể đã do handler duyệt gửi; nhật ký cho biết | Design mục 7 |
| Q17 | 18:00 và 23:59: trước khi gửi `NO_LOGWORK`, **đọc lại ClickUp cho người có `LogworkStatus` là `null`, `Không` hoặc `Lỗi đọc`** (không chỉ người chưa có trạng thái), để người check-out 17:31 rồi ghi logwork lúc 17:40 không nhận thẻ oan | Design mục 10 chỉ nói "người chưa check-out"; mở rộng này giảm thẻ sai |
| Q18 | Báo cáo 18:00/18:15 chưa gửi mà process khởi động lại sau giờ thì vẫn gửi bù tới 23:59 (nội dung tính lúc gửi); quá 23:59 thì chỉ báo lỡ (Q9) | Thà trễ còn hơn không có |
| Q19 | Unit có 0 Head: không có báo cáo Head của Unit đó (hiện ở "Lỗi dữ liệu" của Admin). Unit có 2 Head: cả hai nhận. Head không có `Unit`: bỏ qua | Design mục 6, 9, 11 |
| Q20 | **Anh đã chốt 29/11/2026:** báo cáo ngày chỉ gửi vào ngày làm việc (không gửi Thứ 7, CN, ngày lễ). Báo cáo tuần gửi vào **ngày làm việc cuối cùng của tuần ISO** (Thứ 6 thường; Thứ 6 là ngày lễ thì Thứ 5, ...). Ngày có OT chỉ có thẻ `OT_PUNCH` | Design mục 8 chỉ nói "Thứ 6 thì thêm báo cáo tuần" |
| Q21 | **Anh đã chốt 29/11/2026:** `NO_LOGWORK` được quét lại ở 23:59 (Q17) | Người check-out muộn không bị tính vi phạm khi chưa từng nhận thẻ |
| Q22 | **Anh đã chốt 29/11/2026:** thẻ `Lỗi` gửi lại khi conversation của người nhận được lưu **sau** thời điểm lỗi, chỉ trong khung còn mở; Admin vẫn nhận 1 cảnh báo gộp (Q8) | Người cài app trễ vẫn nhận thẻ, không gửi lặp khi Teams lỗi chung |

Quyết định ở dòng Q2, Q4–Q6, Q8–Q9, Q11–Q22 là hành vi mới so với design mục 5 và 8; cuối giai đoạn A lead sửa design cho khớp, kèm lý do (mục 8).

## 3. Kiến trúc `src/jobs/`

| File | Vai trò |
| :--- | :--- |
| `types.ts` | `JobDeps`, `Jobs`, `Slot` |
| `schedule.ts` | Hàm thuần: ngày + ngày lễ + `config.shifts` + đơn OT → danh sách slot (`id`, `at`, `until`, `kind`), hạn `MONTH_CLOSE` |
| `recipients.ts` | Hàm thuần: ai nhận thẻ nào vào ngày nào (Q10) |
| `send.ts` | `sendOnce`: tra nhật ký rồi mới gửi (Q4, Q5); gom lỗi; `ADMIN_ALERT` gộp (Q8) |
| `refresh.ts` | Tạo hoặc làm mới bản ghi theo `computeDay` (Q12); đọc ClickUp và đặt `LogworkStatus` (Q17) |
| `cache.ts` | Decorator cache (Q11) |
| `rescan.ts` | Quét `HR_Leaves`/`HR_Holidays`, so snapshot trong bộ nhớ, tính lại đúng người và ngày (Q7, Q14); cập nhật `personnelId` của conversation theo UPN; cài `RescanLeaves` |
| `cards.ts` | Job thẻ: `CHECK_IN`, `CHECK_OUT`, `OT_PUNCH`, `EXPLANATION` |
| `reports.ts` | Job báo cáo ngày và tuần (dataset đọc 1 lần cho mọi người nhận) |
| `month-close.ts` | Chốt công tháng (Q15) |
| `scheduler.ts` | `tick()`, `bootstrap()`, `start()`/`stop()`, thử lại (Q6) |
| `index.ts` | `createJobs(deps): Jobs` |
| `testing/harness.ts` | `createHarness()`: repo trong bộ nhớ bọc cache thật, `LoggingCardSender` bọc `RecordingCardSender`, `attendanceRules`, `createReportBuilder`, `createReportDatasetLoader`, `createMonthlyExporter` trên `InMemoryExportStore`, `FakeClock`, `BotDeps` cho handler. **Chữ ký cố định**, cả hai luồng dùng |

Test đặt cạnh từng file (`*.test.ts`). `src/main.ts` ghép service thật; tách phần ghép thành `buildService(config, { graph, transport })` để giai đoạn A chạy được một ngày trên `src/data/testing/fake-site.ts` (lỗi nối dây như cache bọc sai repo, payload, `Title` unique lộ ngay thay vì tới giai đoạn B). `src/main.test.ts` hiện có (thiếu cấu hình thì dừng, báo tên biến) vẫn phải xanh. Thứ tự dựng: `createJobs` trước, rồi `BotDeps.rescanLeaves = jobs.rescanLeaves`, rồi `registerHandlers`.

### API đóng băng cho `uat-qa`

```ts
// src/jobs/types.ts, src/jobs/index.ts (lead)
export type JobDeps = Omit<BotDeps, 'rescanLeaves'> & {
  reports: ReportBuilder;
  loader: ReportDatasetLoader;
  /** Làm mới cache từ SharePoint; test không cần cache thì truyền hàm rỗng. */
  refreshCache: () => Promise<void>;
};

export interface Jobs {
  /** Chạy tuần tự mọi slot có at ≤ now < until mà process này chưa chạy; không chạy chồng với chính nó. */
  tick(): Promise<void>;
  /** Q13. */
  bootstrap(): Promise<void>;
  rescanLeaves: RescanLeaves;
  start(): void;
  stop(): Promise<void>;
}
export function createJobs(deps: JobDeps): Jobs;
```

Đổi chữ ký này hoặc `createHarness` thì lead báo `uat-qa` ngay.

### Lịch slot trong một ngày làm việc D

| Slot | `at` | `until` | Việc (theo thứ tự) |
| :--- | :--- | :--- | :--- |
| `CHECK_IN_AM` | đầu ca sáng (08:00) | cuối ca sáng (12:00) | `refresh` cache; thẻ `CHECK_IN` Sáng |
| `CHECK_OUT_AM` | cuối ca sáng (12:00) | đầu ca chiều (13:30) | `refresh` cache; làm mới bản ghi (In sáng đã đóng); thẻ `CHECK_OUT` Sáng |
| `CHECK_IN_PM` | đầu ca chiều (13:30) | cuối ca chiều (17:30) | `refresh` cache; làm mới (Out sáng đã đóng); thẻ `CHECK_IN` Chiều |
| `CHECK_OUT_PM` | cuối ca chiều (17:30) | 23:59 | `refresh` cache; làm mới (In chiều đã đóng); đọc ClickUp cho người `LogworkRequired`; thẻ `CHECK_OUT` Chiều kèm `logwork` |
| `CHAIN_1800` | 18:00 | 23:59 | quét lại nghỉ phép (`rescanLeaves`); làm mới + đọc lại logwork (Q17); thẻ `EXPLANATION` (`MISSING_PUNCH` theo ca `Chờ giải trình`, `NO_LOGWORK`); `ADMIN_ALERT` gộp "Lỗi đọc" (G4); báo cáo ngày Admin và từng Head; (ngày làm việc cuối tuần ISO) báo cáo tuần Head |
| `CHAIN_1815` | 18:15 | 23:59 | báo cáo ngày CEO; (ngày làm việc cuối tuần ISO) báo cáo tuần Admin, CEO |
| `END_OF_DAY` | 23:59 | hạn giải trình của D | làm mới (Out chiều đã đóng); thẻ `EXPLANATION` `MISSING_PUNCH` Chiều cho ca thiếu Out; quét `NO_LOGWORK` (Q17) |
| `DEADLINE_1000` | 10:00 của ngày làm việc kế tiếp | hết ngày đó | làm mới các ngày vừa qua hạn giải trình (ca `Chờ giải trình` thành `Ro`) |
| `MONTH_CLOSE` | 10:30 của ngày hết hạn giải trình cho ngày làm việc cuối tháng | +7 ngày | Q15: `MonthlyExporter.export` tháng trước → `EXPORT_READY` tới `reports.adminConversationId` |
| `OT_IN`, `OT_OUT` | `OTStart`, `OTEnd` | `OTEnd`, hết ngày | Q16 |

Vòng 5 phút (trong `tick`): `refresh` cache → quét `HR_Leaves`/`HR_Holidays` → tính lại → cập nhật `personnelId` của conversation theo UPN. Khoảng quét là "khoảng ngày còn mở" (design mục 5): tháng hiện tại và tháng trước nếu chưa tới hạn `MONTH_CLOSE` của tháng đó.

Ngày không làm việc chỉ có `OT_IN`/`OT_OUT` (nếu có đơn OT đã duyệt), không có báo cáo (Q20).

### Báo cáo: ai nhận

| Báo cáo | Người nhận (`CardTarget`) |
| :--- | :--- |
| Ngày/tuần Admin | `conversation` = `config.reports.adminConversationId` |
| Ngày/tuần Head | `person` của mỗi Head `Active` có `Unit` (Q19); `audience = { role: 'Head', unit }` |
| Ngày/tuần CEO | `person` của mỗi CEO `Active`; thêm `conversation` = `config.reports.ceoConversationId` nếu có |

Báo cáo tuần: `getWeeklyTaskCounts` reject thì truyền `null` (B11).

### Rủi ro cần đo, không tự sửa

- **Kích thước nhật ký thẻ.** `CardIntent.REPORT` mang cả `document` vào `Payload` của `HR_Portal_State`, giới hạn `PAYLOAD_MAX_CHARS = 60_000` (`src/data/codecs.ts`); `LoggingCardSender` không gửi thẻ nếu không ghi được `Đang gửi`. Luồng 1 dựng báo cáo ngày và tuần của Admin với dữ liệu 25 người xấu nhất, đẩy qua codec thật, ghi kích thước vào mục 8. Vượt thì dừng, báo anh (đổi chỗ này đụng `teams-bot`, `sharepoint-store` và có thể cả `src/shared/`).

## 4. Phân việc và thứ tự

| Bước | Ai | Việc |
| :--- | :--- | :--- |
| 0 | lead | Khung: `src/jobs/types.ts`, `index.ts` (thân ném "chưa cài"), `testing/harness.ts`, script `stress` trong `package.json`, biến mới trong `.env.example` nếu có. Commit trước khi giao việc |
| 1a | `general-purpose` opus high (anh chỉ định) | Luồng 1: `src/jobs/` còn lại, `buildService`, `src/main.ts`; thư mục `src/jobs/`, `src/main.ts`, `src/main.test.ts` |
| 1b | `uat-qa` (opus high, khai báo trong agent) | Luồng 2 phần 1, không cần jobs: UAT #2, #5, #6, #7, #8, #9, #11, #16 và `scripts/stress/`; thư mục `tests/uat/`, `scripts/stress/` |
| 1c | `teams-bot` | Sửa `windows.ts`: Out chiều đóng lúc 23:59 (design mục 8), không phải 24:00 như hiện tại; kèm test (`src/bot/`) |
| 2 | `uat-qa` (tiếp tục sau khi lead ghép luồng 1) | Luồng 2 phần 2: UAT #1, #3, #4, #10, #12, #13, #14, #15 (cần `createJobs`), và UAT #16 qua `rescanLeaves` thật |
| 3 | lead | Ghép nhánh, chạy toàn bộ, sửa design, điền mục 8, gọi advisor trước khi báo xong |

- Lỗi tìm thấy ở module P1 khi ghép: giao đúng agent sở hữu (`attendance-rules`, `sharepoint-store`, `teams-bot`, `clickup-logwork`, `reports-export`). Không sửa chéo module.
- Cần đổi `src/shared/` hoặc gặp biên nghiệp vụ mơ hồ: dừng, nêu phương án (đánh dấu đề xuất), hỏi anh.
- `package.json` và lockfile do lead giữ (team-conventions). `RecordingCardSender` không có cách gỡ lỗi sau `failFor`; test "lỗi rồi gửi bù" dùng wrapper riêng đặt trong `src/jobs/testing/` hoặc `tests/uat/`, không sửa `src/shared/`.

## 5. Đối chiếu DoD P2 → job/test

"GĐ" là giai đoạn. Trạng thái và bằng chứng ghi ở mục 8.

| # | Mục DoD (roadmap mục 6) | GĐ | Job | Test / script | Người |
| :--- | :--- | :--- | :--- | :--- | :--- |
| D1 | Mọi mốc giờ ở design mục 8, 11, 12 có job; 4 kịch bản ngày (thường; Thứ 6 có báo cáo tuần; ngày lễ; Thứ 7 có OT đã duyệt): đúng giờ, đúng người, không thiếu, không trùng | A | mọi slot ở mục 3 | `src/jobs/day-scenarios.test.ts`: tua `FakeClock` 07:55 → 24:00 theo nhịp 30 giây, so khớp **toàn bộ** danh sách thẻ đã gửi (giờ, người, loại) với danh sách kỳ vọng; mỗi thẻ có `at ∈ [slot.at, slot.at + 30 s)`, không thẻ nào trước `at`; chạy tiếp để chứng minh không trùng. Thêm 1 lần chạy với bộ ca khác · `schedule.test.ts` · `tests/uat/uat-01-*`, `uat-15-*` | lead (luồng 1) · uat-qa |
| D2 | UAT #10: nghỉ cả ngày không nhận thẻ nào; nghỉ sáng không nhận 2 thẻ ca sáng | A | `recipients.ts` | `recipients.test.ts` · `tests/uat/uat-10-*` | luồng 1 · uat-qa |
| D3 | HR sửa `HR_Leaves` sau khi thẻ đã gửi thì bản ghi và báo cáo 18:00 phản ánh đúng | A | `rescan.ts`, vòng 5 phút, quét trước `CHAIN_1800` | `rescan.test.ts` **chạy qua cache thật** (thêm, sửa, xóa nghỉ phép; ngày lễ đổi; quét lỗi giữ snapshot cũ) · `tests/uat/uat-10-*` | luồng 1 · uat-qa |
| D4 | Gửi thẻ lỗi thì Admin được báo | A | `send.ts` | `send.test.ts`: một người lỗi; nhiều người lỗi thành một cảnh báo; gửi cảnh báo lỗi thì chỉ ghi log; khởi động lại không báo lặp | luồng 1 |
| D5 | Gửi bù: dừng process giữa khung giờ rồi khởi động lại; thẻ chưa gửi được gửi bù, thẻ đã gửi không gửi lại | A | `scheduler.ts`, Q5, Q9, Q13 | `catch-up.test.ts`: process 2 = `createJobs` mới trên cùng repo; gửi dở giữa chừng, `Đang gửi` còn sót (gửi lại), `Đang gửi` mới (chưa gửi lại), `Đã gửi` (không gửi lại), lỗ hổng cả khung (báo lỡ) | luồng 1 |
| D6 | Chạy trọn 1 ngày 08:00–23:59 trên `HR-Portal-Dev` với ≥ 3 tài khoản | **B** | toàn bộ | mục 7 | lead + anh |
| D7 | Chốt công tháng với dữ liệu mẫu 1 tháng: file trong `HR_Exports`, Admin nhận link | A | `month-close.ts` | `month-close.test.ts`: hạn chốt rơi vào ngày 1, Thứ 2, sau ngày lễ dài; chạy lại và khởi động lại không gửi 2 lần, không thêm file; `ExportNameConflictError`; tháng trước `GoLiveDate` bị bỏ | luồng 1 |
| D8 | `/xuatcong` 25 người, 1 tháng ≤ 15 s (UAT #16) | A (fake) + B (thật) | `RescanLeaves` + `MonthlyExporter` | `tests/uat/uat-16-*`: đồng hồ thật `performance.now()`, ngưỡng 15 s; ghi số request Graph trên `fake-site` (Q1) | uat-qa |
| D9 | Stress test trên `HR-Portal-Dev`: gọi thẳng handler bấm thẻ trong process, store SharePoint thật; 25 người cùng bấm, 25 lượt cùng 1 bản ghi; không mất lượt nào | A (Graph giả) + **B** (thật) | `handlePunch` | `scripts/stress/`: lõi chạy trên `fake-site` kèm chèn lỗi 412/429 như `src/data/concurrency.test.ts`, CLI chạy trên SharePoint thật · `tests/uat/uat-07-*`. **Thước đo:** 0 lượt bị reject, 0 `notice` lỗi, bản ghi cuối đủ mốc, đủ dòng log. `uat-qa` định nghĩa "lượt" của kịch bản 2 (các đường ghi cùng 1 bản ghi: bấm 4 mốc, tan ca sớm, chấm hộ, duyệt giải trình, làm mới của jobs) và ghi vào `tests/uat/README.md` | uat-qa |
| D10 | `tests/uat/` đủ 16 file; xanh trừ test cần môi trường thật, liệt kê kèm lý do | A | – | mục 6 | uat-qa |

DoD chung (roadmap mục 3) áp dụng cho P2: test/typecheck/lint sạch trên clone; `TZ=UTC`; không skip không lý do; không secret, biến mới có trong `.env.example`; code lệch design thì sửa design kèm lý do; mục 8 có bằng chứng.

## 6. 16 kịch bản UAT → file → loại kiểm

Quy ước: `tests/uat/uat-NN-<slug>.test.ts`, dựng bằng `createHarness()`. Phần chạy được trên fake phải xanh. Phần cần môi trường thật ghi thành `it.skip` **có lý do ngay trong tên test** (`cần E1a: ...`) và liệt kê lại trong `tests/uat/README.md`. Không có `skip` trần.

| UAT | Kịch bản | Phần | Qua | Cần môi trường thật |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 08:00 mọi người nhận thẻ Check-in sáng | 2 | `createJobs` | thẻ đến Teams thật (E1a) |
| 2 | Bấm Check-in 08:05: bản ghi mới, thẻ đổi | 1 | `respondToAction` | thẻ "chuyển xanh" trên client Teams (E1a) |
| 3 | 12:00 Check-out sáng, ghi Out sáng | 2 | handler + `createJobs` | – |
| 4 | 13:30 Check-in chiều | 2 | handler + `createJobs` | – |
| 5 | 17:30 có task ClickUp | 1 | `FakeLogworkSource` | logwork thật (E3, E4) |
| 6 | 17:30 0 task: cảnh báo, `[Kiểm tra lại]` | 1 | `FakeLogworkSource` | – |
| 7 | 25 người bấm đồng thời | 1 | handler + `scripts/stress` trên `fake-site` | SharePoint thật (E1b) |
| 8 | Muộn <30 phút, ân hạn, làm bù đủ | 1 | handler + duyệt | – |
| 9 | Muộn, Admin từ chối, `KL` theo bảng bậc (cần kịch bản có lý do rồi bị từ chối) | 1 | handler + `monthlyDeduction` | – |
| 10 | Nghỉ phép: không nhận thẻ, vào mục Nghỉ phép; HR sửa `HR_Leaves` | 2 | `createJobs` + builder, qua cache thật | – |
| 11 | `/chamcongho` + `HR_Adjustment_Logs` | 1 | `routeMessage`/`routeAction` | – |
| 12 | 18:00 báo cáo Admin đủ 10 nhóm | 2 | `createJobs` + builder thật | thẻ đến đúng kênh Teams (E1a) |
| 13 | 18:00 báo cáo Head + đơn chờ duyệt 1 chạm | 2 | `createJobs` | thẻ đến đúng Head (E1a) |
| 14 | 18:15 báo cáo CEO đủ 7 chỉ số | 2 | `createJobs` | thẻ đến đúng kênh (E1a) |
| 15 | Thứ 6: 3 báo cáo tuần | 2 | `createJobs` | – |
| 16 | `/xuatcong` | 1 (+2 qua `rescanLeaves` thật) | `runExport` + exporter thật | tên và thứ tự cột khớp file của HR (E5); thời gian với SharePoint thật (E1b) |

## 7. Giai đoạn B: quy trình (chỉ khi anh xác nhận E1a, E1b, E3)

1. Cấu hình `.env` dev: `APP_ENV=development`, `SHAREPOINT_SITE_ID` của `HR-Portal-Dev`, token ClickUp, `ADMIN_REPORT_CONVERSATION_ID`, `DEV_CLOCK_START` = 07:55 của một ngày làm việc. Giờ dev chạy tiếp với tốc độ thật nên một ngày 08:00–23:59 mất khoảng 16 giờ thật.
2. `HR_Employees` trên `HR-Portal-Dev` có đúng các tài khoản test: Member (có `ClickUpUserId`, và task logwork tuần có dòng đúng ngày của `DEV_CLOCK_START` để thẻ 17:30 hiện logwork thật), Head, Admin, và **CEO** hoặc `CEO_REPORT_CONVERSATION_ID` trỏ tới một chat test (không có thì không kiểm được báo cáo 18:15 đến đúng nơi nhận). **Không gửi thẻ cho người thật** nếu anh chưa cho phép.
3. Chạy provisioning 2 lần liên tiếp, smoke SharePoint, smoke ClickUp (mục treo P1 vì E1b, E3).
4. Chạy service cả ngày; thu: nhật ký `CARD` trong `HR_Portal_State` (ai, thẻ gì, lúc nào), ảnh chụp thẻ 17:30 có logwork thật, báo cáo 18:00 và 18:15 ở đúng nơi nhận, và đối chiếu từng bản ghi `HR_Attendance_Records` với `computeDay` bằng một script chỉ đọc.
5. Stress test: `scripts/stress/` trên `HR-Portal-Dev`. **Không tự xóa dữ liệu trên SharePoint**: script in danh sách RecordID đã tạo để anh quyết định xóa.

## 8. Kết quả DoD

Chạy kiểm chứng toàn bộ ngày 30/11/2026 (`Node v26.11.1`, `pnpm v12.11.2`):
- `pnpm install --frozen-lockfile` → thoát `0` (`Lockfile is up to date`)
- `pnpm typecheck` (`tsc --noEmit`) → thoát `0`
- `pnpm lint` (`eslint .`) → thoát `0`
- `TZ=UTC pnpm test` (`TZ=UTC vitest run`) → thoát `0`: **131/131 file pass, 1197 pass, 9 skip** (tất cả 9 `it.skip` đều nằm trong `tests/uat/` và có lý do `cần E1a / E1b / E3, E4 / E5`).

| # | Mục | Trạng thái | Bằng chứng |
| :--- | :--- | :--- | :--- |
| Tiền đề | install, test, typecheck, lint | Đạt | 4 lệnh trên thoát `0`; 131 file, 1197 pass, 9 skip (`TZ=UTC`) |
| D1 | 4 kịch bản ngày, đúng giờ/người, không thiếu/trùng | Đạt *(fake)* | `src/jobs/day-scenarios.test.ts` (5 test), `src/jobs/schedule.test.ts` (15 test), `tests/uat/uat-01-the-check-in-0800.test.ts`, `uat-15-bao-cao-tuan.test.ts` |
| D2 | UAT #10 nghỉ cả ngày/nghỉ sáng | Đạt *(fake)* | `src/jobs/recipients.test.ts` (14 test), `tests/uat/uat-10-nghi-phep.test.ts` (6 test) |
| D3 | HR sửa `HR_Leaves`/`HR_Holidays` sau khi thẻ đã gửi | Đạt *(fake, qua cache thật)* | `src/jobs/rescan.test.ts` (8 test), `tests/uat/uat-10-nghi-phep.test.ts` |
| D4 | Gửi thẻ lỗi báo Admin | Đạt | `src/jobs/send.test.ts` (14 test) |
| D5 | Gửi bù sau restart | Đạt | `src/jobs/catch-up.test.ts` (9 test) |
| D7 | Chốt công tháng | Đạt | `src/jobs/month-close.test.ts` (7 test) |
| D8 (A) | `/xuatcong` 25 người × 1 tháng ≤ 15 s (kể cả `rescanLeaves` thật) | Đạt *(fake)* | `tests/uat/uat-16-xuat-cong.test.ts` (6 pass, 2 skip): ~110–150 ms trên bộ nhớ; **13 request Graph** trên `fake-site` (`tests/uat/xuatcong-fake-site.ts`, `tests/uat/README.md` mục 4) |
| D9 (A) | Stress 25 người / 25 lượt cùng 1 bản ghi | Đạt *(Graph giả + 412/429)* | `scripts/stress/stress.ts`, `scripts/stress/stress.test.ts`, `tests/uat/uat-07-stress-25-nguoi.test.ts` (5 seed pass, 1 skip E1b) |
| D10 | 16 file `tests/uat/` đủ và xanh | Đạt | `TZ=UTC pnpm vitest run tests/uat/`: **16/16 file, 76 pass, 9 skip** có lý do (`tests/uat/README.md` mục 1–2) |
| D6 | Chạy trọn 1 ngày 08:00–23:59 trên `HR-Portal-Dev` | Treo *(cần E1a, E1b, E3)* | Chờ Giai đoạn B (mục 7) |
| D8 (B), D9 (B) | Đo thời gian `/xuatcong` & stress trên SharePoint thật | Treo *(cần E1b)* | Chờ Giai đoạn B (mục 7) |

Việc lead đã hoàn tất cuối giai đoạn A:
- **Sửa design** (`docs/superpowers/specs/2026-11-25-hr-portal-design.md`): cập nhật mục 5, 6, 7, 8, 12 cho khớp Q2, Q4–Q6, Q8–Q9, Q11–Q22, Out chiều đóng `23:59`, tách hàng đợi `'rescan'`/`'jobs'` (4A), quy tắc duyệt giải trình ca `Out < In` (1A), và quy tắc ô `—` khi ngày lễ rơi ngoài `StartDate`–`EndDate`.
- **Phát hiện lệch design và việc đã xử lý theo module:**
  - `teams-bot`: sửa khung Out chiều đóng lúc `23:59` thay vì `24:00` (`src/bot/windows.ts`); sửa race "ngữ cảnh cũ" trong `writeDay` (`src/bot/day-write.ts`); nhật ký thẻ `REPORT` không lưu `sections` để không vượt `PAYLOAD_MAX_CHARS` (`src/bot/logging-card-sender.ts`); mở đường giải trình & duyệt ghi đè 2 mốc về giờ chuẩn cho ca `Out < In` (`src/bot/punches.ts`, `explanation.ts`, `views.ts`, `approval.ts` — quyết định 1A).
  - `jobs`: sửa race trong `refreshRecords` khi ngữ cảnh thay đổi giữa batch write (`src/jobs/refresh.ts`); đọc lại conversation trước khi gắn `personnelId` trong `linkConversations` (`src/jobs/rescan.ts`); bổ sung báo lỡ khung cho ngày làm việc liền trước ở `bootstrap` (`src/jobs/scheduler.ts`); tách hàng đợi `'rescan'` khỏi `'jobs'` (`src/jobs/scheduler.ts` — quyết định 4A).
- **Kích thước payload báo cáo 25 người xấu nhất** (`src/jobs/payload-size.test.ts` qua `encodeJson` thật, giới hạn `PAYLOAD_MAX_CHARS = 60_000` ký tự):
  - 0 đơn chờ, không ai cài app: Ngày **15.824** ký tự, Tuần **22.430** ký tự.
  - 1 đơn/người × 1 ngày (25 đơn chờ): Ngày **21.536** ký tự, Tuần **26.248** ký tự.
  - 3 đơn/người × 1 ngày (75 đơn chờ): Ngày **37.808** ký tự, Tuần **34.034** ký tự.
  - 5 đơn/người × 1 ngày, lý do 120 ký tự (125 đơn chờ): Ngày **63.703** ký tự *(vượt 60.000)*, Tuần **41.846** ký tự.
  - 5 đơn/người × tồn 5 ngày (625 đơn chờ): Ngày **255.223** ký tự *(vượt 60.000)*, Tuần **119.490** ký tự *(vượt 60.000)*.
  - Kết luận: đã bỏ `sections` khi lưu nhật ký thẻ `REPORT` trong `LoggingCardSender` (chốt 29/11/2026); toàn bộ 5 kịch bản đều ghi được nhật ký `Đã gửi` và gửi đủ nội dung tới người nhận. Cảnh báo gộp lỗi gửi 25 người × 4 thẻ (lỗi 2.000 ký tự/thẻ) bị cắt gọn dưới **10.000** ký tự và ghi nhật ký thành công.

## 9. Câu hỏi đã chốt

Anh trả lời ngày 29/11/2026, cả ba theo đề xuất của em. Đã ghi vào mục 2 (Q20, Q21, Q22).

1. Báo cáo vào ngày không làm việc và báo cáo tuần khi Thứ 6 là ngày lễ: Q20.
2. Thẻ `NO_LOGWORK` cho người check-out sau 18:00: Q21.
3. Thẻ ở trạng thái `Lỗi`: Q22.

Anh trả lời ngày 30/11/2026, đồng ý cả bốn đề xuất (1A–2A–3A–4A):

4. **Ca `Out < In` không có đường giải trình (1A):** mở đường giải trình `MISSING_PUNCH` cho ca `Out < In`; khi duyệt, ghi đè cả 2 mốc về giờ chuẩn ca (ghi log điều chỉnh cho mỗi mốc thay đổi).
5. **Khe race ở `linkConversations` (2A):** giữ nguyên, không thêm `mutateConversation` vào `src/shared/`.
6. **Mốc `23:59` ở hai nơi (3A):** giữ nguyên ở từng module, không gom về `src/shared/`.
7. **Hàng đợi `/xuatcong` và `tick` (4A):** tách hàng đợi `'rescan'` khỏi `'jobs'` trong `scheduler.ts` để `/xuatcong` không bị chặn bởi `tick`.

Còn mở: không.
