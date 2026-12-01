# UAT: test nghiệm thu

16 kịch bản UAT của spec gốc mục III, mỗi kịch bản một file `uat-NN-<slug>.test.ts`. Test dựng bằng `createHarness`
(`apps/api/src/jobs/testing/harness.ts`) và đi qua handler thật (`routeAction`, `exportMonth`), domain, báo cáo, exporter thật,
repo trong bộ nhớ, `FakeClock`. Dữ liệu và kết quả mong đợi lấy từ design; chỗ spec gốc khác design ghi ở comment đầu file.

Các đường dẫn `src/`, `scripts/`, `tests/` trong file này tính từ `apps/api/`, và mọi lệnh (`pnpm vitest`, `pnpm stress`) chạy từ thư mục đó
(hoặc từ gốc repo với `pnpm --filter @hr-bot/api ...`).

- `support.ts`: giả lập phía người dùng site (`SiteSim`): dựng màn người nhận thấy bằng `viewOfIntent`, bấm nút
  với `data` như site gửi lên `POST /api/actions` (`routeAction`), xuất công qua `exportMonth`; đọc file Excel.
- `sample-month.ts`: dữ liệu mẫu 25 người × tháng 12/2026 cho UAT #16.
- `xuatcong-fake-site.ts`: một lần `/xuatcong` trên SharePoint giả để đếm request Graph.

## 1. Trạng thái 16 kịch bản

Chạy ngày 30/11/2026, từ `apps/api/`: `TZ=UTC pnpm vitest run tests/uat/`: **16 file, 77 pass, 7 skip** (cả 7 `it.skip` đều cần môi trường thật E1a, E1b, E3/E4, E5).

| UAT | Kịch bản | File | Trạng thái |
| :---: | :--- | :--- | :--- |
| 1 | 08:00 mọi người nhận thông báo, link tới trang Check-in sáng | `uat-01-trang-check-in-0800.test.ts` | Xanh (4 test), 1 skip cần E1a |
| 2 | Bấm Check-in 08:05 trên site: bản ghi mới, trang đổi trạng thái | `uat-02-check-in-sang.test.ts` | Xanh (3 test), 1 skip cần E1a |
| 3 | 12:00 Check-out sáng: bấm trên site, ghi Out sáng | `uat-03-check-out-sang.test.ts` | Xanh (4 test) |
| 4 | 13:30 Check-in chiều: bấm trên site, ghi In chiều | `uat-04-check-in-chieu.test.ts` | Xanh (3 test) |
| 5 | 17:30 Check-out chiều trên site, trang hiện logwork | `uat-05-check-out-chieu-co-task.test.ts` | Xanh (2 test), 1 skip cần E3, E4 |
| 6 | 17:30 Check-out chiều trên site, 0 logwork: cảnh báo kèm `[Kiểm tra lại]` | `uat-06-check-out-chieu-khong-task.test.ts` | Xanh (4 test) |
| 7 | 25 `POST` chấm công đồng thời qua HTTP | `uat-07-stress-25-nguoi.test.ts` (lõi ở `scripts/stress/`) | Xanh (5 seed + 1 test 25 `POST /api/actions` qua `createApi`), 1 skip cần E1b |
| 8 | Muộn < 30 phút: lý do lúc check-in trên site, Admin duyệt trên site; ân hạn, làm bù đủ | `uat-08-muon-an-han-lam-bu.test.ts` | Xanh (6 test) |
| 9 | Muộn: Admin từ chối trên site, trừ công theo bảng bậc | `uat-09-muon-bi-tu-choi.test.ts` | Xanh (4 test), 1 skip cần E5 |
| 10 | Nghỉ phép (`HR_Leaves`, như cũ): không nhận thông báo, mục Nghỉ phép | `uat-10-nghi-phep.test.ts` | Xanh (6 test) |
| 11 | Trang chấm hộ và `HR_Adjustment_Logs` | `uat-11-cham-cong-ho.test.ts` | Xanh (4 test) |
| 12 | 18:00 trang báo cáo ngày vai Admin; link đến Admin và owner | `uat-12-bao-cao-ngay-admin.test.ts` | Xanh (14 test) |
| 13 | 18:00 trang báo cáo ngày vai Head kèm link duyệt đơn chờ; không gửi link | `uat-13-bao-cao-ngay-head.test.ts` | Xanh (4 test) |
| 14 | 18:15 trang báo cáo ngày vai CEO; không gửi link | `uat-14-bao-cao-ngay-ceo.test.ts` | Xanh (3 test) |
| 15 | Thứ 6: 3 trang báo cáo tuần; link vai Admin đến Admin và owner | `uat-15-bao-cao-tuan.test.ts` | Xanh (4 test) |
| 16 | Trang xuất công | `uat-16-xuat-cong.test.ts` | Xanh (6 test, đã nối `rescanLeaves` thật), 2 skip cần E5, E1b |

