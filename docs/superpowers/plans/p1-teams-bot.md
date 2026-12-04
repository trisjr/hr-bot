# P1 `teams-bot`: Implementation Plan

> Cách thực thi do anh chọn lúc duyệt plan. Các bước dùng checkbox (`- [ ]`) để đánh dấu tiến độ.

**Goal:** Dựng phần Teams của HR Portal trong `src/bot/`, `src/cards/` và `appPackage/`:
- 4 thẻ chấm công và thẻ OT cuối tuần, dùng `Action.Execute`.
- Thẻ giải trình, thẻ duyệt đơn, thẻ báo cáo và thẻ thông báo.
- 4 lệnh `/baomuon`, `/dangkyot`, `/chamcongho`, `/xuatcong`.
- Sự kiện cài app, `CardSender` thật và `LoggingCardSender`.

Tất cả chạy đúng trên fake, đạt DoD `teams-bot` ở roadmap mục 5.

**Architecture:**
- `src/cards/` gồm các hàm thuần: nhận view model, trả JSON Adaptive Card 1.5, kiểu `IAdaptiveCard` của `@microsoft/teams.cards`.
- `src/bot/` gồm handler nhận `BotDeps` (repo, `AttendanceRules`, `LogworkSource`, `CardSender`, `Clock`, ...) và trả `CardResult`.
- Mọi lần ghi chấm công đi qua `writeDay`. Trong một `mutate` duy nhất, `writeDay` ghi mốc bằng `applyPunch` thuần rồi ghép kết quả `computeDay`. Sau đó `writeDay` ghi `HR_Adjustment_Logs`.
- Chỉ `src/bot/app.ts` import `@microsoft/teams.apps`. File này ghép `install.add`, `card.action` và `message` vào handler, rồi update message gốc (`replyToId`) sau mỗi lượt bấm.

**Tech Stack:** TypeScript (strict), vitest, zod, `@microsoft/teams.apps` và `@microsoft/teams.cards` 2.2.1. Lead thêm 2 gói này vào `package.json` (B18). Đây là bản `latest` trên npm ngày 25/11/2026, và đã đối chiếu với file `.d.ts` của đúng bản này.

**Spec:**
- [design](../specs/2026-11-25-hr-portal-design.md): mục 5, 7 (OT cuối tuần), 8, 9, 10 (ai đặt `LogworkStatus`), 11 (nơi nhận báo cáo).
- [roadmap](2026-11-25-hr-portal-roadmap.md): mục 3 (DoD chung) và mục 5 phần `teams-bot`.
- [Quyết định vòng 1](p1-decisions.md): các phần "Anh đã chốt", B, C, D, G, H.
- [Plan `attendance-rules`](p1-attendance-rules.md): chữ ký `GraceCheckInput`, `logworkStatusOf`, và các giả định G1, G5, G8 của module đó.
- [team-conventions](../../agents/team-conventions.md), [GLOSSARY.md](../../../GLOSSARY.md).

**Điều kiện trước khi code:** lead đã đưa vào `src/shared/` các thay đổi sau:
- D1 `shiftLateMinutes`.
- D3 `GraceCheckInput.workDate`.
- D5 `logworkStatusOf`.
- D2 `DayInput.holidays: LocalDate[]`.
- D7 `BotStateRepo.getConversation`, cùng bản fake.
- D8 `RescanLeaves`.
- D9 các comment.
- B18 dependency.

Task 1–4 và Task 7 không phụ thuộc vào các thay đổi này, nên làm trước được.

## Global Constraints

- **Handler không chứa quy tắc tính công.** Số phút, trạng thái ca, điều kiện ân hạn và `LogworkStatus` đều lấy từ `AttendanceRules`. Bot chỉ giữ 3 thứ:
  - khung bấm (`windows.ts`);
  - cách ghi mốc (`punches.ts`, gồm `AUTO_OUT_MORNING`, theo B4);
  - bảng người duyệt (`approver.ts`).
- Mỗi lượt xử lý đọc `deps.clock.now()` đúng 1 lần ở đầu, rồi truyền `now` xuống. `fn` truyền cho `mutate` phải thuần: không đọc clock, không I/O, không sửa `current`.
- Mọi lần ghi `HR_Attendance_Records` đi qua `writeDay`. Không handler nào gọi thẳng `attendance.mutate`.
- Log điều chỉnh (B1, B2) ghi đúng 1 dòng cho mỗi mốc giờ bị đổi. Không ghi log khi nhân viên tự bấm, không ghi cho cột suy ra, `SourceAudit` hay `Flags`. `OldValue`/`NewValue` là `toISOString()` (UTC). `append` lỗi thì lượt bấm vẫn thành công và gửi `ADMIN_ALERT` theo kiểu best-effort (G3).
- Đọc dữ liệu nền thẳng qua repo, không tự cache (G2).
- Ranh giới import:
  - `src/cards/` không import `src/bot/`, và chỉ `import type` từ `@microsoft/teams.cards`.
  - `src/bot/` import `@microsoft/teams.apps` chỉ ở `app.ts` và `dev/run-dev.ts`.
- Thẻ có `version: '1.5'`. Câu chữ hiển thị viết tiếng Việt. Identifier tiếng Anh theo GLOSSARY.
- Domain trong test là `StubRules` (Task 5): chỉnh được giá trị trả về và ghi lại lượt gọi. Lý do:
  - `src/domain/` được viết song song.
  - Test của bot kiểm tra việc điều phối (gọi đúng hàm, đúng tham số, ghi đúng kết quả), không kiểm tra quy tắc.
  - Ghép với `attendanceRules` thật làm ở P2 và `tests/uat/`. Dev runner (Task 18) dùng bản thật nếu đã có.
- Ngày test mặc định là 2026-12-07 (Thứ 2). Giờ viết bằng `vn('2026-12-07', '08:05')`. Test chạy với `TZ=UTC`.
- Người trong fixture:

| PersonnelID | Role | Unit | Ghi chú |
| :--- | :--- | :--- | :--- |
| TNM001 | Member | Ocean | `clickUpUserId = 'cu1'` |
| TNM002 | Member | không có | |
| TNM003 | Member | Pixel | Pixel có 2 Head |
| TNM010 | Head | Ocean | |
| TNM011, TNM012 | Head | Pixel | |
| TNM020, TNM021 | Admin | | |
| TNM030 | CEO | | `attendanceRequired = false` |

## Review Focus

Năm tình huống dễ hỏng nhất, mỗi tình huống có test ở task sở hữu code:

1. **`fn` của `mutate` bị gọi lại khi repo thử lại.** Log phải lấy theo lần gọi cuối, không trùng, không lệch giá trị cũ. Test ở Task 5: `writeDay: fn bị gọi 2 lần thì log lấy theo lần cuối`.
2. **Khung bấm tính theo `workDate` của thẻ, dạng nửa mở.** Thẻ hôm qua bấm lúc 00:10 hôm nay phải hết hạn. Bấm đúng 12:00 vào thẻ Check-in sáng cũng hết hạn. Test ở Task 2.
3. **Data trên thẻ bị sửa.** `personnelId` trong action data khác người bấm thì từ chối và không ghi gì. Test ở Task 16: `routeAction: data của người khác thì từ chối, không ghi`.
4. **Bấm đúp đồng thời.** Hai lượt Check-in song song cho ra 1 mốc In, 0 dòng log, và cả hai đều trả thẻ đã check-in. Test ở Task 9.
5. **Hai Admin cùng bấm Duyệt 1 đơn.** Đơn chỉ được quyết 1 lần, mốc chỉ được điền 1 lần, log không trùng, người bấm sau thấy "đã duyệt bởi …". Test ở Task 12.

---

## Bảng DoD → task → test

| DoD `teams-bot` (roadmap mục 5) | Task | Test |
| :--- | :--- | :--- |
| Mọi thẻ và mọi nhánh ở design mục 8 có test cho handler | 8, 9, 10 | Bảng "thẻ × nhánh" ở dưới |
| UAT #2: lượt bấm đầu tạo bản ghi, các lượt sau cập nhật đúng bản ghi đó | 9 | `UAT #2: lượt bấm đầu tạo bản ghi, lượt sau cập nhật đúng bản ghi đó` |
| Bảng người duyệt ở mục 9 có test cho cả 4 dòng | 4 | `dòng 1: LATE_GRACE về Admin`, `dòng 2: MISSING_PUNCH, NO_LOGWORK, OT về Head của Unit`, `dòng 3: đơn của Head về Admin`, `dòng 4: đơn của Admin về CEO` |
| 4 lệnh có test; `/chamcongho` và `/xuatcong` từ chối người không phải Admin; `/chamcongho` từ chối khi thiếu lý do | 13, 14, 15 | `/baomuon: lưu LATE_NOTICE Đã ghi nhận, Approver trống, không gửi thẻ duyệt`, `/dangkyot: tạo OT Chờ duyệt, approver Head TNM010, gửi thẻ duyệt`, `/chamcongho: Member bị từ chối`, `/chamcongho: thiếu lý do bị từ chối`, `/xuatcong: Head bị từ chối, exporter không được gọi`, `/xuatcong: trả lời Đang tạo trước, quét lại nghỉ phép trước khi xuất, rồi gửi link` |
| `/chamcongho` có test cho 2 chế độ | 14 | `toàn bộ công ty chỉ điền mốc trống`, `1 nhân viên ghi đè mốc đã có` |
| Log: đúng 1 dòng cho mỗi mốc giờ bị đổi, kèm giá trị cũ và mới | 14, 12, 9 | `/chamcongho 1 nhân viên: 1 dòng có giá trị cũ`, `duyệt MISSING_PUNCH thiếu 1 mốc: 1 dòng`, `duyệt MISSING_PUNCH thiếu 2 mốc: 2 dòng`, `AUTO_OUT_MORNING: có In sáng, thiếu Out sáng thì điền 12:00, cờ, Tự điền, 1 dòng log BOT` |
| Chạy thật trên "HR Portal (Dev)" qua tunnel | 18 | **Treo *(cần E1a)***. Các bước chạy thật ở Task 18 |
| DoD chung (roadmap mục 3) | 19 | `pnpm test`, `pnpm typecheck`, `pnpm lint` |

## Bảng thẻ × nhánh → test

