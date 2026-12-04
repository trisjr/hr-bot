# Màn hình Today: nghiên cứu và đề xuất nội dung

Ngày: 03/12/2026. Phạm vi: trang `/` (Today) của `apps/web`. Đây là tài liệu nghiên cứu, chưa sửa code.

## 1. Tóm tắt

- Ảnh chụp màn hình lúc 00:24 GMT+7, trước khi khung bấm đầu tiên (08:00) mở. Đây là lúc trang trống nhất. Trong ngày, cột phải sẽ có thẻ bấm mốc, hỏi lý do muộn, logwork, To-do và đơn chờ duyệt. Các trạng thái này có trong `apps/web/src/dev/today-states-main.tsx:83-146` (`checked-in`, `late`, `afternoon`, `checkout`, `logwork`, `choices`, `done`, `expired`, `halfday`, `empty`, `head`). Dù vậy, nhận xét "sơ sài" vẫn đúng: ngoài 4 mốc của chính mình, trang chỉ có danh sách giải trình còn nợ và **một con số** đơn chờ duyệt.
- Với vai Admin (HR), khoảng hở lớn nhất: server đã tính sẵn bức tranh vận hành trong ngày (ai chưa check-in/check-out, ai muộn, ai nghỉ, ai thiếu mốc, lỗi dữ liệu, thông báo gửi lỗi, đơn chờ kèm link duyệt) ở `adminDailyData` (`apps/api/src/reports/daily/admin.ts:29-104`). Nhưng Today không dùng dữ liệu này, nó chỉ có ở trang Reports dạng văn bản.
- Các sản phẩm chấm công đã kiểm chứng (Factorial, Jibble, BambooHR, Zoho People) đều tách nội dung theo vai. Nhân viên thấy trạng thái và giờ công của chính mình. Quản lý/Admin thấy thêm khối "ai đang vào/ra/chưa chấm" theo thời gian thực, cảnh báo cần xử lý, và ngày lễ/nghỉ sắp tới (nguồn ở mục 4).
- Đề xuất ưu tiên:
  - **P0-1:** nói rõ vì sao ca/ngày không có mốc (nghỉ phép, ngày lễ).
  - **P0-2:** khối "Cần xử lý" hợp nhất, luôn hiện kể cả khi trống.
  - **P0-3:** khối "Hôm nay của công ty/Unit" theo vai, lấy từ dữ liệu báo cáo ngày đã có.
  - **P1:** "Tháng này của tôi" (phút thiếu hụt lũy kế tạm tính, công dự kiến bị trừ, ân hạn tuần), dải "Tuần này", "Sắp tới", sức khỏe vận hành cho Admin.

## 2. Dữ liệu hiện có

### 2.1 Trang đang hiển thị gì

| Khối | Nguồn | Ghi chú |
| :--- | :--- | :--- |
| Lời chào, ngày | `apps/web/src/pages/Today.tsx:318-330` | Tên lấy từ `/api/me` |
| Day ring + "x/4 recorded" | `Today.tsx:208-221`, `apps/web/src/components/DayRing.tsx:26` (`daySlots`) | Vẽ từ `punches` và `shifts` |
| Panel ca sáng/chiều | `Today.tsx:88-119`, `Today.tsx:225-248` | Khung chưa mở chỉ hiện giờ mở, không có nút (`Today.tsx:60`, PA spec mục 6.2) |
| Thẻ ngoài 4 mốc (OT, ...) | `Today.tsx:183-185` | |
| To-do (giải trình còn hạn) | `Today.tsx:121-149`, `apps/api/src/api/today.ts:52-71` | Chỉ hiện khi có việc; nhìn lại 14 ngày (`today.ts:21`) |
| Số đơn chờ duyệt | `Today.tsx:151-174` | Chỉ một con số kèm nút sang `/duyet` |
| Ngày không có ca | `Today.tsx:191-202` | Một câu chung, không nói lý do (nghỉ phép, ngày lễ hay cuối tuần) |
| Owner (không có hồ sơ) | `Today.tsx:281-316` | Chỉ 2 nút sang báo cáo ngày/tuần |

Hai điểm hở nhỏ:

- Khi một ca bị bỏ vì nghỉ phép (`today.ts:46`), panel ca đó biến mất hẳn (`Today.tsx:228`) và không có dòng nào nói lý do.
- Ngày lễ hoặc nghỉ cả ngày rơi vào EmptyState chung (`Today.tsx:194-199`).

### 2.2 Ba tầng dữ liệu

**Tầng 1: đã có trong `TodayDto`/`MeDto`, chỉ cần sửa frontend.**

