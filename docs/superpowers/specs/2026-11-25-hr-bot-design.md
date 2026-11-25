# HR Operations Bot trên MS Teams: Design

- Ngày: 25/11/2026
- Nguồn yêu cầu: [HR-Bot-Dev-Spec-M365.md](../../requirements/HR-Bot-Dev-Spec-M365.md) (gọi tắt là "spec gốc")
- Tài liệu này là bản làm rõ spec gốc. Chỗ nào hai tài liệu khác nhau thì **tài liệu này thắng**. Danh sách các điểm lệch nằm ở mục 13.
- Ký hiệu: *(đề xuất)* là quyết định do người viết đưa ra và đã được trình bày; những phần còn lại đã được chốt trong buổi làm rõ.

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
- Giao diện quản trị riêng. HR và Admin sửa dữ liệu trực tiếp trên SharePoint List.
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
- **Sau khi server khởi động lại:** bot gửi bù các thẻ của khung giờ đang mở mà chưa được gửi *(đề xuất)*. Lịch sử đã gửi lưu ở `HR_Bot_State`.
- **Tính công là một hàm thuần:** `computeDay(bản ghi chấm công, nghỉ phép, ngày lễ, đơn từ)` trả về trạng thái từng ca, `DailyCode`, số phút muộn, số phút thiếu và cờ `IsCompensated`. Hàm này được gọi lại mỗi khi bất kỳ dữ liệu đầu vào nào thay đổi (bấm thẻ, duyệt đơn, HR sửa nghỉ phép, chấm hộ). Toàn bộ báo cáo cũng là hàm thuần trên dữ liệu đọc từ SharePoint, nên test được bằng dữ liệu mẫu.

## 6. Dữ liệu (SharePoint)

| List | Ai ghi | Nội dung chính |
| :--- | :--- | :--- |
| `HR_Employees` | HR | `PersonnelID`, `FullName`, `Email` (UPN), `Unit`, `Role` (Member/Head/Admin/CEO), `ClickUpUserId`, `AttendanceRequired` (Có/Không), `LogworkRequired` (Có/Không), `Active`, `StartDate`, `EndDate`, `UnitHistory` (ghi chú chuyển Unit) |
| `HR_Leaves` | HR | `PersonnelID`, `Date`, `Type` (`P`, `Ô`, `KL`), `Half` (Cả ngày/Sáng/Chiều) |
| `HR_Holidays` | HR | `Date`, `Name` |
| `HR_Attendance_Records` | Bot | Mỗi người mỗi ngày 1 item (chi tiết bên dưới) |
| `HR_Requests` | Bot (Head/Admin duyệt qua thẻ) | Đơn từ: `Type` (`LATE_GRACE`, `MISSING_PUNCH`, `NO_LOGWORK`, `OT`), `PersonnelID`, `WorkDate`, `Shift`, `Reason`, `Note`, `PreNotified` (Có/Không), `Status` (Chờ duyệt/Đã duyệt/Từ chối/Quá hạn), `Approver`, `DecidedAt`, `SubmitDeadline` |
| `HR_Adjustment_Logs` | Bot | Nhật ký mọi thay đổi không đến từ việc nhân viên tự bấm: thời điểm, người thực hiện, người bị áp dụng, nguồn (`ADMIN_PROXY`/`Giải trình duyệt`/`Tự điền`), trường bị đổi, giá trị cũ, giá trị mới, lý do |
| `HR_Bot_State` | Bot | Conversation reference của từng người, nhật ký thẻ đã gửi (để gửi bù và để cập nhật lại thẻ) |
| Thư viện file `HR_Exports` | Bot | Các file Excel bảng công |

**Các cột của `HR_Attendance_Records`:** giữ nguyên các cột của spec gốc, kèm những thay đổi sau:
- `Shift1Status` / `Shift2Status`: `Đúng giờ`, `Muộn`, `Nghỉ phép (P)`, `Nghỉ ốm (Ô)`, `Nghỉ không lương (KL)`, `Nghỉ lễ (L)`, `Vắng (Ro)`, `Chờ giải trình`. **Bỏ** giá trị `Nghỉ WFH`.
- `DailyCode`: các mã `X`, `0.5X`, `P`, `0.5P`, `Ô`, `KL`, `L`, `Ro`. Ngày có hai nửa khác nhau thì ghép bằng dấu `+`, ví dụ `0.5X+0.5P` *(đề xuất)*. `CIM` không phải mã ngày công mà là cờ, thể hiện qua `LateMinutes > 0`.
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