## 2. Test cần môi trường thật

Ghi bằng `it.skip`, lý do nằm ngay trong tên test (tổng 7 test). Phần kiểm tay trên `HR-Bot-Dev` và VPS (Power Automate gửi
thông báo tới điện thoại, link mở đúng trang, đăng nhập Entra thật) ghi ở mục "Kết quả DoD" của plan.

| UAT | Test | Lý do | Cần |
| :---: | :--- | :--- | :--- |
| 1 | `cần E1a: thông báo 08:00 đến Teams thật của mọi người phải chấm công...` | Flow Power Automate gửi thông báo thật từ `HR_Notifications` và đối chiếu `HR_Bot_State` thật | E1a |
| 2 | `cần E1a: trang chuyển trạng thái đúng trên điện thoại và desktop ...` | Giao diện trang sau khi bấm chỉ kiểm được trên trình duyệt thật, đăng nhập Entra thật | E1a |
| 5 | `cần E3, E4: trang 17:30 hiện logwork đọc từ task ClickUp thật ...` | Cần token `hr-bot` và task logwork thật | E3, E4 |
| 7 | `cần E1b: pnpm stress trên SharePoint thật của HR-Bot-Dev ...` | Cần quyền `Sites.Selected` trên `HR-Bot-Dev` | E1b |
| 9 | `cần E5: cách gộp cột KL và Công bị trừ ...` | Cách gộp chờ file bảng công HR (design mục 12) | E5 |
| 16 | `cần E5: tên và thứ tự cột của 3 sheet ...` | Chờ file bảng công HR | E5 |
| 16 | `cần E1b: /xuatcong ... trên SharePoint thật ... ≤ 15 giây ...` | Đo thời gian với Graph thật (plan Q1, giai đoạn B) | E1b |

## 3. Stress test (UAT #7, DoD P2 D9)

- Lõi: `scripts/stress/stress.ts` (`runStress(instances, workDate)` trả báo cáo kiểm được). Test: `scripts/stress/stress.test.ts`
  và `uat-07-stress-25-nguoi.test.ts`, chạy trên SharePoint giả (`src/data/testing/fake-site.ts`).
- CLI: `pnpm stress [--date YYYY-MM-DD]` (`scripts/stress/run.ts`), đọc `.env` bằng `loadConfig`, dựng `GraphClient` và repo
  SharePoint thật. **Chưa chạy trên SharePoint thật** (cần E1b). Không có `--date` thì lấy ngày làm việc đầu tiên, từ khoảng
  10 năm sau ngày chạy, chưa có bản ghi STRESS nào: mỗi lần chạy một ngày mới, xa dữ liệu thật.
- `scripts/stress` gọi thẳng handler `routeAction` (đích của `POST /api/actions`) trong process, người bấm lấy từ danh sách nhân viên,
  không qua HTTP. Phần HTTP có test riêng ở `uat-07`: 25 `POST /api/actions` `punch confirm` song song qua `createApi(...).request`
  (phiên và header `Origin` như trình duyệt) cho đúng 25 bản ghi, không lượt nào lỗi. Store: `HR_Attendance_Records`,
  `HR_Requests`, `HR_Adjustment_Logs`, `HR_Leaves`, `HR_Holidays` là thật. Nhân viên `STRESS-01`..`STRESS-25` (Member, Head
  `STRESS-24`, Admin `STRESS-25`) và nhật ký thông báo của họ chỉ nằm trong bộ nhớ, không ghi `HR_Employees`, `HR_Bot_State`.
  Không gửi thông báo, không gọi ClickUp.