- `TodayDto`: `punches` (kèm trạng thái muộn `LatePromptDto`, `opensAt`, logwork của thẻ Check-out), `todo`, `pendingCount`, `shifts`, `now` (`packages/contract/src/index.ts:138-151`, `58-85`).
- `MeDto`: `role`, `unit` (`index.ts:17-21`, `apps/api/src/api/app.ts:82-95`). Đủ để frontend chọn khối theo vai.
- Các endpoint web đã gọi được, không cần backend mới:
  - `GET /api/approvals`: danh sách đơn chờ có tên, loại, ngày, ca (`app.ts:132-146`).
  - `GET /api/reports/ngay/:date`: báo cáo ngày theo vai (`app.ts:154-168`), dạng `ReportDto` gồm các section `metrics`/`list`/`table` **đã render thành chuỗi** (`index.ts:153-168`).

**Tầng 2: server đã đọc trong `todayPage` nhưng chưa trả ra. Chỉ cần thêm field, không thêm truy vấn.** (`apps/api/src/api/today.ts:34-39`)

- Ngày lễ từ 14 ngày trước tới `today + 31`, có `name` (`today.ts:35`, `apps/api/src/shared/model/leave.ts:16-20`).
- Nghỉ phép hôm nay. Chỉ đọc `[today, today]` (`today.ts:36`), có loại `P/Ô/KL` và buổi.
- Bản ghi chấm công 14 ngày gần nhất (`today.ts:37`), gồm `dailyCode`, `lateMinutes`, `earlyMinutes`, `shortfallMinutes`, `logworkStatus`, `sourceAudit`, `flags` (`apps/api/src/shared/model/attendance.ts:22-48`). Từ đây có kết quả hôm qua và vài ngày gần nhất. Lưu ý: `listInRange` trả bản ghi của mọi người, `todayPage` chỉ lọc theo người xem.
- Toàn bộ đơn chờ người xem duyệt được (`today.ts:38`, `apps/api/src/site/pending.ts:8-15`). Hiện chỉ trả `length` (`today.ts:72`).

**Tầng 3: cần truy vấn hoặc endpoint mới. Logic domain đã có, chủ yếu là gom và serialize.**

- Phút thiếu hụt lũy kế tháng: tổng `shortfallMinutes` từ ngày 1 (glossary `MonthlyShortfall`, `GLOSSARY.md:55-57`). Cần đọc bản ghi từ đầu tháng. Quy ra công bằng `monthlyDeduction` (`apps/api/src/domain/deduction.ts:6-8`, design mục 7 `docs/superpowers/specs/2026-11-25-hr-portal-design.md:192`).
- Ân hạn tuần này đã dùng chưa: theo định nghĩa "lần đầu trong tuần" là tuần chưa có đơn `LATE_GRACE` ở trạng thái Chờ duyệt hoặc Đã duyệt (design mục 7; hàm `isGraceEligible` ở `apps/api/src/domain/grace.ts:14-29`). Cần đọc đơn của tuần.
- Ô từng ca và vi phạm của từng ngày trong tuần: `describeDay` (`apps/api/src/shared/ports/attendance-rules.ts:91`). Cần thêm nghỉ phép và đơn của tuần làm input.
- Bức tranh vận hành trong ngày, dạng có cấu trúc:
  - Admin: `AdminDailyData` (`apps/api/src/reports/daily/admin.ts:29-45`). Gồm `checkIn/checkOut.notYet` (tên), `late`, `leaves`, `missing`, `openShifts`, `onTime`, `exceptions` (chấm hộ, giải trình duyệt, tự điền), `dataErrors`, `notificationFailures`, `pending`.
  - Head: `HeadDailyData` (`apps/api/src/reports/daily/head.ts:14-25`).
  - CEO: `CeoDailyData` (`apps/api/src/reports/daily/ceo.ts:14-23`), chỉ số tổng hợp, không có tên (`ceo.ts:25`).
  - Cả ba đã được tính, chỉ chưa có endpoint trả dạng số.
- Mốc chốt công tháng: `monthCloseSlot`, 10:30 của ngày hết hạn giải trình cho ngày làm việc cuối tháng (`apps/api/src/jobs/schedule.ts:102-124`).

**Không có trong model:** số dư ngày phép. `Leave` chỉ có người, ngày, loại, buổi (`leave.ts:7-13`).

### 2.3 Khác biệt theo vai

| Vai | Today hiện có | Phạm vi dữ liệu được phép xem |
| :--- | :--- | :--- |
| Member | 4 mốc, To-do | Chỉ của mình. `pendingForViewer` trả rỗng cho Member (`pending.ts:9`); không xem được báo cáo (`apps/api/src/site/reports.ts:9-17`) |
| Head | Thêm số đơn chờ duyệt | Báo cáo vai Head, chỉ Unit của mình (`reports.ts:15`) |
| Admin | Thêm số đơn chờ duyệt; menu Proxy punch, Export, Employees, Reports (`apps/web/src/components/ui/app-shell.tsx:84-100`) | Báo cáo vai Admin, toàn công ty, có tên (`reports.ts:13`) |
| CEO | Thêm số đơn chờ duyệt (đơn giao cho CEO) | Báo cáo vai CEO: tổng hợp, không có tên nhân viên (`ceo.ts:25`) |
| Owner | 2 nút sang báo cáo (`Today.tsx:285-310`) | Xem như Admin (`reports.ts:10`) |

