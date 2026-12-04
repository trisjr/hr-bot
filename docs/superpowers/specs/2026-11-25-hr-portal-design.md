# HR Operations Bot trên MS Teams: Design

- Ngày: 25/11/2026
- Nguồn yêu cầu: [HR-Portal-Dev-Spec-M365.md](../../requirements/HR-Portal-Dev-Spec-M365.md) (gọi tắt là "spec gốc")
- Tài liệu này là bản làm rõ spec gốc. Chỗ nào hai tài liệu khác nhau thì **tài liệu này thắng**. Danh sách các điểm lệch nằm ở mục 13.
- Ký hiệu: *(đề xuất)* là quyết định do người viết đưa ra và đã được trình bày; những phần còn lại đã được chốt trong buổi làm rõ.
- **Từ 30/11/2026:** hệ thống chuyển sang Power Automate gửi thông báo và site HR để thao tác. Các mục 4, 5 (phần Teams), 8, 9 (các lệnh), 11 (nơi nhận) và 14 bị thay bởi [2026-11-30-power-automate-site-design.md](2026-11-30-power-automate-site-design.md); bảng đầy đủ ở mục 2 của tài liệu đó.

---

## 1. Mục đích

Từ 05/12/2026 Tenomad chuyển sang làm Full-Remote (khoảng 25 người, 4 Unit: Mountain, Ocean, Pixel, Moon Nomad). Bot trên Teams phục vụ ba việc:

1. **Chấm công 1 chạm** cho 2 ca mỗi ngày. Nhân viên không phải gõ báo cáo.
2. **Bằng chứng làm việc thật** lấy từ logwork trên ClickUp, để Admin và BOM có dữ liệu kiểm soát độc lập.
3. **Dữ liệu tập trung trên SharePoint List**. Từ đó gửi báo cáo theo quyền xem cho Admin, Head và CEO, và xuất bảng công tháng cho HR.

Tiêu chí thành công: đạt đủ **16 kịch bản UAT** của spec gốc trước 17h00 ngày 04/12/2026. Ngày chạy thật đầu tiên là Thứ 2, 07/12, vì 05/12 rơi vào Thứ 7.

## 2. Phạm vi

**Làm:** toàn bộ 3 trụ cột của spec gốc, cộng thêm các lệnh `/baomuon` và `/dangkyot` (mục 9).

**Không làm:**
- Nhân viên tự xin nghỉ phép qua bot. HR nhập nghỉ phép trực tiếp trên SharePoint.
- Giao diện quản trị riêng. HR và Admin sửa dữ liệu trực tiếp trên SharePoint List (`HR_Employees`, `HR_Leaves`, `HR_Holidays`). Mốc chấm công thì sửa qua `/chamcongho`, không sửa tay `HR_Attendance_Records` (mục 6).
- Dùng AI để sinh nhận xét hay đề xuất. Mọi câu chữ đều sinh từ quy tắc cố định.

**Làm mỏng để kịp UAT:**
- Phần "xu hướng so với tuần trước" trong báo cáo tuần: tuần đầu tiên hiện "chưa có dữ liệu so sánh".
- File Excel: đủ 3 sheet và đủ số liệu, định dạng ở mức cơ bản.

**Coi là thất bại dù code vẫn chạy:**
- Tính sai công của nhân viên.
- Nhân viên bị phạt hai lần cho cùng một số phút.
- Có người không nhận được thẻ mà không ai biết.
- Mất lượt bấm khi nhiều người bấm cùng lúc.

## 3. Ràng buộc

- Không dùng Azure subscription.
- Dữ liệu nghiệp vụ nằm trên SharePoint List của tenant M365, và đây là nguồn dữ liệu duy nhất (SSOT) cho cả hai module báo cáo.
- Từ 25/11 đến 04/12 chỉ có khoảng 7,5 ngày làm việc.
- Múi giờ nghiệp vụ là `Asia/Ho_Chi_Minh`. Mọi mốc giờ lưu ở dạng UTC và hiển thị theo GMT+7.

## 4. Các phương án đã cân nhắc

**Nền tảng**

| Phương án | Đánh đổi | Kết quả |
| :--- | :--- | :--- |
| Power Automate + Flow bot (hoàn toàn trong M365) | Không có lệnh gõ thật; bot hiện tên "Workflows"; mỗi thẻ chỉ nhận được 1 lượt bấm; logic khó bảo trì; cần license Premium để gọi ClickUp | Loại |
| Copilot Studio + Power Automate | Có tên bot riêng nhưng vẫn phải dùng Power Automate để gửi chủ động; thêm license; thêm một lớp ghép nối | Loại |
| **Bot viết bằng code, đăng ký qua Teams Developer Portal, chạy trên server ngoài Azure** | Đáp ứng đủ spec; phải tự vận hành một server | **Chọn** |

**Kiến trúc bên trong phương án đã chọn**

| Phương án | Đánh đổi | Kết quả |
| :--- | :--- | :--- |
| **1 service TypeScript, SharePoint là nơi lưu duy nhất** | Đơn giản; chạy 1 instance nên xếp hàng các lượt ghi ngay trong bộ nhớ được | **Chọn** |
| Thêm Postgres để tính toán, SharePoint chỉ để HR xem | Phải ghi 2 nơi và giữ chúng khớp nhau; trái với yêu cầu SSOT | Loại |
| Python | Teams SDK bản Python còn non | Loại |

**Phạm vi bàn giao:** đã cân nhắc chia 3 đợt (dời báo cáo tuần và xuất Excel ra sau go-live). Kết quả: **làm đủ 16 kịch bản UAT** trước 04/12, chấp nhận làm mỏng như mục 2.

## 5. Kiến trúc

```text
Teams (25 user)  ⇄  Bot service (Node.js/TypeScript, Microsoft Teams SDK, 1 instance, VPS + HTTPS)
                         ├─ Lịch chạy trong process (TZ Asia/Ho_Chi_Minh)
                         ├─ Microsoft Graph (client credentials, quyền Sites.Selected trên site HR) → SharePoint Lists + thư viện file
                         └─ ClickUp API (token tài khoản dịch vụ, chỉ đọc)
```

