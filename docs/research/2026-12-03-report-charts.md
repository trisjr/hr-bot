# Màn Báo cáo: dùng chart thay chữ, research và phác thảo lại cấu trúc

Ngày: 03/12/2026. Phạm vi: trang `/bao-cao/ngay/:date` và `/bao-cao/tuan/:date` của `apps/web` (`apps/web/src/pages/Report.tsx`), cùng phần dựng báo cáo ở `apps/api/src/reports/`. Đây là tài liệu nghiên cứu, chưa sửa code.

Quy ước: **[đã kiểm]** là điều em đã đọc trong code hoặc nguồn gốc. **[suy luận]** là kết luận của em, chưa chạy thử.

## 1. Tóm tắt

- Server đã tính sẵn gần hết con số cần cho chart: tỷ lệ có tử số và mẫu số, số đếm theo người, theo ca, theo Unit, số vi phạm theo người. Nhưng các hàm `render*` gộp chúng thành chuỗi trước khi trả ra, ví dụ `"92.0% (46/50 shifts, 2 open)"` (`apps/api/src/reports/labels.ts:109-110`). FE đang phải dò ngược số trong chuỗi bằng regex (`apps/web/src/pages/Report.tsx:46`, `:62`, `:92`). Muốn có chart thì phải đổi contract.
- Chuỗi thời gian rẻ hơn tưởng. Dataset của báo cáo tuần đã phủ 2 tuần trước (`apps/api/src/reports/window.ts:16-23`). Dataset của báo cáo ngày phủ từ đầu tháng trước (`window.ts:12-14`). Xu hướng 3 tuần và cột theo từng ngày chỉ cần tính thêm trên dữ liệu đã đọc, không cần truy vấn mới.
- Bộ chart đề xuất theo loại dữ liệu:
  - **meter** cho tỷ lệ (thang 0–100%, vạch so với kỳ trước);
  - **thanh xếp chồng** cho cơ cấu ca (đúng giờ, muộn, nghỉ, thiếu mốc Ro, đang mở);
  - **cột theo ngày** cho tuần;
  - **thanh ngang xếp hạng** cho Unit, phút muộn, số lần vi phạm;
  - **sparkline** 3 tuần cạnh số KPI;
  - **lưới người × ngày** cho báo cáo tuần.
  
  Loại bỏ: pie nhiều lát, donut, gauge, 3D, hai trục y.
- Thư viện: **đề xuất tự vẽ SVG/HTML, không thêm thư viện** cho đợt này. Các chart trên đều đơn giản (thanh, đoạn, lưới ô, đường ≤ 15 điểm), và repo đã có tiền lệ là `DayRing.tsx`. Phương án dự phòng là Recharts 3 theo mẫu shadcn chart: React 19 có trong peerDependencies, `accessibilityLayer` bật mặc định từ v3, đổi lại khoảng 177,5 kB gzip cả gói.
- Màu: không cần hex mới. Dùng lại token trạng thái (`success`, `warning`, `destructive`) và thêm 4 token bí danh: `--chart-series`, `--chart-neutral`, `--chart-track`, `--chart-target`. Mọi màu mang dữ liệu đạt ≥ 3:1 so với panel ở cả hai theme (bảng ở mục 5.2). Không dùng amber trong chart.
- Contract: giữ 3 kind cũ, thêm trường tùy chọn `figure` cho ô `metrics`, và thêm 4 kind mới: `breakdown`, `series`, `ranking`, `matrix`. Mỗi kind mới chở số thô, chuỗi `display` do server format, `tone` và câu `summary` cho trình đọc màn hình. Thẻ Teams không dùng `ReportDocument`, nên đổi contract không đụng tới thẻ.
- Rủi ro phải xử lý trước: `ReportBody` coi mọi kind khác `list` là `table` (`Report.tsx:258-264`). Tab cũ đang mở mà nhận kind mới sẽ lỗi. PR đầu tiên phải cho FE bỏ qua kind lạ, sau đó API mới gửi kind mới.
- Thứ tự làm: PR nền (contract, bộ chart, FE chịu kind lạ), rồi từng lát dọc: ngày Admin, ngày Head, tuần Admin/Head, CEO. Khoảng 6 PR, mỗi PR cỡ S đến M.

## 2. Dữ liệu thật mà server tính

### 2.1 Đường đi của báo cáo

- `GET /api/reports/:period/:date` (`apps/api/src/api/app.ts:145-159`) gọi `audienceFor` rồi `loadReport` (`apps/api/src/site/reports.ts:9-44`). `ReportDocument` được gán thẳng sang `ReportDto` (`app.ts:157`), nên hai kiểu phải luôn khớp cấu trúc.
- `audienceFor`: owner và Admin xem vai Admin, Head có Unit xem Unit mình, CEO xem vai CEO (`site/reports.ts:9-17`).
- `createReportBuilder` chọn hàm theo vai (`apps/api/src/reports/report-builder.ts:25-61`). Mỗi báo cáo có 2 bước: `*Data` tính số có cấu trúc, `render*` biến số thành chuỗi. Đây là chỗ cắt tự nhiên, vì các kiểu `AdminDailyData`, `HeadWeeklyData`... đã là số.
- Đơn vị đếm là `DayFact`: một người, một ngày, hai ca. Mỗi ca có `status`, `cell`, `hasIn`, `hasOut`, `lateMinutes`, `earlyMinutes`, `graced`, `violations` (`apps/api/src/reports/facts.ts:14-47`).
- Ba tỷ lệ đều có tử số, mẫu số và `value = null` khi mẫu số 0 (`apps/api/src/reports/metrics/rates.ts:4-15`):
  - Attendance Rate đếm theo ca, bỏ P, Ô, L và ca đang mở khỏi mẫu số, trả kèm `openShifts` (`rates.ts:30-49`).
  - On-time Rate đếm theo mốc In (`rates.ts:51-55`).
  - Absence Rate: ca vắng P, KL, Ô, Ro trên ca theo lịch (`rates.ts:57-66`).
- Design mục 11 không đặt mục tiêu (target) nào cho các tỷ lệ (`docs/superpowers/specs/2026-11-25-hr-portal-design.md:343-370`) **[đã kiểm]**. Bullet graph có vùng tốt/xấu cần anh cho ngưỡng (mục 9).

### 2.2 Báo cáo ngày

**Admin** (`apps/api/src/reports/daily/admin.ts`: kiểu ở `:30-46`, tính ở `:50-96`, render 13 section ở `:100-217`)

| Section hiện tại | Số server có | Kiểu số | Ghi chú |
| :--- | :--- | :--- | :--- |
| Total Active Personnel | `activeCount` `:73`, `openShifts` `:76` | đếm | `attendanceRate(eligible)` được gọi ở `:76` nhưng chỉ lấy `openShifts`, bỏ `value` |
| Check-in / Check-out | `checkIn.done`, `checkIn.notYet[]` `:74`; check-out `:75` | đếm theo người, có tên | Render thành câu `Checked in: x/y` rồi từng dòng tên (`:116-133`) |
| On-time | `onTime` `:77` | tỷ lệ | Render `n/d (x%)` (`:140`) |
| Late | `late[]` `:78`: tên, ca, `lateMinutes`, `graced` (`metrics/violations.ts:74-97`) | theo người, phút | Hợp làm thanh ngang |
| Leave | `leaves[]` `:79`: tên, loại P/Ô/KL, buổi | theo người | |
| Missing Data | `missing[]` `:80`: tên, mốc thiếu | theo người | |
| Explanations | `audit.{sent,pending,approved,rejected}` `:81-86` | đếm, cơ cấu | |
| Exceptions | `proxyCases`, `dataErrors` `:87-90` | đếm | |
| Immediate Actions, Pending Approvals, Data Errors, Failed Notifications | `actionItems`, `pending` (có `requestId`), `dataErrors`, `notificationFailures` `:91-94` | danh sách | Giữ dạng list |

**Head** (`apps/api/src/reports/daily/head.ts`: kiểu `:14-25`, tính `:32-74`)

- `members` `:65`, `present` `:66`, `checkIn`/`checkOut` `:67-68`, `late[]` `:69`, `absent[]` (gộp nghỉ phép và chưa có mốc, `:41-50`), `pending` `:71`, `exceptions` (làm bù, ca đang chờ, `:52-60`).
- **Chưa có tỷ lệ nào.** `attendanceRate` và `onTimeRate` có sẵn; chỉ cần gọi trên `facts` đã lọc Unit (`:35-38`).

