# Chuyển từ Teams bot sang Power Automate + site HR: Design

- Ngày: 30/11/2026
- Tài liệu gốc: [2026-11-25-hr-portal-design.md](2026-11-25-hr-portal-design.md) (gọi tắt là "design gốc").
- Tài liệu này **thay** các mục của design gốc liệt kê ở mục 2. Mọi mục khác của design gốc giữ nguyên, đặc biệt mục 6 (dữ liệu), 7 (quy tắc tính công), 10 (logwork), 11 (cách tính báo cáo) và 12 (Excel).
- Ký hiệu: *(đề xuất)* là quyết định do người viết đưa ra; phần còn lại đã được chốt ngày 30/11/2026.

---

## 1. Vì sao đổi

HR chỉ muốn dùng Power Automate để gửi thông báo, không cài Teams app riêng. Vì vậy:

- **Thông báo:** Power Automate gửi tin nhắn Teams tới từng người. Tin nhắn chỉ để nhắc việc, kèm một nút mở site.
- **Thao tác:** mọi việc (chấm công, giải trình, duyệt đơn, chấm hộ, xuất công, xem báo cáo) làm trên **site HR**, một web app chạy chung service hiện có trên VPS riêng đã có sẵn.
- Giai đoạn 1 giữ go-live **07/12/2026**, nên chỉ làm bản lõi (mục 3). Phần còn lại để giai đoạn 2.

Lõi nghiệp vụ không đổi: `computeDay`, `describeDay`, hàng đợi ghi theo RecordID, lịch chạy, đọc ClickUp, tính báo cáo, xuất Excel.

## 2. Các mục của design gốc bị thay

| Mục design gốc | Thay bằng |
| :--- | :--- |
| 4. Phương án đã cân nhắc (nền tảng) | Mục 1, 4 tài liệu này |
| 5. Kiến trúc: đăng ký bot, cài app, conversation reference, `Action.Execute`, update message gốc | Mục 4, 5 |
| 5. "Thẻ không thiếu, không trùng": quy tắc gửi lại thẻ `Lỗi` khi người nhận cài app trễ | Mục 5.3 |
| 8. Thẻ chấm công trong ngày | Mục 6 (thao tác trên site; khung giờ và hành vi giữ nguyên) |
| 9. Các lệnh `/baomuon`, `/dangkyot`, `/chamcongho`, `/xuatcong` | Mục 6.4 |
| 11. Nơi nhận báo cáo | Mục 7 |
| 11. Mục "Chưa cài bot" của báo cáo Admin | Mục 7 |
| 14. Môi trường, go/no-go, E1a, E8 | Mục 9 |

## 3. Phạm vi giai đoạn 1 (go-live 07/12)

**Làm:**
- Chấm công 4 mốc trên site, gồm hỏi lý do muộn, tạo đơn `LATE_GRACE`, `[Tan ca sớm]`, logwork hôm nay và `[Kiểm tra lại]`, 2 lựa chọn sau 18:00 của Check-out chiều.
- Giải trình `MISSING_PUNCH`, `NO_LOGWORK`.
- Duyệt và từ chối đơn. Head duyệt đơn của Unit mình, Admin duyệt đơn của mình và duyệt thay.
- Chấm hộ (thay `/chamcongho`), xuất bảng công (thay `/xuatcong`), chốt công tháng tự động.
- Trang báo cáo ngày và tuần cho mọi vai, xem theo quyền.
- Thông báo qua Power Automate (mục 5).

**Để giai đoạn 2:**
- Báo trước đi muộn (`/baomuon`, đơn `LATE_NOTICE`). Ân hạn vẫn dùng được nhờ lý do nhập lúc check-in muộn (design gốc mục 7: "báo ngay lúc bấm thẻ muộn").
- Đăng ký OT (`/dangkyot`) và chấm OT cuối tuần, ngày lễ. Trong giai đoạn 1 không có đơn `OT` nào nên `OTMinutes` luôn bằng 0; HR ghi OT theo cách làm cũ.
- Chuyển flow sang tài khoản dịch vụ (mục 8).

## 4. Kiến trúc

