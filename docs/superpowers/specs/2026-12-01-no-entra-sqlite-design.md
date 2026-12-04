# Bỏ Entra App registration và SharePoint: Design

- Ngày: 01/12/2026
- Tài liệu gốc: [2026-11-30-power-automate-site-design.md](2026-11-30-power-automate-site-design.md) (gọi tắt là "design PA") và [2026-11-25-hr-portal-design.md](2026-11-25-hr-portal-design.md) (design gốc).
- Tài liệu này **thay** các phần của design PA nói về Microsoft Graph, SharePoint, đăng nhập Entra và `HR_Notifications` (mục 2). Lõi nghiệp vụ không đổi.
- Ký hiệu: *(đề xuất)* là quyết định của người viết, chưa được anh Đức xác nhận; phần còn lại đã được chốt trong cuộc trao đổi ngày 01/12/2026.
- Sửa sau review ngày 01/12/2026 (anh Đức đồng ý): phiên 7 ngày, tự gia hạn khi dùng (7.1); giới hạn theo IP chỉ đếm email không có trong hệ thống (7.3); thử lại giãn dần, tôn trọng `Retry-After`, xử lý 202 (6.2); `Referrer-Policy` của trang xác nhận (7.1); production không tự tạo DB (5.2); `import:hr` xóa được nghỉ phép, ngày lễ (8); dựng thử flow trước tiên (10, 13).

---

## 1. Vì sao đổi

HR yêu cầu **không dùng App registration trong Entra ID**. Hiện App registration làm hai việc: đăng nhập site (OIDC) và truy cập SharePoint qua Microsoft Graph (đọc ghi 9 list và thư viện file `HR_Exports`). Bỏ nó thì cả hai việc đều phải có chỗ thay.

Quyết định đã chốt:

1. **Dữ liệu nằm hết trong hệ thống này**, không còn SharePoint.
2. **Teams chỉ là nơi nhận thông báo**, gửi qua Power Automate.
3. **Service đẩy thông báo bằng HTTP**: gọi trigger "When an HTTP request is received" của một flow (cần license Power Automate Premium; owner flow có license này).
4. **Đăng nhập bằng magic link gửi qua Teams**, dùng chính đường thông báo ở mục 3.

Kết quả: service không còn credential nào của Microsoft. Credential duy nhất đi ra ngoài là URL và secret của flow thông báo.

## 2. Phần của design PA bị thay

| Mục design PA | Thay bằng |
| :--- | :--- |
| 4. Kiến trúc: đăng nhập Entra, Graph Sites.Selected, SharePoint Lists | Mục 4 (kiến trúc), 5 (lưu trữ), 7 (đăng nhập) |
| 5.1–5.3 Thông báo qua list `HR_Notifications` và trigger SharePoint | Mục 6 |
| 6.1 Trang HR nhập dữ liệu trực tiếp trên SharePoint (design gốc mục 6) | Mục 8 (trang quản trị) |
| 9. `ENTRA_*`, `SHAREPOINT_SITE_ID`, redirect URI, spike đăng nhập Entra | Mục 10 |

Không đổi: `src/domain/`, `src/integrations/clickup/`, `src/reports/`, `src/export/` (chỉ đổi nơi lưu file), `src/jobs/` (xem mục 11), toàn bộ giao diện chấm công, giải trình, duyệt đơn, báo cáo.

## 3. Mục tiêu, không mục tiêu, phản mục tiêu

**Mục tiêu**
- Chạy đủ phạm vi giai đoạn 1 của design PA mà không có App registration và không có SharePoint.
- HR vẫn nhập và sửa được nhân viên, nghỉ phép, ngày lễ, nay ngay trên site.
- Người dùng đăng nhập được chỉ bằng email đã có trong hệ thống và tài khoản Teams của chính họ.
- Giữ nguyên mọi đảm bảo ghi hiện có: ghi tuần tự theo RecordID, `computeDay` gọi lại khi dữ liệu đổi, không gửi trùng thông báo.