**CEO** (`apps/api/src/reports/daily/ceo.ts`: kiểu `:14-23`, không có tên người, `:25`)

- `personnel` `:55`, `attendance` (tỷ lệ + `openShifts`) `:56`, `onTime` `:57`, `absence.{shifts, people}` `:58`, `exceptions` (số vi phạm) `:59`, `pendingHead.{total, byUnit}` `:60`, `pendingAdmin` `:61`.
- `byUnit` là số theo Unit nhưng bị nối thành một chuỗi (`:67-70`, `:92`). Hợp làm thanh ngang.

**Chuỗi thời gian cho báo cáo ngày:** chưa có. Dataset ngày đọc từ đầu tháng trước tới `date + 31` (`window.ts:12-14`); loader đọc bản ghi, nghỉ phép, đơn trong cả khoảng (`apps/api/src/reports/dataset-loader.ts:30-41`). Nhưng `buildFacts` chỉ chạy cho `[date]` (`daily/admin.ts:52`). Muốn có sparkline 5 ngày làm việc gần nhất thì gọi `buildFacts` thêm 4 ngày trên cùng dataset **[suy luận: không cần truy vấn mới; tốn thêm CPU cỡ số người × 4 lần `computeDay`]**.

### 2.3 Báo cáo tuần

Ngày của tuần là Thứ 2 tới Thứ 6, tính tới hôm nay (`apps/api/src/reports/weekly/common.ts:11-15`). Dataset phủ tuần đó và 2 tuần liền trước (`window.ts:16-23`; hợp đồng ở `apps/api/src/shared/ports/reports.ts:54-58`).

**Admin** (`apps/api/src/reports/weekly/admin.ts`: kiểu `:22-39`, tính `:41-83`)

| Section | Số server có | Kiểu số |
| :--- | :--- | :--- |
| Personnel Overview | `activeCount`, `changes.joined/left/transferred` `:62-63` | đếm |
| Attendance Summary | `checkIns`, `checkOuts`, `fullDays`, `missingShifts` `:64-69` | đếm |
| Punctuality Compliance | `late`, `early` (số ca), `shortfallMinutes` `:70-72` | đếm, phút |
| Leave | `leaves.{P,KL,Ô}` theo ngày (số ca × 0,5) `:73`, `common.ts:23-35` | ngày |
| Data Anomalies | `missing[]`: tên, ngày, ca Ro `:74` | theo người × ngày |
| Explanations | `audit.{approved,rejected,pending}` `:75` | cơ cấu |
| Attendance Adjustments | `adjustments.cases`, `byActor` (số theo người chấm hộ) `:76-79` | theo người |
| Backlog | `backlog` (có `requestId`) `:80` | danh sách |
| Follow-up Next Week | `repeatViolators[]`: tên, `count` `:81` | theo người |

- **Báo cáo tuần Admin không có tỷ lệ Attendance/On-time.** Hàm có sẵn, tính trên `facts` ở `:44`.

**Head** (`apps/api/src/reports/weekly/head.ts`: kiểu `:24-38`)

- `members`, `attendance` và `onTime` (tỷ lệ) `:79-81`. Khi render chỉ còn `%`, mất tử và mẫu (`:114-115`).
- `perMember[]`: tên, số ca muộn, số ca về sớm (`:52-61`), render thành bảng 3 cột (`:118-125`).
- `leaves`, `exceptions` (ca Ro theo người × ngày), `audit`, `repeatViolators`, `tasks.{done,inProgress}` hoặc `null` khi lỗi ClickUp (`:63-71`), `actionItems`.

**CEO** (`apps/api/src/reports/weekly/ceo.ts`: kiểu `:19-34`)

- `personnel`, `changes`, `attendance`, `onTime`, `absence` (tỷ lệ), `exceptions` (đếm).
- `trend` chỉ là nhãn `Improving/Declining/Stable` (`apps/api/src/reports/metrics/trend.ts:9-26`), dù hàm đã tính `onTimeRate` của tuần này và tuần trước (`trend.ts:18-19`).
- `ranking[]`: Unit, hạng, `attendance`, `onTime` (tỷ lệ), `tasksDone`, `tasksInProgress` (`apps/api/src/reports/metrics/ranking.ts:6-79`).
- `hotspots[]` (`rule`, `unit`, `count`) và `outstanding`.
- **Đã có facts của 3 tuần:** `current`, `previous`, `older` (`weekly/ceo.ts:41-43`). Điểm nóng đã tính On-time của từng Unit cho cả 3 tuần (`metrics/hotspots.ts:37-40`) nhưng chỉ giữ kết luận.

**Chuỗi thời gian cho báo cáo tuần:**

- Theo ngày trong tuần: facts đã có `date` (`facts.ts:36`); chỉ cần nhóm theo ngày rồi gọi các hàm tỷ lệ. Hiện chưa có hàm nào làm việc này **[đã kiểm]**.
- 3 tuần (tuần −2, −1, hiện tại): CEO có sẵn. Admin và Head chỉ cần gọi `weekFacts` cho 2 tuần trước như CEO đang làm (`weekly/ceo.ts:39-43`) **[suy luận: dataset đã phủ, xem `window.ts:16`]**.
- Lưới người × ngày × ca: `DayFact.shifts[].cell` là mã ô của `describeDay` (`X`, `P`, `Ô`, `KL`, `L`, `Ro`, `Chờ`, `—`, `null`; `apps/api/src/shared/ports/attendance-rules.ts:53`), cộng `lateMinutes`. Đủ để dựng lưới mà không tự tính lại quy tắc.

### 2.4 Thẻ Teams không dùng nội dung báo cáo

- Thẻ `REPORT` chỉ có tiêu đề, một dòng "The report is ready." và nút mở trang (`apps/api/src/notify/notification-card.ts:64-71`; link ở `:26-27`).
- Job báo cáo chỉ chọn người nhận; báo cáo dựng lại mỗi lần mở trang (`apps/api/src/jobs/reports.ts:1-2`). Spec Power Automate mục 7 cũng ghi không còn lưu nội dung báo cáo vào nhật ký thẻ (`docs/superpowers/specs/2026-11-30-power-automate-site-design.md:149`).
- Ngoài `reports/`, nơi duy nhất đọc `ReportDocument` là `site/reports.ts` **[đã kiểm bằng tìm `ReportDocument|ReportSection` trong `apps/api/src`]**. Đổi contract không làm vỡ thẻ.

### 2.5 Tóm tắt: đã có hay cần tính thêm

| Dữ liệu | Ngày | Tuần |
| :--- | :--- | :--- |
| Tỷ lệ có tử/mẫu | Admin chỉ có On-time; CEO đủ; Head **cần gọi thêm** | Head, CEO có; Admin **cần gọi thêm** |
| Cơ cấu ca (đúng giờ / muộn / nghỉ / Ro / đang mở) | **Cần tính** (đếm `status` trên `scheduledShifts`, `rates.ts:21-23`) | **Cần tính**, thêm bản theo từng ngày |
| Theo người (phút muộn, số vi phạm, ca muộn/sớm) | Có | Có |
| Theo Unit (xếp hạng, đơn chờ Head) | CEO có `byUnit` | CEO có `ranking` |
| Kỳ trước để so sánh | **Cần tính** (dữ liệu đã đọc) | CEO có facts 3 tuần; Admin/Head **cần gọi thêm** |
| Lưới người × ngày | Không áp dụng | **Cần dựng** từ `cell` |
| Mục tiêu (target) | **Không có trong spec** | **Không có trong spec** |

## 3. Chart nào cho loại dữ liệu nào

### 3.1 Nguyên tắc từ nguồn gốc

- **FT Visual Vocabulary** chia chart theo việc người đọc cần làm. "Ranking" dùng ordered bar/column, dot strip, lollipop. "Part-to-whole" có stacked column, proportional stacked bar. "Change over Time" có line, column, calendar heatmap. "Magnitude" có column, bar, paired bar. Về pie: "be aware that it's difficult to accurately compare the size of the segments." Nguồn: https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md
- **GOV.UK Analysis Function, charts:**
  - Pie chỉ dùng khi "there are five categories or fewer".
  - Tránh "3D shapes".
  - Stacked bar: "Aim for a maximum of four categories within each stack".
  - "Do not break the numerical axis on bar charts".
  - "Avoiding using legends unless necessary"; nên ghi nhãn trực tiếp.
  - Mỗi chart cần "a text alternative that 'serves the equivalent purpose'", có thể là "a table of the data presented in the chart".
  
  Nguồn: https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/
