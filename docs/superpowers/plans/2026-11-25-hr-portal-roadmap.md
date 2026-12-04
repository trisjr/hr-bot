# HR Portal: Plan toàn cục

- Design: [2026-11-25-hr-portal-design.md](../specs/2026-11-25-hr-portal-design.md) (gọi tắt "design").
- Spec gốc: [HR-Portal-Dev-Spec-M365.md](../../requirements/HR-Portal-Dev-Spec-M365.md).
- Plan này chốt thứ tự các phase, điều kiện để bắt đầu từng phase và Definition of Done (DoD). Không gắn ngày.
- **Đây là nguồn DoD duy nhất.** Các file agent và plan chi tiết chỉ trỏ về đây, không định nghĩa DoD riêng.
- Mỗi mục DoD là một điều kiện kiểm tra được, có câu trả lời đạt hoặc không đạt. Phase chỉ xong khi đạt **mọi** mục.

---

## 1. Thứ tự phase

```text
P0 Nền móng → P1 Module (5 nhánh song song) → P2 Tích hợp → P3 UAT → P4 Go-live
```

| Phase | Kết quả | Bắt đầu khi |
| :--- | :--- | :--- |
| P0 | Khung dự án, contract, fake, bot gửi được thẻ | Ngay bây giờ, không chờ gì |
| P1 | 5 module chạy đúng trên fake | Các mục DoD P0 về contract, fake và cấu hình đã đạt. Go/no-go có thể vẫn đang chờ E1a |
| P2 | Cả hệ thống chạy trọn 1 ngày trên site dev | P1 đạt DoD; go/no-go ở P0 đã đạt; có E1b và E3; mọi mục treo vì E1b, E3 đã làm xong |
| P3 | Đủ 16 kịch bản UAT trên môi trường thật | P2 đạt DoD; có E2, E4, E5, E6, E7; không còn mục treo nào |
| P4 | Chạy thật | P3 đạt DoD; có E9 |

**Mục treo:** mục DoD có ghi *(cần Ex)* được phép để treo khi chưa có Ex. Module chỉ còn mục treo thì được coi là *xong có điều kiện*. Mục treo phải làm xong trước khi bắt đầu phase mà bảng trên yêu cầu.

## 2. Điều kiện bên ngoài

Các việc ở design mục 14 do người ngoài nhóm dev làm.

| Mã | Việc | Ai | Cần cho |
| :--- | :--- | :--- | :--- |
| E1a | Cho phép upload custom app, để đăng ký và cài "HR Portal (Dev)" | IT admin | Go/no-go ở P0; các mục chạy thật của `teams-bot` |
| E1b | Consent cho app và cấp `Sites.Selected` trên site `HR-Portal-Dev` | IT admin | Mục provisioning và smoke test của `sharepoint-store`; bắt đầu P2 |
| E2 | VPS và subdomain | Tech | Bắt đầu P3 |
| E3 | Tài khoản ClickUp `hr-portal` và API token | Admin ClickUp | Smoke test của `clickup-logwork`; bắt đầu P2 |
| E4 | 3–5 task logwork thật, từ ít nhất 2 project | Tech | Test parser của `clickup-logwork`; bắt đầu P3 |
| E5 | File bảng công HR đang dùng | HR | Cột Excel của `reports-export`; bắt đầu P3 |
| E6 | Dữ liệu `HR_Employees` và `HR_Holidays` thật | HR | Bắt đầu P3 |
| E7 | `Sites.Selected` trên site HR thật, setup policy cài "HR Portal" | IT admin | Bắt đầu P3 |
| E8 | BO xác nhận phương án Azure Bot F0 | BO | Chỉ khi go/no-go ở P0 thất bại |
| E9 | Thông báo mọi người dùng công cụ sinh logwork | BO / Head | Bắt đầu P4 |

## 3. DoD chung

Áp dụng cho mọi phase, cộng thêm DoD riêng của từng phase.