### 2.4 Ràng buộc mọi đề xuất phải giữ

- Khung chưa mở không bao giờ có nút (`Today.tsx:60`; `docs/superpowers/specs/2026-11-30-power-automate-site-design.md:136`). Trang Hôm nay phải "mở thẳng đúng nút cần bấm" (`docs/superpowers/specs/2026-11-30-power-automate-site-design.md:163`). Vì vậy khối chấm công phải giữ vị trí đầu, nhất là trên điện thoại.
- Mọi con số phút thiếu hụt hoặc công bị trừ trong tháng đang chạy phải ghi **tạm tính**. Ca đang mở, ca `Chờ giải trình` và đơn `LATE_GRACE` đang chờ đều được cộng tạm, rồi tính lại sau (`docs/superpowers/specs/2026-11-25-hr-portal-design.md:174`, mục "Đơn LATE_GRACE đang chờ duyệt").
- CEO không thấy tên. Head chỉ thấy Unit mình.
- PA spec bảng 6.1 ghi Today có "logwork hôm nay" (`docs/superpowers/specs/2026-11-30-power-automate-site-design.md:122`). Hiện logwork chỉ nằm trong thẻ Check-out chiều, xem qua nút "Check logwork" (`apps/web/src/components/view-cards/PunchCards.tsx:289-399`), và `todayPage` gửi `logwork: null` (`today.ts:48`). Cần anh xác nhận cách hiểu (mục 7).
- Giai đoạn 1 go-live 07/12. Chưa có `LATE_NOTICE` và OT, nên `OTMinutes` luôn bằng 0 (`docs/superpowers/specs/2026-11-30-power-automate-site-design.md:33-47`). Đề xuất về OT chưa có ý nghĩa ở giai đoạn này.

## 3. Đánh giá nhanh vùng trống

Vùng trống xuất hiện vì cột phải chỉ có 2 panel ca ngắn. Còn `extras` (`Today.tsx:181-189`) thường rỗng: hôm nay chưa có giải trình (giải trình chỉ mở từ 18:00, `today.ts:57-58`) và đơn chờ có thể bằng 0. Thêm thẻ vào cho kín chỗ không phải là cách sửa. Hướng đúng là đưa lên trang những thông tin người xem thực sự cần trong ngày mà hiện phải mở trang khác mới thấy.

## 4. Các sản phẩm khác làm gì

Chỉ ghi những gì đã mở được trang gốc và đọc trực tiếp.