| Thẻ | Nhánh | Task | Test |
| :--- | :--- | :--- | :--- |
| Check-in sáng | Bấm trong khung, đúng giờ | 9 | `Check-in sáng đúng giờ: ghi In, thẻ đã check-in có nút Tan ca sớm` |
| | Muộn, còn đủ điều kiện ân hạn | 7, 8, 9 | `punch.test.ts` › `muộn còn ân hạn: thẻ có ô lý do`, `muộn: ghi In trước rồi mới hỏi lý do`; `late.test.ts` › `decideLatePrompt: muộn còn ân hạn trả askReason` |
| | Muộn từ 30 phút | 8, 9 | `punch.test.ts` › `muộn không đủ điều kiện vì quá 30 phút: thẻ nói lý do`; `late.test.ts` › `decideLatePrompt: quá 30 phút trả ineligible TOO_LATE` |
| | Muộn, tuần đã dùng ân hạn | 8, 9 | `punch.test.ts` › `muộn không đủ điều kiện vì tuần đã dùng: thẻ nói lý do`; `late.test.ts` › `decideLatePrompt: tuần đã dùng ân hạn trả ineligible WEEK_USED` |
| | Có `LATE_NOTICE` | 8, 9 | `punch.test.ts` › `có LATE_NOTICE rồi bấm muộn: tạo LATE_GRACE PreNotified ngay lúc bấm, gửi thẻ duyệt cho Admin, thẻ không hỏi lý do`; `late.test.ts` › `có LATE_NOTICE: tạo LATE_GRACE PreNotified, gửi thẻ duyệt cho Admin` |
| | Gửi lý do | 8 | `gửi lý do: tạo LATE_GRACE, gửi thẻ duyệt cho Admin` |
| | Lý do để trống | 8 | `lý do để trống: không tạo đơn` |
| | `[Tan ca sớm]` | 9 | `Tan ca sớm sáng: ghi Out sáng bằng giờ bấm` |
| | Ngoài khung | 9 | `Check-in sáng lúc 12:00: thẻ Đã hết hạn, không ghi` |
| | Bấm lại | 9 | `bấm lại Check-in: không đổi mốc, không thêm log` |
| Check-out sáng | Trong khung | 9 | `Check-out sáng: ghi Out sáng` |
| | Ngoài khung | 9 | `Check-out sáng lúc 13:30: hết hạn` |
| Check-in chiều | Đúng giờ hoặc muộn | 9 | `Check-in chiều gọi shiftLateMinutes với ca Chiều` |
| | Muộn (sau 13:45) | 9 | `Check-in chiều muộn lúc 14:00: ghi In chiều, thẻ hỏi lý do cho ca Chiều` |
| | Ngoài khung (từ 17:30) | 9 | `Check-in chiều lúc 17:30: thẻ Đã hết hạn, không ghi, không tự điền Out sáng` |
| | `AUTO_OUT_MORNING` | 9 | `AUTO_OUT_MORNING: có In sáng, thiếu Out sáng thì điền 12:00, cờ, Tự điền, 1 dòng log BOT` |
| | Không có In sáng | 9 | `không có In sáng thì không tự điền` |
| | `[Tan ca sớm]` ca chiều | 9 | `Tan ca sớm chiều: ghi Out chiều, đọc logwork, đặt LogworkStatus` |
| Check-out chiều | Logwork Có | 7, 9 | `punch-cards.test.ts` › `thẻ 17:30 có logwork liệt kê các dòng`; qua handler: `punch.test.ts` › `Check-out chiều 17:45: Out 17:45, LogworkStatus từ logworkStatusOf, ClickUpTasks` |
| | Logwork Không | 7, 10 | `punch-cards.test.ts` › `thẻ 17:30 không có logwork: cảnh báo và nút Kiểm tra lại`; qua handler: `logwork.test.ts` › `Kiểm tra lại: đọc lại LogworkSource, trả thẻ mới, không ghi bản ghi` (thẻ đầu có CẢNH BÁO) |
| | Logwork Lỗi đọc | 7, 9 | `punch-cards.test.ts` › `thẻ 17:30 lỗi đọc: không cảnh báo vi phạm`; qua handler: `punch.test.ts` › `ClickUp lỗi khi Check-out: vẫn ghi Out, daily truyền cho domain là Lỗi đọc, không gửi ADMIN_ALERT` |
| | `[Kiểm tra lại]` | 10 | `Kiểm tra lại: đọc lại LogworkSource, trả thẻ mới, không ghi bản ghi` |
| | 17:30–18:00 | 9 | `Check-out chiều 17:45: Out 17:45, LogworkStatus từ logworkStatusOf, ClickUpTasks` |
| | Sau 18:00, bấm nút thường | 9 | `sau 18:00 bấm Xác nhận: không ghi, trả thẻ 2 nút` |
| | "Quên bấm" | 9 | `Quên bấm: Out 17:30` |
| | "Ghi giờ ra thực tế" | 9 | `Ghi giờ ra thực tế: Out bằng giờ bấm` |
| | Ngoài khung | 9 | `thẻ Check-out chiều hôm qua bấm lúc 00:10: hết hạn` |
| OT cuối tuần (G1) | In trong khung | 10 | `OT In trong khung: ghi inMorning` |
| | Out trong khung | 10 | `OT Out: ghi outAfternoon` |
| | Ngoài khung | 10 | `OT ngoài khung: hết hạn` |
| | Đơn chưa duyệt | 10 | `OT đơn chưa duyệt: từ chối` |
| Mọi thẻ | Người khác bấm | 16 | `routeAction: data của người khác thì từ chối, không ghi` |
| Mọi thẻ | Thẻ đổi trên mọi client (B16) | 16 | `respondToAction: kết quả thẻ thì update message gốc` |
| Mọi thẻ | Handler ném lỗi | 16 | `respondToAction: handler ném lỗi (ghi SharePoint lỗi): log, chỉ báo người bấm, không update thẻ` |

---

## File Structure

```text
src/cards/common.ts              Card, card(), execute(), formatTime/Date, renderNotice, renderExpired
src/cards/action-data.ts         ActionData (zod), PunchSlot, parseActionData
src/cards/testing.ts             findAction, allText, inputIds (chỉ test dùng)
src/cards/punch-cards.ts         renderCheckIn, renderCheckOut, renderOtPunch, LatePrompt
src/cards/request-cards.ts       renderExplanation, renderApproval
src/cards/forms.ts               renderLateNoticeForm, renderOtRequestForm, renderProxyForm
src/cards/report-card.ts         renderReport, renderExportReady, renderAdminAlert
src/bot/windows.ts               punchWindow, otWindow, isOpen, CHECKOUT_CHOICE_TIME
src/bot/punches.ts               applyPunch, emptyRecord, missingSlots, standardTime
src/bot/approver.ts              resolveApprover, canDecide
src/bot/deps.ts                  BotDeps, CardResult, BotLogger
src/bot/day-write.ts             loadDayContext, writeDay, toLogEntries, alertAdmin
src/bot/identity.ts              resolveActor, handleInstall, asConversationType
src/bot/requests.ts              submitRequest
src/bot/handlers/late.ts         decideLatePrompt, handleLateReason
src/bot/handlers/punch.ts        handlePunch
src/bot/handlers/logwork.ts      readLogwork, handleRecheckLogwork
src/bot/handlers/ot-punch.ts     handleOtPunch
src/bot/handlers/explanation.ts  handleSubmitExplanation
src/bot/handlers/approval.ts     handleDecision
src/bot/commands/parse.ts        parseCommand, COMMAND_NAMES
src/bot/commands/late-notice.ts  showLateNoticeForm, submitLateNotice
src/bot/commands/ot-request.ts   showOtRequestForm, submitOtRequest
src/bot/commands/proxy.ts        showProxyForm, submitProxy
src/bot/commands/export.ts       runExport
src/bot/router.ts                routeAction, respondToAction, routeMessage
src/bot/views.ts                 renderIntent (dựng lại thẻ của 8 loại CardIntent)
src/bot/card-sender.ts           TeamsTransport, TeamsCardSender
src/bot/logging-card-sender.ts   LoggingCardSender
src/bot/app.ts                   createTransport, registerHandlers (SDK)
src/bot/dev/run-dev.ts           dev runner cho bước chạy thật (E1a)
src/bot/testing/stub-rules.ts    StubRules
src/bot/testing/fixtures.ts      makeTestDeps, vn, FIXTURE_EMPLOYEES, RetryingAttendanceRepo
appPackage/manifest.json         manifest, command menu
appPackage/color.png, outline.png  icon, lấy từ Developer Portal
```

Mỗi file nguồn có `*.test.ts` đặt cạnh, trừ `app.ts`, `dev/run-dev.ts`, `deps.ts` (kiểu và 2 hàm dựng `CardResult`), `testing/`, `src/cards/testing.ts` và `src/cards/forms.ts` (form được test qua test lệnh ở `src/bot/commands/` và `router.test.ts`). Test của manifest nằm ở `src/bot/manifest.test.ts`.

---

### Task 1: Nền thẻ và action data

**Files:**
- Create: `src/cards/common.ts`, `src/cards/action-data.ts`, `src/cards/testing.ts`
- Test: `src/cards/common.test.ts`, `src/cards/action-data.test.ts`

**Interfaces:**
- `type Card = IAdaptiveCard`
- `card(title: string, body: CardElement[], actions?: Action[]): Card`. Thẻ có `version: '1.5'`, tiêu đề là TextBlock đậm.
- `execute(title: string, data: ActionData, style?: 'positive' | 'destructive'): IExecuteAction`. `verb = data.verb`, và `data` gửi kèm nguyên object.
- `formatTime(instant: Date): string` cho ra `HH:MM` giờ VN. `formatDate(date: LocalDate): string` cho ra `DD/MM/YYYY`.
- `renderNotice(title: string, lines: string[]): Card`
- `renderExpired(title: string, workDate: LocalDate): Card`: thẻ có dòng "Đã hết hạn, vui lòng giải trình" và không có action.
- `type PunchSlot = 'inMorning' | 'outMorning' | 'inAfternoon' | 'outAfternoon'`
- `type ActionData` là union phân biệt bằng `verb`:
  - `{ verb: 'punch'; personnelId; workDate; card: 'CHECK_IN' | 'CHECK_OUT'; shift: ShiftName; choice: 'confirm' | 'early' | 'forgot' | 'actual' }`
  - `{ verb: 'otPunch'; personnelId; requestId; punch: 'In' | 'Out' }`
  - `{ verb: 'lateReason'; personnelId; workDate; shift; reason: string }`
  - `{ verb: 'recheckLogwork'; personnelId; workDate }`
  - `{ verb: 'explain'; personnelId; workDate; requestType: 'MISSING_PUNCH' | 'NO_LOGWORK'; shift: ShiftName | null; reasonChoice: string; note: string }`
  - `{ verb: 'decide'; requestId; decision: 'approve' | 'reject'; note: string; from: 'approval' | 'report' }`
  - `{ verb: 'lateNotice'; workDate; shift; reason: string }`
  - `{ verb: 'otRequest'; workDate; start: LocalTime; end: LocalTime; reason: string }`
  - `{ verb: 'proxy'; mode: 'one' | 'all'; personnelId: string | null; slot: PunchSlot; workDate; time: LocalTime; reason: string }`
- `parseActionData(verb: string, data: unknown): ActionData | null`:
  - Ghép `verb` vào `data` rồi chạy zod `safeParse`.
  - `workDate` và `time` parse bằng `parseLocalDate` và `parseLocalTime`.
  - Ô nhập (`reason`, `note`, `reasonChoice`) thiếu thì coi là `''`. Handler tự quyết rỗng có hợp lệ hay không.
- `testing.ts`:
  - `findAction(card: Card, verb: string, match?: Partial<ActionData>): IExecuteAction | undefined`, tìm ở mọi tầng, kể cả trong ShowCard.
  - `allText(card: Card): string`
  - `inputIds(card: Card): string[]`

- [ ] **Step 1:** Viết test:
  - `formatTime(new Date('2026-12-07T01:05:00Z'))` → `'08:05'`. `formatDate('2026-12-07')` → `'07/12/2026'`.
  - `renderExpired('Check-in sáng', '2026-12-07')`: `allText` chứa `'Đã hết hạn, vui lòng giải trình'`, và thẻ không có action nào.
  - `card(...)` có `version === '1.5'` và `type === 'AdaptiveCard'`.
  - `parseActionData` nhận đúng từng verb với data mẫu. Mỗi verb có 1 ca thiếu trường bắt buộc, kết quả `null`.
  - `parseActionData('punch', { …, workDate: '2026-02-30' })` → `null`. `parseActionData('proxy', { …, time: '8:00' })` → `null`.
  - `parseActionData('lateReason', { personnelId, workDate, shift })`, không có `reason` → `reason === ''`.
  - `parseActionData('foo', {})` → `null`.