```text
Nhân viên ── trình duyệt ──▶ Site HR (cùng service Node.js/TypeScript, 1 instance, VPS + HTTPS)
                                ├─ Đăng nhập Entra ID (OIDC)
                                ├─ Lịch chạy trong process (TZ Asia/Ho_Chi_Minh)
                                ├─ Microsoft Graph (Sites.Selected) → SharePoint Lists + thư viện file
                                └─ ClickUp API (chỉ đọc)
Service ── ghi item ──▶ list HR_Notifications ── trigger ──▶ Flow (Power Automate) ── Flow bot ──▶ Teams 1-1
```

- **Một process duy nhất** như design gốc, nên hàng đợi ghi theo RecordID trong bộ nhớ và mọi bảo đảm về ghi đồng thời giữ nguyên.
- **Bỏ** `@microsoft/teams.apps`, `@microsoft/teams.cards`, Teams Developer Portal, `appPackage/`, conversation reference. Service tự mở HTTP server cho site.
- **Site:** HTML dựng phía server, form `POST` thường, không SPA, không bước build frontend *(đề xuất)*. Giao diện phải dùng tốt trên điện thoại. Chọn framework HTTP để lại cho người build.
- **Đăng nhập:** OIDC với Entra ID, dùng lại App registration hiện có (thêm redirect URI kiểu Web và quyền delegated `openid`, `profile`, `email`). Người dùng được nhận ra bằng UPN trong ID token so với `HR_Employees.Email`, không phân biệt hoa thường, giống quy tắc định danh của design gốc mục 6. UPN không khớp ai thì site hiện "Chưa nhận ra bạn, liên hệ HR" và ghi log.
- **Phiên:** cookie `HttpOnly`, `Secure`, `SameSite=Lax`. Mọi thao tác ghi là `POST` và kiểm header `Origin` khớp `SITE_BASE_URL`. Mở link (GET) không bao giờ ghi dữ liệu, để trình xem trước link của Teams không bấm hộ.

## 5. Thông báo qua Power Automate

### 5.1 Cơ chế

Service không gọi Power Automate trực tiếp. Muốn gửi một thông báo, service tạo một item trong list `HR_Notifications`. Một flow duy nhất xử lý mọi item:

1. Trigger "When an item is created" trên `HR_Notifications`.
2. "Post card in a chat or channel": Post as **Flow bot**, Post in **Chat with Flow bot**, Recipient = cột `Recipient`, nội dung thẻ = cột `Card`.
3. Thành công thì cập nhật item `Status = Đã gửi`. Bước 2 lỗi (cấu hình *run after: has failed*) thì cập nhật `Status = Lỗi` và ghi `Error`.

Lý do chọn trigger từ SharePoint *(đề xuất)*: connector SharePoint và Teams đều thuộc gói Standard; trạng thái gửi được ghi lại để service và HR xem được; flow không chứa logic nghiệp vụ. Đánh đổi là trigger dạng polling nên thông báo có thể đến trễ vài phút. Mức này chấp nhận được, vì chấm công làm trên site và không phụ thuộc lúc thông báo đến (khung đúng giờ vẫn tính theo lúc bấm trên site). Độ trễ thật đo ở spike (mục 9). Nếu trễ quá 5 phút thì cân nhắc trigger webhook của Teams.

### 5.2 List `HR_Notifications`

| Cột | Kiểu | Nội dung |
| :--- | :--- | :--- |
| `Title` | Text, unique, index | `cardKey` của thông báo (design gốc mục 5) |
| `Recipient` | Text | UPN người nhận |
| `Kind` | Text | Loại thông báo (`CHECK_IN`, `APPROVAL`, …) |
| `WorkDate` | Date, index | Ngày của thông báo |
| `Card` | Multi-line text | JSON Adaptive Card do service dựng |
| `Status` | Choice | `Chờ gửi` / `Đã gửi` / `Lỗi`; service ghi `Chờ gửi`, flow ghi hai giá trị còn lại |
| `Error` | Multi-line text | Lỗi flow ghi |
| `CreatedAt`, `UpdatedAt` | DateTime | Theo `Clock` của service; flow chỉ ghi `Status`, `Error` |

Thẻ chỉ có tiêu đề, 1–3 dòng nội dung và một nút `Action.OpenUrl` mở đúng trang trên site. Thẻ không có ô nhập hay nút ghi dữ liệu.