**Không mục tiêu**
- SSO hay xác thực hai lớp.
- Chạy nhiều instance, HA, hoặc database máy chủ (Postgres).
- Giữ khả năng HR mở list SharePoint để xem dữ liệu thô và dùng nút "Export to Excel" của SharePoint. Báo cáo và file Excel bảng công hàng tháng thay vai trò đó.
- Các hạng mục để giai đoạn 2 của design PA (`/baomuon`, OT).

**Phản mục tiêu** (thành công về kỹ thuật nhưng vẫn là thất bại)
- Một magic link dùng được hai lần, hoặc bị trình xem trước link của Teams "dùng hộ".
- Người ngoài, biết email của một nhân viên, làm tràn Teams của người đó bằng tin nhắn đăng nhập.
- Có đường ghi dữ liệu chấm công mà không cần đăng nhập.
- Mất dữ liệu chấm công vì hỏng đĩa VPS mà không có bản sao lưu.

## 4. Kiến trúc

```text
Nhân viên ── trình duyệt ──▶ Site HR (một service Node.js/TypeScript, 1 instance, VPS + Caddy HTTPS)
                                ├─ SQLite (file trên VPS): toàn bộ dữ liệu, file Excel xuất công
                                ├─ Lịch chạy trong process (TZ Asia/Ho_Chi_Minh)
                                ├─ ClickUp API (chỉ đọc)
                                └─ Bộ gửi thông báo ── HTTPS POST ──▶ Flow Power Automate ── Flow bot ──▶ Teams 1-1
```

- Vẫn **một process duy nhất**, nên hàng đợi ghi theo RecordID trong bộ nhớ giữ nguyên.
- Bỏ: `@azure/identity`, `openid-client`, `src/data/graph/`, `src/site/auth.ts` (OIDC), `scripts/provision/`.
- Hệ thống không gọi Microsoft nào ngoài flow thông báo.

## 5. Lưu trữ

### 5.1 Chọn SQLite

**SQLite qua `node:sqlite` (module có sẵn của Node, đã có ở Node 24 mà repo yêu cầu)** *(đề xuất)*. Không thêm thư viện native. Một file DB trong `DATA_DIR`, bật WAL và `busy_timeout`.

Lý do: service chạy đúng một process và đã tuần tự hóa ghi theo RecordID, nên SQLite đủ cho khoảng vài trăm nhân viên và 25 người bấm đồng thời. Không phải vận hành một database server.

Đã cân nhắc và loại: Postgres (thêm một dịch vụ phải cài, sao lưu, vá lỗi; không cần cho 1 instance); file JSON (mất giao dịch, khó truy vấn theo khoảng ngày); giữ SharePoint (bị loại bởi yêu cầu HR).

`node:sqlite` hiện đánh dấu trạng thái thử nghiệm ở một số bản Node. Người build phải kiểm tra trạng thái và cảnh báo của đúng bản Node đang chạy trên VPS. Nếu cảnh báo gây vấn đề thì thay bằng `better-sqlite3`; vì bọc sau repo nên chỉ đổi một chỗ.

### 5.2 Cách làm