- [ ] Lệnh test, lệnh typecheck và lệnh lint của dự án đều chạy sạch trên repo vừa clone.
- [ ] Test vẫn xanh khi chạy với `TZ=UTC`.
- [ ] Không có test bị skip mà không ghi lý do ngay tại chỗ.
- [ ] Không có secret trong repo. Biến môi trường mới đều có trong `.env.example`.
- [ ] Chỗ nào code làm khác design thì design đã được sửa cho khớp, kèm lý do.
- [ ] Plan chi tiết của phase có phần "Kết quả DoD": từng mục đã đánh dấu và có bằng chứng (lệnh đã chạy, output, ảnh chụp, link item SharePoint).

## 4. P0: Nền móng

**Người làm:** lead.

**DoD:**
- [ ] Có khung dự án Node.js/TypeScript với test, typecheck, lint, và cấu trúc thư mục theo `docs/agents/team-conventions.md`.
- [ ] `src/shared/` có kiểu dữ liệu cho mọi list ở design mục 6. Plan P0 có bảng đối chiếu từng cột trong design với từng trường trong kiểu dữ liệu, không thiếu cột nào.
- [ ] Có interface cho mọi ranh giới module:
  - repo của từng list;
  - ClickUp client;
  - các hàm domain (`computeDay`, trừ công tháng, hạn giải trình, điều kiện ân hạn, phân loại OT);
  - hàm sinh dữ liệu báo cáo;
  - hàm sinh file Excel;
  - `CardSender` (gửi và cập nhật thẻ);
  - `Clock`.
- [ ] Plan P0 có bảng: mỗi interface → teammate cài đặt nó → các module dùng nó. Không interface nào thiếu người cài đặt.
- [ ] Có fake dùng chung cho mọi teammate, mỗi fake có test riêng:
  - Repo trong bộ nhớ cho từng list: đọc lại đúng dữ liệu vừa ghi.
  - ClickUp client giả.
  - `Clock` giả: đặt được giờ và tua giờ.
  - `CardSender` ghi lại từng thẻ đã gửi: gửi cho ai, thẻ gì, lúc nào.
- [ ] Schema cấu hình gồm:
  - `GoLiveDate`, giờ các ca, nơi nhận báo cáo, cấu hình Graph và ClickUp.
  - Một tùy chọn chỉnh giờ hệ thống, chỉ dùng cho môi trường dev. Bật tùy chọn này ở production thì service từ chối khởi động.

  Thiếu hoặc sai biến thì service dừng ngay khi khởi động, báo rõ tên biến.
- [ ] Đã chốt và ghi vào design cách bot phát hiện HR sửa trực tiếp `HR_Leaves` hoặc `HR_Holidays` để tính lại công. Design mục 5 yêu cầu tính lại nhưng chưa nói cách phát hiện.
- [ ] Go/no-go *(cần E1a)*: app "HR Portal (Dev)" đã cài cho ít nhất 1 tài khoản dev. Qua tunnel:
  - Bot lưu được conversation reference từ sự kiện cài đặt.
  - Bot gửi chủ động được 1 thẻ.
  - Bấm nút `Action.Execute` trên thẻ thì thẻ đổi nội dung.

  Nếu thất bại thì đã chuyển sang Azure Bot F0 (cần E8) và đạt 3 điều trên với F0. Kết quả ghi trong plan P0.

## 5. P1: Module

**Người làm:** 5 teammate làm song song. Mỗi teammate viết plan chi tiết cho module của mình; lead duyệt rồi teammate mới bắt đầu code. Nếu làm lần lượt từng module thì theo thứ tự: `attendance-rules` → `sharepoint-store` → `teams-bot` → `clickup-logwork` → `reports-export`.

### `attendance-rules`

