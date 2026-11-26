# P1 `attendance-rules`: Implementation Plan

> Cách thực thi do anh chọn lúc duyệt plan. Các bước dùng checkbox (`- [ ]`) để đánh dấu tiến độ.

**Goal:** Cài mọi hàm của `AttendanceRules` trong `src/domain/`, dưới dạng hàm thuần. Mỗi quy tắc ở design mục 7 có test. Không phút muộn hay về sớm nào bị cộng vào lũy kế hai lần.

**Architecture:**
- `src/domain/` chỉ import từ `src/shared/`, không có I/O. Giờ hiện tại đến qua `DayInput.now`.
- Phần lõi là hàm nội bộ `evaluateDay(input)`. Hàm này đánh giá từng ca một lần. `computeDay` lấy các trường cần lưu từ kết quả đó; `describeDay` lấy ô Excel và danh sách vi phạm. Vì dùng chung một chỗ tính, bản ghi trên SharePoint và Excel không thể lệch nhau.
- `index.ts` xuất object `attendanceRules: AttendanceRules`. `reports-export` nhận object này qua factory, `teams-bot` và jobs gọi trực tiếp.

**Tech Stack:** TypeScript strict, vitest, các hàm ngày giờ trong `src/shared/time.ts`. Không thêm dependency.

**Spec:**
- [design](../specs/2026-11-25-hr-bot-design.md): mục 7 (toàn bộ), mục 6 (`DailyCode`, cột `HR_Attendance_Records`), mục 8 (`AUTO_OUT_MORNING`, các nút sau 18:00), mục 12 (`Chờ`, `—`, `GoLiveDate`).
- [roadmap](2026-11-25-hr-bot-roadmap.md): mục 5, phần `attendance-rules`.
- Tổng hợp quyết định vòng 1 (phần A, B, C, D, G, H): [p1-decisions.md](p1-decisions.md).
- [team-conventions](../../agents/team-conventions.md), [GLOSSARY.md](../../../GLOSSARY.md).

## Global Constraints

- **Contract:** theo chữ ký đã đóng băng ở mục D và H của bản tổng hợp. Lead sửa `src/shared/` trước khi em code. Nếu chữ ký thật khác plan, em dừng và báo lead, không tự sửa `src/shared/`.
  - `DayInput.holidays: LocalDate[]` phủ [`workDate`, `workDate + 31`].
  - `GraceCheckInput.workDate`.
  - `shiftLateMinutes`, `describeDay`, `logworkStatusOf`.
- **Ranh giới thư mục:** chỉ sửa `src/domain/` và file plan này.
- **Thời gian:**
  - Không gọi `new Date()` hay `Date.now()`.
  - Mốc giờ của ca dựng bằng `instantAt(workDate, shifts.*)`.
  - Mọi hiệu thời gian tính theo ms, rồi lấy phần nguyên xuống theo phút: `Math.floor(ms / 60_000)`.
- **Không đọc trường dẫn xuất đã lưu.** `computeDay` và `describeDay` chỉ đọc 4 mốc giờ và `logworkStatus` của `record`. Không đọc `shift*Status`, `dailyCode`, `*Minutes`, `isCompensated`, `flags`, `sourceAudit`.
- **Hằng số nghiệp vụ** đặt ở đầu file dùng nó:
  - Ngưỡng ân hạn: 30 phút.
  - Giờ đóng Out chiều: `23:59`.
  - Hạn giải trình: `10:00`.
  - Giờ ca và khung đúng giờ lấy từ `ShiftConfig`.
- **Test:**
  - Chạy với `TZ=UTC` qua `pnpm test`.
  - Tên test bắt đầu bằng mã quy tắc, ví dụ `it('R12 ...')`, để bảng "Quy tắc → test" tra được bằng `grep`. Tên test luôn đặt trong nháy đơn, kể cả trong `it.each`.
  - Không viết test mà dùng `.skip` hay `.only`.
- **Commit:** một dòng `<type>(<scope>): <summary>`.

## Review Focus

Năm tình huống dễ hỏng nhất. Mỗi tình huống có test ở task sở hữu code.

1. **Phạt hai lần khi ân hạn, muộn không ân hạn và về sớm cùng rơi vào một ngày.** Test bất biến `shortfallMinutes ≤ lateMinutes + earlyMinutes` chạy trên toàn bộ bảng kịch bản của Task 7 (`R11 bất biến`).
2. **Trường dẫn xuất cũ làm đổi kết quả.** Một bản ghi mang `shortfallMinutes = 999`, `dailyCode = 'Ro'`, `isCompensated = true` phải cho kết quả giống bản ghi sạch. Tính lại nhiều lần thì kết quả không đổi (Task 6, `R6 idempotent`).
3. **Biên nửa mở của giờ đóng ca và ngày giờ VN.**
   - `now = 12:00:00` đã đóng In sáng; `11:59:59` thì chưa.
   - Ca của ngày D đã đóng hết khi `now` là 00:00 ngày D+1 giờ VN (`2026-12-08T17:00:00Z` với D = `2026-12-08`).
   - Test ở Task 2 (`R23 biên đóng ca`).
4. **Nghỉ nửa ngày làm lệch mốc làm bù.**
   - Sáng muộn 20 có ân hạn, chiều nghỉ P, Out sáng 12:20 → shortfall 0. Mốc bù là 12:00, không phải 17:30.
   - Ca đang nghỉ mà có mốc và có đơn `LATE_GRACE` đã duyệt: nghỉ thắng, không tính muộn, không tính bù.
   - Test ở Task 7 (`R9 nghỉ chiều`, `R31 nghỉ thắng mốc`).
5. **Duyệt đồng thời hai đơn `LATE_GRACE` trong cùng tuần.**
   - Hai đơn cùng `Chờ duyệt`; duyệt đơn tạo trước → đủ điều kiện; duyệt đơn tạo sau → không đủ.
   - Đơn ghi ngày CN không bị tính sang tuần sau.
   - Test ở Task 5 (`R14 duyệt đồng thời`, `R14 CN sang Thứ 2`).

## File Structure

```text
src/domain/index.ts            attendanceRules: AttendanceRules
src/domain/calendar.ts         isWorkingDay, classifyOtDay, explanationDeadline, weekRangeOf
src/domain/shift.ts            shiftLateMinutes, shiftEarlyMinutes, isShiftClosed
src/domain/deduction.ts        monthlyDeduction
src/domain/daily-code.ts       formatDailyCode
src/domain/grace.ts            isGraceEligible
src/domain/evaluate-day.ts     evaluateDay (nội bộ), computeDay, describeDay
src/domain/ot.ts               otMinutes (nội bộ)
src/domain/logwork.ts          logworkStatusOf, isLogworkViolation (nội bộ)
src/domain/fixtures.ts         builder dữ liệu cho test (chỉ test import)
src/domain/*.test.ts           test cạnh từng file; describe-day.test.ts cho describeDay
src/domain/uat.test.ts         UAT #3, #8, #9 và 4 tình huống DoD
```

**Fixture mặc định** (`fixtures.ts`):
- `D = '2026-12-08'` (Thứ 3), `GO_LIVE = '2026-12-07'`.
- `SHIFTS` = 08:00–12:00, 13:30–17:30, khung đúng giờ 15 phút.
- `employee()`: `TNM001`, Member, `startDate = '2026-01-01'`, `endDate = null`, `attendanceRequired = true`, `logworkRequired = true`, `clickUpUserId = 'cu1'`.
- `at(date, 'HH:MM[:SS]')` → `Date`, dựng bằng `instantAt` cộng thêm giây.
- `record({ in1, out1, in2, out2, logworkStatus })`, `leave(half, type)`, `request(type, status, { shift, otStart, otEnd, createdAt })`.
- `dayInput(overrides)`: mặc định `now = at(D + 1, '09:00')`. Lúc đó mọi ca đã đóng mà chưa tới hạn giải trình.

## Bảng DoD → task