- Các **port** trong `src/shared/ports/repos.ts` giữ nguyên chữ ký. Viết bộ repo SQLite thay cho `createSharePointRepos`: `EmployeeRepo`, `LeaveRepo`, `HolidayRepo`, `AttendanceRepo`, `RequestRepo`, `AdjustmentLogRepo`, `BotStateRepo`, `NotificationRepo`, `ExportStore`.
- Việc ghi dữ liệu HR, hàng đợi gửi và kho token đăng nhập là **port mới** chỉ bản SQLite cài: `HrDataWriter` (mục 8), `NotificationOutbox` (mục 6), `LoginStore` (mục 7). Port cũ giữ nguyên chữ ký nên bản in-memory không đổi; test của port mới chạy trên SQLite `:memory:`. *(quyết định của người viết)*
- `mutate(recordId, fn)` giữ ngữ nghĩa cũ (tuần tự theo khóa, `fn` thuần, có thể gọi lại) bằng hàng đợi khóa trong bộ nhớ cộng một giao dịch SQLite. Không cần ETag.
- Ngày (`LocalDate`) lưu text `YYYY-MM-DD`; thời điểm lưu text ISO UTC; các cột nhiều lựa chọn lưu mảng JSON. Chỉ mục trên các cột lọc theo khoảng ngày.
- Schema do migration đánh số (bảng `schema_version`), chạy khi khởi động. DB hỏng thì service không khởi động. Ở production, **chưa có file DB thì service không khởi động** và không tự tạo DB rỗng (tránh chạy nhầm `DATA_DIR` với dữ liệu trống, rồi các bản sao lưu rỗng đẩy bản tốt ra khỏi vòng 30 bản); file DB chỉ được tạo bởi `import:hr --apply`. Development tự tạo.
- Các bảng: `employees`, `leaves`, `holidays`, `attendance_records`, `requests`, `adjustment_logs`, `bot_state` (nhật ký thẻ; bỏ loại `CONVERSATION`), `notifications` (hàng đợi, mục 6), `login_tokens` và `login_attempts` (mục 7), `exports`. Cột lấy theo `SCHEMA` hiện tại trong `src/data/schema.ts`.
- **Bộ kiểm hợp đồng** `src/data/testing/repo-contract.ts` (đang chạy cho in-memory và FakeGraph) chạy thêm cho SQLite (`:memory:`). Đây là bằng chứng chính rằng thay lớp lưu trữ không đổi hành vi.

### 5.3 File xuất công

`ExportStore.save(fileName, bytes)` ghi file vào `DATA_DIR/exports/` và một dòng vào bảng `exports`. Giữ B14: trùng tên thì ném `ExportNameConflictError`, không ghi đè (kể cả khi file đã có trên đĩa mà chưa có dòng trong bảng).

`url` trả về là `<SITE_BASE_URL>/exports/<tên file>`. Route này **bắt buộc có phiên**, và chỉ Admin hoặc owner tải được. Thẻ `EXPORT_READY` mở link này (người nhận chưa đăng nhập sẽ được đưa qua đăng nhập rồi quay lại, theo `returnTo` đã có).

### 5.4 Sao lưu

Mỗi ngày, service tạo một bản sao nhất quán của DB (API `backup` của SQLite hoặc `VACUUM INTO`) vào `BACKUP_DIR`, giữ 30 bản gần nhất, ghi log khi lỗi và báo `ADMIN_ALERT` nếu lỗi. Thư mục `exports/` được sao lưu cùng. *(đề xuất)*

Sao lưu cùng đĩa chưa chống được hỏng VPS. Việc sao chép ra ngoài VPS (rclone, snapshot của nhà cung cấp) là việc vận hành, nằm ngoài code; phải được chốt trước go-live (mục 12).

## 6. Thông báo qua Power Automate (cách A, HTTP)

### 6.1 Luồng

1. Nơi gọi vẫn dùng `CardSender.send(target, intent)` (qua `LoggingCardSender`, `sendOnce`, gửi bù khi khởi động): không đổi.
2. `NotificationSender` tìm email người nhận rồi ghi một dòng `notifications` với `status = 'Chờ gửi'` (`key = cardKey`, unique; trùng `key` thì coi là đã gửi, như hiện nay) và gọi bộ gửi ngay.
3. **Bộ gửi (dispatcher)** `POST` tới một trong các URL của `NOTIFY_FLOW_URLS` với header `X-HR-Secret: <NOTIFY_FLOW_SECRET>` và body JSON `{ key, recipient, kind, card }`; `card` là Adaptive Card đã có (`notification-card.ts`).
4. Flow gửi thẻ, rồi **trả response 200** khi Teams nhận, hoặc **502 kèm lỗi** khi không gửi được (bước "Post card" lỗi chạy nhánh run-after).
5. Service ghi `Đã gửi`, hoặc `Lỗi` kèm lý do, vào dòng `notifications`.

### 6.2 Thử lại và tải