- **GOV.UK Analysis Function, màu:** "We recommend a limit of four categories as best practice"; "Colour should not be used as the only way to communicate information"; mọi màu ≥ 3:1 so với nền trắng. Bảng màu của họ chỉ thiết kế cho nền trắng, không nói tới dark mode. Nguồn: https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-colours-in-charts/
- **Datawrapper:** pie "work best if you only have a few values", "five max"; không hợp khi cần so các phần; muốn so nhiều tổng thì dùng stacked bar. Nguồn: https://www.datawrapper.de/blog/pie-charts
- **Stephen Few, Bullet Graph Design Specification (2013):**
  - Bullet graph "was developed to replace the meters and gauges that are often used on dashboards"; thiết kế thẳng "supports more efficient reading than radial meters".
  - Số đo so sánh có thể là mục tiêu, hoặc "the same measure at some point in the past".
  - Vùng định tính tối đa 5, lý tưởng 3, mã hóa bằng độ đậm nhạt của **một** sắc, không dùng nhiều sắc.
  
  Nguồn: https://www.perceptualedge.com/articles/misc/Bullet_Graph_Design_Spec.pdf
- **Edward Tufte:** sparkline là "data-intense, design-simple, word-sized graphics", đặt được ở bất cứ đâu có chữ hoặc số. Nguồn: https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/
- **W3C WAI, Complex Images:** chart cần "a two-part text alternative": mô tả ngắn để nhận ra hình, và mô tả dài chứa thông tin cốt lõi. Nên hiện mô tả cho mọi người, không chỉ cho trình đọc màn hình. Nguồn: https://www.w3.org/WAI/tutorials/images/complex/ (em đọc bản nguồn ở https://github.com/w3c/wai-tutorials/blob/master-2.0/content/images/complex.md vì w3.org trả 403 cho công cụ của em).
- **WCAG 2.2 SC 1.4.11 Non-text Contrast:** phần đồ họa cần để hiểu nội dung (mỗi đường trong biểu đồ, mỗi lát pie) phải ≥ 3:1 với màu kề. Không bắt buộc khi chữ trong hình (nhãn, giá trị trên chart) đã nói cùng thông tin. Ví dụ pie đạt chuẩn dùng khe trắng giữa các lát. Nguồn: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (bản nguồn https://github.com/w3c/wcag/blob/main/understanding/21/non-text-contrast.html).
- **WCAG SC 1.4.1 Use of Color:** "Use information in addition to color, such as shape or text, to convey meaning." Nguồn: https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html (bản nguồn https://github.com/w3c/wcag/blob/main/understanding/20/use-of-color.html).

### 3.2 Ghép dữ liệu với chart

| Dữ liệu (mục 2) | Người xem cần | Chart đề xuất | Căn cứ |
| :--- | :--- | :--- | :--- |
| Attendance / On-time / Absence Rate | Biết số, biết tốt hay xấu so với kỳ trước | **Ô KPI**: số lớn + **meter** (thanh 0–100%) có **vạch so sánh** là giá trị kỳ trước. Khi anh cho ngưỡng thì thêm vùng định tính thành **bullet graph** | Few |
| Tỷ lệ 3 tuần / 5 ngày | Đang lên hay xuống | **Sparkline** trong ô KPI, điểm cuối có số | Tufte |
| Check-in x/y, Present x/y | Bao nhiêu người đã có mặt | **Meter** theo người, kèm số `x/y` | Few (một số đo trên một tổng) |
| Cơ cấu ca trong ngày | Một tổng chia mấy phần | **Thanh xếp chồng ngang**: On time / Late / Leave / Missing. Ca đang mở là phần trống cuối thanh, ghi chữ "n open" | FT Part-to-whole; GOV.UK tối đa 4 loại mỗi stack |
| Cơ cấu ca theo ngày trong tuần | So 5 tổng trên một trục | **Cột xếp chồng** Thứ 2–Thứ 6 (thanh ngang trên điện thoại) | Datawrapper (nhiều tổng: stacked bar); FT Change over time |
| Phút muộn theo người (ngày) | Ai muộn nhiều nhất | **Thanh ngang xếp hạng**, dài nhất trên cùng, số phút ở cuối thanh, chữ "graced" bên cạnh | FT Ranking |
| Repeat violators, ca muộn/sớm theo người (tuần) | Ai cần theo dõi | **Thanh ngang xếp hạng**, một số đo mỗi chart | FT Ranking |
| Xếp hạng Unit (CEO tuần), đơn chờ Head theo Unit (CEO ngày) | So Unit với nhau | **Thanh ngang xếp hạng**, trục từ 0 | FT Ranking; GOV.UK không cắt trục |
| Explanations: approved / pending / rejected | Tình trạng xử lý | **Thanh xếp chồng mỏng** 3 phần, số ghi cạnh | FT Part-to-whole |
| Ca Ro, ca muộn theo người × ngày (tuần) | Ai lặp lại, ngày nào xấu | **Lưới người × ngày** (mỗi ngày 2 ô sáng/chiều), ô ghi mã `X`, `Ro`, `P`..., màu theo trạng thái | FT calendar heatmap; WCAG 1.4.1 |
| Danh sách tên (chưa check-in, nghỉ, đơn chờ, lỗi dữ liệu, thông báo lỗi) | Xử lý từng người | **Giữ list**, thu gọn khi dài | Không phải dữ liệu số |
| Số đơn, số ca chấm hộ, số lỗi | Một con số | **Ô số**, không chart | Một thanh đơn lẻ không thêm thông tin **[suy luận]** |

### 3.3 Loại bỏ và lý do

- **Pie/donut nhiều lát:** khó so các phần (FT, Datawrapper). Cơ cấu ca có 4–5 phần và cần so với nhau, nên dùng thanh xếp chồng.
- **Gauge, đồng hồ tròn:** Few thiết kế bullet graph để thay chúng; thanh thẳng đọc nhanh hơn, tốn ít chỗ hơn. Thêm nữa, hình tròn dễ bị nhầm với Vòng ngày, chữ ký duy nhất được mượn hình tròn (`apps/web/DESIGN.md:202`, `:399`).
- **3D, bóng, gradient:** GOV.UK bảo tránh 3D; DESIGN.md cấm bóng, glow, gradient (`apps/web/DESIGN.md:403`).
- **Hai trục y** (vd tỷ lệ % và số ca trên cùng chart): hai thang đặt chồng nhau tạo cảm giác tương quan giả **[suy luận]**. Mỗi chart một số đo.
- **Đường cho 5 ngày rời rạc:** ngày làm việc là các cột riêng, có thể có ngày lễ chen giữa; cột rõ hơn **[suy luận]**. Đường chỉ dùng cho sparkline xu hướng.
- **Radar, treemap:** không có dữ liệu hợp.

## 4. Thư viện chart

### 4.1 So sánh

Phiên bản và ngày lấy từ npm registry ngày 03/12/2026. Kích thước lấy từ bundlephobia API: min + gzip của **cả gói**, chưa tree-shake. Số thật trong bản build sẽ nhỏ hơn với gói tree-shake được; em chưa đo.

| | Recharts | shadcn/ui chart | visx | Nivo | Observable Plot | Apache ECharts | Tự vẽ SVG/HTML |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Bản mới nhất | 3.11.3, 29/11/2026 | Mã chép vào repo, dựa trên Recharts v3 | 4.0.0 (`@visx/shape`, `@visx/xychart`), 11/06/2026 | 0.99.0, 23/05/2025 | 0.6.19, 05/11/2026 | 6.1.0, 19/05/2026; `echarts-for-react` 3.1.0, 17/11/2026 | Không áp dụng |
| React 19 | peer `^19.0.0` có | Theo Recharts | peer `^18.0.0 \|\| ^19.0.0`; README: "requires React 18 or 19" | peer có `^19.0`; bản 0.98.0: "Upgrade react-spring for React 19 support" | Không phải thư viện React; chèn SVG bằng `useRef` + `useEffect` | Wrapper peer `react >=16.0.0` | Có sẵn |
| Gzip (bundlephobia) | 177,5 kB (660,8 kB min) | Như Recharts + vài kB mã | `@visx/shape` 10,7 kB; `@visx/xychart` 50,3 kB (chưa tính peer `@react-spring/web`) | `@nivo/bar` 89,7 kB | 126,9 kB | `echarts` 368,0 kB cả gói; nhập theo nhu cầu qua `echarts/core` (chưa đo) | 0 |
| Theming bằng CSS var | Truyền `var(--x)` làm màu series (cách shadcn làm) | "You can use css variables (recommended)"; có cấu hình `light`/`dark` | Tự viết SVG nên dùng `var()` thẳng | Object `theme` trong JS; tài liệu không nói CSS var | Mặc định `currentColor`; có `className`, `style` | Object theme trong JS; renderer canvas không đọc CSS var **[suy luận]** | `var()` và class Tailwind thẳng |
| Accessibility | `accessibilityLayer` "true by default in 3.0 and later": aria, role, bàn phím (phím mũi tên) | Như Recharts | Tự làm (thư viện primitive) **[suy luận]** | Trang theming không nhắc; chưa kiểm thêm | `ariaLabel`, `ariaDescription` cho SVG gốc và từng mark | Tự sinh mô tả (`aria.show`), họa tiết decal thay màu | Tự làm, như `DayRing` (`role="img"`, `aria-label`; `apps/web/src/components/DayRing.tsx:315-318`) |
| Responsive | Prop `responsive` (từ 3.3) hoặc `ResponsiveContainer` | Như Recharts | `@visx/responsive` | Có bản responsive | SVG `max-width: 100%` | `resize()` theo container | `viewBox` + CSS, container query sẵn có |
| Vitest + jsdom | Docs: "Chart without any sizes does not render anything"; test phải đặt `width`/`height` cố định **[suy luận: jsdom không đo layout]** | Như Recharts | Kích thước do mình truyền nên dễ test | Chưa kiểm | SVG thường, chạy được **[suy luận]** | Canvas trong jsdom cần thêm `@napi-rs/canvas` (README jsdom); dùng `SVGRenderer` thì tránh được **[suy luận]** | DOM thường, không đo kích thước |
| Bảo trì | 3 bản trong 7 ngày (23–29/11/2026) | Theo shadcn | Bản lớn 06/2026 | Không có bản mới từ 05/2025 (khoảng 18 tháng) | Bản 11/2026 | Bản 05/2026 | Repo tự giữ |

Nguồn: npm registry `https://registry.npmjs.org/<gói>`; bundlephobia `https://bundlephobia.com/api/size?package=<gói>@<bản>`; https://github.com/recharts/recharts/releases; https://github.com/recharts/recharts/wiki/Recharts-and-accessibility; https://recharts.github.io/en-US/guide/sizes/; https://ui.shadcn.com/docs/components/chart; https://github.com/airbnb/visx (README); https://github.com/plouc/nivo/releases; https://nivo.rocks/guides/theming/; https://github.com/observablehq/plot/blob/main/docs/features/accessibility.md; https://github.com/observablehq/plot/blob/main/docs/getting-started.md; https://github.com/observablehq/plot/blob/main/docs/features/plots.md; https://echarts.apache.org/handbook/en/best-practices/aria/; https://echarts.apache.org/handbook/en/basics/import/; https://echarts.apache.org/handbook/en/best-practices/canvas-vs-svg/; https://github.com/jsdom/jsdom (README, mục Canvas support).

### 4.2 Khuyến nghị

**Đề xuất: tự vẽ bằng SVG/HTML trong `apps/web/src/components/charts/`, không thêm thư viện.** Lý do:

1. Bộ chart ở mục 3.2 không cần trục liên tục phức tạp: meter, thanh xếp chồng, thanh xếp hạng, cột 5 ngày, sparkline 3–5 điểm, lưới ô. Phần lớn dựng được bằng `div` với `width: x%`; sparkline là một `<svg viewBox>` **[suy luận]**.
2. Màu lấy thẳng `var(--success)`... từ `tokens.css`, đổi theme không cần JS.
3. Test chạy trong jsdom như component hiện có, không cần mock kích thước. Recharts cần kích thước cố định mới vẽ.
4. DESIGN.md đòi panel phẳng, viền 1px, nhãn mono in hoa, số mono tabular (`apps/web/DESIGN.md:199-200`, `:279`). Thư viện có giao diện mặc định riêng (tooltip, legend, animation), phải tắt hoặc ghi đè nhiều chỗ **[suy luận]**.
5. Không thêm khoảng 177 kB gzip (Recharts) cho vài thanh màu. Repo đã có chart tự vẽ là `DayRing.tsx`.

**Khi nào chuyển sang Recharts 3 (theo mẫu shadcn chart):** khi cần chart thời gian dài có tooltip theo con trỏ, brush, zoom (vd xu hướng 12 tuần, báo cáo tháng). Khi đó Recharts hợp nhất trong bảng: React 19 có trong peer, ra bản đều, bàn phím bật mặc định, theming bằng CSS var theo mẫu shadcn.

**Không chọn:**

- Nivo: 18 tháng không ra bản, theme bằng JS.
- ECharts: nặng nhất; canvas khó theo token và khó test.
- Observable Plot: không phải React; muốn cập nhật phải bỏ SVG cũ dựng lại.
- visx: mạnh nhưng chỉ là primitive; với bộ chart này gần như vẫn tự vẽ mà lại thêm dependency.

## 5. Ràng buộc từ DESIGN.md và bảng màu dữ liệu

### 5.1 Chart phải tuân thủ

- **Phẳng:** không bóng, blur, glow, gradient (`apps/web/DESIGN.md:199`, `:301-303`, `:403`). Thanh và ô là khối màu đặc, tách nhau bằng khe 2px màu panel, không vẽ viền quanh mark.
- **The One Signal Rule:** amber chỉ để mời bấm (`DESIGN.md:252`), không dùng cho trạng thái (`:401`). Chart không có amber. Mark bấm được (vd dòng có đơn chờ dẫn sang trang duyệt) chỉ có vòng focus `--ring` như mọi control.
- **Trạng thái luôn kèm chữ** (`DESIGN.md:358`, `:392`). Mỗi đoạn màu có nhãn hoặc legend chữ; ô lưới có mã chữ.
- **Số:** JetBrains Mono `tabular-nums` (`DESIGN.md:279`, `:284`); số chính của ô chỉ số 24px semibold (`:279`).
- **Nhãn:** `label-caps` (mono in hoa 11px, giãn 0.12em) cho nhãn mục, nhãn trục, legend. Tên người và nội dung không in hoa (`DESIGN.md:282`).
- **Màu trạng thái chỉ khi dữ liệu mang tín hiệu, không suy ra từ chữ** (`DESIGN.md:329`: "contract báo cáo hiện chưa có"). Contract mới phải mang `tone` từ server.
- **Đỏ:** chữ Alarm Red không đặt trên Raised Panel (`DESIGN.md:256`). Tooltip, nếu có, nền Raised Panel thì chữ dùng màu chữ chính.
- **Theme sáng tươi, không phủ mảng màu lớn** (`DESIGN.md:260`): thanh mảnh 8–12px trên panel trắng.
- **Chuyển động:** tắt khi `prefers-reduced-motion` (`DESIGN.md:395`). Đề xuất không animate chart.
- **Copy giao diện bằng tiếng Anh** (`DESIGN.md:396`): "On time", "Late", "Leave", "Missing".
- **Điện thoại là chuẩn** (390×844; desktop 1440×900; `DESIGN.md:288`), một DOM cho mọi breakpoint.
- Hướng dẫn dataviz chung khuyên số lớn dùng chữ số tỷ lệ, không tabular. DESIGN.md quy định mono tabular cho mọi số. Giữ theo DESIGN.md.

### 5.2 Bảng màu dữ liệu tối thiểu

Không thêm hex mới. Thêm 4 token bí danh vào `apps/web/src/styles/tokens.css` (ở `:root`, khối override tối và khối `@media`), và dùng lại token trạng thái.

| Vai trò | Token | Sáng | Tối | Dùng cho |
| :--- | :--- | :--- | :--- | :--- |
| Đúng giờ / tốt | `--success` (có sẵn) | #0A7C4D | #2FBF80 | Đoạn On time, ô `X` |
| Muộn / cảnh báo | `--warning` (có sẵn) | #C2410C | #F0883E | Đoạn Late, thanh phút muộn |
| Thiếu mốc Ro / nghiêm trọng | `--destructive` (có sẵn) | #C8202B | #E5484D | Đoạn Missing, ô `Ro` |
| Nghỉ có lý do (P, Ô, KL, L) | `--chart-neutral` (mới) = `--input` sáng / `--muted-foreground` tối | #7A8EA2 | #7A8794 | Đoạn Leave, ô `P`, `Ô`, `KL`, `L` |
| Một chuỗi số không mang trạng thái | `--chart-series` (mới) = `--label` | #1F63A8 | #5B90BC | Thanh xếp hạng Unit, cột, sparkline |
| Rãnh, phần còn lại, ca đang mở | `--chart-track` (mới) = `--border` | #DCE5EE | #1D2D3C | Nền meter, phần trống của thanh |
| Vạch so sánh (kỳ trước, mục tiêu) | `--chart-target` (mới) = `--foreground` | #0A1C2E | #C8D2DA | Vạch đứng 2px trên meter |

Tỷ lệ tương phản WCAG, em tự tính:

| Màu | Sáng: panel #FFFFFF / nền #F5F9FC | Tối: panel #061624 / nền #010B14 |
| :--- | :--- | :--- |
| success | 5.25 / 4.96 | 7.74 / 8.39 |
| warning | 5.18 / 4.89 | 7.23 / 7.83 |
| destructive | 5.68 / 5.37 | 4.67 / 5.07 |
| chart-neutral | 3.38 / 3.19 | 4.98 / 5.40 |
| chart-series | 6.16 / 5.82 | 5.37 / 5.82 |
| chart-target | 17.23 / 16.28 | 11.92 / 12.92 |
| chart-track | 1.27 / 1.20 | 1.30 / 1.41 |

- Mọi màu mang dữ liệu đạt ≥ 3:1 so với panel ở cả hai theme (WCAG 1.4.11).
- `chart-track` dưới 3:1 là cố ý. Nó là phần trống, và số `x/y` hoặc chữ "n open" luôn đi kèm, nên thuộc trường hợp chữ đã nói cùng thông tin của 1.4.11.
- Hai đoạn kề nhau trong thanh xếp chồng chỉ đạt 1.0–1.7:1 với nhau (vd success và warning ở theme sáng: 1.01:1). Vì vậy bắt buộc khe 2px màu panel giữa các đoạn, và nhãn chữ cho từng đoạn.
- Em chạy bộ kiểm palette (mô phỏng mù màu Machado 2009, khoảng cách OKLab) trên thứ tự On time → Late → Leave → Missing. Cặp kề khó nhất là success–warning: ΔE 9,0 (protan) ở theme sáng, 8,9 (deutan) ở theme tối, trên ngưỡng 8. Thứ tự này cố ý không để Late (cam) cạnh Missing (đỏ). Xám `chart-neutral` không đạt ngưỡng độ bão hòa của bảng màu phân loại, đúng ý vì "nghỉ có lý do" là trạng thái trung tính.
- Kênh thứ hai ngoài màu: nhãn chữ trên hoặc cạnh đoạn, mã chữ trong ô lưới, thứ tự đoạn cố định, và bảng dữ liệu thay thế (WCAG 1.4.1).

## 6. Phác thảo cấu trúc màn hình mới

### 6.1 Thứ tự vùng chung

1. PageHeader và `ReportToolbar` giữ nguyên (`Report.tsx:292-356`).
2. **Hàng KPI:** section `metrics` có `figure`. Mỗi ô: nhãn, số lớn, meter hoặc sparkline, dòng phụ `x/y` và giá trị kỳ trước.
3. **Chart tổng quan:** `breakdown` (cơ cấu ca), `series` (theo ngày hoặc theo tuần).
4. **Xếp hạng và lưới:** `ranking`, `matrix`.
5. **Việc cần làm và ngoại lệ:** `list`, có link "View request", thu gọn khi dài ("Show all (n)").
6. **Bảng chi tiết:** `table`, giữ như hiện tại.

FE xếp bố cục theo **kind**, không theo heading:

- `metrics` liền nhau gộp thành dải snapshot như hiện tại (`Report.tsx:241-250`).
- `breakdown`, `series`, `ranking` liền nhau xếp lưới 2 cột khi container ≥ 64rem; hẹp hơn thì 1 cột.
- `matrix`, `list`, `table` luôn chiếm hết bề rộng.
- Thứ tự giữ đúng như server gửi; server quyết thứ tự cho từng vai.

Số và tên trong các sơ đồ dưới đây chỉ để minh họa. Copy giao diện bằng tiếng Anh theo DESIGN.md. `[###|--]` là meter có vạch so sánh; `._/'` là sparkline.

### 6.2 Báo cáo ngày, vai Admin, desktop 1440

Vùng nội dung rộng tối đa 72rem (1152px), cạnh sidebar 16rem (`DESIGN.md:293`).

~~~
+--------------------------------------------------------------------------------------------------+
| Daily Attendance Report - 03/12/2026 (Admin)                                                     |
| [Daily][Weekly]                                   [< Previous day] [2026-12-03] [Next day >]     |
+--------------------------------------------------------------------------------------------------+
| TODAY SNAPSHOT                                                                                   |
| +-------------------+-------------------------+--------------------+-------------+-------------+ |
| | CHECKED IN        | ON-TIME          ._/'-. | ATTENDANCE         | OPEN SHIFTS | PENDING     | |
| | 18/25             | 88.9%                   | 94.7%              | 7           | 3           | |
| | [#########----]   | [########|--]           | [#########|-]      |             | requests    | |
| | 7 not yet         | 16/18 · prev 91.2%      | 36/38 shifts       |             |             | |
| +-------------------+-------------------------+--------------------+-------------+-------------+ |
|                                                                                                  |
| SHIFT STATUS                                38 SHIFTS | LATE ARRIVALS                        2  |
| [ON TIME ##########|LATE ##|LEAVE ###|MISS #|  open  ] | Le Van C     [##########] 23 min      |
|  On time 30 · Late 2 · Leave 4 · Missing 2 · 7 open    | Tran Thi B   [###]         6 min      |
|  [Show table]                                          |                            graced     |
|                                                                                                  |
| IMMEDIATE ACTIONS                                                                             4  |
| +----------------------------------------------------------------------------------------------+ |
| | Pham D: missing Morning Check-out, add by proxy punch if there is a valid reason             | |
| | Nguyen A: Late grace request pending Admin approval                     View request >       | |
| +----------------------------------------------------------------------------------------------+ |
| NOT CHECKED IN  7 (Show all)  | ON LEAVE  4                    | MISSING DATA  2                 |
|                                                                                                  |
| EXPLANATIONS                                    | EXCEPTIONS                                     |
| [APPROVED ####|PENDING ##|REJECTED #]  5 sent   | PROXY PUNCH 1 · DATA ERRORS 0                  |
|                                                                                                  |
| PENDING APPROVALS 3 (list + View request) | DATA ERRORS (list) | FAILED NOTIFICATIONS (list)    |
+--------------------------------------------------------------------------------------------------+
~~~

- **Chart:** meter trong ô Checked in, On-time, Attendance; sparkline 5 ngày trong ô On-time (anh chọn, mục 9); `breakdown` Shift status; `ranking` Late arrivals theo phút; `breakdown` mỏng cho Explanations.
- **Giữ list:** Immediate Actions (đặt cao vì là việc phải làm), Not checked in, On leave, Missing data, Pending Approvals, Data Errors, Failed Notifications.
- **Dạng thay thế:** mỗi chart là `<figure>` có `<figcaption>` chứa `summary` do server viết, vd "30 of 38 shifts on time, 2 late, 4 on leave, 2 missing, 7 still open". Nút "Show table" mở `<table>` dựng từ cùng dữ liệu (WAI: mô tả dài hiện cho mọi người). Phần hình đặt `aria-hidden`.
- Ba list ngắn (Not checked in, On leave, Missing data) đứng thành 3 cột khi container rộng; mỗi cột tối đa 5 dòng rồi "Show all".

### 6.3 Báo cáo ngày, vai Admin, mobile 390

~~~
+--------------------------------------+
| Daily report               (top bar) |
| [  Daily  ][  Weekly  ]              |
| [<] [ 2026-12-03 ] [>]     [Today]   |
+--------------------------------------+
| TODAY SNAPSHOT                       |
| +-----------------+----------------+ |
| | CHECKED IN      | ON-TIME ._/'-. | |
| | 18/25           | 88.9%          | |
| | [#######---]    | [######|-]     | |
| +-----------------+----------------+ |
| | ATTENDANCE      | OPEN SHIFTS    | |
| | 94.7% [####|]   | 7              | |
| +-----------------+----------------+ |
| | PENDING  3                       | |
| +----------------------------------+ |
| SHIFT STATUS               38 SHIFTS |
| [######|#|##|#|  open  ]             |
| ■ On time 30   ■ Late 2              |
| ■ Leave 4      ■ Missing 2   7 open  |
| IMMEDIATE ACTIONS                  4 |
| | Nguyen A: Late grace ...         | |
| | [       View request  >        ] | |
| LATE ARRIVALS                      2 |
| Le Van C                    23 min   |
| [##########]                         |
| Tran Thi B          6 min, graced    |
| [###]                                |
| NOT CHECKED IN 7 · ON LEAVE 4 · ...  |
| (list, 5 dòng rồi Show all)          |
+--------------------------------------+
| (bottom nav)                         |
+--------------------------------------+
~~~

- Ô KPI là lưới 2 cột như dải snapshot hiện tại (`DESIGN.md:329`).
- Thanh xếp chồng: trên điện thoại không ghi chữ trong đoạn (đoạn hẹp); legend xuống dưới, mỗi mục có ô màu, chữ và số.
- Thanh xếp hạng: tên ở trên, thanh ở dưới, số ở cuối dòng tên.
- "View request" thành nút viền cao 44px như hiện tại (`DESIGN.md:323`).

### 6.4 Báo cáo ngày, vai Head

~~~
Desktop                                                       Mobile 390
+--------------------------------------------------------+   +--------------------------+
| Daily Report - Unit Ocean - 03/12/2026                 |   | UNIT SNAPSHOT            |
| UNIT SNAPSHOT                                          |   | MEMBERS 8 | PRESENT 6/8  |
| MEMBERS | PRESENT      | ON-TIME (mới)  | PENDING      |   | ON-TIME   | PENDING 1    |
| 8       | 6/8 [###-]   | 5/6 [####|-]   | 1            |   | MEMBER STATUS            |
|                                                        |   | [In 6 #####|Lv 1|- 1]   |
| MEMBER STATUS (người)          | LATE               1  |   | LATE                   1 |
| [CHECKED IN ######|LEAVE #|  ] | Le C  [####] 12 min   |   | Le C           12 min    |
|                                                        |   | PENDING YOUR APPROVAL  1 |
| PENDING YOUR APPROVAL 1 (list + View request)          |   | [   View request  >    ] |
| ABSENT 2 (list có lý do)   | EXCEPTIONS (list)         |   | ABSENT, EXCEPTIONS       |
+--------------------------------------------------------+   +--------------------------+
~~~

- Head đếm theo **người** (`daily/head.ts:65-70`), nên `breakdown` của Head là cơ cấu người: Checked in / On leave / Not yet. Không trộn với cơ cấu ca của Admin.
- Ô On-time cần tính thêm (mục 2.2).
- Unit không có thành viên: không vẽ chart, giữ `emptyText` "No members in this Unit" (`labels.ts:87`).

### 6.5 Báo cáo tuần, vai Admin, desktop 1440

~~~
+--------------------------------------------------------------------------------------------------+
| Weekly Attendance Report - W49/2026 (Admin)                                                      |
| WEEK SNAPSHOT                                                                                    |
| ACTIVE 25 (+1 -0) | ATTENDANCE (mới) 95.1% ._/ | ON-TIME (mới) 90.2% '-._ | MISSING SHIFTS  3  |
|                   | [#########|-] prev 93.8%   | [########|--] prev 92.0% | SHORTFALL 85 min   |
|                                                                                                  |
| SHIFTS BY DAY                                          | LEAVE (days)                            |
|  50|  ##    ##    ##    ##                             | P  2.5 · KL 0.5 · O 1                   |
|    |  ##    ##    ##    ##    ..                       |                                         |
|    |  ##    ##    ##    ##    ..                       |                                         |
|   0+--Mon---Tue---Wed---Thu---Fri(open)                |                                         |
|  ■ On time ■ Late ■ Leave ■ Missing    [Show table]    |                                         |
|                                                                                                  |
| ATTENDANCE GRID                       ■ X on time  ■ late  ■ P/O/KL/L leave  ■ Ro missing       |
|                 Mon      Tue      Wed      Thu      Fri                                          |
| Nguyen Van A   [X][X]   [X][X*]  [X][X]   [P][P]   [ ][ ]                                        |
| Le Van C       [X*][X]  [Ro][X]  [X*][X]  [X][X]   [ ][ ]                                        |
| ... (25 dòng; người có vấn đề lên trước; ô ghi mã chữ; X* = muộn)                                |
|                                                                                                  |
| FOLLOW-UP NEXT WEEK (repeat violators)    | ATTENDANCE ADJUSTMENTS (proxy punch by actor)        |
| Le Van C   [######] 3                     | Admin X  [####] 2                                    |
| Pham D     [####]   2                     |                                                      |
|                                                                                                  |
| EXPLANATIONS [APPROVED ###|PENDING #|REJECTED #]                                                 |
| BACKLOG (list + View request)  | DATA ANOMALIES (trùng lưới; đề xuất bỏ, xem mục 9)              |
+--------------------------------------------------------------------------------------------------+
~~~

- **Lưới người × ngày** là thay đổi lớn nhất. Một màn thay cho list "Data Anomalies" và cho thấy ai lặp lại.
  - Mỗi ngày 2 ô (sáng, chiều), ghi mã `X`, `P`, `Ô`, `KL`, `L`, `Ro`, `Chờ`. Ca muộn là `X` với tone cảnh báo, ô bảng ghi "12 min". Ngày chưa tới để trống.
  - Đây là bản rút gọn của sheet `Chi_Tiet_Thang` mà HR đã quen (design mục 12, `2026-11-25-hr-portal-design.md:406-408`).
  - Lưới là `<table>` thật (hàng là người, cột là ngày/ca), nên tự nó là dạng thay thế cho trình đọc màn hình; màu chỉ là kênh phụ.
- `breakdown` theo ngày: cột xếp chồng 4 phần; ngày còn ca mở có phần trống "open".
- Leave theo loại chỉ có 3 số: đề xuất giữ ô số (mục 9).

### 6.6 Báo cáo tuần, vai Admin, mobile 390

~~~
+--------------------------------------+
| WEEK SNAPSHOT (lưới 2 cột ô KPI)     |
| SHIFTS BY DAY                        |
| Mon [########|#|##|  ]  48           |
| Tue [#######|##|#|   ]  48           |
| Wed [#########|#|    ]  48           |
| Thu [####|#  open    ]  24           |
| ■ On time ■ Late ■ Leave ■ Missing   |
| ATTENDANCE GRID        (cuộn ngang)  |
| Name (dính)   M   T    W   T   F     |
| Nguyen A     XX  XX*  XX  PP  ..     |
| Le C         X*X RoX  X*X XX  ..     |
| FOLLOW-UP NEXT WEEK                  |
| Le Van C                    3        |
| [##########]                         |
| BACKLOG (list)                       |
+--------------------------------------+
~~~

- Cột theo ngày đổi thành thanh ngang theo ngày (nhãn ngày bên trái) cho vừa 358px **[suy luận]**.
- Lưới: 10 ô khoảng 22px cộng cột tên 8rem gần vừa 358px. Không vừa thì cuộn ngang với cột tên dính trái, đúng mẫu `pinFirstColumn` của bảng báo cáo (`DESIGN.md:340`).

### 6.7 Báo cáo tuần, vai Head

~~~
+--------------------------------------------------------+
| UNIT SNAPSHOT: MEMBERS 8 | ATTENDANCE 96% ._/ [###|]   |
|                ON-TIME 91% '-. [##|]  | TASKS 34 / 12  |
| SHIFTS BY DAY (cột xếp chồng, chỉ Unit)                |
| MEMBER GRID (lưới người × ngày, chỉ Unit)              |
| MEMBER COMPLIANCE                                      |
|   Le C   [###] 3 late · 1 early                        |
| REPEAT VIOLATIONS (ranking) | PENDING ACTIONS (list)   |
+--------------------------------------------------------+
~~~

- "Member Compliance" hiện là bảng 3 cột (`weekly/head.ts:118-125`). Đề xuất `ranking` theo tổng late + early, giữ late và early làm cột phụ trong bảng thay thế.
- ClickUp Output chỉ có 2 số: giữ ô số. Khi `tasks = null` hiện "ClickUp unavailable" như hiện tại.
- Mobile giống mục 6.6, chỉ phạm vi Unit.

### 6.8 CEO (tóm tắt, đợt sau)

- Ngày: hàng KPI có meter (Attendance, On-time); `breakdown` cơ cấu ca toàn công ty; `ranking` đơn chờ Head theo Unit, thay chuỗi `byUnit`.
- Tuần: KPI có sparkline 3 tuần (facts đã có); `ranking` Unit theo Attendance, On-time và Tasks Done là cột phụ; `matrix` **Unit × tuần** cho On-time, không có tên người (giữ quy tắc ở `daily/ceo.ts:25`, `weekly/ceo.ts:36`); list Hotspots và Outstanding.

## 7. Đề xuất contract

### 7.1 Kiểu mới

Đặt ở `packages/contract/src/index.ts` (`ReportSectionDto` hiện ở `:151-160`) và bản gốc `apps/api/src/shared/ports/reports.ts:16-25`. Hai bản phải khớp (`app.ts:157`).

~~~ts
/** Nghĩa trạng thái do server quyết; FE đổi sang token màu. Không có amber. */
export type ReportTone = 'neutral' | 'good' | 'warning' | 'critical';

/** Đơn vị để FE chọn thang; chữ hiển thị vẫn do server format. */
export type ReportUnit = 'count' | 'people' | 'shifts' | 'days' | 'minutes' | 'ratio';

/** Một số đo: số thô để vẽ, chuỗi display để in (server format, vd "88.9%", "23 min"). */
export interface ReportMeasureDto {
  value: number | null; // ratio: 0..1; null khi mẫu số 0 (hiện "—")
  display: string;
  unit: ReportUnit;
  /** Có khi số là tỷ lệ của hai số đếm (vd 16/18). */
  numerator?: number;
  denominator?: number;
}

/** Ô của section metrics: giữ label, value cũ; phần figure là tùy chọn. */
export interface ReportMetricItemDto {
  label: string;
  value: string; // như cũ, FE cũ vẫn đọc được
  figure?: ReportMeasureDto & {
    tone?: ReportTone;
    /** Meter: vẽ value trên thang 0..max (ratio: 1). */
    max?: number;
    /** Vạch so sánh: kỳ trước hoặc mục tiêu. */
    compare?: { label: string; value: number; display: string };
    /** Vùng định tính kiểu bullet graph, tăng dần; chỉ khi đã có ngưỡng. */
    bands?: { upTo: number; tone: ReportTone }[];
    /** Sparkline: cũ trước, điểm cuối là kỳ đang xem. */
    trend?: { label: string; value: number | null; display: string }[];
  };
}

export interface ReportPartDto {
  key: string; // ổn định: "onTime", "late", "leave", "missing"
  label: string;
  value: number;
  display: string;
  tone: ReportTone;
}

export type ReportSectionDto =
  | { kind: 'metrics'; heading: string; items: ReportMetricItemDto[] }
  | {
      kind: 'list';
      heading: string;
      emptyText: string;
      items: { text: string; approvalRequestId: string | null; tone?: ReportTone }[];
    }
  | { kind: 'table'; heading: string; columns: string[]; rows: string[][] }
  /** Một hoặc nhiều tổng chia phần: 1 hàng là thanh xếp chồng; nhiều hàng là theo ngày hoặc Unit. */
  | {
      kind: 'breakdown';
      heading: string;
      unit: ReportUnit;
      summary: string; // câu cho figcaption và trình đọc màn hình
      emptyText: string;
      rows: {
        key: string;
        label: string;
        parts: ReportPartDto[]; // thứ tự cố định, cùng bộ key ở mọi hàng
        /** Phần chưa có kết quả (ca đang mở), vẽ thành rãnh trống. */
        pending?: { label: string; value: number; display: string };
      }[];
    }
  /** Một chuỗi theo thời gian (ngày hoặc tuần), một trục. */
  | {
      kind: 'series';
      heading: string;
      unit: ReportUnit;
      summary: string;
      emptyText: string;
      points: { key: string; label: string; value: number | null; display: string; tone?: ReportTone }[];
      compare?: { label: string; value: number; display: string };
    }
  /** Thanh ngang xếp hạng; server sắp sẵn, dài nhất trước. */
  | {
      kind: 'ranking';
      heading: string;
      unit: ReportUnit;
      summary: string;
      emptyText: string;
      max?: number; // ratio: 1; bỏ trống thì lấy giá trị lớn nhất
      rows: {
        key: string;
        label: string; // tên người hoặc Unit
        rank?: number;
        value: number | null;
        display: string;
        tone?: ReportTone;
        note?: string; // vd "graced"
        extra?: { label: string; display: string }[]; // cột phụ cho bảng thay thế
        approvalRequestId?: string | null;
      }[];
    }
  /** Lưới hàng × cột có mã chữ trong ô (người × ngày/ca, Unit × tuần). */
  | {
      kind: 'matrix';
      heading: string;
      summary: string;
      emptyText: string;
      columns: { key: string; label: string; group?: string }[]; // group: ngày; label: "AM", "PM"
      rows: {
        key: string;
        label: string;
        cells: ({ code: string; tone: ReportTone; title: string } | null)[]; // null: chưa tới
      }[];
      legend: { code: string; label: string; tone: ReportTone }[];
    };
~~~

Ghi chú:

- Mọi chữ hiển thị (`display`, `label`, `summary`, `title` của ô) vẫn do server viết trong `labels.ts`. FE không format số, không ghép câu. Test API vẫn import nhãn từ `labels.ts` như hiện tại (`labels.ts:4-7`).
- `tone` do server quyết theo quy tắc nghiệp vụ (`DESIGN.md:329`). FE chỉ đổi: `good` → `--success`, `warning` → `--warning`, `critical` → `--destructive`, `neutral` → `--chart-neutral` (đoạn trong thanh xếp chồng) hoặc `--chart-series` (chuỗi đơn).
- `summary` là mô tả ngắn; bảng dựng từ `rows`/`points` là mô tả dài (WAI).
- Không có trường màu. Màu thuộc FE.
- `key` ổn định để màu đi theo thực thể, không theo thứ tự hàng **[suy luận]**.

### 7.2 Tương thích ngược

- **Giữ 3 kind cũ.** `metrics` chỉ thêm `figure?`, `list` chỉ thêm `tone?`. FE cũ bỏ qua trường lạ.
- **Kind mới làm FE cũ lỗi.** `ReportBody` đưa mọi kind khác `list` vào `TableSection` (`Report.tsx:258-264`), nên `section.rows.map` sẽ lỗi. Web và API ship chung một image (`Dockerfile:14-15` build cả workspace; `apps/api/src/site/web.ts` phục vụ bản build web), nhưng tab mở từ trước khi deploy vẫn chạy JS cũ. Cách xử lý:
  1. PR nền: FE dựng theo `switch (section.kind)` có nhánh `default` bỏ qua, và có renderer cho mọi kind mới. API chưa gửi kind mới.
  2. Các PR sau mới cho API gửi kind mới.
  
  Lúc đó chỉ còn rủi ro với tab mở liên tục từ trước PR nền tới sau PR thứ hai; tải lại trang là hết **[suy luận]**.
- **Bỏ list chữ trùng với chart.** Khi một section đã thành chart (vd Check-in), đề xuất bỏ list chữ tương ứng, vì bảng thay thế của chart chứa cùng số (mục 9).

### 7.3 Ảnh hưởng tới test và tài liệu

| Chỗ | Ảnh hưởng |
| :--- | :--- |
| `packages/contract/src/index.test.ts:176` | Đang khẳng định kind đúng bằng `'metrics' \| 'list' \| 'table'`. Phải sửa |
| `apps/api/src/reports/daily/admin.test.ts:37-41` | Kiểm mọi heading trong `L.headings` có mặt và ≥ 12 section. Sửa khi gộp hoặc bỏ section |
| `apps/api/src/reports/weekly/ceo.test.ts:16-29`, `:102-110` | Đọc ô `metrics` theo nhãn, tìm section `table`. Sửa khi xếp hạng chuyển sang `ranking` |
| `apps/api/src/reports/daily/head-ceo.test.ts`, `weekly/admin-head.test.ts` | Tìm section theo heading; sửa theo cấu trúc mới |
| `apps/api/src/api/reads.test.ts:435-539` | Kiểm heading theo vai; vẫn đúng nếu giữ heading. Thêm ca kiểm kind mới |
| `apps/web/src/pages/Report.test.tsx` | Fixture 3 kind; thêm test cho kind mới, kind lạ bị bỏ qua, bảng thay thế |
| `apps/web/src/dev/report-states-main.tsx` | Thêm trạng thái có chart cho hai theme |
| `apps/web/PARITY.md:46` | Dòng "các section `metrics`, `list`, `table`" phải cập nhật |
| `apps/web/DESIGN.md` | Thêm mục Components "Chart": token, mark, khe 2px, figure + bảng thay thế |
| Các hàm `*Data` và test `metrics/*.test.ts` | Không đổi; chỉ thêm hàm mới |
| Thẻ Teams | Không ảnh hưởng (mục 2.4) |

### 7.4 Chia PR

Thang effort như tài liệu Today: **XS** dưới 2 giờ, **S** tới nửa ngày, **M** 1–2 ngày, **L** trên 2 ngày.

| # | PR | Nội dung | Effort |
| :--- | :--- | :--- | :--- |
| 1 | `feat(web): add chart section kinds and renderers` | Kiểu mới ở contract và ports; FE `switch` theo kind có `default` bỏ qua; bộ chart `components/charts/` (Meter, StackedBar, RankBars, ColumnSeries, Sparkline, MatrixGrid) với `figure`, `figcaption`, bảng thay thế; 4 token mới; fixture dev; test. API chưa gửi kind mới | M |
| 2 | `feat(reports): render admin daily report as charts` | Hàm thuần: cơ cấu ca từ `scheduledShifts`, Attendance cho Admin, On-time 5 ngày (nếu anh chọn). `renderAdminDaily` gửi `figure`, `breakdown`, `ranking`, đổi thứ tự. Sửa test API | M |
| 3 | `feat(reports): render head daily report as charts` | Tỷ lệ cho Head, cơ cấu theo người, `ranking` muộn | S |
| 4 | `feat(reports): render weekly admin and head reports as charts` | Tỷ lệ cho Admin tuần, facts 3 tuần, cơ cấu theo ngày, `matrix` người × ngày, `ranking` | M–L |
| 5 | `feat(reports): render ceo reports as charts` | Meter, sparkline 3 tuần từ facts sẵn có, `ranking` Unit, `matrix` Unit × tuần | M |
| 6 | `docs(web): document report charts` | Mục Chart trong DESIGN.md, PARITY.md (có thể gộp vào PR 1) | S |

Từ PR 2 trở đi, mỗi PR là một lát dọc: số mới, section mới, FE đã sẵn. Xem được ngay ở `report-states.html` và trang thật.

## 8. Điều chưa kiểm

- Em **chưa dựng thử** chart nào trong repo. "Tự vẽ đủ dùng" là suy luận từ hình dạng các chart, chưa có prototype.
- Kích thước bundle là số bundlephobia cho cả gói, chưa đo sau tree-shake trong bản build Vite 8 của app.
- Chưa chạy Recharts trong Vitest + jsdom của repo; nhận định "cần kích thước cố định" dựa trên tài liệu Recharts.
- Chưa đo thời gian khi `buildFacts` chạy thêm ngày cho sparkline của báo cáo ngày.
- Nivo: chưa đọc tài liệu accessibility và CSS var ngoài trang theming.
- Trang w3.org trả 403 cho công cụ của em; nội dung WCAG và WAI đọc từ repo nguồn của W3C trên GitHub.

## 9. Câu hỏi mở cần anh quyết

1. **Thư viện:** (A) tự vẽ SVG/HTML, không thêm dependency **(đề xuất)**; (B) Recharts 3 theo mẫu shadcn chart ngay từ đầu; (C) tự vẽ bây giờ, chuyển Recharts khi có chart thời gian dài.
2. **Mục tiêu cho tỷ lệ:** spec chưa có. (A) chưa đặt mục tiêu: meter + vạch kỳ trước **(đề xuất)**; (B) anh cho ngưỡng (vd Attendance ≥ 95%, On-time ≥ 90%) để vẽ bullet graph 2–3 vùng.
3. **Sparkline cho báo cáo ngày:** (A) On-time 5 ngày làm việc gần nhất, tính trên dữ liệu đã đọc **(đề xuất)**; (B) chỉ so với hôm qua; (C) không có xu hướng ở báo cáo ngày.
4. **Lưới người × ngày cho tuần:** Admin thấy cả công ty có tên, Head thấy Unit mình, CEO chỉ thấy Unit × tuần, không tên. Anh đồng ý phạm vi này? **(đề xuất: đồng ý)**
5. **List chữ trùng với chart** (câu Check-in/Check-out, Data Anomalies trùng lưới): (A) bỏ, số nằm trong bảng thay thế **(đề xuất)**; (B) giữ list, thu gọn mặc định.
6. **Cách đổi contract:** (A) thêm `figure` tùy chọn + 4 kind mới như mục 7 **(đề xuất)**; (B) endpoint số riêng, FE tự dựng layout theo vai. (B) nhanh hơn lúc đầu nhưng FE phải biết từng vai, trái nguyên tắc dựng tổng quát.
7. **Phạm vi đợt này:** (A) Admin và Head trước, CEO sau **(đề xuất)**; (B) cả ba vai một lượt.
8. **Leave theo loại (P/KL/Ô) ở báo cáo tuần:** (A) giữ 3 ô số **(đề xuất)**; (B) vẽ thanh.

## 10. Nguồn

**Mã nguồn và tài liệu trong repo:** đường dẫn đã ghi tại chỗ.

**Nguồn ngoài, đã mở trực tiếp ngày 03/12/2026:**

- https://github.com/Financial-Times/chart-doctor/blob/main/visual-vocabulary/README.md
- https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/
- https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-colours-in-charts/
- https://www.datawrapper.de/blog/pie-charts
- https://www.perceptualedge.com/articles/misc/Bullet_Graph_Design_Spec.pdf
- https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/
- https://github.com/w3c/wai-tutorials/blob/master-2.0/content/images/complex.md (bản nguồn của https://www.w3.org/WAI/tutorials/images/complex/)
- https://github.com/w3c/wcag/blob/main/understanding/21/non-text-contrast.html
- https://github.com/w3c/wcag/blob/main/understanding/20/use-of-color.html
- https://registry.npmjs.org/ (recharts, @visx/shape, @visx/xychart, @nivo/core, @nivo/bar, @observablehq/plot, echarts, echarts-for-react)
- https://bundlephobia.com/api/size (các gói trên)
- https://github.com/recharts/recharts/releases
- https://github.com/recharts/recharts/wiki/Recharts-and-accessibility
- https://recharts.github.io/en-US/guide/sizes/
- https://ui.shadcn.com/docs/components/chart
- https://github.com/airbnb/visx (README)
- https://github.com/plouc/nivo/releases
- https://nivo.rocks/guides/theming/
- https://github.com/observablehq/plot/blob/main/docs/features/accessibility.md
- https://github.com/observablehq/plot/blob/main/docs/getting-started.md
- https://github.com/observablehq/plot/blob/main/docs/features/plots.md
- https://echarts.apache.org/handbook/en/best-practices/aria/
- https://echarts.apache.org/handbook/en/basics/import/
- https://echarts.apache.org/handbook/en/best-practices/canvas-vs-svg/
- https://github.com/jsdom/jsdom (README, mục Canvas support)

Không mở được, không dùng làm căn cứ: các trang w3.org (403), https://observablehq.com/plot/ (429), https://airbnb.io/visx/docs (chuyển hướng tới trang trống), bài Datawrapper Academy về stacked bar (404).