- **Script không xóa gì.** Cuối báo cáo in Title của bản ghi, mã đơn và RecordID có log đã tạo để anh quyết định xóa.

### Kịch bản 1: 25 người cùng bấm

25 lượt Check-in sáng cùng lúc, mỗi người một bản ghi mới, giờ bấm 08:00 + i phút (có người đúng giờ, có người muộn).
Kiểm: đủ 25 bản ghi, mỗi bản ghi đúng một item, đúng RecordID, In sáng đúng giờ bấm, SourceAudit có `Tự bấm Teams`;
0 dòng log điều chỉnh (tự bấm không ghi log). Trước khi chạy mà ngày đó đã có bản ghi STRESS thì báo không đạt.

### Kịch bản 2: 25 lượt cùng lúc vào 1 bản ghi

**Một "lượt"** là một lời gọi handler có thể ghi bản ghi `ATT-<ngày>-STRESS-01`. Bản ghi chỉ có 4 mốc và Check-in lặp lại là
idempotent (không ghi gì), nên 25 lần bấm Check-in không chứng minh được "không mất lượt". Em chọn 25 lượt sao cho **mỗi
lượt để lại dấu vết riêng kiểm được, và kết quả cuối không phụ thuộc thứ tự chạy**:

| Lượt | Số lượt | Đường ghi | Dấu vết kiểm |
| :--- | :---: | :--- | :--- |
| Check-out chiều tự bấm (`actual`, 18:05) | 1 | `handlePunch` | Out chiều = 18:05 |
| Head duyệt giải trình thiếu Out sáng | 1 | `handleDecision` → `writeDay` | Out sáng = 12:00; đúng 1 dòng log `Giải trình duyệt` từ trống; đơn `Đã duyệt` |
| Admin chấm hộ "1 nhân viên" ghi đè In chiều, 23 giờ khác nhau (13:31..13:53) | 23 | `submitProxy` → `writeDay` | 23 dòng log `ADMIN_PROXY` nối thành **một chuỗi** giá trị cũ → mới |

Chuẩn bị (tuần tự, không tính lượt): Check-in sáng và nộp giải trình thiếu Out sáng (18:00, giờ giải trình mở). Cả 25 lượt
chạy lúc 18:05, sau khi giải trình đã nộp; sau 18:00 `confirm` chỉ hiện lựa chọn, nên Check-out chiều dùng `actual`. Mỗi mốc chỉ do một loại lượt ghi.
Chuỗi log chấm hộ đạt khi: 23 giá trị mới đôi một khác nhau và đúng 23 giờ đã gửi; đúng 1 dòng có giá trị cũ trống; mỗi
giá trị cũ khác trống là giá trị mới của đúng một dòng khác; In chiều cuối là giá trị mới duy nhất không làm giá trị cũ
của dòng nào. Hai lượt cùng đọc một bản ghi rồi cùng ghi (mất lượt) để lại hai dòng cùng giá trị cũ, nên chuỗi gãy.

**Thước đo (cả 2 kịch bản)**: 0 lượt bị reject (promise của handler lỗi), 0 `notice` (handler trả message thay vì trang), bản ghi
cuối đủ mốc như bảng trên, đủ dòng log (kịch bản 1: 0; kịch bản 2: 24), cột tính toán của bản ghi cuối khớp `computeDay`
trên chính các mốc đó, SourceAudit đủ 3 nguồn.

Trên SharePoint giả, `uat-07` chèn 5 lần 412 vào PATCH và 10 lần 429 vào POST, kiểm lỗi đã thật sự xảy ra. `stress.test.ts`
chạy thêm 2 instance (mỗi instance GraphClient và hàng đợi riêng, như 2 process) cùng ghi một site, kiểm có 412 thật; và
**đối chứng**: bỏ `If-Match` khi PATCH thì thước đo báo mất lượt ("hai lượt cùng ghi đè một giá trị").