- Lỗi (timeout, lỗi mạng, mã khác 200) được thử lại tối đa 5 lần, **giãn dần**: lần sau cách lần trước 2, 4, 8, 16 phút (cột `next_attempt_at`), nên flow chậm hay chết khoảng 30 phút vẫn không mất thông báo. Một job mỗi phút gửi các dòng `Chờ gửi` đã tới hạn; mỗi lượt gửi mỗi dòng tối đa một lần. Hết 5 lần thì `Lỗi`. Mỗi lần thử ghi lại số lần và lỗi cuối. *(đề xuất)*
- Flow trả **202** nghĩa là flow thiếu bước `Response`, không biết thẻ đã đi chưa: ghi `Lỗi` ngay với lý do đó, **không thử lại** (tránh một thông báo đến 5 lần).
- Gửi **ít nhất một lần**: nếu flow đã gửi mà response bị mất thì thông báo có thể đến hai lần. Chấp nhận với thông báo nhắc việc; flow nhận `key` để người build flow có thể tự chống trùng nếu muốn.
- 08:00 có khoảng 120 thông báo cùng lúc. Dispatcher gửi với tối đa **5 request song song** *(đề xuất)*.
- **Giới hạn của Flow bot** (đo ngày 01/12): mỗi connection Teams chỉ gửi được khoảng **25 tin mỗi 5 phút**; vượt thì "Post card" lỗi 429. Vì vậy owner dựng **nhiều bản flow giống hệt nhau, mỗi bản một connection Teams riêng** (khoảng 5 bản cho 120 tin), URL các bản nằm trong `NOTIFY_FLOW_URLS`; dispatcher chia tin vòng tròn cho các bản. Flow chuyển lỗi 429 của Teams thành response **429 kèm `Retry-After`**. Flow trả 429 thì dispatcher dừng gọi **riêng bản đó** tới mốc `Retry-After` (không có header thì 60 giây), kể cả khi có thông báo mới vào, và gửi dòng đó qua bản khác; lần bị 429 không tính là một lần thử. Mọi bản đều tạm dừng thì chờ. *(anh Đức chọn 01/12)*
- `LOGIN_LINK` được **ưu tiên** (dispatcher gửi trước các thông báo khác; mỗi lượt chỉ lấy tối đa 5 dòng nên link mới vào không phải chờ cả lô; thông báo vào giữa lúc dispatcher đang chạy được gửi ngay trong lượt nối tiếp, không chờ chu kỳ 1 phút) và `/auth/request` trả lời ngay, không chờ flow gửi xong, để người đăng nhập lúc cao điểm 08:00 không phải chờ sau hàng đợi. `key` của `LOGIN_LINK` có thêm một thành phần ngẫu nhiên, nên yêu cầu link thứ hai trong cùng ngày không bị coi là trùng. *(quyết định của người viết)*
- Mục "Thông báo gửi lỗi" trong báo cáo ngày của Admin vẫn đọc từ `notifications`: `Lỗi`, hoặc `Chờ gửi` quá 15 phút.
- Thông báo `LOGIN_LINK` (mục 7) không ghi `bot_state`; sau khi gửi xong (hoặc hết hạn) xóa phần `card` chứa link khỏi dòng của nó. Trong lúc chờ gửi (tối đa 10 phút), link thô nằm ở cột `card`: chấp nhận. Yêu cầu link mới thì các `LOGIN_LINK` còn `Chờ gửi` của cùng email bị hủy (`Lỗi`, "Đã thay bằng link mới"), không gửi link đã chết.

### 6.3 Bảo mật của flow

URL của trigger HTTP là một bí mật: ai có URL và secret có thể bắt flow gửi tin Teams tới bất kỳ ai dưới danh nghĩa chủ flow. Vì vậy:
- `NOTIFY_FLOW_URLS` và `NOTIFY_FLOW_SECRET` chỉ nằm trong `/etc/hr-portal.env`, không log, không commit.
- Flow kiểm header `X-HR-Secret` ở bước đầu và trả 401 nếu sai.
- Thay đổi flow phải có tài liệu hướng dẫn dựng (mục 10).

## 7. Đăng nhập bằng magic link qua Teams