**Quy mô:** khoảng 6.500 item mỗi năm, nên vượt ngưỡng 5.000 item của SharePoint sau khoảng 9 tháng. Phải index `WorkDate` và `PersonnelID` ngay từ đầu, và mọi truy vấn đều lọc theo khoảng ngày.

## 7. Quy tắc tính công

**Ca làm và khung đúng giờ**
- Ca sáng 08:00–12:00, ca chiều 13:30–17:30. Mỗi ca là 0.5 công, mỗi ngày đủ là 8 tiếng (480 phút).
- Check-in trong khung 08:00–08:15 (hoặc 13:30–13:45) là đúng giờ.
- Bấm sau mốc đó là muộn. Số phút muộn tính từ đầu ca: bấm 08:20 là muộn 20 phút.

**Phút thiếu hụt lũy kế**

Mọi phút đi muộn và về sớm đều bị cộng vào *phút thiếu hụt lũy kế* của tháng (`ShortfallMinutes`), trừ khi được ân hạn.

**Ân hạn**
- Chỉ áp dụng cho đi muộn, khi đủ cả 4 điều kiện: muộn dưới 30 phút; là lần ân hạn đầu tiên trong tuần (Thứ 2 đến CN); có báo trước (`/baomuon`) hoặc báo ngay lúc bấm thẻ muộn; và Admin duyệt đơn `LATE_GRACE`.
- Được ân hạn thì nhân viên được làm bù cuối ngày:
  - Làm bù đủ 480 phút thì ngày đó tính `X`, đặt `IsCompensated = Yes`, và không cộng phút nào vào lũy kế.
  - Bù không đủ thì phần còn thiếu (tối đa bằng số phút muộn) bị cộng vào lũy kế.
- Không được ân hạn (không báo, bị từ chối, lần thứ 2 trong tuần, muộn từ 30 phút trở lên) thì toàn bộ số phút muộn bị cộng vào lũy kế.
- Về sớm thì không có ân hạn.

**Trừ công cuối tháng**
- `công trừ = round_half_up(tổng phút lũy kế / 120) × 0.25`. Dưới 60 phút thì trừ 0, từ 60 đến 179 phút trừ 0.25, cứ mỗi 120 phút tiếp theo trừ thêm 0.25. Cách tính này khớp với bảng bậc của spec gốc; công thức `/480` trong spec gốc bị bỏ.
- Số công bị trừ được ghi là `KL`. **"Tính vào KL" và "trừ công lũy kế" là cùng một cơ chế**, nên không có chuyện phạt hai lần.

**Quên bấm**
- Một ca thiếu mốc giờ thì chuyển sang trạng thái `Chờ giải trình`.
- Không nộp giải trình trước hạn thì ca đó tính `Ro`.
- Giải trình được duyệt thì bot điền mốc bị thiếu bằng giờ chuẩn của mốc đó (08:00/12:00/13:30/17:30), ghi nguồn là `Giải trình duyệt` *(đề xuất)*.
- Giải trình bị từ chối thì ca đó tính `Ro`.

**Hạn nộp giải trình:** 10:00 sáng của **ngày làm việc kế tiếp** *(đề xuất)*. Ví dụ ca thiếu ngày Thứ 6 thì hạn là 10:00 Thứ 2. Quá hạn thì thẻ giải trình tự khóa.

**Ngày công**
- Một ca hợp lệ khi có đủ In và Out, các mốc đó có thể đến từ tự bấm, tự điền, giải trình được duyệt hoặc chấm hộ.
- Đủ 2 ca hợp lệ là `X`, 1 ca là `0.5X`. Ca nghỉ thì lấy theo `HR_Leaves` và `HR_Holidays`.
- **Một ngày chỉ được tự động coi là hợp lệ khi có logwork** (spec gốc, mục 3.1), áp dụng cho người có `LogworkRequired = Có`. Thiếu logwork thì nhân viên phải giải trình qua đơn `NO_LOGWORK`.
- **Đơn `NO_LOGWORK` bị từ chối:** công **vẫn tính theo giờ**. Lần đó chỉ ghi là vi phạm, được đếm vào Repeat Violator và hiện trong báo cáo. Lý do: công phản ánh việc có mặt, logwork phản ánh sản lượng; hạ công cần có căn cứ trong quy chế lương.