- [ ] Cài đặt mọi hàm domain có trong contract.
- [ ] Plan module có bảng đối chiếu: mỗi quy tắc ở design mục 7 → các test kiểm tra quy tắc đó. Không quy tắc nào thiếu test.
- [ ] Có test cho mọi biên liệt kê trong `.claude/agents/attendance-rules.md`.
- [ ] Có test cho UAT #3: ca sáng có đủ In và Out thì được 0.5 công.
- [ ] Có test cho UAT #8: muộn 20 phút, được ân hạn, làm bù đủ 20 phút sau ca cuối thì ra `X` và `IsCompensated = Yes`.
- [ ] Có test cho UAT #9: Admin từ chối ân hạn thì toàn bộ phút muộn cộng vào lũy kế, và cuối tháng quy ra `KL` theo bảng bậc.
- [ ] Có test cho từng tình huống sau:
  - Một phút muộn chỉ cộng vào lũy kế đúng 1 lần, kể cả khi `computeDay` được gọi lại nhiều lần.
  - Cùng một bản ghi chấm công, thêm nghỉ phép vào `HR_Leaves` rồi gọi lại `computeDay` thì kết quả đổi theo nghỉ phép.
  - `LogworkStatus = Lỗi đọc` không thành vi phạm.
  - Đơn `NO_LOGWORK` bị từ chối vẫn tính công theo giờ.
- [ ] Mọi biên mơ hồ đã được lead chốt và ghi vào design.

### `sharepoint-store`

- [ ] Có repo cho mọi list ở design mục 6, cài đúng interface, có test trên Graph giả lập.
- [ ] Có test 25 lượt ghi song song trên Graph giả lập, ở 2 trường hợp: cùng 1 bản ghi, và 25 bản ghi khác nhau. Không lượt nào bị mất hoặc bị ghi đè.
- [ ] Có test cho các trường hợp: tạo mới bị lỗi trùng `Title`; cập nhật bị lỗi 412; gặp lỗi 429 có `Retry-After`.
- [ ] Có test: mỗi dòng ghi vào `HR_Adjustment_Logs` có đủ các trường ở design mục 6, gồm giá trị cũ và giá trị mới.
- [ ] Script provisioning chạy 2 lần liên tiếp trên `HR-Portal-Dev` không lỗi *(cần E1b)*. Đọc lại schema thấy đủ list và cột, `WorkDate` và `PersonnelID` đã index, `Title` đã bật unique.
- [ ] Smoke test trên `HR-Portal-Dev`: tạo, đọc, rồi cập nhật kèm ETag 1 bản ghi chấm công *(cần E1b)*.

### `teams-bot`

- [ ] Mọi thẻ và mọi nhánh ở design mục 8 có test cho handler.
- [ ] Có test cho UAT #2: lượt bấm đầu tiên trong ngày tạo bản ghi mới, các lượt sau cập nhật đúng bản ghi đó.
- [ ] Bảng người duyệt ở design mục 9 có test cho cả 4 dòng.
- [ ] 4 lệnh có test. `/chamcongho` và `/xuatcong` có test bị từ chối khi người gọi không phải Admin. `/chamcongho` có test bị từ chối khi thiếu lý do.
- [ ] `/chamcongho` có test cho cả 2 chế độ: "Toàn bộ công ty" chỉ điền mốc còn trống; "1 nhân viên" ghi đè được mốc đã có.
- [ ] Có test: 3 trường hợp sau ghi vào `HR_Adjustment_Logs` đúng 1 dòng cho mỗi mốc giờ bị đổi, kèm giá trị cũ và giá trị mới:
  - `/chamcongho`.
  - Giải trình được duyệt.
  - Tự ghi Out sáng (`AUTO_OUT_MORNING`).
- [ ] Chạy thật trên app "HR Portal (Dev)" qua tunnel *(cần E1a)*:
  - Bấm Check-in trong khung giờ thì thẻ đổi trạng thái.
  - Bấm ngoài khung giờ thì thẻ hiện "Đã hết hạn".
  - Thẻ duyệt đơn đến đúng người duyệt.

### `clickup-logwork`