### 5.3 Chống trùng và gửi bù

- Giữ nguyên nhật ký thẻ `CARD` trong `HR_Portal_State`, `sendOnce` và gửi bù khi khởi động của `src/jobs/`. `NotificationSender` thay `TeamsCardSender` ở dưới `LoggingCardSender`: "gửi" nghĩa là tạo được item `HR_Notifications`.
- `Title` unique nên một thông báo không bao giờ có hai item. Tạo item bị lỗi trùng thì coi là đã gửi.
- **Bỏ** quy tắc gửi lại thẻ `Lỗi` khi conversation được lưu sau lúc lỗi (Q22), vì không còn conversation. Nhật ký `Lỗi` (không tạo được item) không tự gửi lại; lỗi được báo qua `ADMIN_ALERT` như cũ.
- **Bỏ** `CardSender.update` và việc update message gốc: thông báo là tĩnh, trạng thái mới nhất luôn nằm trên site. Bấm vào một thông báo cũ thì site hiện trạng thái hiện tại (ví dụ "đã hết hạn, vui lòng giải trình").
- Flow ghi `Lỗi`: service không gửi lại (tránh spam khi Teams lỗi chung). Lỗi hiện ở báo cáo ngày của Admin (mục 7), và Power Automate tự gửi email báo flow lỗi cho chủ flow.

### 5.4 Danh sách thông báo giai đoạn 1

| Thông báo | Lúc gửi | Người nhận | Nút mở |
| :--- | :--- | :--- | :--- |
| Check-in sáng / Check-out sáng / Check-in chiều / Check-out chiều | 08:00 / 12:00 / 13:30 / 17:30, cùng điều kiện gửi của design gốc mục 8 | Nhân viên | Trang Hôm nay |
| Giải trình `MISSING_PUNCH`, `NO_LOGWORK` | 18:00 và 23:59, cùng quy tắc design gốc mục 8 | Nhân viên | Trang giải trình của ca hoặc ngày đó |
| Có đơn cần duyệt | Lúc đơn được tạo | Người duyệt theo design gốc mục 9 | Trang đơn đó |
| Báo cáo ngày | 18:00, ngày làm việc | Admin `Active` và owner | Trang báo cáo ngày vai Admin |
| Báo cáo tuần | 18:15, ngày làm việc cuối tuần | Admin `Active` và owner | Trang báo cáo tuần vai Admin |
| Bảng công tháng đã chốt (`EXPORT_READY`) | Lúc chốt công tự động | Admin `Active` và owner | Link file trong `HR_Exports` |
| `ADMIN_ALERT` | Như design gốc | Admin `Active` và owner | Trang báo cáo ngày vai Admin |

- **Owner** là người vận hành hệ thống, cấu hình bằng `OWNER_EMAIL`, nhận cùng các thông báo của Admin để kiểm tra hệ thống chạy bình thường. Owner không cần có trong `HR_Employees`.
- Head và CEO **không** nhận link báo cáo; họ mở site khi cần (mục 7).
- Không còn gửi vào group chat hay kênh: mọi thông báo là chat 1-1 với Flow bot.

## 6. Site HR

### 6.1 Các trang

| Trang | Ai dùng | Nội dung |
| :--- | :--- | :--- |
| Hôm nay (`/`) | Người `AttendanceRequired = Có` | Trạng thái 2 ca, các nút của khung giờ đang mở, logwork hôm nay, danh sách **việc cần làm** (giải trình còn hạn, đơn chờ mình duyệt) |
| Giải trình (`/giai-trinh/<ngày>/<loại>[/<ca>]`) | Nhân viên | Form giải trình, hoặc trạng thái đơn đã nộp |
| Duyệt (`/duyet`, `/duyet/<mã đơn>`) | Head, Admin, CEO | Đơn chờ mình duyệt; Admin thấy thêm mọi đơn chờ để duyệt thay. Nút Duyệt, Từ chối kèm ghi chú |
| Chấm hộ (`/admin/cham-ho`) | Admin | Form như `/chamcongho` của design gốc mục 9 |
| Xuất công (`/admin/xuat-cong`) | Admin | Chọn tháng, bấm xuất, nhận link file |
| Báo cáo (`/bao-cao/ngay/<ngày>`, `/bao-cao/tuan/<tuần>`) | Admin, owner: vai Admin; Head: vai Head của Unit mình; CEO: vai CEO | Báo cáo dựng lúc mở trang từ dữ liệu hiện tại |