- [ ] **Step 2:** Cài các hàm theo chữ ký trên.
- [ ] **Step 3:** Chạy `pnpm test src/cards`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(cards): add card helpers and action data schema`.

### Task 2: Khung bấm

**Files:**
- Create: `src/bot/windows.ts`
- Test: `src/bot/windows.test.ts`

**Interfaces:**
- `interface Window { start: Date; end: Date }`. Khung là nửa mở `[start, end)`.
- `punchWindow(workDate: LocalDate, card: 'CHECK_IN' | 'CHECK_OUT', shift: ShiftName, shifts: ShiftConfig): Window`. Khung lấy từ `ShiftConfig`:
  - Check-in sáng: `[morning.start, morning.end)`.
  - Check-out sáng: `[morning.end, afternoon.start)`.
  - Check-in chiều: `[afternoon.start, afternoon.end)`.
  - Check-out chiều: `[afternoon.end, 24:00)` của `workDate`.
- `otWindow(request: HrRequest, punch: 'In' | 'Out'): Window`. In là `[otStart, otEnd)`. Out là `[otEnd, 24:00 của workDate)`.
- `isOpen(w: Window, now: Date): boolean`
- `CHECKOUT_CHOICE_TIME: LocalTime = '18:00'`

- [ ] **Step 1:** Viết test (khung giờ mặc định):
  - `Check-in sáng: 07:59 đóng, 08:00 mở, 11:59 mở, 12:00 đóng`.
  - `Check-out sáng: 12:00 mở, 13:29 mở, 13:30 đóng`.
  - `Check-in chiều: 13:30 mở, 17:30 đóng`.
  - `Check-out chiều: 23:59:59 mở; 00:00 ngày hôm sau đóng`.
  - Review Focus #2: `thẻ hôm qua bấm lúc 00:10 hôm nay là hết hạn`. Khung Check-out chiều của `2026-12-06` không mở lúc `vn('2026-12-07','00:10')`.
  - `khung lấy theo ShiftConfig`: đặt `morning.start = '08:30'` thì 08:15 đóng.
  - `OT: In mở trong [otStart, otEnd), Out mở từ otEnd tới 24:00`.
- [ ] **Step 2:** Cài đặt bằng `instantAt` và `addDays` của `src/shared/time.ts`.
- [ ] **Step 3:** Chạy `pnpm test src/bot/windows.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add punch windows`.

### Task 3: Ghi mốc thuần

**Files:**
- Create: `src/bot/punches.ts`
- Test: `src/bot/punches.test.ts`

**Interfaces:**
- `PUNCH_COLUMN: Record<PunchSlot, string>`: `InMorning`, `OutMorning`, `InAfternoon`, `OutAfternoon`.
- `type PunchTrigger = 'self' | 'proxy' | 'explanation'`
- `interface PunchChange { slot: PunchSlot; oldValue: Date | null; newValue: Date; source: AdjustmentSource | null }`. `source = null` là nhân viên tự bấm, không ghi log.
- `emptyRecord(employee: Employee, workDate: LocalDate): AttendanceRecord`. `unit` là bản chụp `employee.unit` (B12). Số phút bằng 0, các mảng rỗng.
- `slotOf(card: 'CHECK_IN' | 'CHECK_OUT', shift: ShiftName): PunchSlot`
- `standardTime(slot: PunchSlot, shifts: ShiftConfig): LocalTime`: 08:00, 12:00, 13:30, 17:30 lấy theo config.
- `missingSlots(record: AttendanceRecord | null, shift: ShiftName): PunchSlot[]`
- `applyPunch(i: { current: AttendanceRecord | null; employee: Employee; workDate: LocalDate; slot: PunchSlot; at: Date; trigger: PunchTrigger; overwrite: boolean; shifts: ShiftConfig }): { record: AttendanceRecord; changes: PunchChange[] }`:
  - `current = null` thì xuất phát từ `emptyRecord`.
  - Slot đã có giá trị và `overwrite = false` thì `changes = []` và bản ghi giữ nguyên.
  - Giá trị mới bằng giá trị cũ thì cũng không có change.
  - `SourceAudit` thêm (không trùng) nguồn của trigger: `self` là `Tự bấm Teams`, `proxy` là `ADMIN_PROXY`, `explanation` là `Giải trình duyệt`. `PunchChange.source` là `null`, `'ADMIN_PROXY'` hoặc `'Giải trình duyệt'`.
  - `AUTO_OUT_MORNING` (B4) chỉ khi đủ cả 4 điều kiện: `trigger = 'self'`, `slot = 'inAfternoon'`, có `inMorning`, chưa có `outMorning`. Khi đó:
    - `outMorning = instantAt(workDate, shifts.morning.end)`;
    - `flags` có thêm `AUTO_OUT_MORNING`;
    - `SourceAudit` có thêm `Tự điền`;
    - có thêm change với `source: 'Tự điền'`.

- [ ] **Step 1:** Viết test (`current` được `Object.freeze` sâu để bắt việc sửa đầu vào):
  - `lượt đầu tạo bản ghi đúng recordId, fullName, unit`.
  - `self: SourceAudit có Tự bấm Teams, change source null`.
  - `self không ghi đè mốc đã có: changes rỗng`.
  - `proxy overwrite: ghi đè, change có oldValue cũ, source ADMIN_PROXY`.
  - `proxy không overwrite: mốc đã có giữ nguyên`.
  - `explanation: source Giải trình duyệt`.
  - `AUTO_OUT_MORNING: self In chiều, có In sáng, thiếu Out sáng → outMorning 12:00, cờ, Tự điền, 2 change`.
  - `AUTO_OUT_MORNING không áp khi trigger proxy hoặc explanation`.
  - `AUTO_OUT_MORNING không áp khi không có In sáng`.
  - `AUTO_OUT_MORNING không áp khi đã có Out sáng`.
  - `SourceAudit không trùng khi bấm 2 nguồn giống nhau`.
  - `missingSlots`: Sáng có In, không có Out → `['outMorning']`. `null` → cả 2 slot của ca.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/punches.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add pure punch application with auto out morning`.

### Task 4: Người duyệt

**Files:**
- Create: `src/bot/approver.ts`
- Test: `src/bot/approver.test.ts`

**Interfaces:**
- `resolveApprover(requester: Employee, type: RequestType, employees: Employee[]): Employee | null`. Chỉ xét người `active`, áp theo thứ tự ở design mục 9:
  1. Người nộp là Admin: về CEO.
  2. `LATE_GRACE`: về Admin.
  3. Người nộp là Head: về Admin.
  4. Member không có Unit, hoặc Unit không có đúng 1 Head: về Admin.
  5. Còn lại: về Head của Unit.

  "Admin" là người có `PersonnelID` nhỏ nhất, trừ người nộp. CEO cũng lấy người nhỏ nhất. Không có ai thì trả `null`.
- `canDecide(actor: Employee, request: HrRequest, employees: Employee[]): boolean`. Trả `true` khi:
  - `actor` đang `active`;
  - và `actor` không phải người nộp;
  - và một trong hai: `actor.personnelId === request.approver`, hoặc `actor` là Admin và người duyệt được giao không phải CEO (gồm cả trường hợp `approver = null`).

- [ ] **Step 1:** Viết test với `FIXTURE_EMPLOYEES` (bảng ở Global Constraints):
  - `dòng 1: LATE_GRACE về Admin`: TNM001 → TNM020.
  - `dòng 2: MISSING_PUNCH, NO_LOGWORK, OT về Head của Unit`: TNM001 → TNM010, cho cả 3 loại.
  - `dòng 3: đơn của Head về Admin`: TNM010 nộp `OT` → TNM020.
  - `dòng 4: đơn của Admin về CEO`: TNM020 nộp `MISSING_PUNCH` → TNM030.
  - `Admin nộp LATE_GRACE vẫn về CEO`.
  - `nhiều Admin: lấy PersonnelID nhỏ nhất trừ người nộp`: TNM020 không thể là Approver đơn của chính mình. Đơn này về CEO theo bước 1; đơn của Head thì về TNM020.
  - `Unit có 2 Head thì về Admin`: TNM003 → TNM020.
  - `Member không có Unit thì về Admin`: TNM002 → TNM020.
  - `Head không active bị bỏ qua: Unit còn 0 Head thì về Admin`.
  - `không có Admin nào thì null`.
  - `canDecide`:
    - Approver được.
    - Admin duyệt thay đơn chờ Head được.
    - Admin duyệt đơn chờ Admin khác được.
    - Admin không quyết được đơn của chính mình.
    - Admin không quyết được đơn chờ CEO.
    - Head Unit khác không được.
    - Member không được.
    - Người không active không được.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/approver.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add approver resolution and decision rights`.

### Task 5: `BotDeps`, `writeDay` và log điều chỉnh

**Files:**
- Create: `src/bot/deps.ts`, `src/bot/day-write.ts`, `src/bot/testing/stub-rules.ts`, `src/bot/testing/fixtures.ts`
- Test: `src/bot/day-write.test.ts`

**Interfaces:**
- `interface BotLogger { info(msg: string, meta?: Record<string, unknown>): void; error(msg: string, meta?: Record<string, unknown>): void }`
- `interface BotDeps`:
  - Dịch vụ: `clock: Clock; rules: AttendanceRules; logwork: LogworkSource; cards: CardSender; exporter: MonthlyExporter; rescanLeaves: RescanLeaves; logger: BotLogger`.
  - Repo: `employees: EmployeeRepo; leaves: LeaveRepo; holidays: HolidayRepo; attendance: AttendanceRepo; requests: RequestRepo; logs: AdjustmentLogRepo; botState: BotStateRepo`.
  - Cấu hình: `config: Pick<Config, 'shifts' | 'goLiveDate' | 'reports'>`.
- `type CardResult = { kind: 'card'; card: Card } | { kind: 'message'; text: string }`
- `type Reply = (content: { text: string } | { card: Card }) => Promise<void>`
- `interface DayContext { leaves: Leave[]; holidays: LocalDate[]; requests: HrRequest[] }`:
  - `leaves` và `requests` chỉ của người đó, ngày đó;
  - `holidays` phủ `[workDate, workDate + 31]` (G5).
- `loadDayContext(deps: BotDeps, personnelId: string, workDate: LocalDate): Promise<DayContext>`
- `interface DayWrite { employee: Employee; workDate: LocalDate; now: Date; actor: string; reason: string | null; apply(current: AttendanceRecord | null, ctx: DayContext): { record: AttendanceRecord; changes: PunchChange[] } }`
- `writeDay(deps: BotDeps, w: DayWrite): Promise<{ record: AttendanceRecord; changes: PunchChange[] }>`. Đây là thuật toán mà chữ ký chưa nói hết:
  1. `ctx = loadDayContext(...)`. Phần này làm ngoài `mutate`.
  2. `mutate(recordIdOf(workDate, personnelId), current => …)`:
     - `r = w.apply(current, ctx)`;
     - `result = rules.computeDay({ now, workDate, goLiveDate, employee, record: r.record, leaves, holidays, requests, shifts })`;
     - gán `last = r.changes`, đè lên giá trị của lần gọi trước;
     - trả `{ ...r.record, ...result }`.
  3. Sau khi `mutate` resolve: `entries = toLogEntries(last, …)`. Mảng rỗng thì không gọi `append`.
  4. `append` lỗi thì gọi `logger.error` và `alertAdmin`, sau đó vẫn resolve.
- `toLogEntries(changes: PunchChange[], c: { at: Date; actor: string; subject: string; recordId: string; reason: string | null }): Omit<AdjustmentLog, 'id'>[]`:
  - Bỏ change có `source = null`.
  - `source = 'Tự điền'` thì `actor = BOT_ACTOR` và `reason = null`.
  - `field = PUNCH_COLUMN[slot]`. Giá trị cũ và mới dùng `toISOString()`.
- `alertAdmin(deps: BotDeps, alertId: string, message: string, now: Date): Promise<void>`:
  - Gọi `cards.send({ kind: 'conversation', conversationId: config.reports.adminConversationId }, { kind: 'ADMIN_ALERT', workDate: localDateOf(now), alertId, message })`.
  - Lỗi thì nuốt và chỉ `logger.error`.
- `class StubRules implements AttendanceRules`. Các trường chỉnh được:
  - `dayResult: DayResult`;
  - `lateMinutes: (shift: ShiftName, punchIn: Date) => number`, mặc định 0;
  - `graceEligible: (i: GraceCheckInput) => boolean`, mặc định `i.lateMinutes < 30`;
  - `logworkStatus: LogworkStatus`, mặc định `'Có'`;
  - `deadline: Date`;
  - `workingDay: (d: LocalDate) => boolean`, mặc định là Thứ 2 đến Thứ 6 và không phải ngày lễ;
  - `otDay: OtDayType`.

  Ghi lại lượt gọi vào `calls: { method: string; input: unknown }[]`. `describeDay` và `monthlyDeduction` ném `'not used by bot'`.
- `fixtures.ts`:
  - `vn(date: string, time: string): Date`.
  - `FIXTURE_EMPLOYEES: Omit<Employee, 'id'>[]`.
  - `makeTestDeps(start: Date): { deps: BotDeps; repos: ReturnType<typeof createInMemoryRepos>; rules: StubRules; logwork: FakeLogworkSource; cards: RecordingCardSender; exporter: RecordingMonthlyExporter; clock: FakeClock; logger: { lines: string[] } & BotLogger; rescans: { count: number } }`.
  - `class RetryingAttendanceRepo implements AttendanceRepo`: bọc một repo, gọi `fn` một lần với bản sao cũ không có `inMorning` rồi bỏ kết quả, sau đó mới gọi `fn` với `current` thật.

- [ ] **Step 1:** Viết test:
  - `writeDay ghép DayResult vào bản ghi`: `rules.dayResult.dailyCode = 'X'` thì bản ghi lưu có `dailyCode === 'X'`.
  - `computeDay nhận nghỉ phép và đơn của đúng người, đúng ngày, holidays tới workDate + 31`. Seed thêm nghỉ phép của người khác và của ngày khác, rồi kiểm `rules.calls`.
  - `toLogEntries: Tự điền ghi actor BOT; proxy ghi actor là Admin; self không ra dòng`.
  - `log có OldValue và NewValue dạng ISO`.
  - Review Focus #1, `writeDay: fn bị gọi 2 lần thì log lấy theo lần cuối`:
    - Dựng `RetryingAttendanceRepo`. Bản ghi thật đã có `inMorning` cũ.
    - Gọi `applyPunch` với `trigger: 'proxy'` và `overwrite: true`.
    - Kỳ vọng `logs` có đúng 1 dòng, và `oldValue` bằng giá trị thật (không phải `null` của lần gọi bị bỏ).
  - `append lỗi: writeDay vẫn resolve và gửi ADMIN_ALERT tới hội thoại Admin`.
  - `append lỗi và gửi cảnh báo cũng lỗi: writeDay vẫn resolve, logger có 2 dòng lỗi`.
  - `fn ném lỗi thì writeDay reject và không ghi log`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/day-write.test.ts && pnpm typecheck`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add day write orchestration with adjustment logs`.

### Task 6: Nhận ra người dùng và sự kiện cài app

**Files:**
- Create: `src/bot/identity.ts`
- Test: `src/bot/identity.test.ts`

**Interfaces:**
- `resolveActor(deps: BotDeps, aadObjectId: string): Promise<Employee | null>`:
  1. `botState.getConversation(aadObjectId)` lấy `upn`.
  2. So `upn` với `employees.list()` theo `email`, không phân biệt hoa thường.
  3. Chỉ nhận người `active`.
- `interface InstallInput { conversationType: 'personal' | 'groupChat' | 'channel'; conversationId: string; aadObjectId: string; upn: string | null; reference: unknown }`
- `handleInstall(deps: BotDeps, i: InstallInput): Promise<void>`:
  - `personal` có `upn`: gọi `upsertConversation({ aadObjectId, upn, personnelId, conversationId, reference })`. `personnelId` là người khớp, hoặc `null`.
  - `groupChat` và `channel`: không upsert. Chỉ `logger.info('Bot được thêm vào hội thoại', { conversationId, conversationType })` để lấy `conversationId` cho cấu hình (design 11).
  - `personal` mà `upn = null`: `logger.error` và không upsert.

- [ ] **Step 1:** Viết test:
  - `cài app 1-1: lưu conversation kèm PersonnelID, khớp email không phân biệt hoa thường`.
  - `UPN không khớp ai: lưu với personnelId null`.
  - `group chat: không lưu, log có conversationId`.
  - `resolveActor`:
    - Trả đúng `Employee`.
    - HR đổi email trên SharePoint thì người khớp theo email mới.
    - Người không active trả `null`.
    - Chưa có conversation trả `null`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/identity.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): resolve teams users and store conversation on install`.