**OT**
- Chỉ OT đã được Head duyệt trước (qua `/dangkyot`) mới được tính.
- Ngày thường: chọn "Làm thêm giờ" khi check-out sau 18:00 thì `OTMinutes = Out − 17:30`, tối đa bằng khung giờ đã được duyệt.
- Thứ 7, CN và ngày lễ: chỉ gửi thẻ khi có OT đã duyệt, gồm 1 cặp thẻ In/Out vào giờ bắt đầu và giờ kết thúc OT *(đề xuất)*.
- OT chỉ ghi nhận **số giờ**, không cộng vào ngày công và không quy đổi ra tiền. Số giờ được tách theo loại ngày (ngày thường / cuối tuần / ngày lễ) để HR áp đúng hệ số lương OT.

## 8. Thẻ chấm công trong ngày

Lịch gửi: Thứ 2 đến Thứ 6, chỉ gửi cho người có `AttendanceRequired = Có`, bỏ qua ngày lễ và bỏ qua các ca người đó đang nghỉ.

| Thẻ | Gửi lúc | Bấm được trong khung | Hành vi |
| :--- | :--- | :--- | :--- |
| Check-in sáng | 08:00 | 08:00–12:00 | Sau 08:15: thẻ hỏi lý do muộn (có thể để trống). Có lý do và đủ điều kiện ân hạn thì tạo đơn `LATE_GRACE` cho Admin. Sau khi bấm, thẻ có thêm nút `[Tan ca sớm]`. |
| Check-out sáng | 12:00 | 12:00–13:30 | Quên bấm nhưng vẫn Check-in chiều thì bot tự ghi Out sáng là 12:00, gắn cờ `AUTO_OUT_MORNING`, ghi log nguồn `Tự điền`, và không bắt giải trình. |
| Check-in chiều | 13:30 | 13:30–17:30 | Giống Check-in sáng, mốc đúng giờ là 13:45. |
| Check-out chiều | 17:30 | 17:30–23:59 | Hiện logwork hôm nay (mục 10). Sau 18:00 thẻ chỉ còn 3 lựa chọn: **Quên bấm** (ghi Out 17:30, không cần duyệt); **Làm bù** (ghi giờ Out thực tế, chỉ có tác dụng khi đơn `LATE_GRACE` được duyệt, chỉ tính tới khi đủ 480 phút); **OT** (chỉ hiện khi có OT đã duyệt). |

- Bấm ngoài khung giờ thì thẻ hiện "Đã hết hạn, vui lòng giải trình".
- `[Tan ca sớm]` ghi Out vào thời điểm bấm. Số phút về sớm cộng vào lũy kế.
- Nhập nghỉ phép sau khi thẻ đã gửi: thẻ vẫn nằm trong chat, nhưng công vẫn tính đúng theo nghỉ phép. Đây là hệ quả đã được chấp nhận.

**Chuỗi việc lúc 18:00:**
1. Quét các ca thiếu mốc **trừ mốc Out chiều**, quét ngày thiếu logwork, và gửi thẻ giải trình cho đúng người.
2. Gửi báo cáo ngày cho Admin và cho từng Head.

**18:15:** gửi báo cáo cho CEO. Thứ 6 thì thêm báo cáo tuần: cho Head lúc 18:00, cho Admin và CEO lúc 18:15.

**Người chưa có Out chiều lúc 18:00** *(đề xuất)*:
- Báo cáo lúc 18:00 xếp họ vào mục "chưa check-out", tách riêng khỏi mục "thiếu dữ liệu", vì họ vẫn có thể đang làm bù hoặc làm OT.
- Đến 23:59 thẻ check-out khóa lại. Ai vẫn thiếu Out chiều thì bot gửi thẻ giải trình `MISSING_PUNCH` ngay lúc đó, với hạn nộp như mục 7.

## 9. Đơn từ và duyệt

**Mỗi loại đơn có một người duyệt:**

| Loại đơn | Người duyệt |
| :--- | :--- |
| `LATE_GRACE` (xin ân hạn đi muộn) | Admin |
| `MISSING_PUNCH`, `NO_LOGWORK`, `OT` | Head của Unit |
| Đơn của chính Head | Admin |
| Đơn của Admin | CEO |