### 7.1 Luồng

1. Trang `/dang-nhap` có một ô email.
2. `POST /auth/request { email }`: **luôn trả cùng một thông báo** ("Nếu email có trong hệ thống, link đăng nhập đã được gửi vào Teams"), dù email có tồn tại hay không (chống dò email), và trả lời ngay, không chờ flow gửi xong.
3. Nếu email thuộc một nhân viên `Active` hoặc là `OWNER_EMAIL` và chưa vượt giới hạn: tạo token, gửi thông báo `LOGIN_LINK` qua mục 6.
4. Link dạng `<SITE_BASE_URL>/auth/verify?token=...`. `GET` chỉ hiện trang có nút "Đăng nhập" (không đổi dữ liệu), để trình xem trước link của Teams không dùng hộ token. Bấm nút gửi `POST /auth/verify`, kiểm `Origin`, dùng token và tạo phiên. Trang đặt `Referrer-Policy: same-origin`, **không** dùng `no-referrer`: với `no-referrer`, trình duyệt gửi `Origin: null` khi POST form và bị chặn.
5. Phiên giữ cơ chế hiện có (cookie `hr_session` ký bằng `SESSION_SECRET`, `HttpOnly`, `Secure`, `SameSite=Lax`) nhưng **7 ngày, tự gia hạn**: request có phiên hợp lệ đã cấp quá 24 giờ thì được cấp lại cookie 7 ngày. Định danh vẫn là email so khớp `employees.email` không phân biệt hoa thường, tra lại mỗi request, nên nhân viên đặt `Active = false` mất quyền ngay dù cookie còn hạn.
   Lý do bỏ 12 giờ: SSO trước đây đăng nhập lại không cần thao tác; magic link thì mỗi lần là một vòng qua Teams, và 12 giờ nghĩa là cả công ty xin link lúc 08:00 mỗi ngày, chồng lên đợt thông báo check-in.

### 7.2 Token

- 32 byte ngẫu nhiên mã hóa url-safe; DB chỉ lưu **hash**.
- Hết hạn sau **10 phút**, dùng **một lần** (đánh dấu trong giao dịch cùng lúc kiểm). Yêu cầu mới của cùng email thì vô hiệu các token chưa dùng trước đó. *(đề xuất)*
- Thông điệp lỗi khi token sai, hết hạn hoặc đã dùng giống nhau.
- Token và lượt yêu cầu cũ hơn 1 ngày bị xóa.

### 7.3 Giới hạn tốc độ *(đề xuất)*

- Mỗi email: tối đa 3 yêu cầu gửi link trong 15 phút (yêu cầu vượt vẫn nhận cùng thông báo chung, nhưng không gửi).
- Mỗi IP: chỉ đếm yêu cầu cho email **không** thuộc nhân viên `Active` hay owner; quá 200 lượt như vậy trong 15 phút thì mọi yêu cầu từ IP đó không được gửi. Lý do: cả văn phòng ra Internet qua một IP (NAT); đếm mọi yêu cầu thì sáng go-live người thứ 11 trở đi không nhận được link mà vẫn thấy câu "đã gửi". Việc chống làm tràn Teams của một người đã do giới hạn theo email lo.
- IP lấy phần tử **cuối** của `X-Forwarded-For` (Caddy thêm IP client vào cuối; phần đầu do client tự đặt được), chỉ tin khi request tới từ 127.0.0.1.
- Bộ đếm lưu trong DB (qua restart vẫn đúng).

### 7.4 Hậu quả cần biết

- Đăng nhập **phụ thuộc vào flow và Teams**. Flow hoặc Teams lỗi thì người chưa có phiên không vào được (phiên còn hạn vẫn dùng bình thường).
- **Lối thoát cho owner:** script chạy trên VPS `pnpm --filter @hr-portal/api login-link <email>` in ra một link đăng nhập dùng một lần, hết hạn sau 10 phút. Cần quyền SSH vào VPS. *(đề xuất)*
- Owner không cần có trong `employees`: dùng `OWNER_EMAIL` để vào lần đầu và tạo nhân viên đầu tiên.