| Mục DoD (roadmap mục 5) | Task | Test chứng minh |
| :--- | :--- | :--- |
| Cài mọi hàm trong contract | 10 | `index.test.ts` › `có đủ 9 hàm của AttendanceRules`. Thêm `pnpm typecheck` (`satisfies AttendanceRules`) |
| Bảng quy tắc mục 7 → test | 10 | Bảng "Quy tắc → test" dưới đây; Task 10 Step 3 kiểm bằng `grep` |
| Mọi biên trong file agent | 1–7 | Bảng "Biên trong file agent" dưới đây |
| UAT #3 | 10 | `uat.test.ts` › `UAT3 ca sáng đủ In/Out được 0.5 công` |
| UAT #8 | 10 | `uat.test.ts` › `UAT8 muộn 20 có ân hạn, bù đủ → X, IsCompensated` |
| UAT #9 | 10 | `uat.test.ts` › `UAT9 có lý do bị từ chối → cộng đủ, cuối tháng 0.25`; `UAT9 không có đơn → như bị từ chối` |
| Một phút muộn chỉ cộng 1 lần | 6, 10 | `R6 idempotent`; `uat.test.ts` › `DoD tính lại 5 lần, tổng tháng không đổi` |
| Thêm nghỉ phép rồi tính lại | 10 | `uat.test.ts` › `DoD thêm nghỉ phép cùng bản ghi → đổi theo nghỉ phép` |
| `Lỗi đọc` không thành vi phạm | 9 | `R30 Lỗi đọc không vi phạm` (cả sau hạn và khi có đơn bị từ chối) |
| `NO_LOGWORK` bị từ chối vẫn tính công theo giờ | 9 | `R29 NO_LOGWORK từ chối vẫn X` |
| Biên mơ hồ đã chốt và ghi vào design | 11 | Đạt: lead chốt G1–G8 ở `p1-decisions.md` phần J và đã ghi vào design mục 7, mục 10 (bằng chứng ở "Kết quả DoD") |

## Biên trong file agent → test

| Biên | Test |
| :--- | :--- |
| Check-in 08:15 so với 08:16 | `shift.test.ts` › `R4 08:15:59 đúng giờ, 08:16:00 muộn 16` |
| Muộn 29 so với 30 phút | `grace.test.ts` › `R8 muộn 29 đủ, muộn 30 không đủ` |
| Lũy kế 59, 60, 179, 180 | `deduction.test.ts` › `R17 bảng bậc` |
| Ân hạn lần 2 cùng tuần | `grace.test.ts` › `R14 tuần đã có đơn Đã duyệt hoặc Chờ duyệt` |
| Ân hạn ngày CN rồi sang Thứ 2 | `grace.test.ts` › `R14 CN sang Thứ 2` |
| Làm bù đủ và thiếu vài phút | `evaluate-day.test.ts` › `R10 bù đủ`, `R10 bù thiếu 3 phút` |
| `0.5X+0.5P` | `daily-code.test.ts` › `R28 ghép theo thứ tự cố định`; `evaluate-day.test.ts` › `R28 nghỉ chiều P` |
| Hạn qua cuối tuần, qua ngày lễ | `calendar.test.ts` › `R24 Thứ 6 → Thứ 2`, `R24 qua lễ và cuối tuần` |
| Ngày trước `GoLiveDate` | `evaluate-day.test.ts` › `R32 trước GoLive` |

## Quy tắc → test

Mã R ứng với từng ý trong design mục 7, theo thứ tự xuất hiện.

| Mã | Quy tắc (design mục 7) | Test |
| :--- | :--- | :--- |
| R1 | Ca sáng 08:00–12:00, chiều 13:30–17:30, mỗi ca 0.5 công | `shift.test.ts` › `R1 giờ ca lấy từ ShiftConfig`; `UAT3` |
| R2 | In trong 08:00–08:15 / 13:30–13:45 là đúng giờ | `shift.test.ts` › `R2 khung đúng giờ sáng và chiều` |
| R3 | Phút muộn tính từ đầu ca | `shift.test.ts` › `R3 08:20 → 20, 13:50 → 20` |
| R4 | Làm tròn xuống theo phút, cả muộn lẫn sớm | `shift.test.ts` › `R4 08:15:59…`, `R4 Out 17:29:30 sớm 0` |
| R5 | Phân loại mốc In là `shiftLateMinutes` | `evaluate-day.test.ts` › `R5 lateMinutes bằng shiftLateMinutes` |
| R6 | Mọi phút muộn và sớm cộng vào lũy kế trừ khi được ân hạn; mỗi ngày ghi đè | `R6 muộn và sớm cộng vào shortfall`, `R6 idempotent` |
| R7 | Ca muộn mà thành `Ro` thì không cộng phút muộn; `LateMinutes` vẫn ghi | `R7 muộn rồi Ro` |
| R8 | Ân hạn đủ 4 điều kiện | `grace.test.ts` › `R8 muộn 29 đủ, muộn 30 không đủ`, `R8 không lý do`, `R8 đúng giờ thì không áp dụng` |
| R9 | Phút bù = phút sau ca cuối (17:30, hoặc 12:00 nếu chiều nghỉ) | `R9 bù sau 17:30`, `R9 nghỉ chiều` |
| R10 | Bù chỉ cho phần muộn được ân hạn; đủ thì 0 và `IsCompensated`; thiếu thì cộng phần thiếu | `R10 bù đủ`, `R10 bù thiếu 3 phút` |
| R11 | Muộn không ân hạn và về sớm cùng ngày vẫn cộng | `R11 sáng ân hạn, chiều không → 16`, `R11 bất biến` |
| R12 | Không được ân hạn thì cộng toàn bộ | `R12 từ chối`, `R12 không có đơn`, `R12 muộn ≥ 30 không có đơn` |
| R13 | Về sớm không có ân hạn | `R13 về sớm khi có đơn ân hạn đã duyệt` |
| R14 | "Lần đầu trong tuần" và kiểm tra lại lúc duyệt | `grace.test.ts` › `R14 tuần đã có đơn…`, `R14 đơn Từ chối không tính`, `R14 CN sang Thứ 2`, `R14 duyệt đồng thời` |
| R15 | Đơn `LATE_GRACE` đang chờ: cộng đủ, ô `Chờ`, duyệt muộn thì bù có tác dụng | `R15 đang chờ`, `R15 duyệt sau 23:59` |
| R16 | Tin đơn đã duyệt kể cả khi In bị sửa thành muộn ≥ 30 | `R16 tin đơn đã duyệt` |
| R17 | `round_half_up(tổng / 120) × 0.25` | `deduction.test.ts` › `R17 bảng bậc` |
| R18 | KL là cùng cơ chế, không phạt thêm | `R18 shortfall không đổi DailyCode`; `UAT9` |
| R19 | Ca thiếu mốc → `Chờ giải trình` | `R19 thiếu Out sáng`, `R19 thiếu cả hai mốc` |
| R20 | Không nộp trước hạn → `Ro` | `R20 qua hạn không có đơn` |
| R21 | Giải trình duyệt: mốc được điền nên ca hợp lệ; đơn duyệt mà chưa điền mốc vẫn `Chờ giải trình` | `R21 mốc điền 12:00 → hợp lệ`, `R21 đơn duyệt mà chưa điền mốc vẫn Chờ giải trình` |
| R22 | Giải trình bị từ chối → `Ro` | `R22 từ chối trước hạn vẫn Ro` |
| R23 | Giờ đóng ca; Out sớm hơn In đi theo luồng thiếu mốc | `shift.test.ts` › `R23 biên đóng ca`; `R23 Out sớm hơn In`, `R23 Out sớm hơn In, giải trình bị từ chối`, `R23 ca đang mở` |
| R24 | Hạn = 10:00 ngày làm việc kế tiếp | `calendar.test.ts` › `R24 ngày thường`, `R24 Thứ 6 → Thứ 2`, `R24 qua lễ và cuối tuần` |
| R25 | Đơn tạo lúc nộp; có đơn chờ thì qua hạn vẫn `Chờ giải trình` | `R25 đơn chờ qua hạn` |
| R26 | Xóa nghỉ phép sau hạn → `Ro` ngay | `R26 xóa nghỉ sau hạn` |
| R27 | Ca hợp lệ khi đủ In, Out, mốc từ mọi nguồn | `R27 bỏ qua sourceAudit` |
| R28 | 2 ca `X`, 1 ca `0.5X`, ca nghỉ theo `HR_Leaves`/`HR_Holidays`; định dạng mã | `daily-code.test.ts` › `R28 …`; `R28 nghỉ chiều P` |
| R29 | Logwork không bao giờ đổi công; đơn chờ không ghi `Chờ` | `R29 NO_LOGWORK từ chối vẫn X`, `R29 NO_LOGWORK chờ không thành Chờ` |
| R30 | Vi phạm thiếu logwork; `Lỗi đọc` không bao giờ vi phạm | `R30 vi phạm khi bị từ chối`, `R30 vi phạm khi qua hạn không nộp`, `R30 Lỗi đọc không vi phạm`, `R30 đang chờ chưa vi phạm` |
| R31 | Lễ > nghỉ > mốc; hai dòng nghỉ trùng ca: KL > Ô > P | `R31 lễ thắng nghỉ`, `R31 nghỉ thắng mốc`, `R31 hai dòng nghỉ` |
| R32 | Ngoài phạm vi thì rỗng, không `Ro`; không xét `Active` | `R32 trước GoLive`, `R32 trước StartDate, sau EndDate`, `R32 AttendanceRequired = Không`, `R32 không xét cột Active` |
| R33 | `describeDay`: ô từng ca và vi phạm | `describe-day.test.ts` › `R33 …` |
| R34 | OT tính khi đơn đã duyệt lúc tính lại | `ot.test.ts` › `R34 đơn chờ → 0`, `R34 duyệt sau khi làm vẫn tính` |
| R35 | OT ngày thường = giao [17:30, Out] với khung duyệt; bù trước | `ot.test.ts` › `R35 giao khung`, `R35 bù trước OT` |
| R36 | OT cuối tuần và lễ = giao [In, Out] với khung, không trừ trưa; thiếu mốc → 0 | `ot.test.ts` › `R36 cuối tuần`, `R36 thiếu mốc`, `R36 ngày lễ giữ L` |
| R37 | OT tách theo loại ngày | `calendar.test.ts` › `R37 lễ > cuối tuần > thường` |
| R38 | `LogworkStatus` (design mục 6, B5 của bản tổng hợp) | `logwork.test.ts` › `R38 …` |
| R39 | Lũy kế theo trạng thái ca: chỉ ca `Ro` được miễn phút muộn; ca `Chờ giải trình` và ca đang mở tạm cộng như ca thường (ân hạn, làm bù áp như thường); phút về sớm luôn cộng; ca Out sớm hơn In không góp phút (chờ lead chốt) | `R39 ca Chờ giải trình tạm cộng phút muộn`, `R39 ca thành Ro thì bỏ phút muộn`, `R39 về sớm của ca Chờ giải trình tạm cộng`, `R39 về sớm của ca Ro vẫn cộng`, `R39 ca đang mở tạm cộng phút muộn`, `R39 ân hạn ở ca Chờ giải trình được bù như ca thường`; `R23 Out sớm hơn In` |
| R40 | Đơn `LATE_GRACE`, `MISSING_PUNCH` có `Shift` trống không áp cho ca nào | `R40 đơn LATE_GRACE có Shift trống không áp cho ca nào`, `R40 đơn MISSING_PUNCH có Shift trống không áp cho ca nào` |
| R41 | Nghỉ phép ghi vào Thứ 7, CN không phải ngày lễ bị bỏ qua: hai ca trống, `DailyCode` trống | `R41 nghỉ phép vào Thứ 7, CN bị bỏ qua` |