| Sản phẩm | Nội dung màn hình chính / today | Nguồn |
| :--- | :--- | :--- |
| Factorial | Dashboard có widget Clock in để ghi giờ vào, ra và nghỉ. Có widget Team Status cho HR admin và quản lý, Inbox các việc và yêu cầu đang chờ, widget ngày lễ và sự kiện sắp tới | https://help.factorialhr.com/en_US/managing-my-employee-profile/about-the-factorial-dashboard |
| Factorial | Team Status "gives a real-time overview of which employees are currently clocked in, out, or missing their scheduled start". Ba trạng thái: Clocked In, Not in the Office, Missed Clock-In. Bấm tên mở lịch sử chấm trong ngày | https://help.factorialhr.com/team-status-widget-?kb_language=en_US |
| Factorial | Tab "Missing Clock-In" có số đếm. Quản lý thấy từng người muộn bao lâu và gửi nhắc ngay từ widget. Phía nhân viên, widget hiện "Forgot to clock out" với câu "You left an unresolved shift on date" và nút Resolve/Ignore | https://help.factorialhr.com/about-time-tracking-alerts?kb_language=en_US |
| Factorial | Nhân viên chấm từ widget Time tracking ở trang Home | https://help.factorialhr.com/en_US/time-tracking/how-to-clock-inout-on-desktop |
| Jibble (web) | Dashboard theo vai: "for normal members, they are only able to see their own hours". Owner, manager, admin thấy cả đội. Có các widget ngày lễ/nghỉ sắp tới (3 mục kế tiếp), giờ đã chấm, Who's in/out. Widget bật tắt được | https://www.jibble.io/help/managing-your-team-on-the-dashboard |
| Jibble (mobile) | Thứ tự: trạng thái chấm của chính mình, rồi lịch làm của mình, rồi Who's in/out, giờ đã chấm của đội, ngày lễ sắp tới. Bộ lọc ngày/tuần không ảnh hưởng Who's in/out và ngày lễ | https://www.jibble.io/help/managing-team-dashboard-mobile |
| BambooHR | "Managers can now see when their hourly direct reports are clocked in/clocked out on the 'My Team' widget on the home page". Hover xem tổng giờ đã chấm và giờ vào | https://www.bamboohr.com/product-updates/time-tracking-data-added-to-my-team-widget |
| Zoho People | Dashboard nhân viên gồm các widget theo quyền: "Only the widgets with the proper permissions will be displayed for the employee". Có web check-in, việc chờ, ngày lễ sắp tới, thông báo | https://help.zoho.com/portal/en/kb/people/zoho-people-4-0/employee-handbook-zoho-people-4-0/employee-dashboard/articles/zoho-people-employee-dashboard |
| Zoho People | Trang chấm công mặc định xem theo tuần. "In one glance, the employee can check their exact time of check-in and check-out, as well as their total hours" | https://help.zoho.com/portal/en/kb/people/zoho-people-4-0/employee-handbook-zoho-people-4-0/employee-attendance/articles/zoho-people-employee-attendance |
| Workday | Tách sự kiện "pending" (không cần sửa) khỏi "unmatched" (cần sửa): "Unmatched time clock events result from missing check-in or check-out events". Có check-in qua Home page card | https://doc.workday.com/admin-guide/en-us/human-capital-management/time-tracking/entering-and-correcting-time/concepts-entering-and-correcting-time/dan1370796794847.html |
| Microsoft Teams Shifts | Time clock gồm vào, ra, nghỉ. Quản lý duyệt yêu cầu và nhận thông báo; nhân viên theo dõi yêu cầu đang chờ của mình. Thời gian nghỉ có thể hiện cho người khác "in a generic way, without access to notes or specific reasons" | https://support.microsoft.com/en-US/Teams/free/configure-settings-for-your-team-s-schedule-in-shifts |
| Clockify | Dashboard có công tắc cá nhân/đội. Bảng đội "shows who is currently active (timer running) or their last logged entry" | https://clockify.me/help/getting-started/navigate-your-dashboard |

Không mở được trang gốc (403/401 hoặc không tải), nên **không dùng làm căn cứ**: Deputy (help.deputy.com), Personio (support.personio.de), Homebase (support.joinhomebase.com), Keka (help.keka.com, docs.keka.com), bài "My Time Widget" của BambooHR (help.bamboohr.com).

**Mẫu chung rút ra:**

1. Đầu trang là trạng thái chấm của chính mình (Jibble mobile, Factorial).
2. Người có quyền quản lý thấy thêm khối trạng thái đội theo thời gian thực, gồm đang làm, chưa chấm và thiếu chấm theo lịch, và bấm vào được từng người (Factorial, Jibble, BambooHR, Clockify).
3. Cảnh báo "quên chấm" hoặc "ca chưa giải quyết" hiện ngay trên trang chính, kèm nút xử lý (Factorial, Workday).
4. Ngày lễ/nghỉ sắp tới, giới hạn vài mục (Jibble, Factorial, Zoho).
5. Nội dung lọc theo quyền (Zoho, Jibble). Lý do nghỉ của người khác có thể ẩn (Teams Shifts).

### Hướng dẫn thiết kế liên quan

- Dashboard vận hành phục vụ việc gấp trong ngày, dashboard phân tích phục vụ điều tra sau. "Dashboards are focused on a single task: communicating critical information", "Their goal is not to facilitate exploration". Ưu tiên mã hóa bằng độ dài và vị trí; tránh pie, donut và gauge; không dùng màu làm kênh chính cho độ lớn. Nguồn: https://www.nngroup.com/articles/dashboards-preattentive/
  → Biểu đồ xu hướng nhiều tuần thuộc trang Reports, không thuộc Today.
- "The most important data should have the highest contrast and occupy the largest area"; bỏ mọi thứ gây nhiễu, chỉ hiện thông tin phụ khi cần. Nguồn: https://carbondesignsystem.com/data-visualization/dashboards/
- "Totally empty states cause confusion about how and whether the system is working"; nên "Provide direct pathways (i.e., links) to getting started with key tasks related to populating the empty state". Nguồn: https://www.nngroup.com/articles/empty-state-interface-design/
- Empty state sau khi làm xong việc nên ngắn (1 đến 2 câu), nói lý do và bước tiếp theo, có thể ăn mừng khi đã hết việc. Nguồn: https://atlassian.design/foundations/content/designing-messages/empty-state
- Nhiều khối trống trên cùng một trang: "Consider how many empty states may appear in a space". Nên dùng empty state chỉ có chữ và nút cấp ba, để các khối không tranh nhau. Nguồn: https://carbondesignsystem.com/patterns/empty-states-pattern/
- Người dùng cần biết trạng thái hệ thống; mọi thay đổi có hệ quả với họ phải được báo. Nguồn: https://www.nngroup.com/articles/visibility-system-status/
  → Liên quan tới mốc `Tự điền` (`AUTO_OUT_MORNING`) và mốc chấm hộ: nên hiện cho người được ghi hộ thấy.