- Nhân viên nộp qua thẻ giải trình (theo mẫu ở mục 3.1 của spec gốc). Bot đẩy thẻ có nút `[Duyệt]` / `[Từ chối]` / `[Xem chi tiết]` sang người duyệt. Thẻ báo cáo ngày cho Head cũng liệt kê các đơn đang chờ, kèm nút duyệt 1 chạm cho từng đơn.
- **Không tự động duyệt và không tự động từ chối.** Đơn chưa xử lý cứ nằm ở trạng thái chờ và được đếm vào mục "Pending Head" / "Pending HR".
- Mỗi lần duyệt hoặc từ chối: ghi vào `HR_Requests`, ghi một dòng vào `HR_Adjustment_Logs` nếu dữ liệu chấm công thay đổi, rồi gọi lại `computeDay`.

**Các lệnh** (khai báo trong command menu của bot):
- **`/baomuon`** (mọi người): báo trước sẽ đi muộn, ghi ngày, ca, lý do. Lý do này được gắn vào đơn `LATE_GRACE` khi người đó check-in muộn, với `PreNotified = Có`.
- **`/dangkyot`** (mọi người): đăng ký OT với ngày, giờ bắt đầu, giờ kết thúc, lý do. Đơn được gửi tới Head duyệt.
- **`/chamcongho`** (chỉ Admin): giao diện như mục 1.5 của spec gốc.
  - Chế độ "Toàn bộ công ty" chỉ điền vào các mốc còn trống.
  - Chế độ "1 nhân viên" được phép ghi đè mốc đã có.
  - Lý do là bắt buộc.
  - Bản ghi được gắn `SourceAudit = ADMIN_PROXY` và mỗi thay đổi ghi một dòng log kèm giá trị cũ.
- **`/xuatcong`** (chỉ Admin): xem mục 12.

## 10. Logwork ClickUp

- Mỗi người, mỗi project, mỗi tuần có **1 task logwork**. Task này do một công cụ sinh ra theo mẫu cố định.
  - Tên task: `<Mã project> - <Tên> - W<số tuần ISO> - Report`, ví dụ `MS - TrisJr - W48 - Report`.
  - Task nằm trong list Sprint của project và được giao cho chính người đó.
- Phần mô tả chia theo ngày, tiêu đề mỗi ngày dạng `Thứ N (YYYY-MM-DD)`. Bên dưới là các dòng `[HH:MM] <Hạng mục> — <Nội dung> (Status: <trạng thái>)`, có thể có dòng con chứa link PR (bỏ qua dòng con).
- **Tài khoản:** bot dùng API token của một tài khoản dịch vụ `hr-bot` chỉ có quyền xem tất cả Space.
- **Lúc 17:30**, với mỗi người cần gửi thẻ và có `LogworkRequired = Có`:
  - Tìm các task có giao cho `ClickUpUserId` của người đó, tên khớp mẫu và số tuần đúng tuần hiện tại. Một người làm nhiều project thì gộp các task lại.
  - Lấy phần mô tả (markdown) và đọc phần có ngày trùng hôm nay.
  - Có dòng logwork thì thẻ liệt kê các dòng đó.
  - Không có dòng nào thì thẻ hiện cảnh báo và nút `[Kiểm tra lại]`, bấm vào thì đọc lại logwork. **Không chặn check-out.** Check-out xong mà vẫn không có logwork thì ngày đó có `LogworkStatus = Không`, và đến 18:00 bot gửi thẻ giải trình `NO_LOGWORK`.
- **Không đọc được khác với không có:** nếu task logwork tồn tại nhưng bot không đọc được định dạng, hoặc gọi ClickUp bị lỗi, thì bot ghi `LogworkStatus = Lỗi đọc`, báo lỗi cho Admin, và **không** đánh dấu nhân viên thiếu logwork. Lỗi phía bot không được biến thành sai công của nhân viên.
- **Kiểm thử bộ đọc logwork:** dùng 3–5 task logwork thật, lấy từ ít nhất 2 project, làm dữ liệu mẫu.
- **Đếm task cho báo cáo tuần:** gộp các dòng trùng `<Hạng mục> — <Nội dung>` trong cả tuần và lấy trạng thái mới nhất, rồi đếm số task `Done` và `In Progress` theo Unit *(đề xuất)*.
- ClickUp giới hạn khoảng 100 request/phút. Các lệnh gọi lúc 17:30 cần gom lại và giới hạn số request chạy song song.