- **Đăng ký:** bot đăng ký trong Teams Developer Portal, kèm một App registration trong Entra ID. IT admin cấp quyền (admin consent) cho `Sites.Selected` và cấp quyền site HR cho app.
- **Cài đặt:** IT admin dùng app setup policy để cài sẵn Teams app cho toàn bộ nhân sự. Khi một người được cài app, bot nhận sự kiện cài đặt và lưu conversation reference của người đó (mục 6). Thiếu reference này thì không gửi thẻ chủ động cho người đó được.
- **Thẻ:** Adaptive Card dùng `Action.Execute` (Universal Actions) để thẻ đổi trạng thái ngay sau khi bấm (UAT #2 "chuyển xanh") và tự hiện "đã hết hạn" khi bấm ngoài khung giờ.
- **Ghi đồng thời:** mọi thao tác ghi lên một bản ghi chấm công đi qua **hàng đợi theo RecordID** trong bộ nhớ, mỗi lúc chỉ xử lý 1 lượt cho mỗi bản ghi. Cột `Title` (RecordID) bật index và "Enforce unique values". Lỗi trùng khi tạo mới thì bot đọc lại rồi cập nhật. Mọi lệnh cập nhật đều kèm ETag.
  - Repo chấm công chỉ có một cách ghi: `mutate(recordId, (bản ghi hiện tại hoặc null) => bản ghi mới)`. Hàng đợi, ETag và việc thử lại khi gặp 412, lỗi trùng hay 429 đều nằm bên trong repo. Request idempotent (đọc, cập nhật kèm `If-Match`, tạo mới trên list có `Title` unique) còn được thử lại khi gặp 503; ghi `HR_Adjustment_Logs` và upload vào `HR_Exports` chỉ thử lại 429, để không sinh bản trùng. Nơi gọi chỉ viết hàm biến đổi.
  - Hàm biến đổi phải **đặt giá trị tuyệt đối** (ghi mốc = thời điểm bấm), không cộng dồn. Một lần ghi đã vào SharePoint nhưng response lỗi có thể khiến hàm chạy lại trên chính kết quả của nó.
  - **Ghi log điều chỉnh:** repo không tự ghi `HR_Adjustment_Logs`. Nơi gọi (handler, job) gọi `logs.append` ngay sau khi `mutate` xong; giá trị cũ lấy từ `current` của lần gọi `fn` cuối cùng. Process chết giữa hai lần ghi thì mất dòng log nhưng công không sai: chấp nhận rủi ro này. `append` không tự thử lại khi gặp 5xx hoặc timeout, để không sinh log trùng. `append` lỗi thì lượt bấm vẫn thành công, và Admin nhận một `ADMIN_ALERT`.
- **Thẻ không thiếu, không trùng:** mỗi thẻ có khóa `CARD-<ngày>-<loại>[-<phân biệt>]-<người nhận>`, lưu ở `HR_Portal_State` với `Title` unique. Bot ghi `Đang gửi` trước khi gửi, sau đó ghi `Đã gửi` (kèm activity ID) hoặc `Lỗi` (và báo Admin). Sau khi server khởi động lại, bot gửi bù các thẻ của khung giờ đang mở chưa có trong nhật ký, và gửi lại các thẻ còn ở `Đang gửi`. Như vậy thẻ có thể đến 2 lần trong trường hợp hiếm, nhưng không bị mất mà không ai biết.
  - **Trạng thái nhật ký quyết định việc gửi:** `Đã gửi` thì bỏ qua; chưa có thì gửi; `Đang gửi` thì gửi lại khi khởi động hoặc khi đã quá 2 phút (lượt gửi dở của chính handler duyệt OT không bị tick chen vào gửi trùng); `Lỗi` thì gửi lại khi conversation của người nhận được lưu **sau** lúc lỗi (người cài app trễ vẫn nhận thẻ nếu khung còn mở), không gửi lặp khi Teams lỗi chung. Lý do: *(đã chốt 29/11/2026)* người cài app trễ không bị mất thẻ, mà không sinh hàng chục lượt ghi nhật ký cho một lỗi kéo dài.
  - **Báo Admin:** lỗi gửi thẻ được gom thành **một** `ADMIN_ALERT` cho mỗi lần chạy một khung giờ (`alertId` có băm danh sách người lỗi, nên lỗi mới ở lần sau không bị khóa trùng và khởi động lại không báo lặp). Khi khởi động, nếu một khung của hôm nay hoặc của ngày làm việc liền trước đã đóng mà nhật ký thiếu thẻ của người phải nhận, bot gửi một `ADMIN_ALERT` "đã lỡ" và **không gửi bù** (khung đã đóng). Lý do: bot chết cả buổi sáng thì không còn gì để gửi bù, nhưng không được để không ai biết.
  - **Lịch chạy:** một vòng `tick` mỗi ≤ 30 giây chạy mọi khung có `at ≤ now < until` mà process này chưa chạy xong; process vừa khởi động chưa chạy khung nào nên lần `tick` đầu chính là gửi bù. Mỗi khung có hạn 5 phút và thử lại tối đa 5 lần rồi báo Admin; `tick` và `rescanLeaves` dùng hai hàng đợi riêng: `rescanLeaves` tuần tự hóa các lượt quét nghỉ phép với nhau để bảo vệ snapshot, nhưng không bị chặn bởi các slot dài của `tick` (đảm bảo ngưỡng `/xuatcong` ≤ 15 giây, *đã chốt 30/11/2026*).
  - Phần phân biệt cần vì một người có thể nhận nhiều thẻ cùng loại trong ngày: ca (Check-in, Check-out), lượt bấm và mã đơn (OT), loại đơn và ca (giải trình), mã đơn (duyệt), kỳ, vai và Unit (báo cáo), tháng (`EXPORT_READY`), mã cảnh báo (`ADMIN_ALERT`). Người nhận là `PersonnelID`, hoặc `conversationId` khi gửi vào group chat hay kênh. Định nghĩa ở `cardKey` (`src/shared/ports/card-sender.ts`).
  - Việc ghi nhật ký nằm trong `LoggingCardSender` của `teams-bot`, bọc ngoài `CardSender`. Việc chống gửi trùng và gửi bù nằm ở `src/jobs/`, và chỉ đúng khi `CardSender` được dùng là `LoggingCardSender`.
  - Thẻ trả về từ `Action.Execute` chỉ hiện ở đúng client đã bấm. Vì vậy sau mỗi lượt bấm, bot còn update message gốc, để mọi client của người đó và mọi Admin trong group chat thấy cùng trạng thái.
- **Dữ liệu nền trên đường bấm:** handler đọc qua repo. Khi ghép ở P2, `HR_Employees`, `HR_Holidays`, `HR_Leaves` và conversation reference được đọc qua lớp cache. Cache phủ `[đầu tháng trước, hôm nay + 62 ngày]`; truy vấn vượt khoảng đó (`/xuatcong` tháng cũ, báo cáo tuần) đọc thẳng repo gốc, không trả thiếu. Cache làm mới ở đầu mỗi khung giờ (HR thêm người lúc 07:58 vẫn nhận thẻ 08:00), ở vòng quét 5 phút ở dưới, và khi khởi động (service chỉ mở cổng sau lần làm mới đầu). Lần làm mới lỗi thì giữ cache cũ, không thay bằng rỗng; khi người vừa cài app ghi conversation, ghi xuyên vào cache thắng lần làm mới đang chạy dở, nếu không người đó bị "Chưa nhận ra bạn" tới 5 phút. `HR_Requests` và `HR_Attendance_Records` luôn đọc trực tiếp.
- **Tính công là một hàm thuần:** `computeDay(now, bản ghi chấm công, nghỉ phép, ngày lễ, đơn từ của ngày đó)` trả về trạng thái từng ca, `DailyCode`, số phút muộn, số phút thiếu và cờ `IsCompensated`. Hàm này được gọi lại mỗi khi bất kỳ dữ liệu đầu vào nào thay đổi (bấm thẻ, duyệt đơn, HR sửa nghỉ phép, chấm hộ). Cột tính toán lưu trên SharePoint phải khớp `computeDay` trên dữ liệu **mới nhất** sau mỗi lần ghi: `writeDay` đọc lại nghỉ phép, ngày lễ, đơn sau khi ghi, và tính lại (tối đa 3 lượt) nếu chúng đổi giữa chừng, để đơn vừa duyệt không bị ghi đè bằng trạng thái cũ. Toàn bộ báo cáo cũng là hàm thuần trên dữ liệu đọc từ SharePoint, nên test được bằng dữ liệu mẫu.
- **Phát hiện HR sửa `HR_Leaves` và `HR_Holidays`:** cứ khoảng 5 phút bot quét hai list này trong *khoảng ngày còn mở* (tháng hiện tại, cộng tháng trước nếu chưa chốt công) và so với lần quét trước, để bắt cả item được thêm, sửa hay xóa. Mỗi thay đổi kéo theo việc gọi lại `computeDay` cho đúng người và ngày bị ảnh hưởng (một ngày lễ thay đổi thì tính lại cho mọi người). Ngày lễ phủ tới `hôm nay + 31` (cửa sổ của hạn giải trình); ngày lễ đổi tại `H` thì tính lại cho mọi người từ `H − 31` tới `H`, vì hạn giải trình của các ngày đó nhìn trong cửa sổ `workDate + 31`. Việc tính lại đọc hàng loạt một lần cho cả khoảng rồi chỉ ghi bản ghi mới hoặc có cột tính toán đổi, để mỗi lần khởi động không tốn hàng nghìn lượt Graph. Quét lỗi thì giữ snapshot cũ, không coi là rỗng. Ngoài ra bot luôn quét ngay trước chuỗi việc 18:00, báo cáo 18:15, chốt công tháng và `/xuatcong`. Snapshot của lần quét chỉ giữ trong bộ nhớ: khi khởi động, bot tính lại toàn bộ khoảng ngày còn mở. Đã loại webhook của Graph vì phải gia hạn subscription và vẫn cần polling dự phòng.

## 6. Dữ liệu (SharePoint)

| List | Ai ghi | Nội dung chính |
| :--- | :--- | :--- |
| `HR_Employees` | HR | `PersonnelID`, `FullName`, `Email` (UPN), `Unit`, `Role` (Member/Head/Admin/CEO), `ClickUpUserId`, `AttendanceRequired` (Có/Không), `LogworkRequired` (Có/Không), `Active`, `StartDate`, `EndDate`, `UnitHistory` (ghi chú chuyển Unit) |
| `HR_Leaves` | HR | `PersonnelID`, `Date`, `Type` (`P`, `Ô`, `KL`), `Half` (Cả ngày/Sáng/Chiều) |
| `HR_Holidays` | HR | `Date`, `Name` |
| `HR_Attendance_Records` | Bot | Mỗi người mỗi ngày 1 item (chi tiết bên dưới) |
| `HR_Requests` | Bot (Head/Admin duyệt qua thẻ) | Đơn từ: `Type` (`LATE_GRACE`, `MISSING_PUNCH`, `NO_LOGWORK`, `OT`, `LATE_NOTICE`), `PersonnelID`, `WorkDate`, `Shift`, `Reason`, `Note`, `PreNotified` (Có/Không), `Status` (Chờ duyệt/Đã duyệt/Từ chối/Quá hạn/Đã ghi nhận), `Approver` (người được giao duyệt, gán lúc tạo đơn theo mục 9), `DecidedBy` (người thực sự bấm duyệt hoặc từ chối), `DecidedAt`, `SubmitDeadline`, `OTStart` và `OTEnd` (chỉ cho đơn `OT`). `Title` là mã đơn, bật unique, nên mỗi người chỉ có 1 đơn cùng loại cho cùng ngày và cùng ca (xem mục 9) |
| `HR_Adjustment_Logs` | Bot | Nhật ký mọi thay đổi không đến từ việc nhân viên tự bấm: thời điểm, người thực hiện, người bị áp dụng, nguồn (`ADMIN_PROXY`/`Giải trình duyệt`/`Tự điền`), RecordID của bản ghi bị đổi, trường bị đổi, giá trị cũ, giá trị mới, lý do |
| `HR_Portal_State` | Bot | 1 list cho 2 loại item, phân biệt bằng cột `Kind`: `CONVERSATION` (conversation reference và AAD object ID của từng người) và `CARD` (nhật ký thẻ đã gửi, mỗi thẻ một item theo khóa ở mục 5, để gửi bù và cập nhật lại thẻ). Cột `Payload` chứa JSON: conversation reference, hoặc người nhận kèm `intent` của thẻ. Riêng thẻ `REPORT` chỉ lưu `title` của báo cáo, không lưu `sections`, vì `Payload` giới hạn 60.000 ký tự và một báo cáo ngày của Admin có khoảng 140 đơn chờ tồn là vượt (mỗi đơn chờ nằm ở hai mục, khoảng 320 ký tự); khi gửi bù, jobs dựng lại báo cáo từ dữ liệu hiện tại *(đã chốt 29/11/2026)*. Trường `Date` trong JSON được đánh dấu khi ghi và khôi phục thành `Date` khi đọc |
| Thư viện file `HR_Exports` | Bot | Các file Excel bảng công |

**Cột của `HR_Adjustment_Logs`:** `At`, `Actor`, `Subject`, `Source`, `RecordID`, `Field`, `OldValue`, `NewValue`, `Reason`. Mỗi dòng ghi đúng một mốc giờ bị đổi. Không ghi log cho các cột suy ra (`Shift*Status`, `DailyCode`, số phút), cho `SourceAudit` và `Flags`.

**Cột chung và cấu hình list:**
- Các list do bot ghi có thêm cột `CreatedAt` và `UpdatedAt`, ghi theo `Clock` của bot. Bot không dùng `Created`/`Modified` của SharePoint, để chạy đúng khi chỉnh giờ hệ thống ở môi trường dev.
- `Unit` là cột Text ở mọi list, không phải Choice, để HR thêm Unit mà không phải sửa schema.
- `Title` không bắt buộc ở các list do HR nhập (`HR_Employees`, `HR_Leaves`, `HR_Holidays`).
- Bật unique cho `Title` của `HR_Attendance_Records`, `HR_Requests`, `HR_Portal_State`, và cho `PersonnelID`, `Email` của `HR_Employees`.
- `SourceAudit` và `Flags` là Choice cho phép chọn nhiều. Nếu Graph không tạo được loại cột này, script provisioning dừng và hướng dẫn chủ site tạo tay một lần; các lần chạy sau chỉ kiểm tra.
  - Script chỉ ghi thử một item để kiểm cột multi-choice vừa tạo trong lần chạy đó, hoặc cột mà Graph còn trả kiểu `choice`. Cột Graph trả về không kèm kiểu (cột chủ site tạo tay) thì coi là đạt. `--check` báo cột còn kiểu `choice` là `CHƯA KIỂM`. Smoke test trên site thật xác nhận giả định này (E1b).
- Các cột chính của 3 list do HR nhập là cột bắt buộc: `PersonnelID`, `FullName`, `Email`, `Role`, `StartDate` của `HR_Employees`; `PersonnelID`, `Date`, `Type`, `Half` của `HR_Leaves`; `Date`, `Name` của `HR_Holidays`.
- Cột DateTime ghi tới giây, bỏ phần mili giây.
- Chuỗi rỗng được ghi thành ô trống. `HrRequest.reason` đọc về ô trống thì trả chuỗi rỗng.
- `Title` của `HR_Adjustment_Logs` chứa RecordID của bản ghi bị đổi.
- Item HR nhập sai (thiếu `PersonnelID`, `Role` lạ) thì repo bỏ qua dòng đó và ghi cảnh báo vào log của service. Một dòng sai không làm hỏng cả list.
- HR không sửa tay `HR_Attendance_Records`. Các cột tính toán bị bot ghi đè mỗi lần tính lại, và sửa tay không có log. Sửa mốc giờ thì Admin dùng `/chamcongho`.

**Định danh người:** mọi cột chỉ người (`Approver`, `DecidedBy`, người thực hiện, người bị áp dụng) lưu `PersonnelID`. Thao tác do bot tự làm (`Tự điền`, chuyển ca sang `Ro` khi quá hạn) ghi người thực hiện là `BOT`. Bot nhận ra người dùng Teams bằng cách so UPN với `HR_Employees.Email`, không phân biệt hoa thường. Người cài app mà UPN không khớp ai thì hiện ở mục "Lỗi dữ liệu" của báo cáo Admin.

**Role và Unit trong `HR_Employees`:**
- Không có role HR. Người làm HR mang `Role = Admin`.
- Member và Head bắt buộc có `Unit`. Admin và CEO có thể để trống.
- Mỗi Unit có đúng 1 Head đang `Active`. Sai điều kiện này thì hiện ở mục "Lỗi dữ liệu".
- `HR_Attendance_Records.Unit` là Unit của người đó **tại ngày đó**, ghi lúc tạo bản ghi và không ghi lại khi người đó đổi Unit. Báo cáo dùng cột này để xếp người vào Unit theo từng ngày.

**Các cột của `HR_Attendance_Records`:** giữ nguyên các cột của spec gốc, kèm những thay đổi sau:
- `Shift1Status` / `Shift2Status`: `Đúng giờ`, `Muộn`, `Nghỉ phép (P)`, `Nghỉ ốm (Ô)`, `Nghỉ không lương (KL)`, `Nghỉ lễ (L)`, `Vắng (Ro)`, `Chờ giải trình`. **Bỏ** giá trị `Nghỉ WFH`. Ca đang mở (khung giờ chưa đóng và chưa đủ mốc) để trống.
- `SourceAudit`: đổi thành **multi-choice**, là tập các nguồn đã ghi mốc vào bản ghi: `Tự bấm Teams`, `Tự điền`, `Giải trình duyệt`, `ADMIN_PROXY`. Muốn biết nguồn của từng mốc thì tra `HR_Adjustment_Logs`.
- `ShortfallMinutes` là phút thiếu hụt **của riêng ngày đó**, được ghi đè mỗi lần tính lại. Phút thiếu hụt lũy kế của tháng là tổng `ShortfallMinutes` các ngày trong tháng, không có bộ đếm riêng. Nhờ vậy gọi lại `computeDay` bao nhiêu lần cũng không cộng trùng.
- Ngày OT vào Thứ 7, CN hoặc ngày lễ dùng cùng list và cùng dạng RecordID. Mốc In và Out của OT ghi vào `InMorning` và `OutAfternoon`. `DailyCode` để trống (hoặc `L` nếu là ngày lễ), chỉ có `OTMinutes`.
- `DailyCode`: các mã `X`, `0.5X`, `P`, `0.5P`, `Ô`, `KL`, `L`, `Ro`. Hai ca cùng mã thì ghi mã đó (`X`, `P`). Hai ca khác mã thì ghép `0.5A+0.5B` theo thứ tự X, P, Ô, KL, L, Ro, ví dụ `0.5X+0.5P`. Một ca chưa có mã (đang mở) thì ghi `0.5A`. `CIM` không phải mã ngày công mà là cờ, thể hiện qua `LateMinutes > 0`.
- Thêm các cột: `EarlyMinutes`, `ShortfallMinutes` (số phút thực sự bị cộng vào lũy kế), `OTMinutes`, `LogworkStatus` (Có/Không/Đã giải trình/Lỗi đọc/Không áp dụng), `Flags` (ví dụ `AUTO_OUT_MORNING`).
- `ClickUpTasks` chứa các dòng logwork của ngày đó.

**Ai phải chấm công, ai phải logwork:**
- Chỉ người có `AttendanceRequired = Có` mới nhận thẻ chấm công và mới được tính vào các báo cáo.
- Chỉ người có `LogworkRequired = Có` mới bị kiểm tra logwork.
- Mặc định:
  - Member, Head, Admin: `AttendanceRequired = Có`.
  - CEO: `AttendanceRequired = Không`, chỉ nhận báo cáo.
  - `LogworkRequired = Có` cho người có `ClickUpUserId`; Admin và HR không dùng ClickUp thì `Không`.
- HR tự đổi các cột này trên SharePoint, không cần sửa code.
- Trên SharePoint, ba cột Yes/No `AttendanceRequired`, `LogworkRequired` và `Active` của `HR_Employees` mặc định là `Có`, vì phần lớn nhân sự thuộc trường hợp này. Khi thêm CEO, hoặc Admin và HR không dùng ClickUp, HR tự bỏ chọn cột tương ứng.

**Quy mô:** khoảng 6.500 item mỗi năm, nên vượt ngưỡng 5.000 item của SharePoint sau khoảng 9 tháng. `HR_Portal_State` có khoảng 120 thẻ mỗi ngày nên vượt sau khoảng 2 tháng. Mọi truy vấn đều lọc theo khoảng ngày trên cột đã index, và repo không bao giờ gửi header cho phép truy vấn trên cột chưa index. Index ngay từ đầu:
- `HR_Attendance_Records`: `WorkDate`, `PersonnelID`, `Title`.
- `HR_Requests`: `WorkDate`, `PersonnelID`, `Title`.
- `HR_Adjustment_Logs`: `At`.
- `HR_Leaves`: `Date`, `PersonnelID`. `HR_Holidays`: `Date`.
- `HR_Portal_State`: `Kind`, `WorkDate`, `Title`.

**Cột ngày (Date-only):** bot ghi ngày dưới dạng 00:00 giờ VN quy ra UTC, và đọc bằng cách quy ngược về ngày theo giờ VN. Site phải đặt Regional Settings là UTC+07:00, để ngày HR gõ trên giao diện khớp với ngày bot đọc.

## 7. Quy tắc tính công

**Ca làm và khung đúng giờ**
- Ca sáng 08:00–12:00, ca chiều 13:30–17:30. Mỗi ca là 0.5 công, mỗi ngày đủ là 8 tiếng (480 phút).
- Check-in trong khung 08:00–08:15 (hoặc 13:30–13:45) là đúng giờ.
- Bấm sau mốc đó là muộn. Số phút muộn tính từ đầu ca: bấm 08:20 là muộn 20 phút.
- Thời điểm bấm làm tròn xuống theo phút: 08:15:59 là đúng giờ, 08:16:00 là muộn 16 phút. Về sớm cũng làm tròn xuống: Out 17:29:30 là về sớm 0 phút.
- Việc phân loại một mốc In (đúng giờ hay muộn bao nhiêu phút) là hàm domain `shiftLateMinutes`. Thẻ và báo cáo đều dùng hàm này, không tự so với 08:15.

**Phút thiếu hụt lũy kế**

Mọi phút đi muộn và về sớm đều bị cộng vào *phút thiếu hụt lũy kế* của tháng (`ShortfallMinutes`), trừ khi được ân hạn.

Ca đi muộn mà cuối cùng tính `Ro` (thiếu mốc, không giải trình) thì **không** cộng phút muộn của ca đó vào lũy kế, vì ca đó đã mất 0.5 công. `LateMinutes` vẫn ghi số phút muộn.

Ca đang mở và ca `Chờ giải trình` tạm cộng phút muộn và về sớm như ca thường (giống đơn `LATE_GRACE` đang chờ); khi ca thành `Ro` thì lần tính lại bỏ phút muộn ra. Ca `Ro` không góp phút nào, kể cả phút về sớm, để không phạt hai lần một ca đã mất 0.5 công. Ca có Out sớm hơn In cũng không góp phút nào, vì hai mốc mâu thuẫn nhau.

**Ân hạn**
- Chỉ áp dụng cho đi muộn, khi đủ cả 4 điều kiện: muộn dưới 30 phút; là lần ân hạn đầu tiên trong tuần (Thứ 2 đến CN); có báo trước (`/baomuon`) hoặc báo ngay lúc bấm thẻ muộn; và Admin duyệt đơn `LATE_GRACE`.
- Được ân hạn thì nhân viên được làm bù cuối ngày:
  - Phút làm bù là số phút làm sau giờ kết thúc ca cuối của ngày: 17:30, hoặc 12:00 nếu ca chiều nghỉ.
  - Phút làm bù chỉ bù cho phần muộn được ân hạn. Bù đủ thì phần muộn đó không bị cộng vào lũy kế, và `IsCompensated = Yes`. Bù thiếu thì phần còn thiếu bị cộng vào lũy kế.
  - Phút muộn không được ân hạn và phút về sớm trong cùng ngày vẫn bị cộng như thường.
  - Ví dụ: sáng muộn 20 phút có ân hạn, chiều muộn 16 phút không ân hạn (In 13:46), Out 17:50. Lũy kế là 16. Đo theo tổng 480 phút sẽ ra 32, vì 16 phút của ca chiều bị tính hai lần.
  - Ví dụ: sáng muộn 20 phút có ân hạn, chiều nghỉ P, Out sáng 12:20. Lũy kế là 0.
- Không được ân hạn (không báo, bị từ chối, lần thứ 2 trong tuần, muộn từ 30 phút trở lên) thì toàn bộ số phút muộn bị cộng vào lũy kế.
- Về sớm thì không có ân hạn.
- **"Lần đầu trong tuần":** tuần đó chưa có đơn `LATE_GRACE` nào ở trạng thái Chờ duyệt hoặc Đã duyệt. Đơn bị từ chối không tính là đã dùng. Điều kiện này được kiểm tra lúc tạo đơn và kiểm tra lại lúc Admin duyệt, bằng một hàm domain riêng. `computeDay` chỉ cần tin đơn `LATE_GRACE` đã duyệt của ngày đó.
- **Đơn `LATE_GRACE` đang chờ duyệt:** `computeDay` tạm tính như không được ân hạn, tức cộng toàn bộ phút muộn vào phút thiếu hụt của ngày. Khi Admin duyệt thì tính lại. Bảng công nháp ghi ca đó là `Chờ`.
  - Trong lúc đơn chờ, nhân viên vẫn ghi được giờ ra thực tế (mục 8). Admin duyệt lúc nào, kể cả sau 23:59, thì phút làm bù đã ghi có tác dụng ngay ở lần tính lại. Không cần xử lý riêng.
- **Hàm kiểm tra ân hạn** tự lọc đơn theo tuần Thứ 2 đến CN của `workDate`. Lúc duyệt, chỉ đếm đơn `Đã duyệt` và đơn `Chờ duyệt` được tạo trước đơn đang xét, để hai đơn tạo cùng lúc không chặn nhau.
- `computeDay` tin đơn `LATE_GRACE` đã duyệt, kể cả khi mốc In sau đó bị sửa thành muộn từ 30 phút trở lên.

**Trừ công cuối tháng**
- `công trừ = round_half_up(tổng phút lũy kế / 120) × 0.25`. Dưới 60 phút thì trừ 0, từ 60 đến 179 phút trừ 0.25, cứ mỗi 120 phút tiếp theo trừ thêm 0.25. Cách tính này khớp với bảng bậc của spec gốc; công thức `/480` trong spec gốc bị bỏ.
- "Tính vào KL" ở spec gốc chính là số công bị trừ từ lũy kế: **"tính vào KL" và "trừ công lũy kế" là cùng một cơ chế**, nên không có chuyện phạt hai lần. Trong bảng công, số này nằm ở cột "Công bị trừ", tách khỏi cột `KL` (chỉ đếm ngày nghỉ KL thật), theo mục 12; cách gộp cuối cùng chờ E5.

**Quên bấm**
- Một ca thiếu mốc giờ thì chuyển sang trạng thái `Chờ giải trình`.
- Không nộp giải trình trước hạn thì ca đó tính `Ro`.
- Giải trình được duyệt thì bot điền mốc bị thiếu bằng giờ chuẩn của mốc đó (08:00/12:00/13:30/17:30), ghi nguồn là `Giải trình duyệt` *(đề xuất)*.
- Giải trình bị từ chối thì ca đó tính `Ro`.
- Một ca "đóng" khi khung bấm của mốc còn thiếu đã đóng: In sáng lúc 12:00, Out sáng lúc 13:30, In chiều lúc 17:30, Out chiều lúc 23:59. Out sớm hơn In thì ca đó là `Chờ giải trình`.

**Hạn nộp giải trình:** 10:00 sáng của **ngày làm việc kế tiếp** *(đề xuất)*. Ví dụ ca thiếu ngày Thứ 6 thì hạn là 10:00 Thứ 2. Quá hạn thì thẻ giải trình tự khóa.
- Đơn giải trình chỉ được tạo khi nhân viên bấm gửi trên thẻ. Qua hạn mà không có đơn thì `computeDay` tự tính `Ro` từ hạn nộp, nên `DayInput` mang danh sách ngày lễ từ `workDate` tới `workDate + 31`. Trạng thái đơn `Quá hạn` chưa dùng.
- HR xóa nghỉ phép của một ngày đã qua hạn giải trình thì ca trống chuyển `Ro` ngay.

**Ngày công**
- Một ca hợp lệ khi có đủ In và Out, các mốc đó có thể đến từ tự bấm, tự điền, giải trình được duyệt hoặc chấm hộ.
- Đủ 2 ca hợp lệ là `X`, 1 ca là `0.5X`. Ca nghỉ thì lấy theo `HR_Leaves` và `HR_Holidays`.
- **Một ngày chỉ được tự động coi là hợp lệ khi có logwork** (spec gốc, mục 3.1), áp dụng cho người có `LogworkRequired = Có`. Thiếu logwork thì nhân viên phải giải trình qua đơn `NO_LOGWORK`.
- **Đơn `NO_LOGWORK` bị từ chối:** công **vẫn tính theo giờ**. Lần đó chỉ ghi là vi phạm, được đếm vào Repeat Violator và hiện trong báo cáo. Lý do: công phản ánh việc có mặt, logwork phản ánh sản lượng; hạ công cần có căn cứ trong quy chế lương.
- Vì vậy logwork **không bao giờ đổi công**, và ca có đơn `NO_LOGWORK` đang chờ không ghi `Chờ`. Ngày thiếu logwork là vi phạm khi đủ cả ba: `LogworkRequired = Có`, `LogworkStatus = Không`, và đơn `NO_LOGWORK` bị từ chối hoặc đã qua hạn mà không nộp. `Lỗi đọc` không bao giờ là vi phạm.
- **Thứ tự ưu tiên:** ngày lễ, rồi nghỉ phép, rồi mốc giờ. Hai dòng nghỉ trùng một ca là lỗi dữ liệu: chọn theo thứ tự KL, Ô, P, và hiện ở mục "Lỗi dữ liệu".
- Ngày trước `GoLiveDate`, ngày ngoài khoảng `StartDate`–`EndDate`, và người có `AttendanceRequired = Không` thì mọi trường để trống hoặc 0, không tính `Ro`.
- `StartDate` và `EndDate` đều tính là trong phạm vi làm việc. Domain không xét cột `Active`.
- **Ô của từng ca và vi phạm:** hàm domain `describeDay` trả mã của từng ca (`X`, `P`, `Ô`, `KL`, `L`, `Ro`, `Chờ`, `—`) và danh sách vi phạm. Báo cáo và Excel dùng hàm này, không tự suy lại. Vi phạm gồm: đi muộn không được ân hạn, về sớm, ca thiếu dữ liệu (`Chờ giải trình` hoặc `Ro`), ngày thiếu logwork.
  - Ô là `—` ở cả 2 ca khi ngày nằm ngoài phạm vi (trước `GoLiveDate`, ngoài `StartDate`–`EndDate`, hoặc `AttendanceRequired = Không`), kể cả khi ngày đó rơi vào ngày lễ (quy tắc ngoài phạm vi thắng). Ô là `null` khi ca đang mở, ca chưa tới, hoặc ngày Thứ 7, CN không phải ngày lễ. Ngày lễ là `L`, kể cả khi rơi vào cuối tuần.
  - Ca `Muộn` có đơn `LATE_GRACE` đang chờ: ô là `Chờ`, nhưng ca vẫn hợp lệ và vẫn góp `X` vào `DailyCode`. Ca đó chưa bị tính vi phạm đi muộn cho tới khi đơn bị từ chối.
  - Vi phạm đi muộn, về sớm và thiếu dữ liệu gắn với ca. Vi phạm thiếu logwork gắn với ngày. Mỗi vi phạm chỉ xuất hiện ở một chỗ.
- Đơn `MISSING_PUNCH` đã duyệt mà mốc chưa được điền thì ca vẫn là `Chờ giải trình`: domain chỉ tin mốc giờ, không tin trạng thái đơn.
- Ca có Out sớm hơn In đi theo đúng luồng của ca thiếu mốc: `Chờ giải trình` trước hạn, `Ro` khi qua hạn không nộp hoặc đơn bị từ chối. Khi giải trình cho ca này được duyệt *(đã chốt 30/11/2026)*, bot ghi đè cả 2 mốc của ca về giờ chuẩn ca (ghi log điều chỉnh cho mỗi mốc thay đổi).
- Đơn `LATE_GRACE` và `MISSING_PUNCH` gắn với ca qua cột `Shift`. Đơn có `Shift` trống không áp cho ca nào, nên bot luôn ghi `Shift` khi tạo hai loại đơn này.
- Nghỉ phép ghi vào Thứ 7 hoặc CN không phải ngày lễ thì bị bỏ qua: hai ca để trống, `DailyCode` để trống.

**OT**
- OT được tính khi đơn `OT` đã được Head duyệt lúc tính lại, kể cả khi đơn được duyệt sau khi đã làm.
- Ngày thường: `OTMinutes` là phần giao của [17:30, Out] với khung giờ đã duyệt, không phụ thuộc nút đã bấm. Nếu cùng ngày có làm bù thì phút sau 17:30 bù trước, phần còn lại mới là OT. Ví dụ: duyệt 18:00–20:00, Out 19:00 thì OT là 60 phút. OT ngày thường chỉ được tính khi ca chiều hợp lệ.
- Thứ 7, CN và ngày lễ: chỉ gửi thẻ khi có OT đã duyệt, gồm 1 cặp thẻ In/Out vào giờ bắt đầu và giờ kết thúc OT *(đề xuất)*. `OTMinutes` là phần giao của [In, Out] với khung đã duyệt, không trừ nghỉ trưa. Thiếu mốc thì OT bằng 0 và không bắt giải trình.
  - Thẻ In bấm được trong [`OTStart`, `OTEnd`), thẻ Out bấm được từ `OTEnd` tới 24:00.
  - Đơn được duyệt sau `OTStart` nhưng trước `OTEnd` thì gửi thẻ In ngay lúc duyệt. Duyệt sau `OTEnd` thì không có mốc, OT bằng 0, trừ khi Admin dùng `/chamcongho`.
- OT chỉ ghi nhận **số giờ**, không cộng vào ngày công và không quy đổi ra tiền. Số giờ được tách theo loại ngày (ngày thường / cuối tuần / ngày lễ) để HR áp đúng hệ số lương OT.

## 8. Thẻ chấm công trong ngày

Lịch gửi: Thứ 2 đến Thứ 6, chỉ gửi cho người `Active` có `AttendanceRequired = Có`, trong khoảng `StartDate`–`EndDate`, từ `GoLiveDate`; bỏ qua ngày lễ và bỏ qua các ca người đó đang nghỉ. Giờ các thẻ lấy từ cấu hình ca (bảng dưới ghi giá trị mặc định). Thẻ Check-out gửi cho mọi người nhận ca đó, kể cả người chưa check-in sáng hoặc đã được chấm hộ.

| Thẻ | Gửi lúc | Bấm được trong khung | Hành vi |
| :--- | :--- | :--- | :--- |
| Check-in sáng | 08:00 | 08:00–12:00 | Sau 08:15: thẻ hỏi lý do muộn (có thể để trống). Có lý do và đủ điều kiện ân hạn thì tạo đơn `LATE_GRACE` cho Admin. Sau khi bấm, thẻ có thêm nút `[Tan ca sớm]`. |
| Check-out sáng | 12:00 | 12:00–13:30 | Quên bấm nhưng vẫn Check-in chiều thì bot tự ghi Out sáng là 12:00, gắn cờ `AUTO_OUT_MORNING`, ghi log nguồn `Tự điền`, và không bắt giải trình. |
| Check-in chiều | 13:30 | 13:30–17:30 | Giống Check-in sáng, mốc đúng giờ là 13:45. |
| Check-out chiều | 17:30 | 17:30–23:59 | Hiện logwork hôm nay (mục 10). Sau 18:00 thẻ chỉ còn 2 lựa chọn: **Quên bấm** (ghi Out 17:30, không cần duyệt); **Ghi giờ ra thực tế** (ghi giờ Out thật). Làm bù và OT đều suy từ giờ Out thật theo mục 7, nên không cần nút riêng. |

- Bấm ngoài khung giờ thì thẻ được cập nhật thành "Đã hết hạn, vui lòng giải trình", bỏ mọi nút và ô nhập, nhưng vẫn giữ các mốc đã ghi của thẻ đó (thẻ Check-in: giờ In và giờ tan ca sớm; thẻ Check-out: giờ Out; thẻ OT: giờ đã ghi), để người bấm không mất thông tin đã thấy. Khung bấm là nửa mở `[bắt đầu, kết thúc)`, tính theo `WorkDate` của thẻ, không theo ngày hôm nay. Khung Check-out chiều đóng đúng 23:59:00 (bấm lúc 23:59:30 là đã hết hạn), cùng mốc với domain và với việc 23:59 bên dưới; riêng thẻ Out của OT cuối tuần bấm được tới 24:00 (mục 7).
- **Hỏi lý do muộn:** thẻ ghi mốc In trước, rồi mới hỏi lý do, để không mất lượt bấm. Ô lý do chỉ hiện khi người đó còn đủ điều kiện ân hạn (muộn dưới 30 phút, tuần đó chưa dùng ân hạn). Không đủ điều kiện thì thẻ nói rõ lý do. Có lời báo trước (`LATE_NOTICE`) thì tạo đơn `LATE_GRACE` ngay lúc bấm. Để trống lý do thì không tạo đơn.
- **`AUTO_OUT_MORNING`** chỉ áp khi In chiều do chính nhân viên bấm, đã có In sáng và chưa có Out sáng. Mốc In chiều đến từ `/chamcongho` hay giải trình được duyệt thì không kích hoạt. Việc tự điền ghi 1 dòng log với người thực hiện là `BOT`.
- `[Tan ca sớm]` ghi Out vào thời điểm bấm. Số phút về sớm cộng vào lũy kế.
- Nhập nghỉ phép sau khi thẻ đã gửi: thẻ vẫn nằm trong chat, nhưng công vẫn tính đúng theo nghỉ phép. Đây là hệ quả đã được chấp nhận.
- Nút **Quên bấm** chỉ ghi Out chiều 17:30, không tạo đơn.
- Danh sách logwork chỉ hiện trên thẻ Check-out chiều trước 18:00. Thẻ 2 nút sau 18:00, và thẻ trả về khi bấm lại Check-out lúc đã có Out, không hiện danh sách này; `LogworkStatus` vẫn được đọc lại lúc ghi Out.
- **Thông báo chỉ cho người bấm:** lỗi (kể cả lỗi bất ngờ khi xử lý, ví dụ ghi SharePoint vẫn lỗi sau khi đã thử lại: bot ghi log và trả một câu báo lỗi ngắn), từ chối, thẻ của người khác, không có quyền duyệt, chưa nhận ra người dùng, hay không tìm thấy đơn đều trả lời riêng người bấm và không cập nhật thẻ. Thẻ chấm công hết hạn không thuộc nhóm này: nó là trạng thái của chính thẻ nên được cập nhật cho mọi người, theo quy tắc ở trên. Nhờ vậy người không có quyền bấm `[Duyệt]` trên thẻ báo cáo trong group Admin không làm thẻ đó đổi cho mọi người.
- Sự kiện cài app mà không rõ loại hội thoại thì coi như không phải chat 1-1 và chỉ ghi log, để không lưu nhầm conversation của group làm chat 1-1 của người cài.

**Chuỗi việc lúc 18:00:**
1. Quét lại nghỉ phép; quét các ca thiếu mốc **trừ mốc Out chiều**; đọc lại ClickUp cho người có `LogworkStatus` trống, `Không` hoặc `Lỗi đọc` rồi quét ngày thiếu logwork (người check-out 17:31 rồi ghi logwork lúc 17:40 không nhận thẻ oan); gửi thẻ giải trình cho đúng người. Thẻ `NO_LOGWORK` gửi cho mọi người có `LogworkStatus = Không` sau lần đọc lại, kể cả người chưa check-out.
2. Gửi báo cáo ngày cho Admin và cho từng Head.

**18:15:** gửi báo cáo cho CEO. Ngày cuối tuần thì thêm báo cáo tuần: cho Head lúc 18:00, cho Admin và CEO lúc 18:15. *(Đã chốt 29/11/2026)* Báo cáo chỉ gửi vào **ngày làm việc**: Thứ 7, CN, ngày lễ không có báo cáo ngày. "Ngày cuối tuần" là ngày làm việc cuối cùng của tuần ISO: Thứ 6, hoặc Thứ 5 (v.v.) khi Thứ 6 là ngày lễ. Báo cáo 18:00 và 18:15 chưa gửi mà bot khởi động lại sau giờ thì vẫn gửi bù tới 23:59 (nội dung tính lúc gửi). Báo cáo Head gửi cho mỗi Head `Active` có `Unit`; Unit không có Head thì không có báo cáo Head của Unit đó (hiện ở "Lỗi dữ liệu" của Admin); Unit có hai Head thì cả hai nhận.

**Người chưa có Out chiều lúc 18:00** *(đề xuất)*:
- Báo cáo lúc 18:00 xếp họ vào mục "chưa check-out", tách riêng khỏi mục "thiếu dữ liệu", vì họ vẫn có thể đang làm bù hoặc làm OT.
- Đến 23:59 thẻ check-out khóa lại. Ai vẫn thiếu Out chiều thì bot gửi thẻ giải trình `MISSING_PUNCH` ngay lúc đó, với hạn nộp như mục 7. Cũng lúc 23:59, bot đọc lại ClickUp và quét lại thẻ `NO_LOGWORK` cho người check-out sau 18:00 mà vẫn thiếu logwork *(đã chốt 29/11/2026)*; nếu không, họ bị tính vi phạm khi qua hạn mà chưa từng nhận thẻ.
- **Thẻ OT** (Thứ 7, CN, ngày lễ): thẻ In gửi lúc `OTStart` cho đơn được duyệt trước `OTStart`; đơn được duyệt trong `[OTStart, OTEnd)` thì handler duyệt gửi thẻ In ngay. Thẻ Out gửi lúc `OTEnd` cho đơn được duyệt không sau `OTEnd`; duyệt sau `OTEnd` thì không có thẻ nào, OT bằng 0 (mục 7).

## 9. Đơn từ và duyệt

**Mỗi loại đơn có một người duyệt:**

| Loại đơn | Người duyệt |
| :--- | :--- |
| `LATE_GRACE` (xin ân hạn đi muộn) | Admin |
| `MISSING_PUNCH`, `NO_LOGWORK`, `OT` | Head của Unit |
| Đơn của chính Head | Admin |
| Đơn của Admin | CEO |

Unit không có đúng 1 Head đang `Active` (0 hoặc từ 2 trở lên) thì đơn của Unit đó do Admin duyệt.

Cách áp bảng trên, theo thứ tự:
1. Người nộp là Admin: đơn về CEO, kể cả `LATE_GRACE`, để không ai tự duyệt đơn của mình.
2. `LATE_GRACE`: về Admin.
3. Người nộp là Head: về Admin.
4. Member không có `Unit`, hoặc Unit không có đúng 1 Head: về Admin.
5. Còn lại: về Head của Unit.

- "Admin" trong `Approver` là Admin `Active` có `PersonnelID` nhỏ nhất, trừ người nộp. Nhiều CEO thì cũng lấy `PersonnelID` nhỏ nhất. Không có ai phù hợp thì báo Admin.
- **Admin duyệt thay:** Admin nào cũng quyết được mọi đơn đang chờ Head hoặc chờ Admin khác (ví dụ khi Head nghỉ). `Approver` giữ nguyên, `DecidedBy` ghi người thực sự bấm. Admin duyệt thay qua danh sách đơn chờ trong báo cáo Admin.
- Người có `AttendanceRequired = Không` gọi `/baomuon` hoặc `/dangkyot` thì bị từ chối.
- Duyệt `LATE_GRACE` khi tuần đó đã dùng ân hạn: nút Duyệt bị chặn và thẻ nói lý do. Nút Từ chối vẫn bấm được. Từ chối không bắt buộc ghi chú.

- Nhân viên nộp qua thẻ giải trình (theo mẫu ở mục 3.1 của spec gốc). Bot đẩy thẻ có nút `[Duyệt]` / `[Từ chối]` / `[Xem chi tiết]` sang người duyệt. Thẻ báo cáo ngày cho Head cũng liệt kê các đơn đang chờ, kèm nút duyệt 1 chạm cho từng đơn.
- **Không tự động duyệt và không tự động từ chối.** Đơn chưa xử lý cứ nằm ở trạng thái chờ và được đếm vào mục "Chờ Head" / "Chờ Admin".
- Mỗi lần duyệt hoặc từ chối: ghi vào `HR_Requests`, ghi vào `HR_Adjustment_Logs` một dòng cho mỗi mốc giờ bị đổi, rồi gọi lại `computeDay`. Đơn `NO_LOGWORK` được duyệt thì `LogworkStatus` chuyển `Đã giải trình`.
- Đơn giải trình (`MISSING_PUNCH`, `NO_LOGWORK`) chỉ được tạo khi nhân viên bấm gửi trên thẻ giải trình. Thẻ lúc 18:00 chưa tạo đơn.
- Ghi chú khi từ chối được nối vào `Note` dạng `Ghi chú từ chối: …`, giữ nguyên ghi chú của người nộp.
- Đơn đã chuyển `Đã duyệt` nhưng ghi bản ghi chấm công bị lỗi: thẻ duyệt hiện trạng thái đã duyệt kèm nút bấm lại để thử ghi lại bản ghi.

**Các lệnh** (khai báo trong command menu của bot):
- **`/baomuon`** (mọi người): báo trước sẽ đi muộn, ghi ngày, ca, lý do. Nhận tới khi người đó check-in ca đó; đã check-in rồi thì từ chối. Lời báo trước lưu thành một item `Type = LATE_NOTICE`, `Status = Đã ghi nhận`, `Approver` để trống, và không cần ai duyệt. Khi người đó check-in muộn, bot tạo đơn `LATE_GRACE` với `PreNotified = Có` và lý do lấy từ lời báo trước. Lời báo trước không tính là đã dùng ân hạn của tuần, nên đến đúng giờ thì không mất gì.
- **Mã đơn trùng:** đơn cùng người, cùng loại, cùng ngày, cùng ca đã có thì bot dùng lại đơn đó, không tạo đơn mới. Riêng đơn `OT` đang ở trạng thái `Từ chối` thì được mở lại thành `Chờ duyệt` với dữ liệu mới. Gửi lại `/baomuon` cho ca đã có lời báo trước thì bot giữ lời cũ và trả lời rằng ca đó đã được báo trước, kèm lý do đang lưu (không hiện lý do vừa gõ, để người gõ không tưởng lý do mới đã được ghi).
- **`/dangkyot`** (mọi người): đăng ký OT với ngày, giờ bắt đầu, giờ kết thúc, lý do. Đơn được gửi tới Head duyệt.
- **`/chamcongho`** (chỉ Admin): giao diện như mục 1.5 của spec gốc.
  - Chế độ "Toàn bộ công ty" chỉ điền vào các mốc còn trống.
  - Chế độ "1 nhân viên" được phép ghi đè mốc đã có.
  - Lý do là bắt buộc.
  - Mỗi lần chấm hộ chọn 1 trong 4 mốc (In sáng, Out sáng, In chiều, Out chiều).
  - Chế độ "Toàn bộ công ty" chỉ áp cho người `Active` có `AttendanceRequired = Có`, bỏ qua ca người đó đang nghỉ. Ngày lễ và cuối tuần thì từ chối.
  - Chế độ "1 nhân viên" dùng được cả cuối tuần và ngày lễ, để Admin chấm hộ OT được duyệt sau `OTEnd`.
  - Cả hai chế độ từ chối ngày tương lai. `/baomuon` và `/dangkyot` từ chối ngày đã qua.
  - Bản ghi được gắn `SourceAudit = ADMIN_PROXY` và mỗi mốc bị đổi ghi một dòng log kèm giá trị cũ.
- **`/xuatcong`** (chỉ Admin): xem mục 12. Bot trả lời "Đang tạo…" ngay, quét lại nghỉ phép và ngày lễ, sinh file, rồi gửi link vào cùng hội thoại. Hai lượt `/xuatcong` cho cùng tháng chạy lần lượt.
- **Lỗi khi xử lý lệnh gõ chữ:** lỗi bất ngờ (đọc dữ liệu hay gửi trả lời bị lỗi) thì bot ghi log và trả người gõ một câu báo lỗi ngắn, giống lượt bấm thẻ ở mục 8.
- Manifest của Teams app (command menu, scope) nằm trong `appPackage/`, do `teams-bot` giữ.

## 10. Logwork ClickUp

- Mỗi người, mỗi project, mỗi tuần có **1 task logwork**. Task này do một công cụ sinh ra theo mẫu cố định.
  - Tên task: `<Mã project> - <Tên> - W<số tuần ISO> - Report`, ví dụ `MS - TrisJr - W48 - Report`.
  - Task nằm trong list Sprint của project và được giao cho chính người đó.
- Phần mô tả chia theo ngày, tiêu đề mỗi ngày dạng `Thứ N (YYYY-MM-DD)`. Bên dưới là các dòng `[HH:MM] <Hạng mục> — <Nội dung> (Status: <trạng thái>)`, có thể có dòng con chứa link PR (bỏ qua dòng con).
- **Tài khoản:** bot dùng API token của một tài khoản dịch vụ `hr-portal` chỉ có quyền xem tất cả Space.
- **Lúc 17:30**, với mỗi người cần gửi thẻ và có `LogworkRequired = Có`:
  - Tìm các task có giao cho `ClickUpUserId` của người đó, tên khớp mẫu và số tuần đúng tuần hiện tại. Một người làm nhiều project thì gộp các task lại.
  - Lấy phần mô tả (markdown) và đọc phần có ngày trùng hôm nay.
  - Có dòng logwork thì thẻ liệt kê các dòng đó.
  - Không có dòng nào thì thẻ hiện cảnh báo và nút `[Kiểm tra lại]`, bấm vào thì đọc lại logwork. **Không chặn check-out.** Check-out xong mà vẫn không có logwork thì ngày đó có `LogworkStatus = Không`, và đến 18:00 bot gửi thẻ giải trình `NO_LOGWORK`.
- **Không đọc được khác với không có:** nếu task logwork tồn tại nhưng bot không đọc được định dạng, hoặc gọi ClickUp bị lỗi, thì bot ghi `LogworkStatus = Lỗi đọc`, báo lỗi cho Admin, và **không** đánh dấu nhân viên thiếu logwork. Lỗi phía bot không được biến thành sai công của nhân viên.
  - Không tìm thấy task nào thì là `Không`. Có task gần giống tên (có `Report` và đúng `W<số tuần>`, không phân biệt hoa thường, kể cả khi dùng `_` thay dấu cách) mà không khớp mẫu thì là `Lỗi đọc`.
  - Hạn chót cho một lượt đọc logwork ngày là 20 giây, cho một lượt đếm task tuần là 60 giây, tính cả thời gian xếp hàng và request đang chạy; job xếp hàng bị từ chối đúng lúc hết hạn, dù đứng sau job khác. Đọc ngày quá hạn thì là `Lỗi đọc`; đếm tuần quá hạn thì reject, báo cáo tuần hiện "không đọc được ClickUp".
  - Người làm nhiều project: có dòng ở bất kỳ task nào thì là `Có`. Không có dòng nào, mà có task đọc không được hoặc API lỗi, thì là `Lỗi đọc`.
  - Dòng bắt đầu bằng `Thứ <số hoặc tên thứ>`, `Chủ nhật` hay `CN` (có thể có tiền tố bullet, `#` hoặc in đậm) và có chứa một ngày mà không đúng dạng `Thứ N (YYYY-MM-DD)` (ví dụ `Thứ Tư (2026-11-25)`, `Thứ 4 - 2026-11-25`) vẫn được coi là tiêu đề ngày không hợp lệ: nó kết thúc ngày đang đọc, và mô tả có tiêu đề như vậy thì ngày không có dòng nào ra `Lỗi đọc`, không ra `Không`. Dòng công việc như `[09:00] Thứ tự ưu tiên — ...` không bị ảnh hưởng. Ghi chú con (dòng thụt sâu hơn dòng chính của ngày đang đọc) có dạng đó, ví dụ `  - Thứ 2 tuần sau 2026-12-01 họp review`, không bị coi là tiêu đề: nếu không thì một ghi chú vô hại làm cả ngày ra `Lỗi đọc`. Tiêu đề viết lạ ở mức thụt lề của tiêu đề hoặc dòng chính vẫn kết thúc ngày. Dạng đúng `Thứ N (...)` vẫn là tiêu đề ở mọi mức thụt lề.
  - Dòng có `[HH:MM]` nhưng thiếu `(Status: ...)` vẫn tính là có logwork, nhưng không được đếm vào Done hay In Progress.
  - Báo Admin: lúc 18:00 bot gửi 1 thông báo gộp, liệt kê mọi người có `LogworkStatus = Lỗi đọc` trong ngày.
- **Ai đặt `LogworkStatus`:** hàm domain `logworkStatusOf` quy kết quả đọc ClickUp, nghỉ phép và đơn từ thành `LogworkStatus`. Bot gọi hàm này lúc Check-out chiều hoặc `[Tan ca sớm]` ca chiều (đọc lại ClickUp), và khi đơn `NO_LOGWORK` được duyệt. Job 18:00 gọi cho người chưa check-out. `Không áp dụng` dùng khi `LogworkRequired = Không`, thiếu `ClickUpUserId`, hoặc nghỉ cả ngày. Không có kết quả đọc ClickUp (`null`) mà đơn `NO_LOGWORK` chưa được duyệt thì ra `Lỗi đọc`. Vì vậy khi từ chối đơn `NO_LOGWORK`, bot giữ nguyên `LogworkStatus` đã lưu, không tính lại.
- **Tìm task:** ClickUp API không lọc được theo tên task. Bot lấy các task giao cho người đó (gồm cả task đã đóng) có `date_updated` sau ngày trước Thứ 2 của tuần, rồi lọc tên ở phía bot. Bộ lọc `date_updated` dựa trên giả định sửa mô tả làm đổi `date_updated`, chờ E3, E4 xác nhận. Số tuần ISO lấy theo ngày được hỏi, và bot chỉ nhận dòng có ngày tiêu đề thuộc đúng tuần đó. Năm 2026 có tuần W53 (28/12/2026–03/01/2027).
- **Kiểm thử bộ đọc logwork:** dùng 3–5 task logwork thật, lấy từ ít nhất 2 project, làm dữ liệu mẫu.
- **Đếm task cho báo cáo tuần:** gộp các dòng trùng `<Hạng mục> — <Nội dung>` trong cả tuần và lấy trạng thái mới nhất, rồi đếm số task `Done` và `In Progress` theo Unit *(đề xuất)*.
  - "Task" ở đây là dòng logwork sau khi gộp, không phải task ClickUp.
  - Khóa gộp gồm cả task chứa dòng đó, vì cùng hạng mục và nội dung ở hai project có thể là hai việc khác nhau. "Mới nhất" xét theo ngày tiêu đề rồi tới giờ.
  - Đọc ClickUp lỗi thì báo cáo tuần hiện "không đọc được ClickUp", không hiện 0.
- ClickUp giới hạn khoảng 100 request/phút. Các lệnh gọi lúc 17:30 cần gom lại và giới hạn số request chạy song song.
- Module ClickUp trả thẳng kết quả nghiệp vụ: logwork của 1 người trong 1 ngày (`LogworkStatus` kèm các dòng logwork), và số task theo tuần. Task thô và parser không ra khỏi module này.

## 11. Báo cáo

Nội dung và quyền xem của từng báo cáo theo mục 2.1 đến 2.3 của spec gốc, cộng các định nghĩa dưới đây.

**Cách tính các tỷ lệ** (mọi tỷ lệ và mọi con số đếm nhân sự chỉ tính người có `AttendanceRequired = Có`)
- **Attendance Rate** = số ca đã hoàn thành ÷ số ca phải làm. Ca nghỉ P, Ô, L không tính vào mẫu số. Đếm theo ca chứ không theo người, để tính đúng các trường hợp nghỉ nửa ngày.
  - Ca đang mở (chưa đóng khung) không tính vào cả tử số lẫn mẫu số, và được hiện riêng. Ca `KL`, `Ro`, `Chờ giải trình` nằm trong mẫu số, không nằm trong tử số.
  - "Ca đã hoàn thành" là ca có trạng thái `Đúng giờ` hoặc `Muộn` (từ `computeDay`), không dựa vào ô Excel. Ca `Muộn` có đơn `LATE_GRACE` đang chờ vẫn là ca đã làm nên vào tử số, dù Excel ghi `Chờ` cho ca đó (mục 12).
- **On-time Rate** = số lượt check-in đúng giờ ÷ tổng số lượt check-in (cả sáng lẫn chiều). Tính mọi mốc In đang có, từ mọi nguồn, kể cả ca chưa có Out. Mốc OT ở ngày không làm việc không tính.
- **Absence Rate** (báo cáo tuần) = số ca vắng (P, KL, Ô, Ro) ÷ số ca theo lịch. Giống Attendance Rate, mẫu số bỏ ca đang mở để "ca đang mở" là một nhóm riêng.
- Mẫu số bằng 0 thì hiện `—`, không hiện 0%.
- Người vào làm hoặc nghỉ việc giữa kỳ chỉ được tính trong các ngày nằm trong `StartDate`–`EndDate`. Ngày trước `GoLiveDate` không tính. Người có `Active = Không` mà thiếu `EndDate` bị loại khỏi mọi số đếm (không biết nghỉ từ ngày nào) và chỉ hiện ở mục "Lỗi dữ liệu" của Admin.
- **Đếm theo người** (báo cáo ngày cho Admin):
  - Đã check-in: có ít nhất một mốc In ở ca phải làm.
  - Chưa check-out: có ca đang mở đã có In mà chưa có Out.
  - Đã check-out: có mặt, không còn ca đang mở thiếu Out, và mọi ca có In đều có Out.
  - Mốc In/Out ở ngày không làm việc (cuối tuần, ngày lễ) là mốc OT, không tính là check-in ca, không tính là đi muộn và không vào mẫu số On-time Rate.
- Mã từng ca và vi phạm lấy từ hàm domain `describeDay` (mục 7), báo cáo không tự tính lại quy tắc. Báo cáo duyệt theo nhân viên × ngày, không dựa vào việc bản ghi chấm công có tồn tại. Báo cáo dựa vào hai điều của `describeDay`: ngày trước `GoLiveDate` và ngày ngoài `StartDate`–`EndDate` có ô `—`; mỗi vi phạm xuất hiện đúng một lần giữa danh sách vi phạm của ca và của ngày (không đếm trùng).
- **Xu hướng tuân thủ** (CEO tuần) là On-time Rate so với tuần trước. Chênh dưới 0,5 điểm phần trăm là "Ổn định".

**Báo cáo tuần**
- **Repeat Violator:** từ 2 lần vi phạm trở lên trong tuần. Vi phạm gồm: đi muộn không được ân hạn, về sớm, ca thiếu dữ liệu, ngày thiếu logwork.
- **Điểm nóng và đề xuất cho CEO:** sinh từ đúng 3 quy tắc cố định:
  - Unit có On-time Rate giảm chặt qua 3 tuần liên tiếp (tức giảm 2 lần liên tiếp); cả 3 tuần đều phải có dữ liệu.
  - Đơn `Chờ duyệt` có người duyệt là Head, quá 24 giờ kể từ lúc tạo. Điểm nóng này đếm số đơn, không đếm số người.
  - Người là Repeat Violator ở cả tuần hiện tại và tuần trước. Báo cáo CEO tuần không có tên nhân viên (spec gốc 2.3.3), nên điểm nóng này chỉ ghi số người theo Unit.
  - Tuần được coi là có dữ liệu khi có ít nhất một ca có mã thật (không phải `—`, không phải ca chưa có mã).
- **Xếp hạng Unit:** xếp theo Attendance Rate, nếu bằng nhau thì xét On-time Rate. Số task Done chỉ hiển thị, **không dùng để xếp hạng**.

**Tỷ lệ theo Unit:** người không có `Unit` (Admin, CEO) vẫn được tính vào tỷ lệ toàn công ty nếu `AttendanceRequired = Có`, nhưng không được tính vào tỷ lệ và xếp hạng theo Unit. Danh sách Unit lấy từ `HR_Employees`, không viết cứng trong code.

**Các mục trong báo cáo cho Admin**
- **Lỗi dữ liệu:**
  - Out sớm hơn In, hoặc có Out mà không có In.
  - Người đã cài app nhưng UPN không khớp ai trong `HR_Employees`.
  - Unit không có đúng 1 Head đang `Active`.
  - Member hoặc Head để trống `Unit`.
  - Người có `Active = Không` mà không có `EndDate`.
- **Chưa cài bot:** mọi người `Active` không có conversation reference, kèm cờ `AttendanceRequired` (CEO vẫn cần conversation để nhận báo cáo).
- **Danh sách đơn chờ** có nút duyệt 1 chạm. Báo cáo Head chỉ có đơn có `Approver` là chính Head đó (khớp theo Unit của người duyệt, vì mỗi Unit có đúng 1 Head). Báo cáo Admin có đơn chờ Admin, đơn không có người duyệt (`Approver` trống hoặc không tìm thấy trong `HR_Employees`, mục 9 "không có ai phù hợp thì báo Admin") và cả đơn chờ Head, để Admin duyệt thay (mục 9). Mục "Chờ Head" của CEO nhóm theo Unit hiện tại của người nộp; mục "Chờ Admin" của CEO đếm cả đơn không có người duyệt.
- **Ngoại lệ** (báo cáo ngày Admin) đếm theo `RecordID`, không theo dòng log, trong ngày VN của `At`: chấm công hộ (log `ADMIN_PROXY`), điều chỉnh công (log `Giải trình duyệt`: đơn giải trình được duyệt và sửa mốc giờ), tự điền (log `Tự điền`) và lỗi dữ liệu.
- Ca đã đóng mà thiếu mốc và đang `Chờ giải trình` (kể cả thiếu Out chiều sau 23:59) nằm ở mục "thiếu dữ liệu", không nằm ở "đã check-out" hay "chưa check-out". Ca `Ro` tuy `describeDay` cũng gắn vi phạm `MISSING_DATA`, nhưng không nằm trong danh sách "thiếu dữ liệu" của báo cáo ngày: nó nằm ở mục Vắng (và được đếm vào Absence).

**Nơi nhận:**
- Admin: 1 group chat hoặc 1 kênh. Cấu hình lưu `conversationId` của chat đó, lấy từ log của bot khi bot được thêm vào chat.
- Head: chat 1-1, lấy theo `HR_Employees.Role`, không cần cấu hình.
- CEO: mặc định chat 1-1. Cấu hình có thể đặt thêm `conversationId` của kênh BOM để gửi vào đó.

## 12. Chốt công tháng và Excel

- **Chốt tự động** *(đề xuất)*:
  - Chạy lúc 10:30 của ngày hết hạn giải trình cho ngày làm việc cuối tháng. Thường là ngày 1; nếu ngày làm việc cuối tháng là Thứ 6 thì có thể là Thứ 2 kế tiếp.
  - Bot tạo file Excel của tháng trước, lưu vào `HR_Exports` và gửi link cho Admin (vào conversation Admin đã cấu hình, bằng thẻ `EXPORT_READY`). Tháng nằm trọn trước `GoLiveDate` thì không chốt (chốt tháng 11/2026 ngày 01/12 sẽ ra file toàn `—`). Link gửi **một lần** cho mỗi tháng: bot tra nhật ký thẻ trước khi xuất, nên khởi động lại trong cửa sổ 7 ngày sau giờ chốt không sinh thêm file; `ExportNameConflictError` thì báo Admin, không thử lại ngay.
  - File này là **bản nháp**: ca nào còn chờ giải trình hoặc chờ duyệt thì ghi `Chờ` và tô màu, không tính là `X` cũng không tính là `Ro`, và được liệt kê ở cuối sheet `Tong_Hop_Cong`.
  - Bản HR dùng để nạp lương là bản chạy `/xuatcong` sau khi đã xử lý hết các ca `Chờ`.
- **Ngày go-live** *(đề xuất)*: đặt `GoLiveDate = 2026-12-07` trong file cấu hình. Các ngày trước mốc này hiện `—` trong bảng công và không tính `Ro`. HR tự điền phần công đầu tháng 12 theo cách làm cũ. Dữ liệu sinh ra trong lúc UAT được xóa trước ngày go-live.
- **`/xuatcong [MM/YYYY]`:** mặc định là tháng hiện tại. Lệnh luôn **tính lại từ dữ liệu hiện tại**, nên đơn nào được duyệt muộn thì chỉ cần chạy lại lệnh là có bảng công mới.
- **Gửi file:** bot lưu file vào thư viện `HR_Exports` rồi gửi link, không gửi file đính kèm trực tiếp trong chat *(đề xuất)*.
  - Tên file kèm giờ tạo theo giờ VN, ví dụ `BangCong_2026-12_20270104-103000.xlsx`. Mỗi lần xuất là một file mới, bản cũ vẫn giữ. Lưu trùng tên thì báo lỗi, không ghi đè.
  - Link là đường dẫn của file trong thư viện. Người mở cần quyền vào site, bot không tạo link chia sẻ.
- **Nút [Export to Excel] trên SharePoint List:** đây là tính năng sẵn có của SharePoint, không cần làm gì.
- **File gồm 3 sheet** (dùng thư viện `exceljs`):
  - `Tong_Hop_Cong`: mỗi người một dòng, gồm tổng công thực tế, số ngày theo từng mã (`X`, `P`, `Ô`, `KL`, `L`, `Ro`) ở dạng số thập phân, số lần đi muộn, tổng phút lũy kế, số công bị trừ, số ca làm bù, và số giờ OT tách 3 cột (ngày thường / cuối tuần / ngày lễ).
  - `Chi_Tiet_Thang`: mỗi người một dòng; mỗi ngày trong tháng có 2 cột Sáng/Chiều (31 ngày × 2 cột). **Mỗi ô chỉ chứa 1 mã**: `X`, `P`, `Ô`, `KL`, `L`, `Ro`, `Chờ` hoặc `—`. Mã ghép như `0.5X+0.5P` chỉ dùng trên SharePoint, không xuất hiện trong file Excel.
    - Bảng công duyệt mọi ngày trong tháng, kể cả cuối tuần và ngày lễ, vì giờ OT được cộng ở các ngày đó (ô cuối tuần vẫn để trống).
    - Ô lấy từ `describeDay` (mục 7). Ngày trước `GoLiveDate` luôn ghi `—`, kể cả Thứ 7 và CN (ô vẫn tô xám). Từ `GoLiveDate` trở đi: ngày làm việc trước `StartDate` hoặc sau `EndDate` ghi `—`; cuối tuần để trống và tô xám; ngày chưa tới để trống; ca đang mở của hôm nay ghi `Chờ`. Lý do: `—` nghĩa là "không có công để tính" nên phải nhất quán cho cả đoạn trước go-live mà HR tự điền, còn ô trống chỉ là cuối tuần bình thường.
  - Tên và thứ tự cột khớp theo file bảng công HR đang dùng (mục 14). Tên và thứ tự cột khai báo ở một chỗ duy nhất trong code.
  - **Cột `KL` và số công bị trừ: chờ file bảng công của HR (E5).** Trong lúc chờ: cột `KL` chỉ đếm ngày nghỉ KL thật trong `HR_Leaves`; "Công bị trừ" là cột riêng; "Tổng công thực tế" là tổng `X` và `0.5X`, chưa trừ. Khi có E5 thì chốt lại sao cho số công bị trừ chỉ bị trừ đúng một lần (mục 7).
  - `Nhat_Ky_Dieu_Chinh`: toàn bộ `HR_Adjustment_Logs` và `HR_Requests` trong tháng. Log được lọc theo ngày của bản ghi bị sửa (lấy từ RecordID), không theo thời điểm sửa, để không sót log duyệt muộn sang tháng sau.

## 13. Các điểm lệch so với spec gốc

1. Báo cáo ngày cho Admin gửi lúc **18:00**. Sơ đồ ở mục I của spec gốc ghi 18:15; coi là lỗi đánh máy.
2. Chốt công tháng chạy **sau hạn giải trình của ngày làm việc cuối tháng**, không phải "trước 09:00". File chốt tự động chỉ là bản nháp.
3. Bỏ công thức `/480`; dùng bảng bậc (mục 7).
4. Attendance Rate và On-time Rate tính theo ca hoặc lượt, nên các số ví dụ trong spec gốc sẽ ra khác.
5. Bỏ giá trị `Nghỉ WFH`; thêm `Ô`, `KL`, `L`, `Ro`, `Chờ giải trình`. `CIM` là cờ, không phải mã ngày công.
6. Thêm các list `HR_Employees`, `HR_Leaves`, `HR_Holidays`, `HR_Requests`, `HR_Portal_State`, và các lệnh `/baomuon`, `/dangkyot`.
7. Thẻ 17:30 khi không có logwork: thay ô "nhập mã task" bằng nút `[Kiểm tra lại]`. Mã task dạng `#TNM-101` được thay bằng các dòng logwork.
8. Ân hạn đi muộn mang nghĩa "được làm bù"; "KL" và "trừ công lũy kế" là cùng một cơ chế.
9. Đơn đi muộn do Admin duyệt, không phải Head. Mẫu báo cáo cho Head ở mục 2.2 của spec gốc sẽ không có đơn loại này.
10. `SourceAudit` đổi thành multi-choice và thêm giá trị `Tự điền`. Lý do: một bản ghi có 4 mốc, mỗi mốc có thể đến từ một nguồn khác nhau, nên một giá trị Choice duy nhất không mô tả được bản ghi.
11. Không có role HR. "Pending HR" trong spec gốc đổi thành "Chờ Admin".
12. Thêm cột `DecidedBy`, `OTStart`, `OTEnd` cho `HR_Requests`, và cột `ShortfallMinutes`, `EarlyMinutes`, `OTMinutes`, `LogworkStatus`, `Flags` cho `HR_Attendance_Records` (mục 6). Các cột Có/Không được tạo dưới dạng cột Yes/No của SharePoint. Thêm cột `RecordID` cho `HR_Adjustment_Logs`.
13. `/baomuon` lưu thành item `LATE_NOTICE` trong `HR_Requests`, thêm trạng thái `Đã ghi nhận` (mục 9).
14. Sau 18:00, thẻ Check-out chiều có 2 nút ("Quên bấm", "Ghi giờ ra thực tế") thay cho 3 tùy chọn ở mục 1.4 của spec gốc. Làm bù và OT được suy từ giờ ra thực tế (mục 7, 8).
15. Làm bù đo bằng số phút làm sau ca cuối và chỉ bù cho phần muộn được ân hạn, thay cho "làm bù đủ 8 tiếng" (spec gốc mục 1.4 và UAT #8). Kết quả của UAT #8 không đổi.
16. OT được duyệt sau khi đã làm vẫn được tính, thay cho "chỉ hợp lệ khi có phê duyệt trước" (spec gốc mục 1.1, 1.4).
17. Mỗi lần `/chamcongho` ghi 1 trong 4 mốc, thay cho ô "Check-in/Check-out" ở mục 1.5 của spec gốc.
18. Báo cáo tuần cho Admin bỏ mục "trùng lặp dữ liệu" (spec gốc mục 2.3): `Title` unique nên không thể có 2 bản ghi cùng người, cùng ngày.

## 14. Môi trường và việc cần chuẩn bị

**Môi trường**
- **Dev:** chạy trên tenant thật nhưng tách riêng: site SharePoint `HR-Portal-Dev`, và một bản Teams app tên "HR Portal (Dev)" chỉ cài cho team dev. Khi dev ở máy local thì dùng tunnel để Teams gọi được về máy.
- **UAT và chạy thật:** dùng site HR thật và bản Teams app "HR Portal". Dữ liệu sinh ra trong UAT được xóa trước ngày go-live (mục 12).
- **Server:** một VPS nhỏ (1 vCPU, 1 GB RAM), dùng subdomain của công ty, Caddy tự cấp HTTPS.

**Bước kiểm tra ngày đầu tiên (go/no-go)**
- Đăng ký bot qua Teams Developer Portal và gửi thử 1 tin nhắn chủ động.
- Thất bại thì chuyển sang **Azure Bot gói miễn phí (F0)** ngay trong ngày. Gói này cần có Azure subscription nhưng chi phí là 0 đồng. Phương án dự phòng này cần BO xác nhận chấp nhận được.

**Việc cần chuẩn bị**

| Việc | Ai | Hạn |
| :--- | :--- | :--- |
| Consent cho app, cấp `Sites.Selected` trên site `HR-Portal-Dev` và site HR, cho phép upload custom app. Lúc chạy provisioning cấp role `fullcontrol` (role `write` có thể không tạo được list), chạy thật thì hạ về `write`. Đặt Regional Settings của cả hai site là UTC+07:00 | IT admin | 26/11 |
| Setup policy cài "HR Portal" cho toàn công ty | IT admin | 30/11 |
| Có VPS và subdomain | Tech | 26/11 |
| Tạo tài khoản ClickUp `hr-portal` chỉ có quyền xem mọi Space, cấp API token | Admin ClickUp | 26/11 |
| Gửi 3–5 task logwork thật từ ít nhất 2 project, ở dạng JSON thô lấy qua API (không copy từ giao diện). Xác nhận công cụ sinh task đánh số tuần theo ISO-8601 (có W53) và gói ClickUp đang dùng (giới hạn request/phút) | Tech | 26/11 |
| Gửi file bảng công HR đang dùng, để khớp tên và thứ tự cột Excel | HR | 30/11 |
| Nhập `HR_Employees` (kèm `ClickUpUserId`, `AttendanceRequired`, `LogworkRequired`), `HR_Holidays` | HR | 01/12 |
| Xác nhận phương án dự phòng F0 | BO | 26/11 |
| Thông báo mọi người dùng công cụ sinh logwork từ 07/12 | BO / Head | trước 07/12 |

## 15. Để lại cho người build

- Cấu trúc thư mục, framework test, cách đóng gói (Docker hay không), reverse proxy và cách cấp chứng chỉ HTTPS.
- Phiên bản cụ thể của Microsoft Teams SDK. Kiểm tra lại lúc dựng.
- Cách gom và giới hạn request khi gọi ClickUp và Graph.
- Câu chữ và bố cục chi tiết của từng thẻ, miễn đủ nội dung theo spec gốc.
- Script stress test cho 25 người bấm đồng thời (UAT #7).

## 16. Đối chiếu kịch bản UAT

| UAT | Mục |
| :---: | :--- |
| 1–4 | 8 |
| 5–6 | 8, 10 |
| 7 | 5 (hàng đợi theo RecordID, cột không cho trùng) |
| 8–9 | 7, 9 |
| 10 | 6 (`HR_Leaves`), 8 |
| 11 | 9 (`/chamcongho`) |
| 12–15 | 8, 11 |
| 16 | 12 |