Việc cần làm trên trang Hôm nay giảm rủi ro một người lỡ hạn giải trình chỉ vì không thấy thông báo.

### 6.2 Chấm công

Khung giờ, hành vi từng mốc, hỏi lý do muộn, `AUTO_OUT_MORNING`, `[Tan ca sớm]`, "Quên bấm", "Ghi giờ ra thực tế" và thông báo hết hạn giữ đúng design gốc mục 8. Khác biệt:

- Thời điểm của mốc là lúc service nhận `POST`, theo `Clock` của service.
- Trang Hôm nay chỉ hiện nút của khung đang mở. Bấm khi khung vừa đóng (trang mở từ trước) thì service từ chối và trang hiện trạng thái hết hạn kèm các mốc đã ghi.
- Ngày của thao tác lấy từ form (ngày của trang lúc mở), không theo ngày hôm nay, giống `WorkDate` của thẻ trong design gốc.

### 6.3 Đơn và duyệt

Bảng người duyệt, Admin duyệt thay, chặn duyệt `LATE_GRACE` khi tuần đã dùng ân hạn, ghi `HR_Requests` và `HR_Adjustment_Logs`, gọi lại `computeDay`: giữ đúng design gốc mục 9. Lỗi, từ chối và "không có quyền" hiện ngay trên trang của người bấm.

### 6.4 Lệnh gõ chữ

Không còn lệnh gõ chữ. `/chamcongho` và `/xuatcong` thành trang (mục 6.1), giữ nguyên quy tắc. `/xuatcong` trên site: trang báo "Đang tạo…" rồi hiện link khi xong; hai lượt cho cùng tháng vẫn chạy lần lượt. `/baomuon` và `/dangkyot` để giai đoạn 2 (mục 3).

## 7. Báo cáo

- Cách tính và nội dung giữ nguyên design gốc mục 11. Báo cáo dựng lại mỗi lần mở trang, nên số liệu là của lúc xem, không phải của lúc gửi link. Vì vậy không còn lưu nội dung báo cáo vào nhật ký thẻ, và giới hạn 60.000 ký tự của `Payload` không còn liên quan.
- Đơn chờ trong báo cáo có link sang trang duyệt của đơn đó (thay nút duyệt 1 chạm trên thẻ).
- Mục **"Chưa cài bot"** của báo cáo ngày Admin đổi thành **"Thông báo gửi lỗi"**: các item `HR_Notifications` của ngày có `Status = Lỗi`, hoặc còn `Chờ gửi` quá 15 phút *(đề xuất)*.
- Bỏ lỗi dữ liệu "người đã cài app nhưng UPN không khớp ai". Thay bằng "người đăng nhập site nhưng UPN không khớp ai", nếu đã ghi nhận lượt đăng nhập đó *(đề xuất; bỏ được nếu thấy không cần)*.

## 8. Rủi ro và chấp nhận

| Rủi ro | Xử lý |
| :--- | :--- |
| Flow chạy bằng tài khoản cá nhân của owner: đổi mật khẩu, mất license hay nghỉ việc là flow dừng | Chấp nhận ở giai đoạn 1. Giai đoạn 2 chuyển sang tài khoản dịch vụ |
| Trigger polling làm thông báo đến trễ | Đo ở spike. Chấm công không phụ thuộc thông báo |
| Tin nhắn hiện dưới tên "Workflows", không phải "HR Portal" | Chấp nhận; tiêu đề thẻ ghi rõ "HR Portal" |
| Giới hạn số request Power Automate mỗi ngày của tài khoản M365 | Khoảng 120 thông báo/ngày, mỗi lần chạy vài action; kiểm lại ở spike |
| `HR_Notifications` vượt 5.000 item sau khoảng 6 tuần | Truy vấn luôn lọc theo `WorkDate` đã index, giống các list khác |
| Mất "1 chạm": bấm thông báo, mở site, rồi bấm nút | Chấp nhận. Trang Hôm nay mở thẳng đúng nút cần bấm |

## 9. Môi trường và việc cần chuẩn bị