## 5. Đề xuất

Thang effort (gồm test, ước lượng thô): **XS** dưới 2 giờ, **S** tới nửa ngày, **M** 1 đến 2 ngày, **L** trên 2 ngày.

### P0

**P0-1. Nói rõ vì sao ca/ngày không có mốc**

- **Nội dung:**
  - Ca nghỉ phép: thay vì panel biến mất, hiện panel mờ "Morning shift · Nghỉ phép (P)".
  - Ngày lễ: EmptyState ghi tên lễ, ví dụ "Hôm nay nghỉ lễ: <tên>".
  - Cuối tuần: ghi "Cuối tuần".
  - Mốc Out sáng do bot tự điền 12:00 (`AUTO_OUT_MORNING`): hiện nhãn "Tự điền" cạnh giờ. Ngày có mốc do Admin chấm hộ: hiện một ghi chú cho cả ngày. `sourceAudit` là tập nguồn của cả bản ghi, không gắn với từng mốc (`GLOSSARY.md:37-39`). Muốn biết đúng mốc nào được chấm hộ phải đọc nhật ký điều chỉnh (`AdjustmentLogRepo.listInRange`, tầng 3), nên phần đó để sau.
- **Lý do:** đây là trạng thái hệ thống mà người xem cần biết (NN/g visibility); tránh khối trống không lời giải thích (NN/g empty state).
- **Dữ liệu:** tầng 2 (nghỉ phép hôm nay, ngày lễ có `name`, `today.ts:35-36`). Nhãn tự điền và ghi chú chấm hộ lấy từ `flags`/`sourceAudit` của bản ghi hôm nay (`attendance.ts:46-47`), đã nằm trong bản ghi 14 ngày `today.ts:37` đọc. Cần thêm 1 đến 2 field vào `TodayDto`, không thêm truy vấn.
- **Vai:** mọi người có chấm công.
- **Effort:** S.

**P0-2. Khối "Cần xử lý" hợp nhất, luôn hiện**

- **Nội dung:**
  - Gộp To-do (giải trình) và đơn chờ duyệt thành một danh sách. Giải trình xếp trước, theo hạn nộp; đơn chờ duyệt xếp sau, theo ngày tạo (đơn duyệt không có hạn).
  - Đơn chờ hiện từng dòng: tên người, loại đơn, ngày, link `/duyet/:id`. Tối đa 5 dòng, kèm "Xem tất cả (n)".
  - Khi trống, hiện một dòng chữ "Không còn việc cần xử lý" thay vì ẩn khối.
- **Lý do:** hiện Admin chỉ thấy một con số rồi phải sang trang khác. Factorial có Inbox và tab Missing Clock-In ngay trên dashboard. Atlassian và Carbon khuyên empty state ngắn, chỉ chữ khi trang có nhiều khối.
- **Dữ liệu (chọn 1):**
  - **(A) Khuyến nghị:** trả danh sách đơn chờ ngay trong `TodayDto` (tầng 2). `pendingForViewer` đã chạy trong `todayPage` (`today.ts:38`), nên chỉ cần thêm tên người gửi, và trang không phải gọi thêm một request.
  - (B) Không sửa backend: frontend gọi thêm `GET /api/approvals` (`app.ts:132-146`, tầng 1).
- **Vai:** mọi người. Phần đơn duyệt chỉ cho Head, Admin, CEO.
- **Effort:** S.

**P0-3. Khối "Hôm nay của công ty" (Admin), "Hôm nay của Unit" (Head), "Chỉ số hôm nay" (CEO)**

- **Nội dung (Admin):**
  - Dải số: đã check-in x/y, chưa check-out, đúng giờ x/y, ca đang mở, nghỉ hôm nay.
  - Ba danh sách ngắn có tên: Chưa check-in, Đi muộn (phút, đã báo hay ân hạn), Nghỉ (loại, buổi).
  - Link "Báo cáo đầy đủ" sang `/bao-cao/ngay/<hôm nay>`.
  - Trước 08:00 (như trong ảnh chụp), hiện phần chuẩn bị: "N người dự kiến làm · M người nghỉ phép · ca sáng mở 08:00".