### Task 7: Thẻ chấm công (dựng thẻ)

**Files:**
- Create: `src/cards/punch-cards.ts`
- Test: `src/cards/punch-cards.test.ts`

**Interfaces:**
- `type LatePrompt`:
  - `{ kind: 'none' }`
  - `{ kind: 'askReason'; lateMinutes: number }`
  - `{ kind: 'ineligible'; lateMinutes: number; why: 'TOO_LATE' | 'WEEK_USED' }`
  - `{ kind: 'graceRequested'; lateMinutes: number; preNotified: boolean }`
  - `{ kind: 'reasonSkipped'; lateMinutes: number }`
- `interface CheckInView { personnelId: string; workDate: LocalDate; shift: ShiftName; state: { kind: 'open' } | { kind: 'expired' } | { kind: 'done'; inAt: Date; late: LatePrompt; outAt: Date | null; canLeaveEarly: boolean } }`
- `interface CheckOutView { personnelId: string; workDate: LocalDate; shift: ShiftName; logwork: DailyLogwork | null; state: { kind: 'open' } | { kind: 'choices' } | { kind: 'expired' } | { kind: 'done'; outAt: Date } }`
- `interface OtPunchView { personnelId: string; requestId: string; workDate: LocalDate; punch: 'In' | 'Out'; otStart: Date; otEnd: Date; state: { kind: 'open' } | { kind: 'expired' } | { kind: 'done'; at: Date } }`
- `renderCheckIn(v: CheckInView): Card`, `renderCheckOut(v: CheckOutView): Card`, `renderOtPunch(v: OtPunchView): Card`

- [ ] **Step 1:** Viết test (dùng `findAction`, `allText`, `inputIds`):
  - `thẻ Check-in mở có nút punch confirm mang personnelId, workDate, shift`.
  - `đã check-in: hiện giờ In, có nút early khi canLeaveEarly, không còn nút confirm`.
  - `muộn còn ân hạn: thẻ có ô lý do` (`inputIds` chứa `'reason'`, có action `lateReason`).
  - `ineligible TOO_LATE` có chữ "từ 30 phút". `ineligible WEEK_USED` có chữ "đã dùng ân hạn".
  - `graceRequested preNotified` có chữ "theo lời báo trước".
  - `hết hạn: chữ Đã hết hạn, vui lòng giải trình, không có action`.
  - `thẻ 17:30 có logwork liệt kê các dòng`: mỗi dòng có `[HH:MM] hạng mục — nội dung`.
  - `thẻ 17:30 không có logwork: cảnh báo và nút Kiểm tra lại`.
  - `thẻ 17:30 lỗi đọc: không cảnh báo vi phạm`: có chữ "chưa đọc được logwork", không có chữ "CẢNH BÁO".
  - `choices: đúng 2 nút forgot và actual`.
  - `Check-out sáng không có phần logwork`.
  - `OT: In mở có nút otPunch In; done hiện giờ`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/cards/punch-cards.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(cards): add check-in, check-out and ot punch cards`.

### Task 8: Đơn từ dùng chung và đi muộn

**Files:**
- Create: `src/bot/requests.ts`, `src/bot/handlers/late.ts`
- Test: `src/bot/requests.test.ts`, `src/bot/handlers/late.test.ts`

**Interfaces:**
- `type RequestDraft = Pick<NewHrRequest, 'type' | 'workDate' | 'shift' | 'reason' | 'note' | 'preNotified' | 'submitDeadline' | 'otStart' | 'otEnd'>`
- `submitRequest(deps: BotDeps, i: { requester: Employee; draft: RequestDraft; now: Date }): Promise<{ request: HrRequest; created: boolean }>`:
  - `created` là `true` khi trước đó chưa có đơn cùng mã, hoặc đơn cùng mã là `OT` đang `Từ chối` (design 9).
  - Khi `created`:
    - có người duyệt thì gửi `APPROVAL` tới người đó qua `deps.cards`;
    - không có người duyệt thì tạo đơn với `approver = null` và gọi `alertAdmin`;
    - gửi thẻ lỗi thì gọi `alertAdmin`, nhưng đơn vẫn giữ.
- `decideLatePrompt(deps: BotDeps, i: { employee: Employee; workDate: LocalDate; shift: ShiftName; inAt: Date; now: Date; createFromNotice: boolean }): Promise<LatePrompt>`:
  1. `lateMinutes = rules.shiftLateMinutes(workDate, shift, inAt, shifts)`. Bằng 0 thì trả `none`.
  2. Đã có `LATE_GRACE` của ca đó thì trả `graceRequested`.
  3. `weekRequests` là đơn của người đó trong `[workDate − 6, workDate + 6]`; domain tự lọc theo tuần (G8 của `attendance-rules`). Tính `eligible = rules.isGraceEligible({ workDate, lateMinutes, hasReason: true, weekRequests, excludeRequestId: null })`.
  4. Nếu `!eligible`: tính `why` bằng cách hỏi domain mà không tự dùng ngưỡng 30. Gọi lại `isGraceEligible` với `lateMinutes: 1`. Kết quả `true` thì `why = 'TOO_LATE'`, ngược lại `why = 'WEEK_USED'`.
  5. Có `LATE_NOTICE` của ca đó và `createFromNotice = true`: gọi `submitRequest` cho `LATE_GRACE`, với `preNotified: true` và `reason` lấy từ lời báo trước. Trả `graceRequested`.
  6. Còn lại trả `askReason`.
- `handleLateReason(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'lateReason' }>): Promise<CardResult>`:
  - Ngoài khung Check-in của ca đó thì trả thẻ hết hạn.
  - Chưa có In thì trả notice.
  - `reason.trim() === ''` thì trả thẻ `reasonSkipped` và không tạo đơn.
  - Còn lại thì kiểm lại `eligible`. Vẫn đủ thì gọi `submitRequest` cho `LATE_GRACE` với `preNotified: false`. Trả thẻ Check-in mới.

- [ ] **Step 1:** Viết test:
  - `submitRequest: đơn mới gửi APPROVAL đúng người duyệt`: `cards.sent[0].target` là TNM010 cho `MISSING_PUNCH` của TNM001.
  - `submitRequest: đơn trùng mã không gửi lại thẻ`.
  - `submitRequest: OT bị từ chối được mở lại và gửi lại thẻ duyệt`.
  - `submitRequest: không có người duyệt thì tạo đơn approver null và cảnh báo Admin`.
  - `submitRequest: gửi thẻ duyệt lỗi thì đơn vẫn tạo và cảnh báo Admin`.
  - `muộn không đủ điều kiện vì quá 30 phút: thẻ nói lý do`: `graceEligible` là `i => i.lateMinutes < 30`, `lateMinutes` là 35, kết quả `why === 'TOO_LATE'`.
  - `muộn không đủ điều kiện vì tuần đã dùng: thẻ nói lý do`: `graceEligible` luôn `false`, kết quả `why === 'WEEK_USED'`.
  - `muộn còn ân hạn: thẻ có ô lý do` (`askReason`).
  - `có LATE_NOTICE: tạo LATE_GRACE PreNotified, gửi thẻ duyệt cho Admin`:
    - Đơn có `preNotified === true`, `reason` bằng lý do báo trước, `approver === 'TNM020'`.
    - `isGraceEligible` nhận `workDate`, và `weekRequests` chứa đơn của người đó trong `[workDate − 6, workDate + 6]`, không có đơn của người khác.
  - `gửi lý do: tạo LATE_GRACE, gửi thẻ duyệt cho Admin`.
  - `lý do để trống: không tạo đơn`.
  - `gửi lý do sau 12:00: hết hạn`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/requests.test.ts src/bot/handlers/late.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add request submission and late reason flow`.

### Task 9: Handler thẻ chấm công

**Files:**
- Create: `src/bot/handlers/punch.ts`, `src/bot/handlers/logwork.ts` (chỉ `readLogwork` và `formatLogworkLines`)
- Test: `src/bot/handlers/punch.test.ts`

**Interfaces:**
- `readLogwork(deps: BotDeps, employee: Employee, workDate: LocalDate): Promise<DailyLogwork | null>`:
  - Trả `null` khi người đó không phải logwork hoặc thiếu `clickUpUserId`.
  - Source reject thì trả `{ status: 'Lỗi đọc', lines: [], error }`. Handler không tự báo Admin (G4).
- `formatLogworkLines(lines: LogworkLine[]): string`: mỗi dòng có dạng `[HH:MM] <hạng mục> — <nội dung> (Status: <trạng thái>)`, các dòng nối bằng `\n`.
- `handlePunch(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'punch' }>): Promise<CardResult>`. Xử lý theo `card` và `choice`:
  - **Check-in, `confirm`:** trong khung thì ghi slot In bằng `now` qua `writeDay` (trigger `self`). Sau đó gọi `decideLatePrompt` với `createFromNotice: true`.
  - **Check-in, `early`:** cần trong khung Check-in và đã có In. Ghi slot Out của ca đó bằng `now`. Ca chiều thì đọc thêm logwork.
  - **Check-out, `confirm`:** Check-out chiều lúc `now >= 18:00` thì không ghi, trả thẻ `choices`. Các trường hợp khác ghi Out bằng `now`.
  - **Check-out, `forgot`:** ghi Out bằng `standardTime` (17:30).
  - **Check-out, `actual`:** ghi Out bằng `now`.
  - **Mọi lượt ghi Out chiều** (`confirm`, `forgot`, `actual`, `early` ca chiều) đều làm thêm 2 việc:
    - đọc `readLogwork` trước `writeDay`;
    - trong `apply`, đặt `logworkStatus = rules.logworkStatusOf({ employee, daily, leaves, requests })` và `clickUpTasks = formatLogworkLines(daily.lines)` khi trạng thái là `Có`.

    Bấm lại khi mốc Out đã có thì không đọc lại logwork.
  - **Ngoài khung** (theo `workDate` của thẻ): trả thẻ hết hạn và không ghi gì.

- [ ] **Step 1:** Viết test. Ngày `2026-12-07`, người bấm TNM001, `StubRules` mặc định:
  - `Check-in sáng đúng giờ: ghi In, thẻ đã check-in có nút Tan ca sớm`: bấm 08:05, `inMorning = vn(…,'08:05')`, `SourceAudit = ['Tự bấm Teams']`, thẻ có action `punch` `choice: 'early'`.
  - `Tan ca sớm sáng: ghi Out sáng bằng giờ bấm`: In 08:05, `early` lúc 10:30, `outMorning = 10:30`.
  - `Check-in sáng lúc 12:00: thẻ Đã hết hạn, không ghi`: `allText` có "Đã hết hạn, vui lòng giải trình", `attendance.get` trả `null`.
  - `bấm lại Check-in: không đổi mốc, không thêm log`: bấm 08:05 rồi 08:20, `inMorning` vẫn 08:05.
  - `Check-out sáng: ghi Out sáng`. `Check-out sáng lúc 13:30: hết hạn`.
  - `Check-in chiều gọi shiftLateMinutes với ca Chiều`: `rules.calls` có `shiftLateMinutes` với `shift = 'Chiều'`.
  - `AUTO_OUT_MORNING: có In sáng, thiếu Out sáng thì điền 12:00, cờ, Tự điền, 1 dòng log BOT`: log có `actor === 'BOT'`, `field === 'OutMorning'`, `oldValue === null`, `newValue === vn(…,'12:00').toISOString()`, `source === 'Tự điền'`. Bản ghi có cờ `AUTO_OUT_MORNING`.
  - `không có In sáng thì không tự điền`: `outMorning === null`, `logs` rỗng.
  - `Tan ca sớm chiều: ghi Out chiều, đọc logwork, đặt LogworkStatus`: `early` lúc 16:00, `outAfternoon = 16:00`, `logwork.calls` có 1 lượt cho `cu1`.
  - `Check-out chiều 17:45: Out 17:45, LogworkStatus từ logworkStatusOf, ClickUpTasks`: `logworkStatusOf` nhận đúng `daily` của `cu1`, bản ghi có `logworkStatus` lấy từ stub, và `clickUpTasks` khác `null` khi logwork là `Có`.
  - `sau 18:00 bấm Xác nhận: không ghi, trả thẻ 2 nút`: bấm 18:10, `outAfternoon === null`, thẻ có action `forgot` và `actual`.
  - `Quên bấm: Out 17:30`: bấm `forgot` lúc 19:00, `outAfternoon = 17:30`.
  - `Ghi giờ ra thực tế: Out bằng giờ bấm`: bấm `actual` lúc 19:00, `outAfternoon = 19:00`.
  - `thẻ Check-out chiều hôm qua bấm lúc 00:10: hết hạn`: thẻ `workDate = 2026-12-06`, bấm `vn('2026-12-07','00:10')`.
  - `tự bấm không ghi log điều chỉnh`.
  - `ClickUp lỗi khi Check-out: vẫn ghi Out, daily truyền cho domain là Lỗi đọc, không gửi ADMIN_ALERT`.
  - `UAT #2: lượt bấm đầu tạo bản ghi, lượt sau cập nhật đúng bản ghi đó`:
    - Check-in sáng 08:05 tạo `ATT-20261207-TNM001`.
    - Check-out sáng 12:01 cập nhật đúng bản ghi đó.
    - Kỳ vọng `listInRange` của ngày có đúng 1 bản ghi, và `computeDay` được gọi 2 lần.
  - Review Focus #4, `2 lượt bấm Check-in song song: 1 mốc In, 0 dòng log, cả 2 trả thẻ đã check-in`. Hai lượt `Promise.all` bấm lúc 08:05 và 08:05:30. `inMorning` là giờ của lượt đến trước.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/handlers/punch.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): handle attendance card punches`.