Các test không ghi file nằm ở `evaluate-day.test.ts`.

---

### Task 1: Lịch

**Files:**
- Create: `src/domain/calendar.ts`, `src/domain/calendar.test.ts`, `src/domain/fixtures.ts`

**Interfaces:**
- Consumes: `LocalDate`, `addDays`, `dayOfWeek`, `instantAt` (`src/shared/time.ts`); `OtDayType`.
- Produces:
  - `isWorkingDay(date: LocalDate, holidays: LocalDate[]): boolean`: Thứ 2 đến Thứ 6, không nằm trong `holidays`.
  - `classifyOtDay(date: LocalDate, holidays: LocalDate[]): OtDayType`.
  - `explanationDeadline(workDate: LocalDate, holidays: LocalDate[]): Date`: 10:00 giờ VN của ngày làm việc đầu tiên sau `workDate`.
  - `weekRangeOf(date: LocalDate): { from: LocalDate; to: LocalDate }`: Thứ 2 tới CN, dùng nội bộ trong domain.
  - `fixtures.ts` như mô tả ở File Structure.

- [x] **Step 1:** Viết test:
  - `R24 ngày thường`: `explanationDeadline('2026-12-08', [])` → `'2026-12-09T03:00:00.000Z'`.
  - `R24 Thứ 6 → Thứ 2`: `('2026-12-11', [])` → `'2026-12-14T03:00:00.000Z'`.
  - `R24 qua lễ và cuối tuần`: `('2026-12-31', ['2027-01-01'])` → `'2027-01-04T03:00:00.000Z'`.
  - `R24 hạn tính từ ngày OT Thứ 7`: `('2026-12-12', [])` → `'2026-12-14T03:00:00.000Z'`.
  - `isWorkingDay`:
    - `'2026-12-12'` → `false`.
    - `'2027-01-01'` có trong `holidays` → `false`.
    - `'2026-12-08'` → `true`.
  - `R37 lễ > cuối tuần > thường`:
    - `classifyOtDay('2026-12-12', [])` → `'Cuối tuần'`.
    - `('2026-12-12', ['2026-12-12'])` → `'Ngày lễ'`.
    - `('2026-12-08', [])` → `'Ngày thường'`.
  - `weekRangeOf('2026-12-13')` → `{ from: '2026-12-07', to: '2026-12-13' }`; `weekRangeOf('2026-12-14')` → `{ from: '2026-12-14', to: '2026-12-20' }`.
- [x] **Step 2:** Cài 4 hàm và `fixtures.ts`.
- [x] **Step 3:** Chạy `pnpm test src/domain/calendar.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(domain): add working day, deadline and ot day calendar rules`.

### Task 2: Mốc giờ của ca

**Files:**
- Create: `src/domain/shift.ts`, `src/domain/shift.test.ts`

**Interfaces:**
- Consumes: `ShiftConfig`, `ShiftName`, `instantAt`.
- Produces:
  - `shiftLateMinutes(workDate: LocalDate, shift: ShiftName, punchIn: Date, shifts: ShiftConfig): number`.
    - Gọi `m = floor((punchIn − giờ bắt đầu ca) / 1 phút)`.
    - Trả `m` khi `m > onTimeWindowMinutes`, ngược lại trả 0.
  - `shiftEarlyMinutes(workDate: LocalDate, shift: ShiftName, punchOut: Date, shifts: ShiftConfig): number`: `max(0, floor((giờ kết thúc ca − punchOut) / 1 phút))`.
  - `type Punch = 'InSáng' | 'OutSáng' | 'InChiều' | 'OutChiều'`.
  - `punchClosesAt(workDate: LocalDate, punch: Punch, shifts: ShiftConfig): Date`: In sáng đóng lúc `morning.end`, Out sáng lúc `afternoon.start`, In chiều lúc `afternoon.end`, Out chiều lúc 23:59.
  - `isShiftClosed(workDate, shift, punchIn: Date | null, punchOut: Date | null, now: Date, shifts): boolean`: đúng khi có mốc thiếu mà `now ≥ punchClosesAt` của mốc đó.

- [x] **Step 1:** Viết test:
  - `R1 giờ ca lấy từ ShiftConfig`: đổi `morning.start` thành `08:30` thì In 08:50 → 20.
  - `R2 khung đúng giờ sáng và chiều`:
    - `shiftLateMinutes(D, 'Sáng', at(D,'08:15'), SHIFTS)` → 0.
    - `('Chiều', at(D,'13:45'))` → 0.
    - `('Sáng', at(D,'07:50'))` → 0.
  - `R3 08:20 → 20, 13:50 → 20`.
  - `R4 08:15:59 đúng giờ, 08:16:00 muộn 16`: lần lượt → 0 và 16.
  - `R4 Out 17:29:30 sớm 0`: `shiftEarlyMinutes(D, 'Chiều', at(D,'17:29:30'))` → 0; `at(D,'17:29:00')` → 1; `at(D,'16:00')` → 90; `at(D,'18:00')` → 0.
  - `R23 biên đóng ca`:
    - In sáng thiếu: `now = at(D,'11:59:59')` → `false`; `at(D,'12:00')` → `true`.
    - Out sáng thiếu: `at(D,'13:29:59')` → `false`; `at(D,'13:30')` → `true`.
    - Out chiều thiếu: `at(D,'23:58:59')` → `false`; `at(D,'23:59')` → `true`.
    - Có đủ 2 mốc → luôn `false`.
    - `now = new Date('2026-12-08T17:00:00Z')` (00:00 ngày D+1 giờ VN) → `true` cho mọi mốc thiếu.