## 11. Báo cáo

Nội dung và quyền xem của từng báo cáo theo mục 2.1 đến 2.3 của spec gốc, cộng các định nghĩa dưới đây.

**Cách tính các tỷ lệ** (mọi tỷ lệ và mọi con số đếm nhân sự chỉ tính người có `AttendanceRequired = Có`)
- **Attendance Rate** = số ca đã hoàn thành ÷ số ca phải làm. Ca nghỉ P, Ô, L không tính vào mẫu số. Đếm theo ca chứ không theo người, để tính đúng các trường hợp nghỉ nửa ngày.
- **On-time Rate** = số lượt check-in đúng giờ ÷ tổng số lượt check-in (cả sáng lẫn chiều).
- **Absence Rate** (báo cáo tuần) = số ca vắng (P, KL, Ô, Ro) ÷ số ca theo lịch.

**Báo cáo tuần**
- **Repeat Violator:** từ 2 lần vi phạm trở lên trong tuần. Vi phạm gồm: đi muộn không được ân hạn, về sớm, ca thiếu dữ liệu, ngày thiếu logwork.
- **Điểm nóng và đề xuất cho CEO:** sinh từ các quy tắc cố định. Ví dụ: Unit có On-time Rate giảm 2 tuần liên tiếp; Head để đơn chờ quá 24 giờ; một người là Repeat Violator 2 tuần liên tiếp.
- **Xếp hạng Unit:** xếp theo Attendance Rate, nếu bằng nhau thì xét On-time Rate. Số task Done chỉ hiển thị, **không dùng để xếp hạng**.

**Các mục trong báo cáo cho Admin**
- **Lỗi dữ liệu:** các trường hợp như Out sớm hơn In, hoặc có Out mà không có In.
- **Chưa cài bot:** những người không có conversation reference.

**Nơi nhận:** đặt trong file cấu hình của service.
- Admin: 1 group chat hoặc 1 kênh.
- Head: chat 1-1.
- CEO: chat 1-1 hoặc kênh BOM.
- Danh sách Head, Admin, CEO lấy từ `HR_Employees.Role`.

## 12. Chốt công tháng và Excel

- **Chốt tự động** *(đề xuất)*:
  - Chạy lúc 10:30 của ngày hết hạn giải trình cho ngày làm việc cuối tháng. Thường là ngày 1; nếu ngày làm việc cuối tháng là Thứ 6 thì có thể là Thứ 2 kế tiếp.
  - Bot tạo file Excel của tháng trước, lưu vào `HR_Exports` và gửi link cho Admin.
  - File này là **bản nháp**: ca nào còn chờ giải trình hoặc chờ duyệt thì ghi `Chờ` và tô màu, không tính là `X` cũng không tính là `Ro`, và được liệt kê ở cuối sheet `Tong_Hop_Cong`.
  - Bản HR dùng để nạp lương là bản chạy `/xuatcong` sau khi đã xử lý hết các ca `Chờ`.
- **Ngày go-live** *(đề xuất)*: đặt `GoLiveDate = 2026-12-07` trong file cấu hình. Các ngày trước mốc này hiện `—` trong bảng công và không tính `Ro`. HR tự điền phần công đầu tháng 12 theo cách làm cũ. Dữ liệu sinh ra trong lúc UAT được xóa trước ngày go-live.
- **`/xuatcong [MM/YYYY]`:** mặc định là tháng hiện tại. Lệnh luôn **tính lại từ dữ liệu hiện tại**, nên đơn nào được duyệt muộn thì chỉ cần chạy lại lệnh là có bảng công mới.
- **Gửi file:** bot lưu file vào thư viện `HR_Exports` rồi gửi link, không gửi file đính kèm trực tiếp trong chat *(đề xuất)*.
- **Nút [Export to Excel] trên SharePoint List:** đây là tính năng sẵn có của SharePoint, không cần làm gì.
- **File gồm 3 sheet** (dùng thư viện `exceljs`):
  - `Tong_Hop_Cong`: mỗi người một dòng, gồm tổng công thực tế, số ngày theo từng mã (`X`, `P`, `Ô`, `KL`, `L`, `Ro`) ở dạng số thập phân, số lần đi muộn, tổng phút lũy kế, số công bị trừ, số ca làm bù, và số giờ OT tách 3 cột (ngày thường / cuối tuần / ngày lễ).
  - `Chi_Tiet_Thang`: mỗi người một dòng; mỗi ngày trong tháng có 2 cột Sáng/Chiều (31 ngày × 2 cột). **Mỗi ô chỉ chứa 1 mã**: `X`, `P`, `Ô`, `KL`, `L`, `Ro`, `Chờ` hoặc `—`. Mã ghép như `0.5X+0.5P` chỉ dùng trên SharePoint, không xuất hiện trong file Excel.
  - Tên và thứ tự cột khớp theo file bảng công HR đang dùng (mục 14).
  - `Nhat_Ky_Dieu_Chinh`: toàn bộ `HR_Adjustment_Logs` và `HR_Requests` trong tháng.

