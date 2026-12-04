# P1 vòng 1: tổng hợp và quyết định của lead

Các quyết định ở đây đã được ghi vào design. Khi hai bên lệch nhau thì design thắng. File này giữ lý do và nguồn của từng quyết định, cùng chữ ký contract đã đóng băng cho P1 (phần D, H).

Nguồn: báo cáo vòng 1 của 5 teammate. Mã trong ngoặc là mã mục trong báo cáo của teammate (AR = attendance-rules, SP = sharepoint-store, TB = teams-bot, CU = clickup-logwork, RE = reports-export).

## A. Câu hỏi cho anh (nghiệp vụ, đổi thứ được build)

1. **Phút sau 17:30: làm bù và OT** (AR B3, B4, B5, B10c; TB contract #1)
2. **Cột `KL` và "công bị trừ" trong Excel** (AR 7.1, RE 3.7)
3. **Người duyệt: Admin duyệt thay Head, Admin nộp đơn, nhiều Admin** (TB P0 câu 1–2, TB 3.3)

### Anh đã chốt (25/11)

- **A1a Làm bù:** đo theo phút làm sau giờ kết thúc ca cuối, chỉ bù cho phần muộn được ân hạn (AR B3, B4).
- **A1b OT ngày thường:** OT = phần giao của [17:30, Out] với khung đã duyệt, không phụ thuộc nút đã bấm. Làm bù được trừ trước, phần còn lại mới là OT. OT cuối tuần là phần giao của [In, Out] với khung duyệt, không trừ nghỉ trưa (AR B5, B10a). Bỏ D11.
- **A1c OT duyệt sau:** vẫn tính, miễn đơn đã duyệt lúc tính lại (AR B10c).
- **A2 Cột KL:** chờ E5. Tạm thời: cột `KL` chỉ là ngày nghỉ KL thật, cột "Công bị trừ" riêng, "Tổng công thực tế" chưa trừ.
- **A3 Người duyệt:** Admin duyệt thay được mọi đơn đang chờ Head (`Approver` giữ là Head, `DecidedBy` là Admin). Đơn của Admin, kể cả `LATE_GRACE`, do CEO duyệt. Nhiều Admin: `Approver` là Admin `Active` có `PersonnelID` nhỏ nhất, trừ người nộp; Admin nào cũng bấm được.
- **C1, C2, C4, C6:** đồng ý.

Hệ quả em tự chốt:
- Thẻ Check-out chiều sau 18:00 có 2 nút: "Quên bấm" (ghi Out 17:30) và "Ghi giờ ra thực tế" (dùng cho làm bù và OT). Không còn nút OT riêng, vì OT suy từ dữ liệu và đơn có thể được duyệt sau.
- OT cuối tuần: đơn được duyệt sau `OTStart` mà trước `OTEnd` thì gửi thẻ In ngay lúc duyệt. Duyệt sau `OTEnd` thì không có mốc, OT = 0 trừ khi Admin `/chamcongho`.

## B. Ranh giới chéo module (lead chốt)

| # | Việc | Quyết định | Nguồn |
| :--- | :--- | :--- | :--- |
| B1 | Ai ghi `HR_Adjustment_Logs` | Nơi gọi (handler, job) gọi `logs.append` ngay sau `mutate`. Giá trị cũ lấy từ `current` của lần gọi `fn` cuối cùng. Process chết giữa 2 lần ghi thì mất dòng log, công không sai: chấp nhận, ghi vào design. `append` không tự thử lại khi gặp 5xx hoặc timeout (tránh log trùng), ném lỗi cho nơi gọi | SP 4, 6a; TB 6a |
| B2 | Log mấy dòng | Mỗi mốc giờ bị đổi 1 dòng. Không ghi log cho cột suy ra (status, code), `SourceAudit`, `Flags`. Sửa DoD `teams-bot` thành "mỗi mốc bị đổi đúng 1 dòng" | TB P0 câu 3 |
| B3 | Nhật ký thẻ `CARD` | `teams-bot` làm `LoggingCardSender` bọc ngoài `CardSender`: ghi `Đang gửi`, rồi `Đã gửi` hoặc `Lỗi`. Chống gửi trùng và gửi bù nằm ở `src/jobs/` | SP 6b; TB 6c |
| B4 | `AUTO_OUT_MORNING` | `teams-bot` làm trong cùng `mutate` của lượt bấm Check-in chiều, bằng hàm thuần `src/bot/punches.ts`. Chỉ áp khi In chiều do nhân viên tự bấm, có In sáng và chưa có Out sáng. `/chamcongho` và giải trình không kích hoạt. Domain không đọc `Flags` | TB 5#3, 6b; AR 6a |
| B5 | Ai đặt `LogworkStatus` | Hàm domain `logworkStatusOf`. `teams-bot` gọi lúc Check-out chiều và `[Tan ca sớm]` chiều (đọc lại `LogworkSource`), và khi đơn `NO_LOGWORK` được duyệt (`Đã giải trình`). Jobs gọi lúc 18:00 cho người chưa check-out | CU 5a; TB 6 |
| B6 | Bản ghi cho người không bấm | Jobs tạo hoặc làm mới bản ghi cho mọi người phải chấm công vào ngày làm việc, ở các mốc tính lại. Báo cáo không dựa vào việc bản ghi có tồn tại: duyệt theo nhân viên × ngày | AR 6c; RE 6a |
| B7 | Đơn giải trình tạo lúc nào | Lúc nhân viên bấm gửi. Thẻ 18:00 chỉ là thẻ, chưa có đơn. Hết hạn mà không nộp thì domain tự tính `Ro` từ hạn nộp. Trạng thái `Quá hạn` chưa dùng ở P1 | TB 3.7; AR C1; RE 3.9 |
| B8 | Phân loại một mốc In | Domain có `shiftLateMinutes`. `teams-bot` dùng để quyết có hỏi lý do muộn hay không, `reports-export` dùng cho On-time Rate | TB 5#2; RE C1; AR 6 |
| B9 | Ô `Chờ`, vi phạm, Repeat Violator | Domain có `describeDay` trả ô từng ca và danh sách vi phạm. `reports-export` không tự suy `Chờ` hay vi phạm | AR C3; RE 3.6, 3.8 |
| B10 | Giờ ca cho báo cáo | Không đổi `ReportContext`. `createReportBuilder({ rules, shifts })` nhận qua factory | AR C4; RE 2 |
| B11 | ClickUp lỗi trong báo cáo tuần | `getWeeklyTaskCounts` reject khi lỗi; jobs bắt và truyền `null`; `weekly()` hiện "không đọc được ClickUp" | CU 4; RE C2 |
| B12 | Unit khi đổi giữa tuần | `AttendanceRecord.unit` là Unit tại ngày đó, ghi lúc tạo, không ghi lại. Báo cáo xếp theo `record.unit`; ngày không có bản ghi dùng `Employee.unit` | RE 4 |
| B13 | `createdAt`/`updatedAt` | Repo thật ghi cột riêng `CreatedAt`/`UpdatedAt` từ `Clock`, không dùng `Created`/`Modified` của server, để chạy đúng với `DEV_CLOCK_START` | SP 5#2 |
| B14 | `ExportStore` | Trùng tên thì ném lỗi. `MonthlyExporter` đặt tên kèm giờ VN (`BangCong_2026-12_20261201-103000.xlsx`). `url` là `webUrl` của file, không tạo sharing link | SP 5#3, 6c; RE 2 |
| B15 | Quét lại nghỉ phép trước `/xuatcong` | Thêm kiểu `RescanLeaves = () => Promise<void>` vào `src/shared/`; jobs cài, `teams-bot` gọi | TB 5#6 |
| B16 | Thẻ sau khi bấm | Trả thẻ mới trong invoke, đồng thời update message gốc (`replyToId`) để mọi client và mọi Admin trong group cùng thấy | TB phát hiện 1 |
| B17 | Manifest Teams | `teams-bot` sở hữu thêm `appPackage/` | TB 3.11 |
| B18 | Dependency | Lead thêm cùng lúc khi sửa contract: `exceljs`, `@azure/identity`, `@microsoft/teams.apps` và `@microsoft/teams.cards` 2.2.1 | RE, SP, TB |

## C. Biên nghiệp vụ lead tự chốt (anh xem lại)

| # | Biên | Chốt | Nguồn |
| :--- | :--- | :--- | :--- |
| C1 | Làm tròn giây | Làm tròn xuống theo phút: 08:15:59 đúng giờ, 08:16:00 muộn 16 phút. Về sớm cũng vậy | AR B1 |
| C2 | Muộn rồi ca thành `Ro` | Không cộng phút muộn vào lũy kế, vì đã mất 0.5 công (tránh phạt 2 lần) | AR B2 |
| C3 | Logwork và công | Logwork không bao giờ đổi công. Ca đang chờ đơn `NO_LOGWORK` không ghi `Chờ`. Vi phạm thiếu logwork khi `LogworkRequired`, trạng thái `Không`, và đơn bị từ chối hoặc hết hạn không nộp | AR B6 |
| C4 | HR xóa nghỉ phép sau hạn giải trình | Ca trống chuyển `Ro` ngay | AR B7 |
| C5 | Ngoài `StartDate`–`EndDate`, hoặc `AttendanceRequired = Không` | Mọi trường rỗng, không tính `Ro` | AR B8 |
| C6 | Thứ tự ưu tiên | Ngày lễ > nghỉ phép > mốc giờ. Hai dòng nghỉ trùng 1 ca: KL > Ô > P, và hiện ở "Lỗi dữ liệu" | AR B9 |
| C7 | OT cuối tuần, lễ | Phần giao của [In, Out] với khung duyệt, không trừ nghỉ trưa. Thiếu mốc thì OT = 0, không bắt giải trình | AR B10a,b |
| C8 | `DailyCode` | Hai ca cùng mã thì ghi mã đó; khác mã thì `0.5A+0.5B` theo thứ tự X, P, Ô, KL, L, Ro; một ca chưa có mã thì `0.5A` | AR 2.2 |
| C9 | `LATE_GRACE` chờ lúc 23:59 | Không xử lý riêng. Nút "Làm bù" hiện khi đơn đang chờ hoặc đã duyệt; Admin duyệt muộn thì tính lại | AR 4 |
| C10 | Hỏi lý do muộn | Chỉ hiện ô lý do khi còn đủ điều kiện ân hạn; không đủ thì thẻ nói lý do. Có `LATE_NOTICE` thì tạo `LATE_GRACE` ngay. Để trống thì không tạo đơn | TB 3.4 |
| C11 | Duyệt `LATE_GRACE` khi tuần đã dùng ân hạn | Chặn nút Duyệt, nói lý do; vẫn cho Từ chối | TB 3.8 |
| C12 | `/baomuon` | Nhận tới khi người đó check-in ca đó | TB 3.5 |
| C13 | `/chamcongho` | Chọn 1 trong 4 mốc. "Toàn bộ công ty" chỉ áp cho người `Active` và `AttendanceRequired`, bỏ ca đang nghỉ, từ chối ngày lễ và cuối tuần | TB 3.1, 3.2 |
| C14 | HR sửa tay `HR_Attendance_Records` | Không hỗ trợ: cột tính toán bị bot ghi đè, sửa tay không có log. Sửa mốc thì dùng `/chamcongho` | SP 3.6 |
| C15 | ClickUp không có task nào | `Không`. Task gần giống tên mà không khớp mẫu thì `Lỗi đọc`. Có dòng ở bất kỳ task nào thì `Có` | CU 3.2, 3.3 |
| C16 | Dòng logwork thiếu `(Status: ...)` | Vẫn tính là có logwork, không đếm Done/In Progress | CU 3.6 |
| C17 | Gộp dòng trùng | Khóa gồm task + hạng mục + nội dung; mới nhất theo (ngày, giờ). "Task Done" là số dòng logwork sau gộp | CU 3.7, 3.10 |
| C18 | Attendance Rate | Mẫu số = ca theo lịch trừ P, Ô, L và trừ ca đang mở; `KL`, `Ro`, `Chờ giải trình` vẫn trong mẫu số. Ca đang mở hiện riêng | RE 3.1 |
| C19 | On-time Rate | Mọi mốc In có mặt, mọi nguồn | RE 3.2 |
| C20 | Xu hướng tuân thủ (CEO tuần) | On-time Rate so tuần trước, chênh dưới 0,5 điểm là "Ổn định" | RE 3.11 |
| C21 | Điểm nóng | Đúng 3 quy tắc ở design 11 | RE 3.10 |
| C22 | "Chưa cài bot" | Mọi người `Active` chưa có conversation, kèm cờ `AttendanceRequired` | RE 3.14 |
| C23 | Dữ liệu HR nhập sai | Bỏ dòng sai, ghi cảnh báo vào log của service; không làm hỏng cả list. Không hiện trong báo cáo (dataset không còn dòng đó) | SP 3.5 |

## D. Đổi contract (một đợt, lead làm trước vòng 2 code)

1. `AttendanceRules.shiftLateMinutes(workDate, shift, punchIn, shifts): number` (0 là đúng giờ).
2. `DayInput.holiday: Holiday | null` → `holidays: LocalDate[]` (phủ `workDate` tới `workDate + 31`).
3. `GraceCheckInput` thêm `workDate`; domain tự lọc tuần Thứ 2–CN và loại đơn.
4. `AttendanceRules.describeDay(input: DayInput): DayDetail`, kèm `ShiftCell`, `Violation`, `ShiftDetail`, `DayDetail`.
5. `AttendanceRules.logworkStatusOf(employee, daily: DailyLogwork | null, leaves, requests): LogworkStatus`.
6. `ReportBuilder.weekly(..., taskCounts: WeeklyTaskCounts | null)`; comment `getWeeklyTaskCounts` reject khi lỗi.
7. `BotStateRepo.getConversation(aadObjectId): Promise<ConversationEntry | null>` (và fake).
8. `RescanLeaves` trong `src/shared/ports/`.
9. Comment: `mutate` (lần gọi `fn` cuối là bản bị thay), `ExportStore.save` (trùng tên ném lỗi; `url` là link mở bằng quyền thư viện).
10. Bảng cột → trường: `createdAt` ← `CreatedAt`, `updatedAt` ← `UpdatedAt` (cột riêng).
11. Tùy câu hỏi A1: nếu không suy từ dữ liệu thì thêm `AttendanceFlag` `CHECKOUT_COMPENSATION`, `CHECKOUT_OT`.

## E. Việc bên ngoài cần báo

- **E1b:** xin role `fullcontrol` trên `HR-Portal-Dev` cho lúc provisioning (role `write` có thể không tạo được list; chưa xác minh). Đặt Regional Settings của site là UTC+07:00 (cột Date-only).
- **E3:** xác nhận gói ClickUp (100 request/phút chỉ đúng với Free, Unlimited, Business).
- **E4:** lấy task mẫu ở dạng JSON thô từ API, không copy từ giao diện. Hỏi Tech công cụ sinh task có đánh số tuần ISO không: 28/12/2026–03/01/2027 là **W53**, ngay sau go-live.
- **UAT #9:** `uat-qa` cần kịch bản có lý do rồi bị từ chối (không lý do thì không có đơn để từ chối).

## G. Ranh giới bổ sung (lead chốt sau khi soát)

| # | Việc | Quyết định |
| :--- | :--- | :--- |
| G1 | `OT_PUNCH` | Thuộc P1 của `teams-bot`: thẻ, handler (In ghi `inMorning`, Out ghi `outAfternoon`). `CardSender` thật dựng đủ 8 loại thẻ |
| G2 | Dữ liệu nền trên đường bấm | Handler đọc qua repo như bình thường. Ở P2, lead bọc `EmployeeRepo`, `HolidayRepo`, `LeaveRepo`, `BotStateRepo.getConversation` bằng decorator cache, làm mới theo vòng polling 5 phút (design 5). `RequestRepo` và `AttendanceRepo` luôn đọc thật. Module P1 không tự cache |
| G3 | `logs.append` lỗi sau khi `mutate` xong | Lượt bấm vẫn thành công, thẻ vẫn cập nhật. Handler ghi log lỗi và gửi `ADMIN_ALERT` (best-effort, lỗi gửi thì bỏ qua) |
| G4 | Báo Admin khi `Lỗi đọc` (design 10) | Jobs (lead) gửi 1 `ADMIN_ALERT` gộp lúc 18:00, liệt kê mọi bản ghi `LogworkStatus = Lỗi đọc` trong ngày. Handler không tự báo |
| G5 | Cửa sổ ngày lễ | Một con số: `DayInput.holidays` chứa mọi ngày lễ trong [`workDate`, `workDate + 31`]. Cửa sổ của báo cáo lấy ngày lễ tới `date + 31` |
| G6 | Mục không liệt kê ở đây | Đề xuất của teammate được giữ nguyên. Gồm: AR B11, B12; TB 3.9, 3.10; CU 3.1, 3.4, 3.5, 3.8, 3.9; RE 3.3–3.5, 3.12–3.16; SP 3.1–3.4, 3.7, 3.8 |
| G7 | Chữ ký ở mục D | Đóng băng cho vòng 2. Teammate chỉ xin đổi khi chữ ký chặn việc của mình |

## H. Chữ ký chính xác (D1, D4, D5)

```ts
// D1
shiftLateMinutes(workDate: LocalDate, shift: ShiftName, punchIn: Date, shifts: ShiftConfig): number; // 0 = đúng giờ

// D4
export type ShiftCell = 'X' | 'P' | 'Ô' | 'KL' | 'L' | 'Ro' | 'Chờ' | '—' | null; // null: ca đang mở hoặc chưa tới
export type Violation = 'LATE_NOT_GRACED' | 'EARLY_LEAVE' | 'MISSING_DATA' | 'NO_LOGWORK';
export interface ShiftDetail { cell: ShiftCell; lateMinutes: number; earlyMinutes: number; graced: boolean; violations: Violation[] }
export interface DayDetail { morning: ShiftDetail; afternoon: ShiftDetail; dayViolations: Violation[]; otDayType: OtDayType | null }
describeDay(input: DayInput): DayDetail;

// D5
logworkStatusOf(input: { employee: Employee; daily: DailyLogwork | null; leaves: Leave[]; requests: HrRequest[] }): LogworkStatus;
```

## I. Ví dụ dùng cho câu hỏi A1

- **Làm bù:** sáng muộn 20 phút (có ân hạn), chiều muộn 16 phút (In 13:46, không ân hạn), Out 17:50. Đo theo 480 phút: lũy kế 32 (16 phút chiều bị tính 2 lần). Đo theo phút sau ca cuối, chỉ bù phần được ân hạn: lũy kế 16. (Lúc hỏi anh, ví dụ ghi "muộn 15 phút", nhưng 13:45 vẫn là đúng giờ nên muộn ít nhất là 16.)
- **Làm bù khi nghỉ nửa ngày:** sáng muộn 20 (có ân hạn), chiều nghỉ P, ở lại tới 12:20. Đo theo 480 phút: không bao giờ đủ, luôn cộng 20. Đo theo phút sau ca cuối: lũy kế 0.
- **OT ngày thường:** duyệt 18:00–20:00, Out 19:00. Theo chữ design (`Out − 17:30`): 90 phút. Phần giao với khung duyệt: 60 phút. Duyệt từ 17:30, Out 17:45 bằng nút thường: chữ design ra 0 (phải chọn OT sau 18:00), phần giao ra 15.

## J. Vòng 2: lead duyệt plan (25/11)

**Chấp nhận các giả định mới của teammate:**
- `attendance-rules` G1–G8, cộng thêm "Out sớm hơn In đi theo luồng thiếu mốc". Đã ghi vào design mục 7 và mục 10. Mục DoD "biên mơ hồ đã chốt và ghi vào design" của `attendance-rules` coi là đạt.
- `teams-bot` giả định 1–9. C9 ("nút Làm bù hiện khi đơn chờ hoặc đã duyệt") được thay bằng 2 nút sau 18:00. Giả định 2, 3 (giới hạn ngày của các lệnh) đã ghi vào design mục 9.
- `reports-export` giả định 1–9.
- `clickup-logwork` giả định 1–9.
- `sharepoint-store`: các giả định ở cuối plan. Tên test viết **tiếng Việt**, cho thống nhất với `src/shared/`.

**Sửa thêm trong lúc duyệt:**
- Ví dụ làm bù ở design mục 7: chiều muộn 16 phút (In 13:46), lũy kế 16 so với 32.
- Design mục 5: hàm `fn` của `mutate` phải đặt giá trị tuyệt đối.
- Design mục 13: thêm điểm lệch 14–18 so với spec gốc.
- Roadmap: DoD UAT #8 đổi thành "làm bù đủ 20 phút sau ca cuối".

**Việc lead nhận cho P2 (`src/jobs/` và phần ghép):**
- Decorator cache cho `EmployeeRepo`, `HolidayRepo`, `LeaveRepo`, `BotStateRepo.getConversation` **và `listConversations`**, làm mới theo vòng quét 5 phút.
- Cài `RescanLeaves`.
- `ADMIN_ALERT` gộp lúc 18:00 cho các bản ghi `Lỗi đọc`.
- Tạo hoặc làm mới bản ghi cho người chưa bấm, ở các mốc tính lại: 12:00, 13:30, 17:30, 18:00, 23:59, và 10:00 cho ngày vừa qua hạn giải trình.
- Chống gửi trùng và gửi bù thẻ dựa trên nhật ký thẻ.
- Gọi `getWeeklyTaskCounts`; bắt lỗi thì truyền `null` cho báo cáo tuần.
- Đơn OT cuối tuần được duyệt trong khung giờ: thẻ In do handler duyệt của `teams-bot` gửi; job không gửi lại.
- Gửi thẻ `OT_PUNCH` Out lúc `OTEnd` (sau khi ghép P1: handler duyệt chỉ gửi thẻ In).
- Cập nhật `personnelId` của conversation theo UPN, cho người cài app trước khi HR nhập hoặc sửa email. Thiếu bước này thì người đó bấm thẻ được nhưng không nhận thẻ bot gửi chủ động.
- Job chốt công và `/xuatcong` gặp `ExportNameConflictError` thì báo lỗi cho người gọi, không thử lại ngay.

**Trước khi teammate code (lead):** sửa `src/shared/` theo D1–D10 kèm fake `getConversation`; thêm dependency `exceljs`, `@azure/identity`, `@microsoft/teams.apps` và `@microsoft/teams.cards` 2.2.1; cập nhật bảng cột → trường và bảng interface của P0.

## K. Kết quả DoD P1 (lead)

Kiểm tra ngày 26/11/2026 ở commit `7cdbd37` trên nhánh `claude/hr-bot-roadmap-p1-e3c11f`, trên bản clone mới (`git clone` rồi `pnpm install --frozen-lockfile`), chạy bằng Node 26.11.1. Chưa chạy lại bằng Node 24 như `.nvmrc`.

**Ghép nhánh:** 5 nhánh cắt từ `b8560b4`, ghép bằng `--no-ff` theo thứ tự `attendance-rules-p1`, `sharepoint-store-p1`, `clickup-logwork-p1`, `reports-export-p1`, `worktree-agent-a35568b49d6ec49db` (teams-bot). Không có xung đột. Sau đó `reports-export` fast-forward lên nhánh ghép để làm Task 18, rồi lead fast-forward lại.

**DoD chung (roadmap mục 3)**
- [x] **Đạt.** Test, typecheck, lint sạch trên repo vừa clone. `pnpm test` cho `Test Files 100 passed (100)`, `Tests 912 passed (912)`. `pnpm typecheck` và `pnpm lint` không báo lỗi.
- [x] **Đạt.** Test xanh với `TZ=UTC` (script `test` đặt sẵn). Chạy lại với `TZ=America/Los_Angeles`: 911/912 pass. Test duy nhất fail là `src/shared/smoke.test.ts`, vốn cố ý kiểm `TZ=UTC`.
- [x] **Đạt.** Không có test bị skip: `grep -rnE "\.(skip|todo|only)\(" src scripts tests` không ra dòng nào; không có `skipIf`/`runIf`. Test `parser.test.ts › mẫu thật` chạy trên 0 file cho tới khi có E4, lý do ghi ngay tại chỗ. Diff `b8560b4..HEAD` không thêm `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`, và không đổi cấu hình eslint, tsconfig, vitest.
- [x] **Đạt.** Không có secret: `git grep` mẫu khóa, token, mật khẩu trên toàn repo (trừ test) không ra dòng nào; không commit file `.env`. Biến môi trường đọc ở `src/main.ts`, `src/bot/dev/run-dev.ts` (qua `loadConfig`), `scripts/provision/*.ts`, `src/integrations/clickup/smoke.ts` đều có trong `.env.example`.
- [x] **Đạt.** Design đã sửa ở mọi chỗ code làm khác: commit `c3104a5` và commit ghi kết quả này (mục 6, 7, 8, 9, 10, 11) cùng phần F ở trên. `GLOSSARY.md` mục "Làm bù" sửa theo A1a (`b47eb0d`). Phần này thay cho các dòng "design: chưa làm / chuyển lead" trong plan của `clickup-logwork`, `sharepoint-store`, `reports-export`.
- [x] **Đạt.** Plan của cả 5 module có phần "Kết quả DoD" kèm bằng chứng.

**DoD P1 (roadmap mục 5)**
- [x] **Xong có điều kiện.** Cả 5 module đạt DoD, chỉ còn các mục treo:
  - `attendance-rules`: đạt hết.
  - `sharepoint-store`: provisioning chạy 2 lần và smoke test trên `HR-Portal-Dev` *(cần E1b)*.
  - `teams-bot`: chạy thật trên "HR Portal (Dev)" *(cần E1a)*. Còn thiếu 2 file icon trong `appPackage/`.
  - `clickup-logwork`: parser trên task thật *(cần E4)*, smoke test token thật *(cần E3)*.
  - `reports-export`: tên và thứ tự cột Excel *(cần E5)*. Task 18 kiểm bằng domain thật đã đạt (`a6209e9`).
- [x] **Đạt.** Lead đã ghép code của 5 module và đạt DoD chung trên toàn repo.

**Sửa của lead khi ghép:** `ExportNameConflictError` chuyển vào `src/shared/ports/export-store.ts` (`7abf9e3`); `InMemoryExportStore` reject khi trùng tên; comment `HrRequest.createdAt` theo D10.

**Trước khi vào P2** (roadmap mục 1): go/no-go ở P0 đạt (E1a), có E1b và E3, và làm xong các mục treo vì E1b, E3.

## F. Sửa design (lead, sau khi anh chốt A)

- Mục 5: B1, B3, B16, B6.
- Mục 6: index thêm `HR_Adjustment_Logs.At`, `HR_Leaves.Date`, `HR_Holidays.Date`, `HR_Portal_State.Kind`/`WorkDate`; unique `Title` của `HR_Requests`, `HR_Portal_State`, unique `PersonnelID` và `Email`; `Unit` là Text; `Title` không bắt buộc ở list HR nhập; `CreatedAt`/`UpdatedAt`; `record.unit` là bản chụp; tên cột `HR_Adjustment_Logs`; sửa bảng bị vỡ ở dòng `HR_Exports`; `SourceAudit` multi-choice có thể phải tạo tay.
- Mục 7: C1–C9, câu A1.
- Mục 8: B4, C10.
- Mục 9: câu A3, B2, B7, C11–C13.
- Mục 10: C15–C17, tìm task lọc tên phía client.
- Mục 11: C18–C22.
- Mục 12: câu A2, tên file, ô cuối tuần và ngày tương lai trong `Chi_Tiet_Thang` (chờ E5).
- Mục 14: E1b role và múi giờ site.
- Roadmap: DoD `teams-bot` "mỗi mốc bị đổi đúng 1 dòng"; E1b.