### Task 10: Kiểm tra lại logwork và thẻ OT cuối tuần

**Files:**
- Modify: `src/bot/handlers/logwork.ts`
- Create: `src/bot/handlers/ot-punch.ts`
- Test: `src/bot/handlers/logwork.test.ts`, `src/bot/handlers/ot-punch.test.ts`

**Interfaces:**
- `handleRecheckLogwork(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'recheckLogwork' }>): Promise<CardResult>`:
  - Chỉ chạy trong khung Check-out chiều.
  - Đọc lại `readLogwork` và trả thẻ Check-out chiều với `logwork` mới. `state` lấy từ bản ghi: `done` nếu đã có Out; nếu chưa có Out thì `choices` khi `now >= 18:00`, `open` khi trước 18:00.
  - Không ghi bản ghi.
- `handleOtPunch(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'otPunch' }>): Promise<CardResult>`:
  - Đơn phải tồn tại, là `OT`, `Đã duyệt`, và của chính người bấm.
  - Trong `otWindow` thì ghi `inMorning` (In) hoặc `outAfternoon` (Out) bằng `now` qua `writeDay` (trigger `self`).

- [ ] **Step 1:** Viết test:
  - `Kiểm tra lại: đọc lại LogworkSource, trả thẻ mới, không ghi bản ghi`. `logwork.calls` có thêm 1 lượt, và `attendance.get` trả `null`.
  - `Kiểm tra lại sau khi đã Check-out: thẻ done`.
  - `OT In trong khung: ghi inMorning`. `OT Out: ghi outAfternoon`.
  - `OT ngoài khung: hết hạn`.
  - `OT đơn chưa duyệt: từ chối`. `OT đơn của người khác: từ chối`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/handlers`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): handle logwork recheck and weekend ot punches`.

### Task 11: Thẻ giải trình và thẻ duyệt (dựng thẻ)

**Files:**
- Create: `src/cards/request-cards.ts`
- Test: `src/cards/request-cards.test.ts`

**Interfaces:**
- `EXPLANATION_REASONS: Record<'MISSING_PUNCH' | 'NO_LOGWORK', string[]>`:
  - `MISSING_PUNCH`: `Quên bấm`, `Lỗi mạng hoặc thiết bị`, `Làm việc bên ngoài`, `Khác`.
  - `NO_LOGWORK`: `Quên cập nhật ClickUp`, `Việc không có task`, `Khác`.
- `interface ExplanationView { personnelId: string; workDate: LocalDate; requestType: 'MISSING_PUNCH' | 'NO_LOGWORK'; shift: ShiftName | null; deadline: Date; issue: string; state: { kind: 'open' } | { kind: 'expired' } | { kind: 'resolved' } | { kind: 'submitted'; status: RequestStatus } }`
- `interface ApprovalView { request: HrRequest; requester: Pick<Employee, 'personnelId' | 'fullName' | 'unit'>; punches: Pick<AttendanceRecord, 'inMorning' | 'outMorning' | 'inAfternoon' | 'outAfternoon'> | null; state: { kind: 'pending'; approveBlocked: 'WEEK_USED' | null } | { kind: 'decided'; status: RequestStatus; decidedByName: string; decidedAt: Date } | { kind: 'forbidden' } }`
- `renderExplanation(v: ExplanationView): Card`: theo mẫu spec gốc 3.1. Có ngày, vấn đề, hạn chót, ô chọn lý do `reasonChoice`, ô ghi chú `note`, và nút `explain`.
- `renderApproval(v: ApprovalView): Card`. Có 3 nút:
  - `[Duyệt]`: `decide` `approve` `from: 'approval'`;
  - `[Từ chối]`: `decide` `reject`, kèm ô `note` không bắt buộc;
  - `[Xem chi tiết]`: `Action.ShowCard` hiện lý do, ghi chú, 4 mốc giờ, `OTStart`/`OTEnd`.