- **Không cần nữa:** E1a (upload custom app), E8 (Azure Bot F0), setup policy cài Teams app, `ADMIN_REPORT_CONVERSATION_ID`, `CEO_REPORT_CONVERSATION_ID`.
- **Cấu hình mới:** `SITE_BASE_URL`, `OWNER_EMAIL`, `SESSION_SECRET`. Dùng lại `ENTRA_*` cho đăng nhập.
- **Server:** VPS riêng đã có; Caddy cấp HTTPS cho subdomain của site.

**Spike (thay go/no-go cũ):**
1. Tạo 1 item trong `HR_Notifications` trên site `HR-Portal-Dev` → flow gửi thẻ có nút mở link tới đúng 1 tài khoản dev → flow ghi `Đã gửi`. Ghi lại độ trễ từ lúc tạo item tới lúc tin nhắn đến.
2. Cho flow gửi tới UPN không tồn tại → item thành `Lỗi` kèm `Error`.
3. Đăng nhập site trên VPS bằng tài khoản Entra → site đọc được UPN.

| Việc | Ai | Hạn |
| :--- | :--- | :--- |
| Tạo flow trên tài khoản owner, cấp cho flow quyền đọc ghi `HR_Notifications` | Owner | 01/12 |
| Thêm redirect URI của site vào App registration | IT admin hoặc owner | 01/12 |
| Subdomain cho site trỏ về VPS | Tech | 01/12 |
| Báo nhân viên: từ 07/12 chấm công trên site, thông báo đến từ "Workflows" | HR | trước 07/12 |

## 10. Ảnh hưởng tới code

| Phần | Việc |
| :--- | :--- |
| `src/domain/`, `src/integrations/clickup/`, `src/export/` | Không đổi |
| `src/reports/` | Đổi mục "Chưa cài bot" (mục 7); thêm dựng HTML cho `ReportDocument` |
| `src/data/`, `scripts/provision/` | Thêm list `HR_Notifications` và repo tạo item, đọc trạng thái. Bỏ loại `CONVERSATION` khỏi `HR_Portal_State` |
| `src/jobs/` | Bỏ `resendAfterInstall` (Q22) và nhánh `Lỗi` của `shouldSend`. Thêm người nhận owner. Bỏ lịch thẻ OT cuối tuần ở giai đoạn 1 |
| `src/bot/` handlers | Giữ logic ghi (`writeDay`, `applyPunch`, duyệt, giải trình, chấm hộ, xuất công). Handler trả kết quả nghiệp vụ, không trả Adaptive Card. `identity` nhận UPN từ phiên đăng nhập |
| `src/bot/app.ts`, `card-sender.ts`, `appPackage/`, `scripts/spike/` | Bỏ. Thay bằng HTTP server của site và `NotificationSender` |
| `src/cards/` | Bỏ thẻ tương tác. Giữ phần kiểm input (`action-data`) cho form. Thêm dựng thẻ thông báo tĩnh |
| `tests/uat/`, `scripts/stress/` | Giữ phần kiểm logic; phần bấm thẻ đổi thành gọi `POST` của site (mục 11) |

## 11. Đối chiếu kịch bản UAT

| UAT | Cách kiểm sau khi đổi |
| :---: | :--- |
| 1 | 08:00 có item `HR_Notifications` cho mọi người phải nhận; thông báo đến Teams (kiểm tay) |
| 2–4 | `POST` chấm công trên site, trang hiện trạng thái mới ("chuyển xanh") |
| 5–6 | Check-out chiều trên site, hiện logwork hoặc cảnh báo kèm `[Kiểm tra lại]` |
| 7 | 25 `POST` chấm công đồng thời qua HTTP |
| 8–9 | Lý do muộn lúc check-in, Admin duyệt hoặc từ chối trên site |
| 10 | Như cũ (`HR_Leaves`) |
| 11 | Trang chấm hộ |
| 12 | Trang báo cáo ngày vai Admin; link đến Admin và owner |
| 13 | Trang báo cáo ngày vai Head kèm link duyệt đơn chờ; không gửi link |
| 14 | Trang báo cáo ngày vai CEO; không gửi link |
| 15 | Trang báo cáo tuần; link vai Admin đến Admin và owner |
| 16 | Trang xuất công |