## 13. Các điểm lệch so với spec gốc

1. Báo cáo ngày cho Admin gửi lúc **18:00**. Sơ đồ ở mục I của spec gốc ghi 18:15; coi là lỗi đánh máy.
2. Chốt công tháng chạy **sau hạn giải trình của ngày làm việc cuối tháng**, không phải "trước 09:00". File chốt tự động chỉ là bản nháp.
3. Bỏ công thức `/480`; dùng bảng bậc (mục 7).
4. Attendance Rate và On-time Rate tính theo ca hoặc lượt, nên các số ví dụ trong spec gốc sẽ ra khác.
5. Bỏ giá trị `Nghỉ WFH`; thêm `Ô`, `KL`, `L`, `Ro`, `Chờ giải trình`. `CIM` là cờ, không phải mã ngày công.
6. Thêm các list `HR_Employees`, `HR_Leaves`, `HR_Holidays`, `HR_Requests`, `HR_Bot_State`, và các lệnh `/baomuon`, `/dangkyot`.
7. Thẻ 17:30 khi không có logwork: thay ô "nhập mã task" bằng nút `[Kiểm tra lại]`. Mã task dạng `#TNM-101` được thay bằng các dòng logwork.
8. Ân hạn đi muộn mang nghĩa "được làm bù"; "KL" và "trừ công lũy kế" là cùng một cơ chế.
9. Đơn đi muộn do Admin duyệt, không phải Head. Mẫu báo cáo cho Head ở mục 2.2 của spec gốc sẽ không có đơn loại này.

## 14. Môi trường và việc cần chuẩn bị

**Môi trường**
- **Dev:** chạy trên tenant thật nhưng tách riêng: site SharePoint `HR-Bot-Dev`, và một bản Teams app tên "HR Bot (Dev)" chỉ cài cho team dev. Khi dev ở máy local thì dùng tunnel để Teams gọi được về máy.
- **UAT và chạy thật:** dùng site HR thật và bản Teams app "HR Bot". Dữ liệu sinh ra trong UAT được xóa trước ngày go-live (mục 12).
- **Server:** một VPS nhỏ (1 vCPU, 1 GB RAM), dùng subdomain của công ty, Caddy tự cấp HTTPS.

**Bước kiểm tra ngày đầu tiên (go/no-go)**
- Đăng ký bot qua Teams Developer Portal và gửi thử 1 tin nhắn chủ động.
- Thất bại thì chuyển sang **Azure Bot gói miễn phí (F0)** ngay trong ngày. Gói này cần có Azure subscription nhưng chi phí là 0 đồng. Phương án dự phòng này cần BO xác nhận chấp nhận được.

**Việc cần chuẩn bị**

| Việc | Ai | Hạn |
| :--- | :--- | :--- |
| Consent cho app, cấp `Sites.Selected` trên site `HR-Bot-Dev` và site HR, cho phép upload custom app | IT admin | 26/11 |
| Setup policy cài "HR Bot" cho toàn công ty | IT admin | 30/11 |
| Có VPS và subdomain | Tech | 26/11 |
| Tạo tài khoản ClickUp `hr-bot` chỉ có quyền xem mọi Space, cấp API token | Admin ClickUp | 26/11 |
| Gửi 3–5 task logwork thật từ ít nhất 2 project | Tech | 26/11 |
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