- [ ] Có test cho cả 4 trường hợp trong bảng `LogworkStatus` của `.claude/agents/clickup-logwork.md`.
- [ ] Có test cho các tuần giáp năm (W52, W53, W01).
- [ ] Có test chứng minh số request chạy đồng thời không vượt giới hạn, và gặp 429 thì thử lại.
- [ ] Có test đếm task `Done` và `In Progress` của tuần, sau khi đã gộp dòng trùng.
- [ ] Có test parser trên ít nhất 3 task thật, từ ít nhất 2 project *(cần E4)*.
- [ ] Smoke test với token thật: đọc được logwork hôm nay của 1 người thật *(cần E3)*.

### `reports-export`

- [ ] Có hàm sinh dữ liệu cho đủ 6 báo cáo: ngày và tuần, mỗi loại cho Admin, Head và CEO.
- [ ] Báo cáo ngày cho Admin có đủ 10 nhóm chỉ số ở spec gốc mục 2.2 phần 1 (UAT #12), cộng thêm các mục "Chưa cài bot" và "Lỗi dữ liệu" ở design mục 11.
- [ ] Báo cáo ngày cho CEO có đủ 7 chỉ số ở spec gốc mục 2.2 phần 3 (UAT #14), tính theo định nghĩa ở design mục 11.
- [ ] Báo cáo ngày cho Head có danh sách đơn đang chờ của Unit đó (UAT #13), không có đơn `LATE_GRACE`.
- [ ] Báo cáo ngày lúc 18:00 tách người "chưa check-out" khỏi người "thiếu dữ liệu".
- [ ] Người nghỉ phép được tổng hợp vào mục Nghỉ phép của báo cáo (UAT #10).
- [ ] Có test cho từng tỷ lệ, với dữ liệu gồm nghỉ nửa ngày, người có `AttendanceRequired = Không` và ca `Chờ`.
- [ ] Có test phạm vi dữ liệu: báo cáo của Head chỉ chứa Unit của Head đó.
- [ ] Mỗi quy tắc điểm nóng có test. Báo cáo tuần đầu tiên hiện "chưa có dữ liệu so sánh".
- [ ] Cài `ReportDatasetLoader`. Có test trên fake repo: dataset trả về chứa đủ dữ liệu trong khoảng ngày yêu cầu, lấy cả hai đầu, và không có dữ liệu ngoài khoảng.
- [ ] Cài `MonthlyExporter`. Có test trên fake repo và `InMemoryExportStore`: file được lưu vào `ExportStore`, link trả về đúng là link của file đó, và chạy lại cho cùng tháng thì sinh file mới từ dữ liệu hiện tại.
- [ ] File Excel đọc lại được, đủ 3 sheet. Mỗi ô của `Chi_Tiet_Thang` chứa đúng 1 mã. Ngày trước `GoLiveDate` ghi `—`.
- [ ] Tên và thứ tự cột khớp file bảng công của HR *(cần E5)*.

### DoD của P1

- [ ] Cả 5 module đạt DoD, hoặc xong có điều kiện.
- [ ] Lead đã ghép code của 5 module và đạt DoD chung trên toàn repo.

## 6. P2: Tích hợp

**Người làm:**
- Lead: viết `src/jobs/` và ghép các module thật với nhau.
- `uat-qa`: viết test cho 16 kịch bản UAT và script stress test.

**DoD:**
- [ ] Mọi mốc giờ ở design mục 8, 11 và 12 có job tương ứng. Test bằng `Clock` giả và `CardSender` ghi lại, cho 4 kịch bản ngày:
  - Một ngày thường.
  - Một Thứ 6, có báo cáo tuần.
  - Một ngày lễ, không gửi thẻ.
  - Một Thứ 7 có OT đã duyệt.

  Trong cả 4 kịch bản: thẻ và báo cáo được gửi đúng giờ và đúng người, không gửi thiếu, không gửi trùng.
- [ ] Có test cho UAT #10:
  - Người nghỉ phép cả ngày không nhận thẻ nào.
  - Người nghỉ buổi sáng không nhận 2 thẻ của ca sáng.
- [ ] Có test: HR sửa `HR_Leaves` sau khi thẻ đã gửi thì bản ghi chấm công và báo cáo 18:00 phản ánh đúng nghỉ phép, theo cơ chế đã chốt ở P0.
- [ ] Gửi thẻ cho ai bị lỗi thì Admin được báo. Có test cho trường hợp này.
- [ ] Test gửi bù: dừng process giữa khung giờ rồi khởi động lại. Thẻ chưa gửi được gửi bù; thẻ đã gửi không bị gửi lại.
- [ ] Trên `HR-Portal-Dev`, với ít nhất 3 tài khoản test (Member, Head, Admin), chạy trọn một ngày từ 08:00 đến 23:59, bằng giờ thật hoặc giờ đã chỉnh qua tùy chọn ở P0:
  - Mọi thẻ đến đúng người.
  - Thẻ 17:30 hiện logwork thật lấy từ ClickUp.
  - Báo cáo 18:00 và 18:15 đến đúng nơi nhận.
  - Bản ghi trên SharePoint khớp kết quả `computeDay`.
- [ ] Chạy chốt công tháng với dữ liệu mẫu của 1 tháng. File Excel nằm trong `HR_Exports` và Admin nhận được link.
- [ ] `/xuatcong` trên dữ liệu mẫu 1 tháng của 25 người trả link trong không quá 15 giây (UAT #16). Đây là ngưỡng đề xuất; lead chốt lại ở plan P2.
- [ ] Script stress test chạy trên `HR-Portal-Dev`:
  - Script gọi thẳng handler bấm thẻ trong process (không đi qua Teams), với store thật của SharePoint.
  - Mô phỏng 25 người bấm cùng lúc, và 25 lượt bấm cùng lúc vào cùng 1 bản ghi.
  - Không lượt nào bị mất.
- [ ] `tests/uat/` có đủ 16 file test. Mọi test đều xanh, trừ những test cần môi trường thật; các test này được liệt kê kèm lý do.

## 7. P3: UAT

**Người làm:** lead và `uat-qa`, cùng người dùng thử từ phía HR và Admin.

**DoD:**
- [ ] Service chạy trên VPS qua HTTPS do Caddy cấp. Service tự khởi động lại khi crash hoặc khi VPS reboot. Có nơi đọc log.
- [ ] Script provisioning đã chạy trên site HR thật. `HR_Employees` và `HR_Holidays` có dữ liệu thật.
- [ ] Mục "Chưa cài bot" trong báo cáo Admin không còn ai có `AttendanceRequired = Có`.
- [ ] Đủ 16 kịch bản UAT trên môi trường thật. Biên bản UAT có bằng chứng cho từng kịch bản.
- [ ] Script stress test của P2 chạy trên site HR thật: không lượt nào bị mất.
- [ ] `uat-qa` đã soát 4 tình huống thất bại ở design mục 2 và 9 điểm lệch ở mục 13. Không còn phát hiện nào thuộc 4 tình huống thất bại mà chưa sửa.

## 8. P4: Go-live

**DoD:**
- [ ] Mọi dữ liệu sinh ra trong UAT đã bị xóa khỏi các list do bot ghi và khỏi `HR_Exports`.
- [ ] `GoLiveDate` trong cấu hình là ngày chạy thật đầu tiên.
- [ ] Ngày chạy thật đầu tiên: thẻ 08:00 đến đủ mọi người có `AttendanceRequired = Có`, đối chiếu bằng nhật ký thẻ đã gửi trong `HR_Portal_State`.

## 9. Đối chiếu với UAT và tiêu chí thất bại

Cột cuối ghi các mục DoD cho ta tin là kịch bản sẽ đạt trước khi chạy UAT thật ở P3.

| Kịch bản | Mục DoD |
| :--- | :--- |
| UAT #1: thẻ 08:00 đến đủ người | P2 (4 kịch bản ngày, gửi lỗi được báo); P3 ("Chưa cài bot" rỗng) |
| UAT #2: bấm Check-in, tạo bản ghi | `teams-bot` (lượt bấm đầu tạo bản ghi; chạy thật) |
| UAT #3: Check-out sáng được 0.5 công | `attendance-rules` (UAT #3) |
| UAT #4: Check-in chiều | `teams-bot` (mọi thẻ và nhánh) |
| UAT #5: thẻ 17:30 có logwork | `clickup-logwork` (parser trên task thật); P2 (thẻ 17:30 hiện logwork thật) |
| UAT #6: thẻ 17:30 không có logwork | `clickup-logwork` (4 trường hợp); `teams-bot` (mọi thẻ và nhánh) |
| UAT #7: 25 người bấm đồng thời | `sharepoint-store` (25 lượt ghi song song); P2 và P3 (stress test) |
| UAT #8: muộn có ân hạn, làm bù đủ | `attendance-rules` (UAT #8) |
| UAT #9: muộn bị từ chối, tính `KL` | `attendance-rules` (UAT #9) |
| UAT #10: nghỉ phép | P2 (UAT #10; HR sửa nghỉ phép); `reports-export` (mục Nghỉ phép) |
| UAT #11: `/chamcongho` | `teams-bot` (2 chế độ; ghi log); `sharepoint-store` (log đủ trường) |
| UAT #12: báo cáo ngày cho Admin | `reports-export` (10 nhóm); P2 (đến đúng nơi nhận) |
| UAT #13: báo cáo ngày cho Head | `reports-export` (đơn đang chờ); `teams-bot` (người duyệt) |
| UAT #14: báo cáo ngày cho CEO | `reports-export` (7 chỉ số); P2 (đến đúng nơi nhận) |
| UAT #15: 3 báo cáo tuần ngày Thứ 6 | P2 (kịch bản Thứ 6); `reports-export` (6 báo cáo) |
| UAT #16: `/xuatcong` | `reports-export` (Excel); P2 (`/xuatcong` trong 15 giây) |
| Thất bại: tính sai công | `attendance-rules` (toàn bộ) |
| Thất bại: phạt 2 lần cùng số phút | `attendance-rules` (cộng lũy kế đúng 1 lần) |
| Thất bại: không nhận thẻ mà không ai biết | P2 (gửi lỗi được báo); P3 ("Chưa cài bot" rỗng); P4 (đối chiếu nhật ký thẻ) |
| Thất bại: mất lượt bấm | `sharepoint-store` (25 lượt ghi song song); P2 và P3 (stress test) |

## 10. Plan chi tiết

| Phase | Ai viết | Khi nào | File |
| :--- | :--- | :--- | :--- |
| P0 | Lead | Trước khi bắt đầu P0 | `p0-foundation.md` |
| P1 | Từng teammate viết cho module của mình, lead duyệt | Lúc teammate nhận việc | `p1-<tên agent>.md` |
| P2, P3, P4 | Lead | Khi phase trước đã đạt DoD | `p2-integration.md`, `p3-uat.md`, `p4-go-live.md` |

Các file nằm trong `docs/superpowers/plans/`. Plan chi tiết nói *làm thế nào* để đạt DoD ở đây. Mỗi file kết thúc bằng phần "Kết quả DoD".

## 11. Rủi ro

| Rủi ro | Dấu hiệu | Cách xử lý |
| :--- | :--- | :--- |
| Không đăng ký được bot qua Developer Portal | Go/no-go ở P0 thất bại | Chuyển sang Azure Bot F0 (E8) |
| Contract phải đổi nhiều lần trong P1 | Teammate liên tục xin đổi `src/shared/` | Tạm dừng P1, chốt lại contract một lần rồi mới chạy tiếp |
| Logwork thật khác định dạng ở design mục 10 | Test trên E4 bị đỏ | Parser trả `Lỗi đọc` để không phạt nhân viên; sửa lại mục 10 rồi sửa parser |
| SharePoint giới hạn tốc độ lúc nhiều người bấm cùng lúc | Stress test chậm hoặc gặp 429 | Hàng đợi theo RecordID cộng thử lại theo `Retry-After`; đo lại bằng stress test |