- [x] **Step 2:** Cài 4 hàm.
- [x] **Step 3:** Chạy `pnpm test src/domain/shift.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(domain): add shift late, early and closing rules`.

### Task 3: Trừ công cuối tháng

**Files:**
- Create: `src/domain/deduction.ts`, `src/domain/deduction.test.ts`

**Interfaces:**
- Produces: `monthlyDeduction(totalShortfallMinutes: number): number`. Tính bằng số nguyên `Math.floor((total + 60) / 120) * 0.25`, nên không có sai số làm tròn số thực.

- [x] **Step 1:** Viết test `R17 bảng bậc` (`it.each`):

  | Phút | 0 | 59 | 60 | 179 | 180 | 299 | 300 | 419 | 420 | 539 | 540 |
  | :--- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | Công trừ | 0 | 0 | 0.25 | 0.25 | 0.5 | 0.5 | 0.75 | 0.75 | 1 | 1 | 1.25 |

- [x] **Step 2:** Cài hàm.
- [x] **Step 3:** Chạy `pnpm test src/domain/deduction.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(domain): add monthly deduction tiers`.

### Task 4: Định dạng `DailyCode`

**Files:**
- Create: `src/domain/daily-code.ts`, `src/domain/daily-code.test.ts`

**Interfaces:**
- Produces:
  - `type HalfCode = 'X' | 'P' | 'Ô' | 'KL' | 'L' | 'Ro'`.
  - `formatDailyCode(morning: HalfCode | null, afternoon: HalfCode | null): string | null`.
    - Hai ca cùng mã → mã đó.
    - Khác mã → `0.5A+0.5B`, theo thứ tự X, P, Ô, KL, L, Ro.
    - Chỉ một ca có mã → `0.5A`.
    - Cả hai `null` → `null`.

- [x] **Step 1:** Viết test `R28`:
  - `('X','X')` → `'X'`; `('P','P')` → `'P'`.
  - `('X','P')` và `('P','X')` → `'0.5X+0.5P'`.
  - `('Ro','X')` → `'0.5X+0.5Ro'`; `('KL','Ô')` → `'0.5Ô+0.5KL'`.
  - `('X', null)` → `'0.5X'`; `(null,'P')` → `'0.5P'`; `(null, null)` → `null`.
- [x] **Step 2:** Cài hàm.
- [x] **Step 3:** Chạy `pnpm test src/domain/daily-code.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(domain): add daily code formatting`.

### Task 5: Điều kiện ân hạn

**Files:**
- Create: `src/domain/grace.ts`, `src/domain/grace.test.ts`

**Interfaces:**
- Consumes: `GraceCheckInput { workDate; lateMinutes; hasReason; weekRequests; excludeRequestId }`, `weekRangeOf` (Task 1).
- Produces: `isGraceEligible(input: GraceCheckInput): boolean`. Đúng khi đủ cả ba điều kiện:
  - `0 < lateMinutes < 30` và `hasReason`.
  - Trong `weekRequests`, xét các đơn `type = 'LATE_GRACE'` có `workDate` trong `weekRangeOf(input.workDate)` và `requestId ≠ excludeRequestId`. Không đơn nào ở `Đã duyệt`.
  - Không đơn nào ở `Chờ duyệt` mà "tạo trước" đơn đang xét:
    - `excludeRequestId = null` (lúc tạo đơn): mọi đơn `Chờ duyệt` đều tính.
    - Có `excludeRequestId` (lúc duyệt): chỉ tính đơn có `createdAt` nhỏ hơn đơn bị loại. `createdAt` bằng nhau thì so `requestId`.
    - Không tìm thấy đơn bị loại trong `weekRequests`: mọi đơn `Chờ duyệt` đều tính.

- [x] **Step 1:** Viết test. Mặc định: `workDate = '2026-12-10'`, `lateMinutes = 20`, `hasReason = true`.
  - `R8 muộn 29 đủ, muộn 30 không đủ`: 29 → `true`, 30 → `false`.
  - `R8 không lý do`: `hasReason = false` → `false`.
  - `R8 đúng giờ thì không áp dụng`: 0 → `false`.
  - `R14 tuần đã có đơn Đã duyệt hoặc Chờ duyệt`: có 1 đơn ngày `'2026-12-08'` → `false` với cả 2 trạng thái.
  - `R14 đơn Từ chối không tính`: đơn ngày `'2026-12-08'` ở `Từ chối` → `true`.
  - `R14 loại khác và tuần khác không tính`: đơn `LATE_NOTICE` cùng tuần, và đơn `LATE_GRACE` `Đã duyệt` ngày `'2026-12-04'` → `true`.
  - `R14 CN sang Thứ 2`: có đơn `Đã duyệt` ngày `'2026-12-13'` (CN).
    - `workDate = '2026-12-14'` (Thứ 2) → `true`.
    - `workDate = '2026-12-12'` (Thứ 7, cùng tuần Thứ 2–CN) → `false`.
  - `R14 duyệt đồng thời`: đơn A (`createdAt` 08:20) và đơn B (08:21), cùng `Chờ duyệt`.
    - `excludeRequestId = A` → `true`.
    - `excludeRequestId = B` → `false`.
    - `excludeRequestId = null` → `false`.
- [x] **Step 2:** Cài hàm.
- [x] **Step 3:** Chạy `pnpm test src/domain/grace.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(domain): add late grace eligibility check`.

### Task 6: `evaluateDay` và `computeDay` (chưa có ân hạn và OT)

**Files:**
- Create: `src/domain/evaluate-day.ts`, `src/domain/evaluate-day.test.ts`

**Interfaces:**
- Consumes: `DayInput` (với `holidays: LocalDate[]`), `DayResult`, Task 1, 2, 4.
- Produces:
  - Kiểu nội bộ:
    ```ts
    interface ShiftEval {
      kind: 'out-of-scope' | 'none' | 'holiday' | 'leave' | 'work';
      status: ShiftStatus | null;
      half: HalfCode | null;        // để định dạng DailyCode
      valid: boolean;               // có đủ In, Out và Out ≥ In
      lateMinutes: number;
      earlyMinutes: number;
      grace: 'none' | 'pending' | 'approved';
    }
    interface DayEval { morning: ShiftEval; afternoon: ShiftEval; result: DayResult }
    ```
  - `evaluateDay(input: DayInput): DayEval` (nội bộ).
  - `computeDay(input: DayInput): DayResult`, trả về `evaluateDay(input).result`.
- **Phân loại từng ca**, theo thứ tự (thuật toán chưa được test xác định đủ, nên ghi ra ở đây):
  1. Ngoài phạm vi khi có một trong các điều kiện: `workDate < goLiveDate`, `< employee.startDate`, `> employee.endDate`, hoặc `!employee.attendanceRequired`. Khi đó `kind = 'out-of-scope'`, mọi trường rỗng hoặc 0.
  2. `workDate` có trong `holidays` → `holiday`, `Nghỉ lễ (L)`, `half = 'L'`.
  3. Thứ 7 hoặc CN → `none`, `status = null`.
  4. Có dòng nghỉ phủ ca (`Cả ngày` hoặc đúng nửa ca) → `leave`. Có nhiều dòng thì chọn theo KL > Ô > P. Bỏ qua mốc giờ.
  5. Còn lại → `work`.
     - Đủ In và Out, Out ≥ In: `valid`. Status là `Muộn` khi `lateMinutes > 0`, ngược lại `Đúng giờ`. `half = 'X'`.
     - Thiếu mốc mà ca chưa đóng → `status = null`.
     - Ca hỏng là ca thiếu mốc mà đã đóng, hoặc ca có Out sớm hơn In (bất kể giờ). Ca hỏng xét theo luồng đơn và hạn nộp:
       - Đơn `MISSING_PUNCH` của ca đó bị `Từ chối` → `Ro`.
       - Có đơn ở trạng thái khác → `Chờ giải trình`.
       - Không có đơn: `now ≥ explanationDeadline(workDate, holidays)` → `Ro`, ngược lại `Chờ giải trình`.
     - `Ro` thì `half = 'Ro'`.
  - Mốc của ca sáng là `inMorning`/`outMorning`, ca chiều là `inAfternoon`/`outAfternoon`.
  - `lateMinutes` và `earlyMinutes` tính cho ca `work` khi có mốc tương ứng, kể cả ca không hợp lệ.