- [ ] **Step 1:** Viết test:
  - `thẻ giải trình mở: có ô reasonChoice, note, nút explain, hiện hạn chót DD/MM/YYYY HH:MM`.
  - `thẻ giải trình quá hạn: khóa, không có action`. `đã gửi: hiện trạng thái đơn`.
  - `thẻ duyệt chờ: có Duyệt, Từ chối, Xem chi tiết`. `Xem chi tiết` chứa lý do và giờ In/Out.
  - `approveBlocked WEEK_USED: không có nút Duyệt, vẫn có Từ chối, có chữ đã dùng ân hạn`.
  - `đã quyết: hiện Đã duyệt bởi <tên> lúc HH:MM, không có action`.
  - `thẻ OT hiện OTStart và OTEnd`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/cards/request-cards.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(cards): add explanation and approval cards`.

### Task 12: Handler giải trình và duyệt đơn

**Files:**
- Create: `src/bot/handlers/explanation.ts`, `src/bot/handlers/approval.ts`
- Test: `src/bot/handlers/explanation.test.ts`, `src/bot/handlers/approval.test.ts`

**Interfaces:**
- `handleSubmitExplanation(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'explain' }>): Promise<CardResult>`:
  - `deadline = rules.explanationDeadline(workDate, holidays)`. Không tin hạn ghi trên thẻ.
  - `now >= deadline` thì trả thẻ quá hạn.
  - `reasonChoice` rỗng thì trả thẻ mở kèm lời nhắc.
  - `MISSING_PUNCH` mà `missingSlots` rỗng thì trả thẻ `resolved`.
  - Còn lại gọi `submitRequest` (B7: đơn tạo lúc bấm gửi), với `reason = reasonChoice`, `note = note || null` và `submitDeadline = deadline`.
- `class AlreadyDecidedError extends Error`
- `handleDecision(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'decide' }>): Promise<CardResult>`. Các bước theo thứ tự:
  1. Không có đơn thì trả notice.
  2. Đơn đã khác `Chờ duyệt` thì trả thẻ `decided`. Trước đó, nếu đơn là `MISSING_PUNCH` `Đã duyệt` mà `missingSlots` vẫn còn (lần trước chết hoặc lỗi giữa bước 5 và 6), và người bấm có `canDecide`, thì chạy lại bước 6. Bước 6 không ghi đè nên chạy lại an toàn. Lý do: domain giữ ca đó ở `Chờ giải trình` khi đơn đã duyệt mà mốc còn trống (G5 của `attendance-rules`).
  3. `!canDecide` thì trả thẻ `forbidden` và không ghi gì.
  4. Duyệt `LATE_GRACE`: kiểm lại **chỉ điều kiện tuần** (design mục 7). Gọi `isGraceEligible({ workDate, lateMinutes: 1, hasReason: true, weekRequests, excludeRequestId: requestId })`, với `weekRequests` là đơn của người đó trong `[workDate − 6, workDate + 6]`. Dùng `lateMinutes: 1` vì `computeDay` tin đơn `LATE_GRACE` đã duyệt kể cả khi mốc In bị sửa sau đó, nên số phút muộn không được chặn việc duyệt. Không đủ thì trả thẻ `approveBlocked: 'WEEK_USED'` và không ghi (C11).
  5. `requests.mutate`: trong `fn`, nếu `current.status !== 'Chờ duyệt'` thì ném `AlreadyDecidedError`. Nếu không thì đặt `status`, `decidedBy = actor.personnelId`, `decidedAt = now`, và `note` khi từ chối. Bắt `AlreadyDecidedError` thì đọc lại đơn và trả thẻ `decided`.
  6. Ghi tác động lên bản ghi qua `writeDay`, với `actor = actor.personnelId` và `reason = request.reason`:
     - Duyệt `MISSING_PUNCH`: điền từng slot trong `missingSlots(record, shift)` bằng `standardTime`, trigger `explanation`, không ghi đè.
     - Duyệt `NO_LOGWORK`: `logworkStatus = rules.logworkStatusOf({ employee, daily: null, leaves, requests })`, trong đó `requests` đã có đơn vừa duyệt.
     - Các trường hợp khác: chỉ tính lại, và chỉ khi bản ghi đã tồn tại. Từ chối `NO_LOGWORK` không đụng `logworkStatus`, vì `logworkStatusOf` với `daily = null` khi không có đơn đã duyệt sẽ ra `Lỗi đọc` (G1 của `attendance-rules`).
     - `writeDay` ở bước này lỗi: gọi `alertAdmin`, và trả thẻ `decided` kèm dòng "Chưa cập nhật được bản ghi, bấm lại để thử". Đơn giữ `Đã duyệt`.
  7. Duyệt `OT` có `classifyOtDay` khác `Ngày thường` và `now` nằm trong `[otStart, otEnd)`: gửi `OT_PUNCH` `In` cho người nộp.
  8. `from = 'report'` thì trả `{ kind: 'message', text }` và giữ nguyên thẻ báo cáo. `from = 'approval'` thì trả thẻ duyệt ở trạng thái `decided`.

- [ ] **Step 1:** Viết test:
  - Giải trình:
    - `gửi giải trình trước hạn: tạo MISSING_PUNCH Chờ duyệt, approver TNM010, gửi thẻ duyệt cho TNM010`.
    - `gửi sau hạn: thẻ quá hạn, không tạo đơn`.
    - `không chọn lý do: không tạo đơn`.
    - `mốc đã được chấm hộ trước khi gửi: thẻ resolved`.
    - `gửi lại: dùng đơn cũ, không gửi thẻ duyệt lần 2`.
    - `NO_LOGWORK không có ca: requestId không có hậu tố ca`.
  - Duyệt:
    - `duyệt MISSING_PUNCH thiếu 1 mốc: 1 dòng`: dòng có `field = 'OutAfternoon'`, `oldValue = null`, `newValue = 17:30`, `source = 'Giải trình duyệt'`, `actor = 'TNM010'`. `SourceAudit` có `Giải trình duyệt`.
    - `duyệt MISSING_PUNCH thiếu 2 mốc: 2 dòng`.
    - `từ chối MISSING_PUNCH: không đổi mốc, không log, gọi computeDay`.
    - `duyệt NO_LOGWORK: LogworkStatus lấy từ logworkStatusOf, requests truyền vào có đơn Đã duyệt`.
    - `duyệt LATE_GRACE khi tuần đã dùng: chặn, đơn vẫn Chờ duyệt`. `từ chối LATE_GRACE trong tình huống đó vẫn được`.
    - `duyệt LATE_GRACE: isGraceEligible nhận lateMinutes 1 và excludeRequestId là đơn đang duyệt`.
    - `từ chối NO_LOGWORK: không đổi LogworkStatus`.
    - `duyệt MISSING_PUNCH mà ghi bản ghi lỗi: đơn Đã duyệt, cảnh báo Admin; bấm lại thì điền mốc, 1 dòng log`. Dùng repo bọc ném lỗi ở lần `mutate` đầu.
    - `Admin duyệt thay đơn chờ Head: DecidedBy là Admin, Approver giữ TNM010`.
    - `Member bấm duyệt: forbidden, không ghi`. `người nộp tự duyệt: forbidden`.
    - `đơn đã quyết: thẻ đã duyệt bởi …`.
    - Review Focus #5, `2 Admin bấm Duyệt cùng lúc: …`. Dùng `Promise.all` với TNM020 và TNM021 trên 1 đơn `MISSING_PUNCH`. Kỳ vọng:
      - `decidedBy` là 1 người;
      - `logs` có đúng 1 dòng;
      - một kết quả là thẻ `decided` của người còn lại.
    - `duyệt OT cuối tuần trong khung OT: gửi thẻ OT_PUNCH In`. `duyệt sau OTEnd: không gửi`.
    - `duyệt từ thẻ báo cáo: trả message, đơn đã duyệt`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/handlers`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): handle explanation submission and approvals`.

### Task 13: Phân tích lệnh, `/baomuon`, `/dangkyot`

**Files:**
- Create: `src/bot/commands/parse.ts`, `src/bot/commands/late-notice.ts`, `src/bot/commands/ot-request.ts`, `src/cards/forms.ts` (2 form đầu)
- Test: `src/bot/commands/parse.test.ts`, `src/bot/commands/late-notice.test.ts`, `src/bot/commands/ot-request.test.ts`. Không có `src/cards/forms.test.ts` riêng: form ở `src/cards/forms.ts` được test qua các file test lệnh này và `src/bot/router.test.ts` › `routeMessage: mỗi lệnh mở đúng form`

**Interfaces:**
- `COMMAND_NAMES = ['baomuon', 'dangkyot', 'chamcongho', 'xuatcong'] as const`
- `interface Command { name: (typeof COMMAND_NAMES)[number]; args: string }`
- `parseCommand(text: string): Command | null`. Bỏ thẻ `<at>…</at>`, trim, bỏ `/` ở đầu nếu có, so tên không phân biệt hoa thường. Phần còn lại sau tên là `args`.
- Dùng `Reply` của `deps.ts` (Task 5).
- `renderLateNoticeForm(d: { workDate: LocalDate; shift: ShiftName }): Card`: có ô `workDate`, `shift`, `reason` và nút `lateNotice`.
- `renderOtRequestForm(d: { workDate: LocalDate }): Card`: có ô `workDate`, `start`, `end`, `reason` và nút `otRequest`.
- `showLateNoticeForm(deps: BotDeps, actor: Employee, reply: Reply): Promise<void>` và `showOtRequestForm(...)`: người có `attendanceRequired = false` thì trả lời từ chối.
- `submitLateNotice(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'lateNotice' }>): Promise<CardResult>`. Kiểm theo thứ tự:
  - từ chối khi `!attendanceRequired`;
  - từ chối khi `reason` rỗng;
  - từ chối khi `workDate` trước hôm nay;
  - từ chối khi đã có In của ca đó (C12).

  Hợp lệ thì gọi `requests.create` với `type: 'LATE_NOTICE'`, `status: 'Đã ghi nhận'`, `approver: null`. Không gửi thẻ duyệt.
- `submitOtRequest(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'otRequest' }>): Promise<CardResult>`. Kiểm theo thứ tự:
  - từ chối khi `!attendanceRequired`;
  - từ chối khi `reason` rỗng;
  - từ chối khi `end <= start`;
  - từ chối khi `workDate` trước hôm nay.

  Hợp lệ thì gọi `submitRequest` với `type: 'OT'`, `shift: null`, `otStart = instantAt(workDate, start)` và `otEnd = instantAt(workDate, end)`.

- [ ] **Step 1:** Viết test:
  - `parseCommand`:
    - `'/baomuon'` và `'baomuon'` đều cho tên `baomuon`.
    - `'<at>HR Portal</at> /XuatCong 11/2026'` cho `{ name: 'xuatcong', args: '11/2026' }`.
    - `'xin chào'` cho `null`.
  - `/baomuon: lưu LATE_NOTICE Đã ghi nhận, Approver trống, không gửi thẻ duyệt`.
  - `/baomuon sau khi đã check-in ca đó: từ chối`.
  - `/baomuon của CEO (AttendanceRequired = Không): từ chối`.
  - `/dangkyot: tạo OT Chờ duyệt, approver Head TNM010, gửi thẻ duyệt`.
  - `/dangkyot giờ kết thúc trước giờ bắt đầu: từ chối`.
  - `/dangkyot của Head về Admin`.
  - `form /baomuon có đủ ô workDate, shift, reason`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/commands`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add command parsing, late notice and ot request commands`.

### Task 14: `/chamcongho`

**Files:**
- Create: `src/bot/commands/proxy.ts`
- Modify: `src/cards/forms.ts`
- Test: `src/bot/commands/proxy.test.ts`

**Interfaces:**
- `renderProxyForm(d: { employees: Pick<Employee, 'personnelId' | 'fullName' | 'unit'>[]; workDate: LocalDate; time: LocalTime }): Card`: có ô `mode`, `personnelId`, `slot` (4 mốc), `workDate`, `time`, `reason` bắt buộc, và nút `proxy`.
- `showProxyForm(deps: BotDeps, actor: Employee, reply: Reply): Promise<void>`: không phải Admin thì từ chối. Danh sách nhân viên là những người `active` có `attendanceRequired`.
- `submitProxy(deps: BotDeps, actor: Employee, a: Extract<ActionData, { verb: 'proxy' }>): Promise<CardResult>`. Kiểm theo thứ tự:
  1. `actor.role !== 'Admin'`: từ chối.
  2. `reason.trim() === ''`: từ chối.
  3. `workDate` sau hôm nay: từ chối.
  4. Chế độ `one`:
     - Thiếu `personnelId` hoặc không có người đó: từ chối.
     - Hợp lệ thì gọi `writeDay` với `applyPunch` (`trigger: 'proxy'`, `overwrite: true`, `at = instantAt(workDate, time)`), `actor = actor.personnelId`, `reason`.
  5. Chế độ `all`:
     - `!rules.isWorkingDay(workDate, holidays)` thì từ chối (C13).
     - Áp cho người `active` có `attendanceRequired`, có `startDate <= workDate`, và `endDate` trống hoặc không trước `workDate`. Bỏ người có nghỉ phép trùng ca của `slot` (Cả ngày, hoặc đúng nửa đó).
     - Mỗi người một `writeDay` với `overwrite: false`. Các lượt chạy bằng `Promise.all`.
     - Trả thẻ tổng hợp: số người đã ghi, số người bỏ qua vì đã có mốc, số người bỏ qua vì nghỉ.

- [ ] **Step 1:** Viết test:
  - `/chamcongho: Member bị từ chối`. `/chamcongho: Head bị từ chối`. Cả 2 trường hợp đều không ghi bản ghi và không ghi log.
  - `/chamcongho: thiếu lý do bị từ chối`. `lý do chỉ có khoảng trắng bị từ chối`.
  - `1 nhân viên ghi đè mốc đã có`. `/chamcongho 1 nhân viên: 1 dòng có giá trị cũ`. Kỳ vọng:
    - `oldValue` là In cũ, `newValue` là In mới;
    - `actor = 'TNM020'`, `source = 'ADMIN_PROXY'`, `reason` đúng;
    - `SourceAudit` có `ADMIN_PROXY`.
  - `toàn bộ công ty chỉ điền mốc trống`. Có 3 người: một người đã có In (giữ nguyên), một người trống (được điền), một người nghỉ P buổi sáng (bỏ qua). Kỳ vọng `logs` có đúng 1 dòng.
  - `toàn bộ công ty bỏ người không active và CEO`.
  - `toàn bộ công ty ngày Thứ 7: từ chối`.
  - `chấm hộ In chiều không kích hoạt AUTO_OUT_MORNING`.
  - `form /chamcongho chỉ hiện cho Admin`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/commands/proxy.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add admin proxy punch command`.

### Task 15: `/xuatcong`, thẻ báo cáo và thẻ thông báo

**Files:**
- Create: `src/bot/commands/export.ts`, `src/cards/report-card.ts`
- Test: `src/bot/commands/export.test.ts`, `src/cards/report-card.test.ts`

**Interfaces:**
- `renderReport(period: 'Ngày' | 'Tuần', doc: ReportDocument, workDate: LocalDate): Card`:
  - `metrics` dựng thành FactSet.
  - `list` dựng thành TextBlock cho mỗi dòng. Danh sách rỗng thì hiện `emptyText`. Dòng có `approvalRequestId` thì thêm ActionSet `[Duyệt]` `[Từ chối]` (`decide`, `from: 'report'`).
  - `table` dựng thành phần tử `Table`.
  - Em chỉ trình bày, không tính lại số liệu.
- `renderExportReady(month: string, url: string): Card`: có `Action.OpenUrl`.
- `renderAdminAlert(message: string): Card`
- `parseMonthArg(args: string, now: Date): { year: number; month: number } | null`. Chuỗi rỗng thì lấy tháng hiện tại theo giờ VN. Nhận dạng `MM/YYYY`.
- `runExport(deps: BotDeps, actor: Employee, args: string, reply: Reply): Promise<void>`:
  1. Không phải Admin thì trả lời từ chối.
  2. Tháng sai định dạng thì trả lời hướng dẫn.
  3. Trả lời `Đang tạo bảng công tháng MM/YYYY…`.
  4. Trong `KeyedQueue` của module với khóa là tháng: `await deps.rescanLeaves()`, rồi `exporter.export(month, now)`.
  5. Trả lời bằng thẻ `renderExportReady`.
  6. Lỗi thì trả lời lỗi và gọi `logger.error`.

- [ ] **Step 1:** Viết test:
  - `/xuatcong: Head bị từ chối, exporter không được gọi`. `/xuatcong: Member bị từ chối`.
  - `/xuatcong không tham số: tháng hiện tại`. `/xuatcong 11/2026`. `/xuatcong 13/2026: hướng dẫn`.
  - `/xuatcong: trả lời Đang tạo trước, quét lại nghỉ phép trước khi xuất, rồi gửi link`. Thứ tự lượt gọi được ghi vào một mảng chung: `reply(text)`, `rescan`, `export`, `reply(card)`. Thẻ có url của `RecordingMonthlyExporter`.
  - `2 lượt /xuatcong cùng tháng chạy lần lượt`. Exporter giả chờ 1 promise. Lượt thứ 2 chưa gọi `export` khi lượt 1 chưa xong.
  - `exporter lỗi: trả lời lỗi`.
  - `thẻ báo cáo: metrics, list rỗng hiện emptyText, dòng có approvalRequestId có nút decide from report, table có đủ cột`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot/commands/export.test.ts src/cards/report-card.test.ts`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add export command and report cards`.

### Task 16: Router, dựng lại thẻ, `CardSender` thật và `LoggingCardSender`

**Files:**
- Create: `src/bot/router.ts`, `src/bot/views.ts`, `src/bot/card-sender.ts`, `src/bot/logging-card-sender.ts`
- Test: `src/bot/router.test.ts`, `src/bot/views.test.ts`, `src/bot/card-sender.test.ts`, `src/bot/logging-card-sender.test.ts`

`TeamsTransport` (bên dưới) được khai báo ở `card-sender.ts`. `respondToAction` dùng nó để update message gốc mà không cần SDK, nên B16 có test tự động.

**Interfaces:**
- `routeAction(deps: BotDeps, i: { aadObjectId: string; verb: string; data: unknown }): Promise<CardResult>`:
  - `parseActionData` trả `null` thì trả notice "Thẻ không hợp lệ".
  - `resolveActor` trả `null` thì trả notice "Chưa nhận ra bạn".
  - Verb có `personnelId` mà `data.personnelId !== actor.personnelId` thì trả notice "Thẻ này không phải của bạn".
  - Còn lại chuyển cho handler theo `verb`.
- `type InvokeResponse = { statusCode: 200; type: 'application/vnd.microsoft.card.adaptive'; value: Card } | { statusCode: 200; type: 'application/vnd.microsoft.activity.message'; value: string }`
- `respondToAction(deps: BotDeps, transport: TeamsTransport, i: { aadObjectId: string; verb: string; data: unknown; conversationId: string; replyToId: string | null }): Promise<InvokeResponse>` (B16):
  1. Gọi `routeAction`.
  2. Kết quả là `card` và có `replyToId`: `await transport.update(conversationId, replyToId, card)`. Lỗi thì `logger.error` và vẫn trả thẻ.
  3. Đổi `CardResult` thành `InvokeResponse`.

  Việc `await` update trước khi trả lời invoke chưa được kiểm với thời hạn trả lời invoke của Teams. Nếu Task 18 thấy chậm, đổi sang update sau khi trả lời (không `await`).
- `routeMessage(deps: BotDeps, i: { aadObjectId: string; text: string }, reply: Reply): Promise<void>`:
  - Không có lệnh thì trả lời hướng dẫn 4 lệnh.
  - Chưa nhận ra người dùng thì trả lời "Chưa nhận ra bạn, liên hệ HR".
  - Còn lại gọi `show…Form` hoặc `runExport`.