- **Head:** cùng khung, chỉ Unit mình.
- **CEO:** chỉ dải số, không tên.
- **Lý do:** đây là việc hằng ngày của HR. Factorial, Jibble, BambooHR, Clockify đều đặt khối trạng thái đội trên trang chính cho quản lý. NN/g: dashboard vận hành cho việc gấp trong ngày.
- **Dữ liệu (chọn 1):**
  - **(A) Khuyến nghị:** endpoint mới `GET /api/today/overview`. Gọi `loader.load` rồi `adminDailyData`/`headDailyData`/`ceoDailyData` theo `audienceFor`, và trả số có cấu trúc. Logic đã có, chỉ thêm DTO và route.
  - (B) Không cần backend: gọi `GET /api/reports/ngay/<hôm nay>` và render vài section của `ReportDto`. Nhược điểm: section là chuỗi đã render (`packages/contract/src/index.ts:153-162`), nên dựng thẻ số phải dò theo `heading`, đổi nhãn là vỡ. Chỉ nên dùng làm bản tạm.
  - (C) Rẻ nhất: chỉ thêm 2 nút "Báo cáo hôm nay / tuần này" như owner (`Today.tsx:296-309`). Giải quyết lối đi, không giải quyết "sơ sài".
- **Vai:** Admin, Head, CEO, owner.
- **Effort:** A: M. B: S. C: XS.

### P1

**P1-1. "Tháng này của tôi"**

- **Nội dung:** 3 ô số.
  - Phút thiếu hụt lũy kế (tạm tính).
  - Công dự kiến bị trừ, kèm "còn N phút tới bậc trừ kế tiếp". Bậc: 60, 180, 300, ... phút (`deduction.ts:6-8`).
  - Ân hạn tuần này: "Còn 1 lần" hoặc "Đã dùng (Thứ x)".
- **Lý do:** đây là con số ảnh hưởng thẳng tới lương mà nhân viên hiện không xem được ở đâu. Thẻ check-in chỉ báo "đã dùng ân hạn tuần" khi đã muộn (`PunchCards.tsx:95-97`). Zoho và Factorial đặt tổng giờ và cảnh báo ngay trên màn chấm công.
- **Dữ liệu:** tầng 3. Đọc bản ghi từ ngày 1 của tháng và đơn `LATE_GRACE` của tuần. Domain có sẵn (`monthlyDeduction`, định nghĩa ân hạn ở design mục 7).
- **Vai:** mọi người có chấm công.
- **Effort:** M.
- Bắt buộc ghi "tạm tính" (mục 2.4).

**P1-2. Dải "Tuần này"**

- **Nội dung:** Thứ 2 đến Thứ 6, mỗi ngày 2 ô ca (`X`, `P`, `Ô`, `KL`, `L`, `Ro`, `Chờ`), phút muộn/về sớm nếu có. Ngày có vi phạm thì tô đỏ và bấm sang giải trình nếu còn hạn.
- **Lý do:** Zoho mặc định xem theo tuần. Factorial tô đỏ ngày có lỗi. Workday tách việc cần sửa khỏi việc chỉ đang chờ.
- **Dữ liệu:** tầng 3. Dùng `describeDay` (`attendance-rules.ts:91`) cho từng ngày. Bản ghi 14 ngày đã có (`today.ts:37`), cần thêm nghỉ phép và đơn của tuần.
- **Vai:** mọi người có chấm công.
- **Effort:** M.

**P1-3. "Sắp tới"**

- **Nội dung:**
  - Ngày lễ kế tiếp (tối đa 3).
  - Nghỉ phép sắp tới của mình.
  - Riêng Admin: mốc chốt công tháng và link Export timesheet.
- **Lý do:** Jibble, Factorial, Zoho đều có widget ngày lễ sắp tới, giới hạn vài mục.
- **Dữ liệu:**
  - Ngày lễ: tầng 2 (`today.ts:35`, đã đọc tới `today + 31`).
  - Nghỉ phép sắp tới: tầng 3 (`today.ts:36` chỉ đọc hôm nay).
  - Chốt công: tầng 3 (`schedule.ts:102-124`).
- **Vai:** mọi người; phần chốt công chỉ Admin.
- **Effort:** S.

**P1-4. Sức khỏe vận hành (Admin)**

- **Nội dung:** một dòng cảnh báo khi khác 0:
  - Thông báo gửi lỗi (`notificationFailures`).
  - Lỗi dữ liệu (`dataErrors`, ví dụ Unit không có Head, nghỉ phép chồng nhau).
  - Số ca chấm hộ, giải trình duyệt, tự điền hôm nay.
  Mỗi mục link sang báo cáo ngày.