## 8. Trang quản trị cho HR

Thay các list SharePoint do HR nhập. Chỉ Admin (và owner) vào được; mọi ghi là `POST` kiểm `Origin`, ghi `adjustment_logs`.

| Trang | Việc |
| :--- | :--- |
| Nhân viên | Xem danh sách, thêm, sửa các cột của `HR_Employees` hiện tại (mã, họ tên, email, Unit, Role, ClickUpUserId, AttendanceRequired, LogworkRequired, Active, StartDate, EndDate, UnitHistory). Nghỉ việc đặt `Active = false` và `EndDate`, **không xóa**. |
| Nghỉ phép | Thêm và xóa nghỉ phép theo người, ngày, loại, buổi; thêm cả một khoảng ngày một lần. |
| Ngày lễ | Thêm và xóa ngày lễ. |

- Kiểm dữ liệu khi nhập (mã và email không trùng, vai hợp lệ, buổi hợp lệ). Bỏ cách "bỏ qua dòng sai và ghi cảnh báo" của list SharePoint, vì nhập qua form chặn được lỗi ngay.
- Sau mỗi lần ghi nghỉ phép hoặc ngày lễ, trang gọi `rescanLeaves` (cơ chế `/xuatcong` đã dùng) để `computeDay` được tính lại đúng người, đúng ngày, và làm mới cache.
- **Sửa nhân viên** (`Active`, `StartDate`, `EndDate`, `AttendanceRequired`, `Unit`, `Role`, `UnitHistory`) làm đổi `computeDay` của các ngày đã qua và danh sách người nhận thông báo. Vì vậy sau mỗi lần sửa nhân viên, trang làm mới cache và tính lại **toàn bộ khoảng ngày còn mở** (như lần quét đầu của `Rescanner`), không chỉ theo diff nghỉ phép. *(quyết định của người viết)*
- **Nhật ký thay đổi dữ liệu gốc:** sửa nhân viên, nghỉ phép, ngày lễ ghi vào một bảng audit riêng `admin_audit` (ai, lúc nào, bảng, khóa, giá trị cũ và mới), **không** ghi vào `adjustment_logs`, vì bảng đó gắn với bản ghi công (`recordId`) và các báo cáo đang đọc nó. *(quyết định của người viết)*
- **Nhập dữ liệu ban đầu:** script `import:hr` đọc CSV (nhân viên, nghỉ phép, ngày lễ) vào DB. Dùng cho lần nạp đầu từ file HR đang giữ, và là cách duy nhất tạo file DB ở production. Có thêm `--delete-leaves`, `--delete-holidays` để xóa nghỉ phép, ngày lễ trước khi có trang quản trị; `Rescanner` tính lại công trong vòng 5 phút. *(đề xuất)*
- Giao diện theo hệ thống thiết kế sẵn của `apps/web`.

## 9. Cấu hình