- **Kết quả ngày** (chưa có ân hạn và OT):
  - `lateMinutes` và `earlyMinutes` = tổng 2 ca.
  - `shortfallMinutes` = tổng `late + early` của các ca; ca `Ro` không góp phút muộn, ca có Out sớm hơn In không góp phút nào (R39, sửa sau nghiệm thu; bản đầu chỉ cộng ca `valid`).
  - `dailyCode = formatDailyCode(morning.half, afternoon.half)`.
  - `otMinutes = 0`, `isCompensated = false`.

- [x] **Step 1:** Viết test (fixture mặc định, `now` = 09:00 ngày D+1):
  - `R6 muộn và sớm cộng vào shortfall`: In 08:20, Out 12:00, In 13:30, Out 17:00 → `late 20`, `early 30`, `shortfall 50`, `X`.
  - `R6 idempotent`:
    - Cùng input nhưng record mang `shortfallMinutes 999`, `dailyCode 'Ro'`, `isCompensated true`, `shift1Status 'Vắng (Ro)'`, `flags ['AUTO_OUT_MORNING']` → `toEqual` kết quả của record sạch.
    - Gộp kết quả vào record rồi tính lại 3 lần → vẫn bằng nhau.
  - `R5 lateMinutes bằng shiftLateMinutes`: với In ∈ {08:00, 08:15:59, 08:16, 08:45}, `lateMinutes` bằng đúng `shiftLateMinutes`.
  - `R7 muộn rồi Ro`: In 08:20, không Out sáng, chiều đủ, `now = at('2026-12-09','10:00')` → `shift1Status 'Vắng (Ro)'`, `lateMinutes 20`, `shortfall 0`, `0.5X+0.5Ro`.
  - `R19 thiếu Out sáng`: In 08:00, chiều đủ → `Chờ giải trình`, `0.5X`.
  - `R19 thiếu cả hai mốc`: record `null` → cả 2 ca `Chờ giải trình`, `dailyCode null`.
  - `R20 qua hạn không có đơn`: record `null`, `now = at('2026-12-09','10:00')` → 2 ca `Vắng (Ro)`, `'Ro'`. Lúc `09:59:59` vẫn là `Chờ giải trình`.
  - `R22 từ chối trước hạn vẫn Ro`: thiếu Out chiều, đơn `MISSING_PUNCH` Chiều `Từ chối`, `now` = 09:00 → ca chiều `Vắng (Ro)`.
  - `R25 đơn chờ qua hạn`: như trên nhưng đơn `Chờ duyệt`, `now = at('2026-12-15','09:00')` → `Chờ giải trình`.
  - `R21 mốc điền 12:00 → hợp lệ`: Out sáng 12:00 với `sourceAudit ['Giải trình duyệt']`, đơn `Đã duyệt` → `Đúng giờ`.
  - `R27 bỏ qua sourceAudit`: cùng mốc, đổi `sourceAudit` thành `ADMIN_PROXY` hoặc `[]` → kết quả không đổi.
  - `R23 Out sớm hơn In`: In chiều 14:00, Out chiều 13:40.
    - Lúc `now = at(D,'15:00')` (ca chưa đóng) → `Chờ giải trình`, shortfall 0.
    - Lúc `now = at('2026-12-09','10:00')` (qua hạn) → `Vắng (Ro)`.
  - `R23 ca đang mở`: chỉ có In 08:05, `now = at(D,'10:00')` → `shift1Status null`, `shift2Status null`, `dailyCode null`.
  - `R28 nghỉ chiều P`: sáng đủ, `leave('Chiều','P')` → `Đúng giờ`, `Nghỉ phép (P)`, `'0.5X+0.5P'`.
  - `R28 nghỉ cả ngày`: `leave('Cả ngày','Ô')` → `'Ô'`, 2 ca `Nghỉ ốm (Ô)`.
  - `R31 lễ thắng nghỉ`: `holidays [D]` và có `leave('Cả ngày','P')` → `'L'`, 2 ca `Nghỉ lễ (L)`.
  - `R31 nghỉ thắng mốc`: In sáng 08:40 và `leave('Sáng','P')` → ca sáng `Nghỉ phép (P)`, `lateMinutes 0`, `shortfall 0`.
  - `R31 hai dòng nghỉ`: `leave('Sáng','P')` và `leave('Cả ngày','KL')` → ca sáng `KL`.
  - `R32 trước GoLive`: `workDate '2026-12-04'`, record `null`, `now` rất xa → mọi status `null`, `dailyCode null`, các số 0.
  - `R32 trước StartDate, sau EndDate`: `startDate = '2026-12-09'`; và `endDate = '2026-12-07'` → như trên.
  - `R32 AttendanceRequired = Không` → như trên.
  - `R26 xóa nghỉ sau hạn`: `leave('Cả ngày','P')` → `'P'`. Bỏ dòng nghỉ, `now = at('2026-12-20','09:00')` → `'Ro'`.
  - `R18 shortfall không đổi DailyCode`: muộn 200 phút, cả 2 ca đủ mốc → `dailyCode 'X'`, `shortfall 200`.