- **Lý do:** lỗi thông báo nghĩa là nhân viên có thể không biết phải chấm hoặc giải trình. Admin nên thấy ngay, không đợi báo cáo 18:00. Có `Thông báo gửi lỗi` trong PA spec mục 7 (`docs/superpowers/specs/2026-11-30-power-automate-site-design.md:147-152`).
- **Dữ liệu:** có trong `AdminDailyData` (`admin.ts:40-44`). Đi cùng P0-3 phương án A.
- **Vai:** Admin, owner.
- **Effort:** S (sau P0-3).

### P2

**P2-1. Thao tác nhanh trên danh sách "Chưa check-in"**

- **Nội dung:**
  - Nút "Chấm hộ" mở `/admin/cham-ho` đã chọn sẵn người.
  - Nút "Nhắc" gửi thông báo nhắc chấm.
- **Lý do:** Factorial cho gửi nhắc từ widget. Jibble cho chấm hộ ngay từ dashboard.
- **Dữ liệu:**
  - Chấm hộ: trang hiện không đọc tham số URL (`apps/web/src/pages/AdminProxy.tsx:177` khởi tạo `personnelId` rỗng), cần sửa nhỏ.
  - Nhắc: cần loại thông báo mới qua Power Automate.
- **Vai:** Admin.
- **Effort:** Chấm hộ: S. Nhắc: L.

**P2-2. Trạng thái logwork hôm nay trước 17:30**

- **Nội dung:** chip "Logwork: Có / Chưa có / Lỗi đọc" kèm nút kiểm tra lại, hiện cả ngày cho người `logworkRequired`.
- **Lý do:** bảng 6.1 PA spec ghi logwork hôm nay là nội dung của Today.
- **Dữ liệu:** gọi ClickUp theo yêu cầu (`getDailyLogwork`, `apps/api/src/shared/ports/logwork.ts:23`). Không nên gọi mỗi lần tải trang vì ClickUp có giới hạn tốc độ (client xử lý 429 và chờ tới 65 giây, `apps/api/src/integrations/clickup/client.ts:45`, `95-97`).
- **Vai:** người có `logworkRequired`.
- **Effort:** M. Phụ thuộc câu hỏi 4.

**P2-3. Số dư ngày phép.** Model chưa có khái niệm này (`leave.ts:7-13`). Chỉ làm nếu HR có nguồn số dư. Xem câu hỏi 8.

### Không khuyến nghị đưa lên Today

- **Biểu đồ xu hướng, xếp hạng Unit, Repeat Violator:** là nội dung phân tích, đã có ở báo cáo tuần. NN/g tách rõ dashboard vận hành và dashboard phân tích.
- **Widget tùy biến kéo thả** như Zoho, Jibble: quá nặng cho quy mô hiện tại.
- **Sinh nhật, thông báo công ty** như Factorial, Zoho: không có dữ liệu và ngoài phạm vi chấm công.

## 6. Gợi ý bố cục cho vùng trống

Giữ khối chấm công ở đầu, vì đó là việc gấp nhất và spec yêu cầu trang mở thẳng đúng nút (`docs/superpowers/specs/2026-11-30-power-automate-site-design.md:163`). Phần mới đặt bên dưới, theo thứ tự từ cá nhân tới phạm vi rộng hơn.

Desktop `lg`, vai Admin:

Các con số và tên trong sơ đồ chỉ là số minh họa.

~~~
+---------------------------+----------------------------------------------+
| SHIFT CLOCK   0/4         | Morning shift            | Afternoon shift   |
|                           | (P0-1: nghỉ/lễ/nguồn mốc)|                   |
|      ( DayRing )          +----------------------------------------------+
|                           | CẦN XỬ LÝ (P0-2)                       [3]   |
|                           |  - Giải trình thiếu mốc 02/12, hạn 10:00 ... |
|                           |  - Duyệt: Nguyễn A · Late grace · 03/12  >   |
|                           +----------------------------------------------+
|                           | THÁNG NÀY CỦA TÔI (P1-1, tạm tính)           |
|                           | [ 45 phút ] [ 0 công trừ ] [ Ân hạn: còn 1 ] |
+---------------------------+----------------------------------------------+
| HÔM NAY CỦA CÔNG TY (P0-3)                         Báo cáo đầy đủ >       |
| [Check-in 18/25] [Chưa check-out 0] [Đúng giờ 16/18] [Nghỉ 2] [Ca mở 7]  |
| Chưa check-in       | Đi muộn               | Nghỉ hôm nay               |
| - Trần B            | - Lê C · 12' · ân hạn | - Phạm D · P · cả ngày     |
| ! 2 thông báo gửi lỗi · 1 lỗi dữ liệu (P1-4)                              |
+--------------------------------------------------------------------------+
| TUẦN NÀY (P1-2)  T2 X X | T3 X Chờ | T4 · · | T5 · · | T6 · ·             |
| SẮP TỚI (P1-3)   Lễ: ... · Chốt công tháng 12: 10:30 ...                  |
+--------------------------------------------------------------------------+
~~~