- `type ViewDeps = Omit<BotDeps, 'cards' | 'exporter' | 'rescanLeaves'>`
- `renderIntent(deps: ViewDeps, personnelId: string | null, intent: CardIntent, now: Date): Promise<Card>`: dựng thẻ của cả 8 loại `CardIntent` từ dữ liệu hiện tại.
  - Check-in: chưa có In và khung đã đóng thì `expired`. Đã có In thì `done`, với `late` lấy từ `decideLatePrompt` (`createFromNotice: false`).
  - Check-out chiều: `logwork` lấy theo `intent.logwork`.
  - Giải trình và duyệt: đọc đơn và bản ghi hiện tại.
  - `REPORT`, `EXPORT_READY`, `ADMIN_ALERT`: dựng từ intent.
- `interface TeamsTransport { send(conversationId: string, card: Card): Promise<{ id: string }>; update(conversationId: string, activityId: string, card: Card): Promise<void> }`
- `class TeamsCardSender implements CardSender { constructor(deps: ViewDeps, transport: TeamsTransport) }`:
  - `send`: người nhận `person` thì tra `conversationId` từ `listConversations()` theo `personnelId`. Không có thì ném `Error('Chưa có conversation reference của <id>')`.
  - `update(sent, intent)`: tra người nhận ngược từ `sent.conversationId`, rồi `transport.update` với thẻ dựng lại.
- `class LoggingCardSender implements CardSender { constructor(inner: CardSender, botState: BotStateRepo, clock: Clock) }` (B3). Không chống gửi trùng.
  - `send`:
    1. `putCard` trạng thái `Đang gửi`.
    2. `inner.send`.
    3. Thành công thì `putCard` `Đã gửi` kèm `conversationId` và `activityId`. Lỗi thì `putCard` `Lỗi` kèm `error` rồi ném lại lỗi.
    4. `putCard` đầu tiên lỗi thì ném lỗi và không gửi. `putCard` sau khi gửi thành công mà lỗi thì vẫn trả `SentCard`.
  - `update`: chuyển thẳng cho `inner`.

- [ ] **Step 1:** Viết test:
  - Review Focus #3, `routeAction: data của người khác thì từ chối, không ghi`. TNM002 gửi `punch` với `personnelId: 'TNM001'`. Kỳ vọng `attendance.listInRange` rỗng.
  - `routeAction: người chưa cài app hoặc không khớp email bị từ chối`.
  - `routeAction: data sai schema trả Thẻ không hợp lệ`.
  - `routeAction chuyển đúng handler cho mỗi verb`: một test cho mỗi verb, kiểm tác động nhỏ nhất của handler.
  - `routeMessage: text lạ trả hướng dẫn; /chamcongho của Member bị từ chối`.
  - `respondToAction: kết quả thẻ thì update message gốc`: transport giả ghi lại `update(conversationId, replyToId, card)`, và card được update bằng card trong response.
  - `respondToAction: update lỗi vẫn trả thẻ`.
  - `respondToAction: kết quả message thì không update`.
  - `renderIntent dựng được cả 8 loại intent`. Mỗi loại kiểm 1 dòng chữ đặc trưng.
  - `renderIntent CHECK_IN sau 12:00 chưa bấm: hết hạn`.
  - `TeamsCardSender: gửi tới person dùng conversation của người đó; chưa có conversation thì reject`.
  - `TeamsCardSender.update dựng lại thẻ theo dữ liệu hiện tại`.
  - `LoggingCardSender: Đang gửi rồi Đã gửi kèm activityId`.
  - `LoggingCardSender: gửi lỗi ghi Lỗi kèm error rồi ném lại`.
  - `LoggingCardSender: ghi Đang gửi lỗi thì không gửi`.
  - `LoggingCardSender: gửi 2 lần cùng key thì gửi cả 2, không chống trùng`.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** Chạy `pnpm test src/bot`. Kỳ vọng PASS.
- [ ] **Step 4:** Commit `feat(bot): add action router, card rendering and card senders`.

### Task 17: Ghép Teams SDK và manifest

**Files:**
- Create: `src/bot/app.ts`, `appPackage/manifest.json`, `src/bot/manifest.test.ts`
- Add tay: `appPackage/color.png` (192×192), `appPackage/outline.png` (32×32), lấy từ app "HR Portal (Dev)" trên Developer Portal.

**Interfaces:**
- `createTransport(app: App): TeamsTransport`:
  - `send` dùng `app.send(conversationId, { type: 'message', attachments: [adaptive(card)] })`.
  - `update` dùng client activity của `app.api.conversations`, hàm `update(activityId, …)`.
- `registerHandlers(app: App, deps: BotDeps, transport: TeamsTransport): void`:
  - `install.add`: lấy UPN bằng client member của `api.conversations` (`TeamsChannelAccount.userPrincipalName`), rồi gọi `handleInstall`.
  - `card.action`: trả `respondToAction(deps, transport, { aadObjectId: activity.from.aadObjectId, verb: activity.value.action.verb, data: activity.value.action.data, conversationId: activity.conversation.id, replyToId: activity.replyToId ?? null })`.
  - `message`: gọi `routeMessage`. `reply` gửi text hoặc thẻ bằng `send` của context.
- `manifest.json`:
  - Theo schema mới nhất mà Developer Portal nhận lúc dựng.
  - `id` và `bots[0].botId` để placeholder `00000000-0000-0000-0000-000000000000`. Khi import, thay bằng giá trị của app dev.
  - Bot có scope `personal`, `groupChat`, `team`.
  - `commandLists` có scope `personal` và `groupChat`, với 4 lệnh `baomuon`, `dangkyot`, `chamcongho`, `xuatcong`, mỗi lệnh có mô tả tiếng Việt.

- [ ] **Step 1:** Viết `manifest.test.ts`:
  - `command menu khớp COMMAND_NAMES`: tên lệnh trong `commandLists` bằng đúng tập `COMMAND_NAMES`.
  - `bot có scope personal, groupChat và team`.
- [ ] **Step 2:** Viết `app.ts`. Đối chiếu từng tên API dùng tới với file `.d.ts` của `@microsoft/teams.apps` và `@microsoft/teams.api` 2.2.1 đang cài: `app.on` route name, kiểu trả về của `card.action`, client member, `update` của activity. `app.ts` không có unit test: logic nằm ở `respondToAction`, `routeMessage` và `handleInstall`, còn phần SDK được kiểm khi chạy thật ở Task 18. Lý do này ghi bằng comment ở đầu file.
- [ ] **Step 3:** Chạy `pnpm test src/bot/manifest.test.ts && pnpm typecheck && pnpm lint`. Kỳ vọng sạch.
- [ ] **Step 4:** Commit `feat(bot): wire teams sdk handlers and app manifest`.

### Task 18: Dev runner và chạy thật *(cần E1a)*

**Files:**
- Create: `src/bot/dev/run-dev.ts`

**Interfaces:**
- Chạy bằng `node --env-file=.env --import tsx src/bot/dev/run-dev.ts`. Runner làm các việc sau:
  - `loadConfig(process.env)` và `clockFromConfig`. `DEV_CLOCK_START` dùng để đặt giờ.
  - Dùng repo trong bộ nhớ, seed nhân viên từ `.spike/dev-employees.json`. File này đã nằm trong `.gitignore` và chứa email thật, nên không commit.
  - Dùng `FakeLogworkSource`, `RecordingMonthlyExporter`, `rescanLeaves` không làm gì.
  - `rules`: dùng `attendanceRules` của `src/domain/index.ts` nếu đã có, ngược lại dùng `StubRules`.
  - `cards = new LoggingCardSender(new TeamsCardSender(viewDeps, createTransport(app)), botState, clock)`.
  - Chạy `registerHandlers(app, deps, transport)` rồi `app.start(config.port)`.
  - Route điều khiển `POST http://127.0.0.1:<port+1>/dev/send` với body `{ personnelId?, conversationId?, intent }`, gọi `deps.cards.send`. Chỉ nghe localhost.
- Không có unit test, giống spike P0. Bằng chứng ghi vào "Kết quả DoD".

- [ ] **Step 1:** Viết runner. Chạy `pnpm typecheck && pnpm lint`. Kỳ vọng sạch.
- [ ] **Step 2:** Commit `chore(bot): add dev runner for live teams checks`.
- [ ] **Step 3** *(cần E1a)*: Chuẩn bị.
  - Chạy tunnel theo `scripts/spike/README.md`.
  - Zip `appPackage/` (đã thay id), import vào Developer Portal, messaging endpoint là `https://<tunnel>/api/messages`.
  - Cài cho 3 tài khoản: Member (Unit có đúng 1 Head), Head của Unit đó, và Admin.
  - Kỳ vọng: log có "Đã lưu conversation" 3 lần.
- [ ] **Step 4** *(cần E1a)*: Bấm trong khung.
  - Khởi động với `DEV_CLOCK_START=2026-12-07T08:03:00+07:00`.
  - `POST /dev/send` thẻ `CHECK_IN Sáng` cho Member, rồi bấm.
  - Kỳ vọng: thẻ đổi sang "Đã check-in 08:03" trên desktop, và trên mobile sau khi mở lại chat (update message gốc).
- [ ] **Step 5** *(cần E1a)*: Bấm ngoài khung.
  - Khởi động lại với `DEV_CLOCK_START=2026-12-07T12:05:00+07:00`, gửi `CHECK_IN Sáng`, rồi bấm.
  - Kỳ vọng: thẻ hiện "Đã hết hạn, vui lòng giải trình".
- [ ] **Step 6** *(cần E1a)*: Thẻ duyệt đến đúng người.
  - Gửi `EXPLANATION` (`MISSING_PUNCH`, Chiều) cho Member, rồi gửi giải trình.
  - Kỳ vọng: thẻ duyệt đến chat của Head, không đến Admin.
  - Head bấm Duyệt thì thẻ đổi sang "Đã duyệt".
- [ ] **Step 7:** Chụp bằng chứng bước 3–6 và ghi vào "Kết quả DoD".

### Task 19: Kết quả DoD

- [x] **Step 1:** Chạy `pnpm test && pnpm typecheck && pnpm lint` trên toàn repo và dán output.
- [x] **Step 2:** Chạy `grep -rnE "\.(skip|todo|only)\(" src/bot src/cards`. Kỳ vọng không ra dòng nào.
- [x] **Step 3:** Chạy `grep -rn "teams.apps" src/cards`. Kỳ vọng không ra dòng nào. Chạy `grep -rln "teams.apps" src/bot`. Kỳ vọng chỉ có `app.ts` và `dev/run-dev.ts`.
- [x] **Step 4:** Đối chiếu code với design mục 5, 8, 9. Chỗ nào code làm khác design thì báo lead sửa design kèm lý do (DoD chung).
- [x] **Step 5:** Điền "Kết quả DoD", rồi commit `docs(plan): record p1 teams-bot dod results`.

---

## Giả định mới

| # | Giả định | Nếu sai thì đổi gì |
| :--- | :--- | :--- |
| 1 | Thẻ sau 18:00 luôn hiện 2 nút như design mục 8. C9 ("nút Làm bù hiện khi đơn đang chờ hoặc đã duyệt") coi như đã được A1 thay | Thêm điều kiện ẩn nút ở `renderCheckOut` |
| 2 | `/baomuon` và `/dangkyot` từ chối ngày đã qua. `/chamcongho` từ chối ngày tương lai, nhận mọi ngày đã qua | Đổi kiểm ngày ở Task 13, 14 |
| 3 | `/chamcongho` chế độ 1 nhân viên được dùng cả ngày cuối tuần và ngày lễ (A1: OT duyệt sau `OTEnd` thì Admin chấm hộ) | Thêm kiểm `isWorkingDay` |
| 4 | Duyệt từ thẻ báo cáo trả một dòng thông báo, giữ nguyên thẻ báo cáo. Bấm lại thì nhận "đã duyệt bởi …" | Dựng lại thẻ báo cáo từ `CardLogEntry.intent` |
| 5 | Danh sách lý do giải trình như ở Task 11 | Đổi `EXPLANATION_REASONS` |
| 6 | Không cảnh báo khi người duyệt bị gửi thẻ lần 2 cho cùng đơn; jobs không gửi lại `APPROVAL` | — |
| 7 | Sự kiện cài app bị mất (lúc đó bot không chạy) thì người đó nằm ở mục "Chưa cài bot", bot không tự lưu lại từ tin nhắn | Upsert ở `routeMessage` |
| 8 | Log ghi giá trị cũ và mới dạng ISO UTC; `reports-export` tự định dạng khi xuất Excel | Đổi `toLogEntries` |
| 9 | `TeamsCardSender` gọi `listConversations()` mỗi lần gửi tới `person`, vì contract chỉ tra được theo `aadObjectId`. Lúc 08:00 là khoảng 25 lượt đọc. Cache ở G2 chỉ phủ `getConversation`, nên lead cần bọc thêm `listConversations` khi ghép ở P2 | Lead thêm vào decorator cache ở P2 |

## Yêu cầu đổi contract còn lại