| | |
| :--- | :--- |
| **Bỏ** | `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `SHAREPOINT_SITE_ID` |
| **Thêm** | `DATA_DIR` (mặc định `./data`), `BACKUP_DIR`, `NOTIFY_FLOW_URLS` (URL các bản flow, cách nhau dấu phẩy), `NOTIFY_FLOW_SECRET` (chung cho mọi bản) |
| **Giữ** | `APP_ENV`, `PORT`, `GO_LIVE_DATE`, `SHIFT_*`, `ON_TIME_WINDOW_MINUTES`, `SITE_BASE_URL`, `SESSION_SECRET`, `WEB_DIST_DIR`, `OWNER_EMAIL`, `CLICKUP_*`, `DEV_CLOCK_START` |

Ở `APP_ENV=development`, `NOTIFY_FLOW_URLS` và `NOTIFY_FLOW_SECRET` được phép để trống: thông báo chỉ ghi `notifications` và in ra log, không gọi mạng. Ở production thì bắt buộc (`config.ts` từ chối khởi động).

## 10. Việc phải chuẩn bị ngoài code

| Việc | Ai |
| :--- | :--- |
| **Làm trước tiên (01/12), song song bước 1:** xác nhận với quản trị tenant rằng chính sách DLP của Power Platform cho phép trigger HTTP "Anyone" và app Workflows được dùng trong Teams. Bị chặn thì dừng và chọn lại hướng trước khi làm bước 2 | Owner |
| **Làm trước tiên (01/12):** dựng flow: trigger HTTP, kiểm `X-HR-Secret`, "Post card in a chat or channel" (Flow bot, chat 1-1), `Response` 200 hoặc 502 (**bắt buộc có bước `Response`**, thiếu thì trigger trả 202). Hướng dẫn tối thiểu kèm lệnh `curl` thử ở `docs/power-automate-flow.md` | Owner (người build soạn hướng dẫn) |
| Chạy thử: một thẻ có nút mở link tới đúng một tài khoản; một thẻ gửi tới email không tồn tại để kiểm nhánh 502 | Owner |
| Đo độ trễ từ lúc `POST` tới lúc tin nhắn đến, và hành vi khi bị giới hạn tốc độ (đã đo 01/12: flow trả lời 2,5-3,1 giây; giới hạn khoảng 25 tin mỗi 5 phút mỗi connection) | Owner |
| Thêm bước trả 429 vào flow; dựng thêm các bản flow, mỗi bản một connection Teams riêng; kiểm hai bản có giới hạn riêng (bài (f) trong `docs/power-automate-flow.md`) | Owner |
| Sao chép sao lưu ra ngoài VPS | Tech |
| Cập nhật `docs/deploy.md`, `README.md`: bỏ Entra, thêm biến mới và đường dẫn dữ liệu | Người build |

## 11. Ảnh hưởng tới code

| Phần | Việc |
| :--- | :--- |
| `src/data/graph/`, `src/data/list-store.ts`, `src/data/schema.ts` (phần list), `scripts/provision/` | Bỏ. Thay bằng `src/data/sqlite/` (migration, repo, ExportStore) |
| `src/data/index.ts` | `createSqliteRepos({ dbPath, exportsDir, clock })` thay `createSharePointRepos` |
| `src/service.ts`, `src/main.ts` | Bỏ `GraphClient`; nối repo SQLite và dispatcher; dispatcher chạy cùng `jobs` |
| `src/notify/notification-sender.ts` | Ghi dòng `notifications`, giữ `cardKey`; thêm dispatcher HTTP |
| `src/notify/notification-card.ts` | Thêm `loginLinkCard`. `LOGIN_LINK` **không** vào `CardIntent`: đi thẳng `NotificationOutbox`, `workDate` là ngày hiện tại, `listInRange` loại nó khỏi báo cáo *(quyết định của người viết)* |
| `src/site/auth.ts`, `site/app.ts`, `site/session.ts`, `site/web.ts` | Thay OIDC bằng magic link; phiên 7 ngày tự gia hạn; `web.ts` chuyển người chưa đăng nhập sang `/dang-nhap`; giữ `return-to`, `viewer` |
| `src/api/` | Thêm `/api/admin/employees|leaves|holidays` (ghi), `GET /exports/:name` |
| `apps/web/` | Thêm trang `/dang-nhap`, `/auth/verify`, các trang quản trị (mục 8); `api.ts` chuyển hướng sang `/dang-nhap` khi 401 |
| `src/jobs/` | Thêm job gửi lại thông báo mỗi phút và sao lưu hằng ngày. Quét `HR_Leaves`, `HR_Holidays` mỗi ~5 phút (`Rescanner`) giữ nguyên làm lớp an toàn *(đề xuất; người build có thể bỏ nếu thấy thừa)* |
| `scripts/dev-fake*` | Dùng SQLite `:memory:` đã nạp dữ liệu mẫu; giữ `/dev-login` |
| `tests/uat/`, `scripts/stress/` | Giữ kịch bản; thay nền FakeGraph bằng SQLite `:memory:` (UAT 7: 25 lượt bấm đồng thời trên SQLite thật) |

## 12. Rủi ro và điểm cần chốt

| Rủi ro | Xử lý |
| :--- | :--- |
| **Go-live 07/12/2026 còn 6 ngày** mà đây là thay lớp lưu trữ, thông báo và đăng nhập | Chia việc theo thứ tự mục 13 để mỗi bước chạy được và có test. **Đã chốt 01/12: không dời go-live.** Phạm vi trước 07/12 là bước 1 đến 3 và script `import:hr` (mục 13) |
| Tenant chặn trigger HTTP "Anyone" (DLP) hoặc app Workflows | Kiểm ngay 01/12 (mục 10); bị chặn thì chọn lại hướng trước bước 2 |
| Đăng nhập phụ thuộc flow và Teams | Phiên 7 ngày tự gia hạn; lối thoát owner (mục 7.4) |
| Phiên 7 ngày: máy dùng chung để lộ phiên lâu hơn | Nút Đăng xuất; nhân viên nghỉ việc mất quyền ngay vì định danh tra lại `employees` mỗi request |
| Flow gửi thông báo dưới tài khoản cá nhân của owner: đổi mật khẩu, mất license hay nghỉ việc là flow dừng | Giữ rủi ro đã chấp nhận ở design PA; giai đoạn 2 chuyển sang tài khoản dịch vụ |
| Một file DB trên một VPS | Sao lưu hằng ngày + sao chép ra ngoài VPS (mục 5.4) |
| `node:sqlite` có thể còn cảnh báo thử nghiệm | Kiểm trên bản Node thật; có đường lui sang `better-sqlite3` |
| Hết license Premium của owner thì flow HTTP dừng | Ghi trong tài liệu vận hành; `ADMIN_ALERT` khi nhiều thông báo liên tiếp `Lỗi` |

**Đã xác nhận 01/12:** trên SharePoint **chưa có dữ liệu thật** cần chuyển (chỉ dữ liệu thử), nên không viết công cụ chuyển dữ liệu từ SharePoint; nhân viên, nghỉ phép, ngày lễ được nạp từ CSV (mục 8). Nếu đã có dữ liệu thật thì phải thêm một bước xuất từ SharePoint.

## 13. Thứ tự làm *(đề xuất)*

0. Dựng thử flow và kiểm DLP (owner, song song bước 1; mục 10).
1. Lưu trữ: repo SQLite + bộ kiểm hợp đồng + ExportStore + sao lưu. Service chạy được trên SQLite với thông báo ở chế độ dev (chỉ ghi `notifications`).
2. Thông báo: dispatcher HTTP, thử lại, thẻ `LOGIN_LINK`, tài liệu dựng flow.
3. Đăng nhập: magic link, giới hạn tốc độ, trang `/dang-nhap` và `/auth/verify`, script `login-link`.
4. Trang quản trị và `import:hr`.
5. Dọn: bỏ Graph, Entra, `scripts/provision`, thư viện thừa; cập nhật `docs/deploy.md`, `README.md`, `.env.example`; chạy lại 16 UAT và stress test.

**Đã chốt (01/12): giữ go-live 07/12**, nên phạm vi trước go-live là bước 1 đến 3 cộng script `import:hr` (nạp nhân viên, nghỉ phép, ngày lễ bằng CSV); trang quản trị (bước 4, phần giao diện) và phần dọn (bước 5) làm sau go-live, trong lúc đó HR nhờ người vận hành chạy script khi cần sửa dữ liệu. 
Bước 1 làm trước vì mọi bước sau dựa vào nó, và sau bước 1 các UAT đã chạy được trên nền mới.

## 14. Để lại cho người build

- Cấu trúc bảng chi tiết, chỉ mục, thứ tự migration.
- Chọn thư viện băm và so sánh token (có sẵn `node:crypto`).
- Cách đặt tên route và trang quản trị, bố cục giao diện.
- Cách dựng chi tiết flow trong Power Automate (người build cung cấp hướng dẫn từng bước).
- Quyết định giữ hay bỏ `Rescanner` định kỳ sau khi trang quản trị đã gọi `rescanLeaves`.