- **Khối công ty đặt ở đâu:**
  - **(A) Khuyến nghị:** băng rộng toàn trang dưới lưới hiện tại. Băng này cần chỗ cho 3 cột danh sách, và không đẩy khối chấm công xuống.
  - (B) Tab "Của tôi / Công ty" ở đầu trang. Gọn hơn nhưng ẩn mất một nửa thông tin, trái với mục đích nhìn một lần thấy hết.
  - (C) Trang "Overview" riêng trong nhóm Management. Today giữ thuần cá nhân, nhưng Admin phải bấm thêm một lần mỗi ngày.
- **Điện thoại:** thứ tự là chấm công, Cần xử lý, Công ty (thu gọn, chỉ dải số và link), Tháng này, Tuần này.
- **Cột DayRing đang `sticky`** (`Today.tsx:210`): không nên thêm nội dung dưới vòng ở cột trái, vì cột sticky cao hơn màn hình sẽ khó cuộn.
- **Empty state:** mỗi khối trống dùng một dòng chữ, không hình minh họa (Carbon), ví dụ "Chưa ai đi muộn hôm nay".
- **Màu:** giữ đúng nghĩa màu đang dùng ở DayRing và panel ca: amber cho đang mở hoặc muộn, đỏ cho hết hạn hoặc vi phạm, xanh cho hoàn tất. Mỗi trạng thái một màu trên toàn trang (Carbon).

## 7. Câu hỏi mở cho anh

1. Có cần một phần chạy trước go-live 07/12 không? Nếu có, em đề xuất P0-1, P0-2 và P0-3 phương án B (không thêm endpoint). Phương án A và P1 làm sau go-live.
2. P0-3: anh chọn A (endpoint có cấu trúc, **khuyến nghị**), B (render lại báo cáo ngày) hay C (chỉ thêm nút)?
3. Hiện tên người chưa check-in hoặc đi muộn ngay trên Today của Admin có ổn không? Báo cáo Admin vốn đã có tên. Head giữ phạm vi Unit, CEO giữ không tên.
4. "Logwork hôm nay" ở PA spec 6.1 nghĩa là trong thẻ Check-out chiều (như hiện tại) hay một trạng thái luôn hiện trong ngày (P2-2)?
5. Hiện "công dự kiến bị trừ" cho nhân viên khi số còn tạm tính có gây thắc mắc không? Hay chỉ hiện phút thiếu hụt và bậc kế tiếp?
6. Owner (không có hồ sơ nhân viên) có nên thấy khối công ty trên Today thay cho 2 nút hiện tại không?
7. Nút "Nhắc" (P2-1) cần thêm một loại thông báo Power Automate. Anh có muốn đi hướng này không?
8. HR có đang quản lý số dư ngày phép ở đâu không? Nếu không, bỏ P2-3.

## 8. Nguồn

**Mã nguồn và tài liệu trong repo:** các đường dẫn đã ghi tại chỗ.

**Nguồn ngoài, đã mở trực tiếp ngày 03/12/2026:**

- https://help.factorialhr.com/en_US/managing-my-employee-profile/about-the-factorial-dashboard
- https://help.factorialhr.com/team-status-widget-?kb_language=en_US
- https://help.factorialhr.com/about-time-tracking-alerts?kb_language=en_US
- https://help.factorialhr.com/en_US/time-tracking/how-to-clock-inout-on-desktop
- https://www.jibble.io/help/managing-your-team-on-the-dashboard
- https://www.jibble.io/help/managing-team-dashboard-mobile
- https://www.bamboohr.com/product-updates/time-tracking-data-added-to-my-team-widget
- https://help.zoho.com/portal/en/kb/people/zoho-people-4-0/employee-handbook-zoho-people-4-0/employee-dashboard/articles/zoho-people-employee-dashboard
- https://help.zoho.com/portal/en/kb/people/zoho-people-4-0/employee-handbook-zoho-people-4-0/employee-attendance/articles/zoho-people-employee-attendance
- https://doc.workday.com/admin-guide/en-us/human-capital-management/time-tracking/entering-and-correcting-time/concepts-entering-and-correcting-time/dan1370796794847.html
- https://support.microsoft.com/en-US/Teams/free/configure-settings-for-your-team-s-schedule-in-shifts
- https://clockify.me/help/getting-started/navigate-your-dashboard
- https://www.nngroup.com/articles/dashboards-preattentive/
- https://www.nngroup.com/articles/empty-state-interface-design/
- https://www.nngroup.com/articles/visibility-system-status/
- https://atlassian.design/foundations/content/designing-messages/empty-state
- https://carbondesignsystem.com/data-visualization/dashboards/
- https://carbondesignsystem.com/patterns/empty-states-pattern/