Không có. `src/shared/` chưa có các thay đổi ở mục D, nên plan dựa vào các nguồn sau:
- chữ ký D1 và D5 ở phần H của bản tổng hợp;
- `GraceCheckInput { workDate; lateMinutes; hasReason; weekRequests; excludeRequestId }` theo `p1-attendance-rules.md` (D3);
- mô tả D2, D7, D8, D9 ở phần D.

Lead đưa vào chữ ký khác thì em sửa nơi gọi, không cần đổi plan.

## Kết quả DoD

Nhánh `worktree-agent-a35568b49d6ec49db`, gốc `b8560b4`. Cập nhật sau nghiệm thu P1 trên nhánh `worktree-feat+phase-2` (gốc `35bbdd0`): bắt lỗi cho lệnh gõ chữ, test ở mức handler cho các nhánh Check-in muộn và Check-in chiều, tách `asConversationType`, sửa câu trả lời `/baomuon` gửi lại (mục 12–14 ở "Lệch so với plan" dưới đây). Teams SDK: `@microsoft/teams.apps` và `@microsoft/teams.cards` 2.2.1 (đã có trong `package.json`, tên API trong `app.ts` đối chiếu với `.d.ts` của đúng bản này và qua `pnpm typecheck`).

### DoD `teams-bot` (roadmap mục 5)

| Mục | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Mọi thẻ và mọi nhánh ở design mục 8 có test cho handler | Đạt | Bảng "thẻ × nhánh" ở trên, mỗi dòng có ít nhất 1 test gọi handler thật (`handlePunch`, `handleLateReason`, `handleRecheckLogwork`, `handleOtPunch`, `routeAction`/`respondToAction`), không chỉ hàm phụ: `src/bot/handlers/punch.test.ts` (35 test, gồm describe `Check-in muộn: thẻ trả về từ handlePunch`), `late.test.ts`, `logwork.test.ts`, `ot-punch.test.ts`, `src/bot/router.test.ts` (Review Focus #3, B16, handler ném lỗi). Thẻ dựng riêng ở `src/cards/punch-cards.test.ts` |
| UAT #2: lượt đầu tạo bản ghi, lượt sau cập nhật đúng bản ghi đó | Đạt | `punch.test.ts` › `UAT #2: lượt bấm đầu tạo bản ghi, lượt sau cập nhật đúng bản ghi đó` |
| Bảng người duyệt mục 9 có test cho cả 4 dòng | Đạt | `src/bot/approver.test.ts` › `dòng 1` … `dòng 4`, cộng các biên (nhiều Admin, Unit 2 Head, Head không active, không có Admin) |
| 4 lệnh có test; `/chamcongho`, `/xuatcong` từ chối người không phải Admin; `/chamcongho` từ chối khi thiếu lý do | Đạt | `src/bot/commands/late-notice.test.ts` (gồm `/baomuon gửi lại cho cùng ca: giữ đơn cũ, trả lời nói đã báo trước và hiện lý do đã lưu`), `ot-request.test.ts`, `proxy.test.ts` (`Member bị từ chối`, `Head bị từ chối`, `thiếu lý do bị từ chối`), `export.test.ts` (`Head bị từ chối, exporter không được gọi`, `Member bị từ chối`). Lỗi bất ngờ khi xử lý lệnh: `router.test.ts` › `routeMessage: lệnh ném lỗi (gửi form lỗi): log, báo người gõ câu lỗi ngắn`, `routeMessage: gửi cả câu báo lỗi cũng lỗi: chỉ ghi log, không ném ra ngoài` |
| `/chamcongho` có test cho 2 chế độ | Đạt | `proxy.test.ts` › `toàn bộ công ty chỉ điền mốc trống`, `1 nhân viên ghi đè mốc đã có` |
| Log: đúng 1 dòng cho mỗi mốc bị đổi, kèm giá trị cũ và mới (`/chamcongho`, giải trình duyệt, `AUTO_OUT_MORNING`) | Đạt | `proxy.test.ts` › `/chamcongho 1 nhân viên: 1 dòng có giá trị cũ`; `approval.test.ts` › `duyệt MISSING_PUNCH thiếu 1 mốc: 1 dòng`, `thiếu 2 mốc: 2 dòng`; `punch.test.ts` › `AUTO_OUT_MORNING: … 1 dòng log BOT`; `day-write.test.ts` › `fn bị gọi 2 lần thì log lấy theo lần cuối` |
| Chạy thật trên "HR Portal (Dev)" qua tunnel | **Treo** *(cần E1a)* | Dev runner `src/bot/dev/run-dev.ts` đã viết và chạy thử ở máy với cấu hình giả: bot nghe cổng, `/dev/send` trả `Chưa có conversation reference của TNM001` đúng như khi chưa ai cài app. Bước 3–7 của Task 18 chưa làm. Icon `appPackage/color.png`, `outline.png` chưa có (lấy từ Developer Portal khi có E1a) |

### DoD chung (roadmap mục 3)

| Mục | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Test, typecheck, lint sạch | Đạt | Lần nghiệm thu đầu: `pnpm test` 41 file, 318 test pass; `pnpm typecheck`, `pnpm lint` không lỗi. Lần cập nhật sau nghiệm thu (chỉ chạy phạm vi module, chưa chạy lại toàn repo): `TZ=UTC vitest run src/bot src/cards` 27 file, 294 test pass; `tsc --noEmit` chỉ báo lỗi ở `src/export/` và `src/data/graph/token.ts` do worktree thiếu gói `exceljs`, `@azure/identity` (lỗi môi trường, không thuộc module này); `eslint src/bot src/cards` không lỗi |
| Test xanh với `TZ=UTC` | Đạt | Script `test` chạy `TZ=UTC vitest run` |
| Không có test bị skip | Đạt | `grep -rnE "\.(skip\|todo\|only)\(" src/bot src/cards` không ra dòng nào |
| Không có secret; biến môi trường mới có trong `.env.example` | Đạt | Không thêm biến mới. Dev runner dùng biến có sẵn (`DEV_CLOCK_START`, `ENTRA_*`, `PORT`) và file `.spike/dev-employees.json` (đã gitignore) |
| Code khác design thì design đã sửa | Đạt có điều kiện | Không thấy chỗ code trái design mục 5, 8, 9. Các chỗ design không nói và em tự chọn nằm ở "Lệch so với plan và giả định thêm" dưới đây; lead quyết có ghi vào design không |
| Plan có "Kết quả DoD" | Đạt | Mục này |

Phạm vi: `git diff --name-only b8560b4..HEAD` chỉ có `src/bot/`, `src/cards/`, `appPackage/` và file plan này. `grep -rn "attendance.mutate" src/bot` (trừ test và `testing/`) chỉ ra `day-write.ts`.

Ranh giới import: `grep -rn "teams.apps" src/cards` rỗng; `grep -rln "teams.apps" src/bot` chỉ ra `app.ts` và `dev/run-dev.ts`; `src/cards/` chỉ `import type` từ `@microsoft/teams.cards` và không import `src/bot/`.

### Lệch so với plan và giả định thêm

1. `execute(title, data: ActionSeed, style)` thay vì `data: ActionData`: nút chỉ mang trường cố định, trường từ ô nhập (`reason`, `note`, `reasonChoice`, trường của form) để Teams ghép theo `id` của ô, tránh trùng khóa.
2. `ExplanationView.state.open` có thêm `hint?` (nhắc chọn lý do). `ApprovalView.state.decided` có thêm `retry?` để hiện "Chưa cập nhật được bản ghi, bấm lại để thử" kèm nút thử lại (bước 6 của Task 12).
3. `LoggingCardSender` không nhận `clock`: `updatedAt` do repo ghi (B13), nên tham số này thừa.
4. Thêm `assessLate` (chỉ đọc) trong `handlers/late.ts`; `decideLatePrompt` và `renderIntent` cùng dùng, để dựng thẻ không cần `CardSender`.
5. Từ chối đơn có ghi chú: nối vào `HrRequest.note` dạng `Ghi chú từ chối: …`, giữ ghi chú của người nộp. Contract chỉ có 1 cột `Note`.
6. `CardResult` `card` là trạng thái mới của thẻ (update message gốc cho mọi người, B16); `message` chỉ báo người bấm, thẻ gốc giữ nguyên. Mọi lời từ chối và lỗi đều là `message`: thẻ không hợp lệ, chưa nhận ra người dùng, thẻ của người khác, không có quyền duyệt (thay cho thẻ `forbidden` trong plan), không tìm thấy đơn, lỗi nhập ở form lệnh. Lý do: người lạ bấm trên thẻ báo cáo trong group Admin không được làm thẻ đổi cho mọi người. Test: `router.test.ts` › `người lạ bấm Duyệt trên thẻ báo cáo trong group: không đổi thẻ của mọi người`. `renderApproval` vẫn dựng được trạng thái `forbidden` nhưng bot không dùng.
6b. `conversationType` thiếu hoặc lạ thì coi như không phải chat 1-1 (chỉ ghi log), để conversation của group không bị lưu làm conversation 1-1 của người cài. Hàm `asConversationType` nằm ở `identity.ts` (tách khỏi `app.ts` để test được). Test: `identity.test.ts` › `giữ nguyên 3 loại Teams gửi`, `loại hội thoại %j: không coi là chat 1-1`, `cài app không rõ loại hội thoại: chỉ ghi log, không lưu như chat 1-1`.
6c. `runExport` đọc clock 2 lần: lần đầu để lấy tháng mặc định, lần hai trong hàng đợi để truyền `now` cho `exporter.export`. Như vậy lượt `/xuatcong` thứ hai cùng tháng có tên file khác lượt đầu (B14: trùng tên thì `ExportStore` ném lỗi). Khác ràng buộc "đọc clock 1 lần" của plan.
7. Bấm lại Check-out khi đã có Out, và thẻ 2 lựa chọn sau 18:00, không hiện danh sách logwork (không đọc lại ClickUp).
8. Manifest dùng schema v1.22; cần đối chiếu với bản Developer Portal nhận khi import. `developer.*Url` để `https://example.com`, thay khi import.
9. Quy ước `shift` (lead nhắn trong lúc code): `LATE_GRACE` (từ lời báo trước và từ ô lý do) và `MISSING_PUNCH` luôn có `shift`; `explain` `MISSING_PUNCH` không có ca bị từ chối. `LATE_NOTICE` cũng luôn có ca. Test: `late.test.ts` › `có LATE_NOTICE: tạo LATE_GRACE PreNotified, gửi thẻ duyệt cho Admin` và `gửi lý do: tạo LATE_GRACE, gửi thẻ duyệt cho Admin` (đều kiểm `shift: 'Sáng'`); `explanation.test.ts` › `gửi giải trình trước hạn: …` (kiểm `shift: 'Chiều'`) và `MISSING_PUNCH không có ca: từ chối, không tạo đơn`; `late-notice.test.ts` › `/baomuon: lưu LATE_NOTICE Đã ghi nhận, Approver trống, không gửi thẻ duyệt` và `/baomuon trong ngày, trước khi check-in ca đó: nhận`. Cách hiểu "luồng quên bấm": nút "Quên bấm" sau 18:00 chỉ ghi Out chiều 17:30, không tạo đơn; `MISSING_PUNCH` chỉ được tạo từ thẻ giải trình (B7).
10. Conversation lưu `personnelId` lúc cài app. `TeamsCardSender` tra người nhận theo `personnelId` đã lưu, còn `resolveActor` khớp lại theo UPN mỗi lần bấm. Người cài app trước khi HR nhập hoặc sửa email thì bấm được nhưng không nhận thẻ chủ động cho tới khi cài lại. Đề xuất cho P2: jobs làm mới `personnelId` của conversation theo UPN ở vòng quét 5 phút, hoặc `TeamsCardSender` khớp theo email.
11. Thẻ `OT_PUNCH Out`: handler duyệt chỉ gửi thẻ In (khi duyệt trong khung). Ai gửi thẻ Out lúc `OTEnd` chưa được giao; đề xuất jobs gửi.
12. `routeMessage` bắt mọi lỗi của lệnh gõ chữ như `respondToAction`: ghi log `Lỗi khi xử lý lệnh`, trả người gõ `MESSAGE_FAILED`; gửi câu đó cũng lỗi thì chỉ ghi log. Đã ghi vào design mục 9.
13. `/baomuon` gửi lại cho ca đã có lời báo trước: đơn lưu giữ lý do cũ (repo dùng lại mã đơn trùng), nên câu trả lời nói rõ ca đó đã được báo trước và hiện lý do đang lưu, không hiện lý do vừa gõ. Đã ghi vào design mục 9.
14. Test của các nhánh Check-in muộn trước đây chỉ kiểm object `LatePrompt` của `decideLatePrompt`; nay có thêm test qua `handlePunch` kiểm thẻ trả về (câu nói lý do, có hay không ô `reason` và nút `Gửi lý do`). Các test cũ trong `late.test.ts` được đổi tên thành `decideLatePrompt: …` để tên không nói "thẻ" khi không kiểm thẻ.

Không có yêu cầu đổi contract: chữ ký thật trong `src/shared/` khớp plan.