- [x] **Step 2:** Cài `evaluateDay` và `computeDay`, theo thứ tự phân loại ở trên.
- [x] **Step 3:** Chạy `pnpm test src/domain/evaluate-day.test.ts`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(domain): compute shift status, daily code and shortfall`.

### Task 7: Ân hạn và làm bù trong `evaluateDay`

**Files:**
- Modify: `src/domain/evaluate-day.ts`, `src/domain/evaluate-day.test.ts`

**Interfaces:**
- Consumes: `ShiftEval`, `DayEval` (Task 6); đơn `LATE_GRACE` trong `DayInput.requests`.
- Produces: `computeDay` có thêm phần ân hạn và làm bù; chữ ký không đổi.
- `ShiftEval.grace` lấy từ đơn `LATE_GRACE` của ca đó: `Đã duyệt` → `approved`; `Chờ duyệt` → `pending`; không có đơn hoặc bị từ chối → `none`. Không xét lại ngưỡng 30 phút (R16).
- Thuật toán:
  - `gracedLate` = tổng phút muộn được tính (R39) của các ca có `grace = approved`.
  - Ca cuối có làm là ca chiều nếu ca chiều là `work`; nếu không thì là ca sáng nếu ca sáng là `work`. `lastEnd` là giờ kết thúc của ca cuối đó.
  - `compensation` = `max(0, floor((Out của ca cuối − lastEnd) / 1 phút))` nếu ca cuối `valid`, ngược lại 0.
  - `shortfall` = tổng của các ca (theo R39): `(approved ? 0 : late) + early`, cộng thêm `max(0, gracedLate − compensation)`.
  - `isCompensated = gracedLate > 0 && compensation ≥ gracedLate`.

- [x] **Step 1:** Viết test:
  - `R9 bù sau 17:30`: In 08:20 có ân hạn, Out chiều 17:40 → shortfall 10.
  - `R9 nghỉ chiều`: In 08:20 có ân hạn, Out sáng 12:20, `leave('Chiều','P')` → shortfall 0, `isCompensated true`, `'0.5X+0.5P'`.
  - `R10 bù đủ`: In 08:20 có ân hạn, Out 17:50 → shortfall 0, `isCompensated true`, `'X'`.
  - `R10 bù thiếu 3 phút`: Out 17:47 → shortfall 3, `isCompensated false`.
  - `R11 sáng ân hạn, chiều không → 16`: In sáng 08:20 có ân hạn, In chiều 13:46 (muộn 16, không có đơn), Out 17:50 → shortfall 16 (đo theo 480 phút sẽ ra 32). Ví dụ ở design dùng "muộn 15" là không thể xảy ra với khung 15 phút, nên test dùng 16.
  - `R11 bất biến`: với mọi kịch bản trong file (`it.each` trên mảng kịch bản dùng chung), `shortfallMinutes ≤ lateMinutes + earlyMinutes`.
  - `R12 từ chối`: In 08:25, đơn `Từ chối`, Out 18:30 → shortfall 25.
  - `R12 không có đơn`: như trên, không có đơn → shortfall 25.
  - `R12 muộn ≥ 30 không có đơn`: In 08:40, Out 18:30 → shortfall 40.
  - `R13 về sớm khi có đơn ân hạn đã duyệt`: In 08:20 có ân hạn, Out chiều 17:00 → shortfall 20 + 30 = 50.
  - `R15 đang chờ`: In 08:20, đơn `Chờ duyệt`, Out 17:50 → shortfall 20, `isCompensated false`.
  - `R15 duyệt sau 23:59`: cùng record, đổi đơn thành `Đã duyệt`, `now = at('2026-12-10','15:00')` → shortfall 0, `isCompensated true`.
  - `R16 tin đơn đã duyệt`: In 08:35 có đơn `Đã duyệt`, Out 17:30 → `lateMinutes 35`, shortfall 35 (không bù). Out 18:05 → shortfall 0.
  - `R7 ân hạn nhưng ca thành Ro`: In 08:20 có ân hạn, không Out sáng, qua hạn → shortfall 0.
- [x] **Step 2:** Cài phần ân hạn và làm bù.
- [x] **Step 3:** Chạy `pnpm test src/domain/evaluate-day.test.ts`. Kỳ vọng PASS, kể cả các test của Task 6.
- [x] **Step 4:** Commit `feat(domain): apply late grace and compensation`.

### Task 8: OT

**Files:**
- Create: `src/domain/ot.ts`, `src/domain/ot.test.ts`
- Modify: `src/domain/evaluate-day.ts`

**Interfaces:**
- Produces: `otMinutes(input: DayInput, compensationUsed: number): number` (nội bộ). Chỉ xét đơn `OT` ở `Đã duyệt` có `otStart` và `otEnd`. Kết quả là `floor` của độ dài phần giao.
  - **Ngày làm việc:** phần giao của [`afternoon.end + compensationUsed`, `outAfternoon`] với [`otStart`, `otEnd`]. Chỉ tính khi ca chiều `valid`. `compensationUsed = min(compensation, gracedLate)`.
  - **Thứ 7, CN, ngày lễ:** phần giao của [`inMorning`, `outAfternoon`] với [`otStart`, `otEnd`]. Thiếu một mốc → 0.
  - Ngày ngoài phạm vi (R32) → 0.
- `evaluateDay` ghi `result.otMinutes`. Ngày cuối tuần và ngày lễ không tính muộn, sớm, shortfall hay `Ro`.

- [x] **Step 1:** Viết test:
  - `R34 đơn chờ → 0`: OT 18:00–20:00 `Chờ duyệt`, Out 19:00 → 0.
  - `R34 duyệt sau khi làm vẫn tính`: cùng đơn ở `Đã duyệt`, `decidedAt` = ngày D+2 → 60.
  - `R35 giao khung`:
    - OT 18:00–20:00, Out 19:00 → 60.
    - OT 17:30–20:00, Out 17:45 → 15.
    - OT 17:30–20:00, Out 21:00 → 150.
    - Out 17:30 ("Quên bấm") → 0.
    - Mọi trường hợp trên đều có `dailyCode 'X'`: OT không cộng vào ngày công.
  - `R35 bù trước OT`: In 08:20 có ân hạn, OT 17:30–19:00, Out 18:30 → `otMinutes 40`, shortfall 0, `isCompensated true`.
  - `R36 cuối tuần`: `workDate '2026-12-12'`, OT 08:00–17:00, In 08:10, Out 17:30 → 530. Không trừ nghỉ trưa. `dailyCode null`, 2 status `null`, shortfall 0.
  - `R36 thiếu mốc`: chỉ có In → 0, status `null` (không `Chờ giải trình`).
  - `R36 ngày lễ giữ L`: `holidays ['2026-12-08']`, OT 09:00–11:00, In 09:00, Out 11:30 → `otMinutes 120`, `'L'`.
- [x] **Step 2:** Cài `otMinutes` và nối vào `evaluateDay`.
- [x] **Step 3:** Chạy `pnpm test src/domain`. Kỳ vọng PASS.
- [x] **Step 4:** Commit `feat(domain): compute approved ot minutes by overlap`.

### Task 9: Logwork và `describeDay`

**Files:**
- Create: `src/domain/logwork.ts`, `src/domain/logwork.test.ts`, `src/domain/describe-day.test.ts`
- Modify: `src/domain/evaluate-day.ts` (thêm `describeDay`)

**Interfaces:**
- Consumes: `DailyLogwork`, `LogworkStatus`, `ShiftCell`, `Violation`, `ShiftDetail`, `DayDetail` (H.D4, H.D5).
- Produces:
  - `logworkStatusOf(input: { employee: Employee; daily: DailyLogwork | null; leaves: Leave[]; requests: HrRequest[] }): LogworkStatus`. Xét theo thứ tự:
    1. `!logworkRequired`, hoặc `clickUpUserId = null`, hoặc nghỉ cả ngày (`Cả ngày`, hoặc có cả `Sáng` lẫn `Chiều`) → `'Không áp dụng'`.
    2. Có đơn `NO_LOGWORK` `Đã duyệt` → `'Đã giải trình'`.
    3. `daily = null` → `'Lỗi đọc'` (giả định G1 ở cuối plan).
    4. Còn lại → `daily.status`.
  - `isLogworkViolation(input: DayInput): boolean` (nội bộ). Đúng khi đủ các điều kiện:
    - Ngày trong phạm vi, `employee.logworkRequired`, `record?.logworkStatus === 'Không'`.
    - Không có đơn `NO_LOGWORK` `Đã duyệt`.
    - Đơn `NO_LOGWORK` bị `Từ chối`, **hoặc** không có đơn và `now ≥ explanationDeadline`.
  - `describeDay(input: DayInput): DayDetail`, dựng từ `evaluateDay`:
    - `cell`:
      - `out-of-scope` → `'—'`; `none` → `null`; `holiday` → `'L'`; `leave` → `'P' | 'Ô' | 'KL'`.
      - Ca `work`: `valid` mà `grace = pending` → `'Chờ'`; `valid` → `'X'`; `Chờ giải trình` → `'Chờ'`; `Ro` → `'Ro'`; đang mở → `null`.
    - `violations` của ca:
      - `LATE_NOT_GRACED` khi `valid`, `late > 0` và `grace = none`.
      - `EARLY_LEAVE` khi `valid` và `early > 0`.
      - `MISSING_DATA` khi status là `Chờ giải trình` hoặc `Vắng (Ro)`.
    - `graced = (grace === 'approved')`.
    - `dayViolations`: `['NO_LOGWORK']` khi `isLogworkViolation`.
    - `otDayType = classifyOtDay(workDate, holidays)` khi `otMinutes > 0`, ngược lại `null`.

- [x] **Step 1:** Viết `logwork.test.ts`:
  - `R38 Không áp dụng`: `logworkRequired false`; `clickUpUserId null`; nghỉ `Cả ngày`; `Sáng` + `Chiều` → đều `'Không áp dụng'`. Nghỉ `Sáng` với daily `Có` → `'Có'`.
  - `R38 Đã giải trình`: daily `Không` cộng đơn `NO_LOGWORK` `Đã duyệt` → `'Đã giải trình'`. Đơn `Từ chối` → `'Không'`.
  - `R38 theo ClickUp`: daily `Có` / `Không` / `Lỗi đọc` → giữ nguyên.
  - `R38 chưa đọc`: `daily null`, không có đơn → `'Lỗi đọc'`.
- [x] **Step 2:** Viết `describe-day.test.ts`:
  - `R29 NO_LOGWORK từ chối vẫn X`: record đủ mốc, `logworkStatus 'Không'`, đơn `NO_LOGWORK` `Từ chối` → `computeDay` ra `'X'`, shortfall 0, giống hệt khi `logworkStatus 'Có'`.
  - `R29 NO_LOGWORK chờ không thành Chờ`: đơn `Chờ duyệt` → 2 ô `'X'`, `dayViolations []`.
  - `R30 vi phạm khi bị từ chối` → `dayViolations ['NO_LOGWORK']`.
  - `R30 vi phạm khi qua hạn không nộp`: không có đơn, `now = at('2026-12-09','10:00')` → `['NO_LOGWORK']`. Lúc 09:59 → `[]`.
  - `R30 Lỗi đọc không vi phạm`: `logworkStatus 'Lỗi đọc'`, cả khi qua hạn và khi có đơn `Từ chối` → `[]`, và `computeDay` giống hệt khi `'Có'`.
  - `R30 đang chờ chưa vi phạm`: đơn `Chờ duyệt`, qua hạn → `[]`.
  - `R33 ô ngoài phạm vi là —`: cả 2 ca có `cell '—'` và `violations []`, `dayViolations []` trong 3 trường hợp:
    - Trước `GoLiveDate`.
    - Ngoài `StartDate`–`EndDate` (cả trước `startDate` lẫn sau `endDate`).
    - `attendanceRequired = false`.
  - `R33 ô từng ca`:
    - Thứ 7 không OT → `null`, `null`.
    - Nghỉ chiều P → `'X'`, `'P'`.
    - `LATE_GRACE` đang chờ → `'Chờ'`. `Chờ giải trình` → `'Chờ'`. Qua hạn → `'Ro'`. Ca đang mở → `null`. Ngày lễ → `'L'`.
  - `R33 vi phạm từng ca`:
    - In 08:20 không đơn → `['LATE_NOT_GRACED']`.
    - Có đơn đã duyệt, bù thiếu → `[]` và `graced true`.
    - Đơn đang chờ → `[]`.
    - Out 17:00 → `['EARLY_LEAVE']`.
    - Thiếu Out → `['MISSING_DATA']`.
    - Muộn rồi `Ro` → chỉ `['MISSING_DATA']`.
    - Ca `Ro` không có mốc nào (record `null`, qua hạn) → `cell 'Ro'`, `['MISSING_DATA']`.
  - `R33 LATE_GRACE chờ: ô Chờ nhưng status Muộn`: In 08:20, đơn `Chờ duyệt`, đủ mốc → `describeDay().morning.cell 'Chờ'`, còn `computeDay().shift1Status 'Muộn'`.
  - `R33 vi phạm nằm đúng một chỗ`: trên mảng kịch bản dùng chung, cộng thêm các kịch bản của `R30`:
    - `NO_LOGWORK` không bao giờ có trong `morning.violations` hay `afternoon.violations`.
    - `LATE_NOT_GRACED`, `EARLY_LEAVE`, `MISSING_DATA` không bao giờ có trong `dayViolations`.
  - `R33 otDayType`: OT ngày thường 60 phút → `'Ngày thường'`; không OT → `null`; Thứ 7 → `'Cuối tuần'`.
  - `R33 khớp computeDay`: trên mảng kịch bản dùng chung của Task 7, tổng `lateMinutes` các ca bằng `computeDay().lateMinutes`; tương tự với `earlyMinutes`.
- [x] **Step 3:** Cài `logworkStatusOf`, `isLogworkViolation`, `describeDay`.
- [x] **Step 4:** Chạy `pnpm test src/domain`. Kỳ vọng PASS.
- [x] **Step 5:** Commit `feat(domain): add logwork status and day description`.

### Task 10: `attendanceRules`, UAT và tình huống DoD

**Files:**
- Create: `src/domain/index.ts`, `src/domain/index.test.ts`, `src/domain/uat.test.ts`

**Interfaces:**
- Produces: `export const attendanceRules = { computeDay, describeDay, monthlyDeduction, explanationDeadline, isGraceEligible, isWorkingDay, classifyOtDay, shiftLateMinutes, logworkStatusOf } satisfies AttendanceRules`.

- [x] **Step 1:** Viết `index.test.ts` › `có đủ 9 hàm của AttendanceRules`: mỗi khóa trong danh sách trên là `function`.
- [x] **Step 2:** Viết `uat.test.ts`:
  - `UAT3 ca sáng đủ In/Out được 0.5 công`: In 08:05, Out 12:01, `now = at(D,'14:00')` → `shift1Status 'Đúng giờ'`, `dailyCode '0.5X'`, `describeDay().morning.cell 'X'`.
  - `UAT8 muộn 20 có ân hạn, bù đủ → X, IsCompensated`: In 08:20, `LATE_GRACE` Sáng `Đã duyệt` với `preNotified true`, Out sáng 12:00, In chiều 13:30, Out 17:50 → `'X'`, `isCompensated true`, `shortfall 0`, `lateMinutes 20`. Tổng phút làm là 220 + 260 = 480.
  - `UAT9 có lý do bị từ chối → cộng đủ, cuối tháng 0.25`:
    - Ngày D: In 08:25, đơn `Từ chối` có lý do, Out 17:30 → shortfall 25.
    - Ngày `'2026-12-09'`: In 08:40, không có đơn → 40.
    - Tổng 65 → `monthlyDeduction(65) = 0.25`. `dailyCode` của cả 2 ngày vẫn `'X'`.
  - `UAT9 không có đơn → như bị từ chối`: ngày D không có đơn → shortfall 25.
  - `DoD tính lại 5 lần, tổng tháng không đổi`: 5 ngày có muộn, ân hạn và về sớm. Mỗi ngày tính, gộp vào record, rồi tính lại 5 lần. Tổng `shortfallMinutes` và `monthlyDeduction` giữ nguyên sau mỗi vòng.
  - `DoD thêm nghỉ phép cùng bản ghi → đổi theo nghỉ phép`: record có In sáng 08:30, Out sáng 12:00, chiều trống, `now` = D+3. Không có nghỉ → `'0.5X+0.5Ro'`, shortfall 30. Thêm `leave('Chiều','P')` → `'0.5X+0.5P'`, shortfall 30. Thêm `leave('Cả ngày','P')` → `'P'`, shortfall 0.
- [x] **Step 3:** Kiểm bảng quy tắc: `for r in $(seq 1 41); do grep -rq "'R$r " src/domain || echo "thiếu R$r"; done`. Kỳ vọng không in dòng nào.
- [x] **Step 4:** Chạy `pnpm test && pnpm typecheck && pnpm lint`. Kỳ vọng cả 3 sạch.
- [x] **Step 5:** Commit `feat(domain): export attendance rules and uat tests`.

### Task 11: Kết quả DoD

- [x] **Step 1:** Chạy `pnpm test`, `TZ=Asia/Tokyo pnpm vitest run src/domain`, `pnpm typecheck`, `pnpm lint`, rồi dán output.
- [x] **Step 2:** Chạy `grep -rnE "\.(skip|todo|only)\(" src/domain`. Kỳ vọng không ra dòng nào.
- [x] **Step 3:** Ghi bằng chứng cho mục DoD "biên mơ hồ đã chốt": các dòng G1–G8 đã được lead chốt, và đoạn tương ứng trong design (gồm ví dụ "chiều muộn 15" ở mục 7) đã sửa. Chưa có thì để mục đó ở trạng thái treo.
- [x] **Step 4:** Điền "Kết quả DoD", rồi commit `docs(plan): record p1 attendance-rules dod results`.

---

## Giả định mới (chờ lead xem)

| # | Giả định | Nếu sai thì đổi |
| :--- | :--- | :--- |
| G1 | `logworkStatusOf` với `daily = null` và không có đơn đã duyệt → `'Lỗi đọc'`, vì bot không đọc được thì không được phạt nhân viên. Hệ quả: nơi gọi chỉ được truyền `null` khi đơn `NO_LOGWORK` đã duyệt. Nếu truyền `null` lúc từ chối đơn, `Không` đã lưu sẽ bị ghi đè thành `Lỗi đọc`, và vi phạm R30 biến mất | Đổi bước 3 của `logworkStatusOf` |
| G2 | Thứ 7 và CN không phải ngày lễ cho ô `null`. Ngày lễ cho `'L'`, kể cả khi rơi vào cuối tuần | Một nhánh trong `describeDay` |
| G3 | Ca đang mở cho ô `null` (theo H.D4). Design mục 12 muốn ô "ca đang mở của hôm nay" là `Chờ`, nên `reports-export` đổi `null` thành `Chờ` khi `workDate` là hôm nay | Báo `reports-export` |
| G4 | Ca có `LATE_GRACE` đang chờ vẫn góp `X` vào `DailyCode` (ca hợp lệ), chỉ có ô Excel là `Chờ`. Ca đó chưa bị tính `LATE_NOT_GRACED` cho tới khi bị từ chối | Đổi `half` và điều kiện vi phạm |
| G5 | Đơn `MISSING_PUNCH` `Đã duyệt` mà mốc chưa được điền thì ca vẫn là `Chờ giải trình`. Domain chỉ tin mốc giờ | Một nhánh trong `evaluateDay` |
| G6 | OT ngày thường chỉ tính khi ca chiều hợp lệ. Ngày nghỉ chiều mà có OT buổi tối thì OT = 0 | Một nhánh trong `otMinutes` |
| G7 | `StartDate` và `EndDate` đều tính là trong phạm vi. Cột `Active` không được xét; chỉ xét hai ngày này | Điều kiện phạm vi ở Task 6 |
| G8 | Nơi gọi `isGraceEligible` truyền đơn trong [`workDate − 6`, `workDate + 6`]. Domain tự lọc theo tuần, nên không cần thêm hàm tuần vào contract | — |

## Kết quả DoD

Nhánh `attendance-rules-p1`, cắt từ `b8560b4`. Chạy ngày 25/11/2026 trong worktree `.claude/worktrees/attendance-rules-p1`.

**Lệnh và output:**

- `pnpm test` (`TZ=UTC vitest run`): `Test Files 25 passed (25)`, `Tests 249 passed (249)`. Riêng `src/domain`: 11 file, 193 test.
- `TZ=Asia/Tokyo pnpm vitest run src/domain`: `Test Files 11 passed (11)`, `Tests 193 passed (193)`.
- `pnpm typecheck` (`tsc --noEmit`): không có lỗi, exit 0.
- `pnpm lint` (`eslint .`): không có lỗi, exit 0.
- `grep -rnE "\.(skip|todo|only)\(" src/domain`: không ra dòng nào (exit 1).
- `for r in $(seq 1 41); do grep -rq "'R$r " src/domain || echo "thiếu R$r"; done`: không in dòng nào.
- Sửa sau nghiệm thu (26/11/2026, R39–R41, nhánh `worktree-feat+phase-2`): `TZ=UTC vitest run src/domain` và `TZ=Asia/Tokyo vitest run src/domain`: 11 file, 203 test pass; `eslint src/domain` exit 0; `tsc --noEmit` không có lỗi trong `src/domain`.

**DoD `attendance-rules` (roadmap mục 5):**

| Mục | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Cài mọi hàm domain trong contract | Đạt | `src/domain/index.ts` xuất `attendanceRules` với `satisfies AttendanceRules`; `pnpm typecheck` sạch; `index.test.ts` › `có đủ 9 hàm của AttendanceRules` |
| Bảng quy tắc mục 7 → test, không quy tắc nào thiếu | Đạt | Bảng "Quy tắc → test" ở trên; vòng `grep` R1–R41 không in dòng nào |
| Test cho mọi biên trong file agent | Đạt | Bảng "Biên trong file agent → test": `R4 08:15:59 đúng giờ, 08:16:00 muộn 16`, `R8 muộn 29 đủ, muộn 30 không đủ`, `R17 bảng bậc` (59/60/179/180), `R14 tuần đã có đơn…`, `R14 CN sang Thứ 2`, `R10 bù đủ`, `R10 bù thiếu 3 phút`, `R28 ghép theo thứ tự cố định`, `R28 nghỉ chiều P`, `R24 Thứ 6 → Thứ 2`, `R24 qua lễ và cuối tuần`, `R32 trước GoLive` |
| UAT #3 | Đạt | `uat.test.ts` › `UAT3 ca sáng đủ In/Out được 0.5 công` |
| UAT #8 | Đạt | `uat.test.ts` › `UAT8 muộn 20 có ân hạn, bù đủ → X, IsCompensated` |
| UAT #9 | Đạt | `uat.test.ts` › `UAT9 có lý do bị từ chối → cộng đủ, cuối tháng 0.25`, `UAT9 không có đơn → như bị từ chối` |
| Một phút muộn chỉ cộng 1 lần, kể cả gọi lại nhiều lần | Đạt | `R6 idempotent`; `R11 bất biến` (24 kịch bản); `uat.test.ts` › `DoD tính lại 5 lần, tổng tháng không đổi` |
| Thêm nghỉ phép rồi tính lại thì đổi theo nghỉ phép | Đạt | `uat.test.ts` › `DoD thêm nghỉ phép cùng bản ghi → đổi theo nghỉ phép`; `R26 xóa nghỉ sau hạn` |
| `Lỗi đọc` không thành vi phạm | Đạt | `describe-day.test.ts` › `R30 Lỗi đọc không vi phạm` (qua hạn, và có đơn `Từ chối`); `logwork.test.ts` › `R38 chưa đọc` |
| `NO_LOGWORK` bị từ chối vẫn tính công theo giờ | Đạt | `describe-day.test.ts` › `R29 NO_LOGWORK từ chối vẫn X` |
| Biên mơ hồ đã được lead chốt và ghi vào design | Đạt | `p1-decisions.md` phần J chấp nhận G1–G8 và "Out sớm hơn In". Trong design: mục 7 có làm tròn giây (C1), ca muộn rồi `Ro` (C2), ví dụ "chiều muộn 16 phút (In 13:46)", ô `—`/`null`/`L` của `describeDay` (G2, G3), ca có `LATE_GRACE` đang chờ góp `X` (G4), `MISSING_PUNCH` duyệt mà chưa điền mốc (G5), "OT ngày thường chỉ được tính khi ca chiều hợp lệ" (G6), `StartDate`/`EndDate` trong phạm vi và không xét `Active` (G7), Out sớm hơn In theo luồng thiếu mốc. Mục 10: `null` mà đơn chưa duyệt ra `Lỗi đọc` (G1). G8 nằm ở comment `GraceCheckInput.weekRequests` trong contract |

**DoD chung (roadmap mục 3), phần của module này:**

| Mục | Trạng thái | Bằng chứng |
| :--- | :--- | :--- |
| Test, typecheck, lint sạch | Đạt trên nhánh này | 3 lệnh ở trên. Chạy trên repo vừa clone là việc của lead sau khi ghép |
| Test xanh với `TZ=UTC` | Đạt | `pnpm test` dùng `TZ=UTC`; thêm `TZ=Asia/Tokyo` cho `src/domain` cũng xanh |
| Không có test bị skip | Đạt | `grep` skip/todo/only không ra dòng nào |
| Không có secret; biến môi trường mới có trong `.env.example` | Đạt | Module không đọc biến môi trường, không thêm biến mới |
| Code làm khác design thì design đã sửa | Đạt, còn 1 câu chờ lead | Ca có Out sớm hơn In không góp phút nào vào lũy kế (R39), trong khi design viết "mọi phút về sớm đều bị cộng"; đang chờ lead chốt nên chưa sửa design. Các điểm lệch so với plan ở dưới chỉ là chữ ký nội bộ |
| Plan có "Kết quả DoD" | Đạt | Phần này |

**Lệch so với plan:**

- `otMinutes` (nội bộ) nhận `(input, { afternoonValid, compensationUsed })` thay vì `(input, compensationUsed)`, vì cần biết ca chiều có hợp lệ (G6) mà không đánh giá lại ngày. Ngày ngoài phạm vi do `evaluateDay` chặn trước khi gọi.
- `isLogworkViolation` không tự xét phạm vi; `describeDay` xét `isInScope` rồi mới gọi, để `logwork.ts` không phụ thuộc vòng vào `evaluate-day.ts`.
- `shift.ts` xuất thêm `shiftStart`, `shiftEnd`, `wholeMinutes` để dùng chung cho làm bù và OT.
- `ShiftEval` (nội bộ) có thêm trường `reversed` (Out sớm hơn In) để `shortfallOf` loại ca đó khỏi lũy kế (R39).
- Bảng kịch bản dùng chung `SCENARIOS` nằm trong `fixtures.ts` để `R11 bất biến`, `R33 vi phạm nằm đúng một chỗ` và `R33 khớp computeDay` cùng dùng mà không import file test vào nhau.
- Thêm test ngoài plan: `R24 qua lễ giữa tuần`, `R14 createdAt bằng nhau thì so requestId`, `R14 đơn bị loại không có trong danh sách…`, `R13 về sớm ca sáng không được bù…`, `R35 ca chiều không hợp lệ thì OT ngày thường = 0`, `R36 In sau khung OT thì 0`, OT âm bị chặn về 0 (trong `R35 giao khung`), `R36 ngoài phạm vi thì OT = 0`, `R30 LogworkRequired = Không thì không vi phạm`, và 3 test cho các câu design mục 7 thêm ở vòng 2: `R21 đơn duyệt mà chưa điền mốc vẫn Chờ giải trình`, `R23 Out sớm hơn In, giải trình bị từ chối`, `R32 không xét cột Active`.

**Giả định mới khi code:**

- Đơn `LATE_GRACE` và `MISSING_PUNCH` gắn với ca qua `HrRequest.shift`. Đơn có `shift = null` không áp cho ca nào.
- Thứ 7, CN không phải ngày lễ thì bỏ qua nghỉ phép (ca `none`), theo đúng thứ tự phân loại của Task 6.