**Chỗ chưa đủ mạnh:**
- Chưa có lượt **làm mới của jobs** (`src/jobs` chưa cài). Phần 2 nên thêm lượt tính lại không đổi mốc và kiểm cột tính toán.
- **Tan ca sớm** và **AUTO_OUT_MORNING** (Check-in chiều khi thiếu Out sáng) không có trong 25 lượt: chúng ghi cùng mốc với lượt
  khác (Out sáng, Out chiều) nên kết quả phụ thuộc thứ tự, không kiểm được bằng giá trị cuối. Mỗi đường tự bấm chỉ có 1 lượt và chỉ
  kiểm bằng giá trị cuối, vì tự bấm không ghi log.
- **Duyệt `LATE_GRACE` song song với lượt ghi mốc** không có trong kịch bản. Em đã tái hiện được một lỗi ở đường này (báo cáo
  gửi lead, mục "Phát hiện"): `writeDay` đọc đơn trước khi vào hàng đợi, nên lượt ghi mốc chạy sau lượt duyệt có thể ghi cột
  tính toán từ trạng thái đơn cũ. Kịch bản 2 dùng giải trình thiếu mốc, mà domain không xét trạng thái đơn này, nên không bắt được.
- Trên SharePoint thật với **1 process**, hàng đợi trong bộ nhớ xếp tuần tự mọi lượt của một bản ghi, nên 412 chỉ xảy ra khi có
  nơi khác cùng ghi. Đường ETag/412 chỉ được chứng minh trên SharePoint giả (2 instance, lỗi chèn vào).
- Log điều chỉnh ghi sau `mutate`; process chết giữa hai bước thì mất dòng log (design mục 5 chấp nhận), không kiểm ở đây.

## 4. `/xuatcong`: thời gian và số request Graph (plan P2 Q1)

Dữ liệu: 25 người phải chấm công (cộng CEO và 1 người `Active = Không` thiếu `EndDate`), tháng 12/2026, `GoLiveDate` 07/12,
434 bản ghi chấm công, 3 nghỉ phép, 2 ngày lễ, 3 đơn, 1 dòng log.

- **Thời gian trên bộ nhớ** (đồng hồ thật, từ lúc gọi `exportMonth` qua `rescanLeaves` thật tới lúc có link): khoảng 110–150 ms (gồm `rescanLeaves` nguội và xuất Excel). Ngưỡng 15 giây. Chỉ chứng minh phần tính và ghi Excel không chậm.
- **Số request Graph của một lần `/xuatcong` trên SharePoint giả** (cùng dữ liệu, mọi repo là repo SharePoint bọc qua `RepoCache` và `createJobs` thật, sau khi làm nóng cache như service đang chạy): **13**.

| Request | Số lượng | Ghi chú |
| :--- | :---: | :--- |
| GET `HR_Employees`, `HR_Leaves`, `HR_Holidays` | 3 | `cache.refresh()` trong `rescanLeaves` (1 request mỗi list); phần đọc của `exportMonth`, `Rescanner` và dataset lấy từ cache (0 request thêm) |
| GET `HR_Notifications` | 1 | dataset báo cáo đọc `notifications.listInRange` (chỉ báo cáo ngày Admin dùng tới, nhưng loader dùng chung nên mọi lần nạp đều đọc) |
| GET `HR_Attendance_Records` | 5 | danh sách bản ghi tháng 12/2026 đọc thẳng từ SharePoint, trang 100 item của Graph giả |
| GET `HR_Requests`, `HR_Adjustment_Logs` | 2 | 1 trang mỗi list |
| GET drive của `HR_Exports` | 1 | tra drive ID lần đầu |
| PUT file vào `HR_Exports` | 1 | |

Dự báo cho giai đoạn B: số trang `HR_Attendance_Records` phụ thuộc cỡ trang thật của Graph (repo xin `$top=500`, thường là 1 trang). Nếu HR vừa sửa `HR_Leaves`/`HR_Holidays` ngay trước `/xuatcong`, `Rescanner` đọc thêm 1 lượt `HR_Attendance_Records` + `HR_Requests` cho khoảng bị ảnh hưởng và chỉ `PATCH`/`POST` đúng các bản ghi thay đổi. Test chặn trên 30 request để biết khi con số tăng bất thường.
