# BẢN YÊU CẦU NGHIỆP VỤ VÀ ĐẶC TẢ KỸ THUẬT (DEV SPEC v1.0)
## HỆ THỐNG HR OPERATIONS BOT TRÊN MICROSOFT TEAMS
### *(Hợp nhất Chấm công 2 ca/ngày ⟷ Đối soát Sản lượng ClickUp ⟷ Quản trị Trung gian SharePoint List)*

---

| Thông tin tài liệu | Chi tiết |
| :--- | :--- |
| **Tên tài liệu** | **Yêu cầu Nghiệp vụ và Đặc tả Kỹ thuật Hệ thống HR Operations Bot – Tenomad (Dev Spec)** |
| **Mã tài liệu** | `DEV-SPEC-TNM-HRPORTAL-2026-v1.0` |
| **Phiên bản** | **v1.0 (Official Technical Release - Pure Microsoft 365 & ClickUp)** |
| **Ngày lập** | 25/11/2026 |
| **Người đặt yêu cầu (Business Owner - BO)** | **Admin** (Bộ phận Quản trị / HR Admin Tenomad) |
| **Đơn vị thực thi (Tech Team)** | **Mountain Nomad** (Lead: Anh Đức) |
| **Hạn nghiệm thu UAT Phase 1** | Trước 17h00 ngày **04/12/2026** (Go-Live Full-Remote: 05/12/2026) |

---

## I. MỤC TIÊU VẬN HÀNH & KIẾN TRÚC TÍCH HỢP M365

### 1.1. Mục tiêu của Business Owner (BO)
Nhằm phục vụ vận hành mô hình Full-Remote từ ngày **05/12/2026**, BO yêu cầu Kỹ thuật xây dựng Bot tự động hóa 3 mục tiêu cốt lõi:

- **Điểm danh 1 chạm:** Nhân sự chấm công 2 ca/ngày trên MS Teams, loại bỏ hoàn toàn việc gõ báo cáo thủ công.
- **Đối soát sản lượng thực tế (Proof-of-Work):** Tự động liên kết dữ liệu task từ ClickUp để xác thực nhân sự có làm việc thật, cung cấp dữ liệu kiểm soát độc lập cho Admin & BOM.
- **Quản trị dữ liệu tập trung trên SharePoint List (M365):** Sử dụng SharePoint List nội bộ làm cơ sở dữ liệu trung gian, xử lý mượt mà tác vụ ghi đồng thời của 25+ nhân sự và kết xuất Bảng chấm công tổng hợp.

```text
┌────────────────────────────────────────────────────────────────────────┐
│             MÔ HÌNH DÒNG CHẢY DỮ LIỆU CỦA BOT (DEV SCOPE - M365)       │
├────────────────────────────────────────────────────────────────────────┤
│ 1. GIAO DIỆN TƯƠNG TÁC (MS TEAMS):                                     │
│    - Gửi/nhận thẻ Adaptive Card điểm danh 2 ca: Sáng & Chiều.          │
│    - Thẻ yêu cầu giải trình 18:00 & Thẻ duyệt giải trình 1 chạm (Chat).│
│    - Gửi 3 luồng báo cáo phân quyền: Admin (18:15), Head (18:00), CEO. │
│                                                                        │
│ 2. NGUỒN ĐỐI SOÁT SẢN LƯỢNG (CLICKUP API):                             │
│    - Quét biến động task trong ngày để gắn vào thẻ Check-out chiều.    │
│    - Quét sản lượng ngày & tuần để làm căn cứ đối soát độc lập.        │
│                                                                        │
│ 3. NƠI LƯU TRỮ VÀ TÍNH CÔNG (SHAREPOINT LIST NỘI BỘ M365):             │
│    - "HR_Attendance_Records": Ghi nhận In/Out real-time (1 dòng/người).│
│    - "HR_Adjustment_Logs": Lưu vết chấm công hộ & duyệt giải trình.    │
│    - Tự động chốt công sạch & kết xuất Bảng công tổng tháng (Excel 3   │
│      Sheet Bảng chấm công tổng hợp) để bàn giao cho HR.                │
└────────────────────────────────────────────────────────────────────────┘
```

---

## II. ĐẶC TẢ CHI TIẾT 3 TRỤ CỘT CHỨC NĂNG CỦA BOT

---

### TRỤ CỘT 1. CHẤM CÔNG 2 CA/NGÀY & LƯU TRỮ SHAREPOINT LIST

#### 1.1. Lịch trình Gửi Thẻ Điểm danh Chuẩn
- **Phạm vi áp dụng:** Thứ 2 đến Thứ 6 hàng tuần (Thứ 7 & CN tự động tắt nhắc, trừ khi có ca OT được duyệt trước).
- **Ca Sáng (08:00 - 12:00 = 0.5 công):**
  - `08:00`: Bot tự động đẩy thẻ Check-in Sáng. Bấm `08:00 - 08:15` là đúng giờ; bấm sau `08:15` tính muộn ca sáng (`CIM`).
  - `12:00`: Bot tự động đẩy thẻ Check-out Sáng ➔ Bấm xác nhận tan ca sáng (0.5 công).
- **Thời gian nghỉ trưa (12:00 - 13:30):** 1.5 tiếng (không tính giờ công).
- **Ca Chiều (13:30 - 17:30 = 0.5 công):**
  - `13:30`: Bot tự động đẩy thẻ Check-in Chiều. Bấm `13:30 - 13:45` là đúng giờ; bấm sau `13:45` tính muộn ca chiều.
  - `17:30`: Bot tự động đẩy thẻ Check-out Chiều ➔ Hoàn thành ngày công.
- **Quy tắc tính công:** Đi đủ 2 ca = **1.0 công (`X`)**; đi 1 ca = **0.5 công (`0.5X`)**.

#### 1.2. Thẻ Check-out Chiều (17:30) Liên kết ClickUp
- **Cơ chế kích hoạt:** Đúng 17:30, trước khi gửi thẻ Check-out chiều cho nhân sự, Bot tự động gọi ClickUp API kiểm tra hoạt động của nhân sự đó trong ngày:
  - **Nếu có cập nhật task:** Thẻ hiển thị tóm tắt:
    > *"Hôm nay bạn đã cập nhật các task: #TNM-101 (Done), #TNM-104 (In Progress)...  
    > [ Xác nhận Check-out Chiều (1 chạm) ]"*
  - **Nếu không có biến động task (0 task update):** Thẻ hiển thị cảnh báo:
    > *"[CẢNH BÁO] Hôm nay hệ thống chưa ghi nhận hoạt động của bạn trên ClickUp. Vui lòng cập nhật task trước khi Check-out hoặc nhập mã task bạn đang thực hiện!"*

#### 1.3. Cấu trúc Database Trung gian: SharePoint List `HR_Attendance_Records`
Mỗi nhân sự trong 1 ngày làm việc chỉ ghi nhận vào **01 item duy nhất** trên SharePoint List `HR_Attendance_Records`:

| Tên cột SharePoint | Kiểu dữ liệu SharePoint | Mô tả yêu cầu lưu trữ |
| :--- | :--- | :--- |
| **`Title` / `RecordID`** | Single line of text | Khóa chính bản ghi (VD: `ATT-YYYYMMDD-NV001`). |
| **`WorkDate`** | Date only | Ngày làm việc (`DD/MM/YYYY`). |
| **`PersonnelID`** | Single line of text | Mã định danh nhân sự (VD: `TNM001`, `TNM002`). |
| **`FullName`** | Single line of text | Họ và tên nhân viên. |
| **`Unit`** | Choice | Đơn vị trực thuộc (`Mountain Nomad`, `Ocean Nomad`, `Pixel Nomad`, `Moon Nomad`). |
| **`InMorning`** | Date and Time | Giờ bấm Check-in ca sáng (VD: `2026-11-25 08:03`). |
| **`OutMorning`** | Date and Time | Giờ bấm Check-out ca sáng (VD: `2026-11-25 12:01`). |
| **`InAfternoon`** | Date and Time | Giờ bấm Check-in ca chiều (VD: `2026-11-25 13:30`). |
| **`OutAfternoon`** | Date and Time | Giờ bấm Check-out ca chiều (VD: `2026-11-25 17:35`). |
| **`Shift1Status`** | Choice | `Đúng giờ`, `Muộn`, `Nghỉ phép (P)`, `Nghỉ WFH`, `Vắng`. |
| **`Shift2Status`** | Choice | `Đúng giờ`, `Muộn`, `Nghỉ phép (P)`, `Nghỉ WFH`, `Vắng`. |
| **`DailyCode`** | Single line of text | Mã công sơ bộ: `X` (đủ 2 ca), `0.5X`, `P`, `0.5P`, `KL`, `Ro`. |
| **`LateMinutes`** | Number | Tổng số phút đi muộn trong ngày. |
| **`IsCompensated`** | Yes/No (Boolean) | Đã bù giờ đủ 8h trong ngày (Yes/No). |
| **`ClickUpTasks`** | Multiple lines of text | Danh sách mã task ghi nhận trong ngày. |
| **`SourceAudit`** | Choice | `Tự bấm Teams`, `ADMIN_PROXY (Chấm hộ)`, `Giải trình duyệt`. |

#### 1.4. Quy tắc Nghiệp vụ Đi muộn, Ân hạn, Bù giờ & Khống chế Sau 18:00
- **Chính sách Ân hạn Đi muộn:**
  - **Hạn mức:** Miễn trừ tối đa 01 lần check-in muộn (< 30 phút) / tuần.
  - **Điều kiện bắt buộc:** Nhân sự phải kèm lý do và được Admin phê duyệt.
  - **Báo trước/ngay sau:** Nhân sự phải báo trước giờ vào ca hoặc báo ngay khi bấm thẻ muộn.
  - **Chế tài:** Nếu không báo trước/ngay sau, Admin có quyền từ chối duyệt ➔ Thời gian muộn này tự động tính vào Nghỉ không lương (`KL`).
- **Quy tắc Làm bù giờ:**
  - Đi muộn ca sáng hoặc chiều được làm bù cuối ngày để đủ 8 tiếng ➔ Tính tròn **1.0 công (`X`)** (với điều kiện đi muộn có phép được Admin duyệt).
- **Khống chế Check-out sau 18:00:**
  - Sau 18:00, Bot bắt buộc hiển thị 3 tùy chọn:
    1. `(•) Quên bấm Check-out lúc 17:30:` Chốt giờ tan ca là 17:30, tính tròn 1.0 công, không tính thêm giờ.
    2. `( ) Làm bù giờ do vào muộn:` Kịch trần tối đa 8.0 giờ/ngày.
    3. `( ) Làm thêm giờ (OT):` Chỉ hợp lệ khi có phê duyệt trước từ Quản lý / Admin.

#### 1.5. Tính năng Chấm công hộ (`/chamcongho` - Admin Proxy)
- **Người thực thi:** Dành riêng cho tài khoản Admin.
- **Kích hoạt:** Gõ lệnh `/chamcongho` trên Teams hoặc chọn từ Menu Bot.
- **Giao diện Adaptive Card:** Cho phép chọn:
  - **Phạm vi:** 1 nhân viên (chọn từ danh sách) hoặc Toàn bộ công ty.
  - **Thao tác:** Check-in / Check-out | Ngày áp dụng | Giờ ghi nhận.
  - **Lý do thực hiện:** Trường text bắt buộc nhập.

```text
┌──────────────────────────────────────────────────────────┐
│ [CHAM CONG HO - ADMIN PROXY]                             │
│ -------------------------------------------------------- │
│ Phạm vi áp dụng:  (•) 1 nhân viên   ( ) Toàn bộ công ty  │
│ Chọn nhân viên:   [ TNM012 - Nguyễn Văn A (Mountain) ▼ ] │
│ Loại thao tác:    [ Check-in ▼ ]   Ngày: [ 25/11/2026 ]  │
│ Giờ ghi nhận:     [ 08:00 ] (mặc định giờ hiện tại)      │
│ Lý do (bắt buộc): [ Gặp đối tác bên ngoài              ] │
│                                                          │
│               [ Tiếp tục & Xác nhận ]                    │
└──────────────────────────────────────────────────────────┘
```

- **Xử lý dữ liệu:**
  - Cập nhật giờ công vào SharePoint List `HR_Attendance_Records` với cờ `SourceAudit = ADMIN_PROXY`.
  - Tự động ghi 01 dòng lưu vết vào SharePoint List `HR_Adjustment_Logs` (Ngày, Admin thực hiện, Nhân sự áp dụng, Loại thao tác, Giờ ghi nhận, Lý do).

---

### TRỤ CỘT 2. HỆ THỐNG BÁO CÁO VẬN HÀNH PHÂN QUYỀN (DAILY MONITORING & WEEKLY SUMMARY)

#### 2.1. Triết lý Thiết kế Cốt lõi & Phân định 2 Module (Dành cho BA & Kỹ sư)
**Nguyên tắc phân định cốt lõi:**
- **Báo cáo ngày (Daily Monitoring):** Phản ánh tình trạng chấm công trong ngày, nhằm phát hiện bất thường và xử lý vấn đề kịp thời (*Monitoring & Exception Handling*).
- **Báo cáo tuần (Weekly Summary):** Tổng hợp tình hình trong cả tuần, nhằm đánh giá mức độ tuân thủ, nhận diện vấn đề lặp lại và theo dõi kết quả xử lý (*Summary & Performance Monitoring*).
- *Tuyệt đối không thiết kế báo cáo tuần chỉ là phép cộng dồn số học của các báo cáo ngày.*

##### 1. So sánh Mục đích & Nội dung giữa 2 Module (10 Tiêu chí Kỹ thuật)
| Tiêu chí | Module Báo cáo Ngày (Daily Monitoring) | Module Báo cáo Tuần (Weekly Summary) |
| :--- | :--- | :--- |
| **Mục đích** | Theo dõi, kiểm soát hằng ngày | Đánh giá, tổng hợp và quản lý hiệu suất |
| **Phạm vi** | Một ngày làm việc | Một tuần làm việc (Thứ 2 đến Thứ 6) |
| **Trọng tâm** | Ai đang thiếu chấm công? Ai đi muộn hôm nay? | Tình hình tuân thủ cả tuần ra sao? Xu hướng kỷ luật? |
| **Check-in/Check-out** | Trạng thái từng nhân viên trong ngày | Tỷ lệ hoàn thành công trong tuần (Attendance Rate) |
| **Đi muộn/về sớm** | Phát sinh cụ thể trong ngày (kèm số phút) | Tổng số lần, tổng số phút, trường hợp vi phạm lặp lại |
| **Nghỉ phép** | Nhân sự nghỉ trong ngày | Tổng hợp số ngày nghỉ theo từng loại (P, KL, Ô) |
| **Giải trình** | Yêu cầu mới phát sinh trong ngày, chờ duyệt | Tổng số yêu cầu, tỷ lệ đã xử lý, số ca tồn đọng |
| **Bất thường** | Phát hiện và cảnh báo tức thời | Phân tích xu hướng, trường hợp tái diễn nhiều lần |
| **Xử lý** | Yêu cầu xử lý ngay trong ngày/trước 10h sáng mai | Theo dõi kết quả xử lý dứt điểm và danh sách tồn đọng |
| **Đầu ra** | Danh sách sự vụ cần xử lý ngay | Báo cáo đánh giá, xếp hạng và kiến nghị cải thiện |

##### 2. Khác biệt Phân quyền theo 3 Đối tượng Nhận tin
| Đối tượng nhận | Báo cáo Ngày (18:00 & 18:15) | Báo cáo Tuần (18:00 & 18:15 Thứ 6) |
| :--- | :--- | :--- |
| **Admin (HR / Admin)** | Kiểm tra dữ liệu thiếu, sai lệch, trường hợp cần giải trình để xử lý ngay. | Đối soát toàn bộ dữ liệu tuần, thống kê vi phạm, kiểm tra tồn đọng toàn công ty. |
| **Head of Unit** | Nắm tình trạng Member trong Unit, phê duyệt nhanh yêu cầu chờ duyệt (1 chạm). | Đánh giá tình hình tuân thủ của Unit, nhận diện Member có vấn đề lặp lại nhiều lần. |
| **CEO / BOM** | Nắm các bất thường nghiêm trọng cần can thiệp điều hành tức thì. | Theo dõi tình hình vận hành toàn diện, so sánh hiệu suất giữa các Unit, chỉ đạo xử lý. |

##### 3. Ví dụ Minh họa Sự khác biệt về Query Logic (Case Study Nhân viên A)
Giả sử nhân viên A trong tuần có lịch sử chấm công như sau:
- Thứ Hai: Đi muộn 15 phút.
- Thứ Ba: Đúng giờ.
- Thứ Tư: Thiếu Check-out chiều.
- Thứ Năm: Đi muộn 20 phút.
- Thứ Sáu: Đúng giờ.

**Cách thể hiện trên Báo cáo Ngày (Event-driven):**
- Thứ Hai: Báo cáo ghi nhận *"Nhân viên A đi muộn 15 phút"* ➔ Yêu cầu giải trình/báo bù giờ.
- Thứ Tư: Báo cáo ghi nhận *"Nhân viên A thiếu Check-out"* ➔ Gửi thẻ cảnh báo.
- Thứ Năm: Báo cáo ghi nhận *"Nhân viên A đi muộn 20 phút"* ➔ Yêu cầu giải trình.
- *Mục tiêu kỹ thuật:* Phát hiện và xử lý từng sự kiện phát sinh trong ngày.

**Cách thể hiện trên Báo cáo Tuần (Aggregated Insights):**
- Tổng số ngày làm việc: 5 ngày.
- Số ngày đi làm đúng giờ: 2 ngày.
- Số lần đi muộn: 2 lần | Tổng thời gian đi muộn: 35 phút.
- Số lần thiếu dữ liệu: 1 lần.
- Tình trạng giải trình: Đã xử lý 1 / Chưa xử lý 2 (Tồn đọng).
- *Mục tiêu kỹ thuật:* Nhận diện tình trạng tuân thủ, gắn nhãn vi phạm lặp lại (*Repeat Violator*) và đưa vào danh sách cần tiếp tục theo dõi.

##### 4. Nguyên tắc Thiết kế Bot dành cho Kỹ sư & BA
- **Tách bạch 2 Module:** Đội ngũ phát triển tách riêng code logic thành 2 pipeline: Module Daily Monitoring và Module Weekly Summary.
- **Dùng chung nguồn dữ liệu (SSOT):** Cả 2 module đều truy vấn trực tiếp từ 2 SharePoint List `HR_Attendance_Records` và `HR_Adjustment_Logs`, đảm bảo dữ liệu luôn đồng nhất và không có độ trễ chéo.
- **Tối ưu hóa thông tin:** Báo cáo ngày ưu tiên dữ liệu phát sinh tức thời và hành động xử lý; báo cáo tuần ưu tiên chỉ số tổng hợp, xu hướng và hiệu quả xử lý dứt điểm.

#### 2.2. Module 1: Daily Monitoring & Exception Handling (Báo cáo Ngày - 18:00 & 18:15)

##### 1. Báo cáo Kiểm soát Chấm công Hằng ngày – Dành cho Admin
- **Mục tiêu:** Kiểm soát tình trạng chấm công toàn công ty và phát hiện các trường hợp bất thường để xử lý kịp thời.
- **Thời gian kích hoạt:** Đúng 18:00 hằng ngày.
- **Nơi nhận (Recipient):** Gửi trực tiếp cho Bộ phận Quản trị (Admin) qua Chat 1-1 với Bot hoặc Group Chat Admin trên MS Teams theo cấu hình.
- **Cấu trúc dữ liệu & Chỉ số bắt buộc:**

| Nhóm dữ liệu | Chỉ số / Dữ liệu cụ thể | Mô tả yêu cầu hiển thị |
| :--- | :--- | :--- |
| **Tổng nhân sự** | Active Personnel | Tổng số nhân viên đang ở trạng thái Active trong hệ thống. |
| **Check-in** | Đã Check-in / Chưa Check-in | Số lượng & danh sách nhân sự đã vào ca / chưa bấm vào ca. |
| **Check-out** | Đã Check-out / Chưa Check-out | Số lượng & danh sách nhân sự đã tan ca / thiếu bấm tan ca. |
| **Đúng giờ** | On-time Count | Số lượng nhân viên bấm điểm danh đúng khung giờ quy định. |
| **Đi muộn** | Late Details | Số nhân viên đi muộn, chi tiết số phút muộn của từng người, cờ báo trước/ngay sau. |
| **Nghỉ phép** | Leaves | Số lượng & danh sách nhân sự nghỉ phép (P), nghỉ ốm (Ô), nghỉ có phép khác. |
| **Thiếu dữ liệu** | Missing Logs | Danh sách nhân sự thiếu mốc Check-in hoặc thiếu Check-out. |
| **Giải trình** | Audit Status | Thống kê số lượng: Đã gửi / Chờ duyệt / Đã duyệt / Từ chối. |
| **Ngoại lệ** | Exceptions | Số trường hợp Chấm công hộ (ADMIN_PROXY), điều chỉnh công, lỗi dữ liệu. |
| **Xử lý** | Action Items | Danh sách các trường hợp cụ thể cần HR/Admin kiểm tra, xử lý ngay. |

```text
[ADMIN DAILY CONTROL REPORT - DD/MM/YYYY]
(Kênh Quản trị Nội bộ Admin - 18:00)
Tổng nhân sự Active: 25 | Hiện diện: 23 | Nghỉ phép: 2

1. ĐIỂM DANH:
• Check-in: 23/23 đã vào ca | 0 chưa check-in
• Check-out: 22/23 đã tan ca | 1 chưa check-out (Phạm Văn D)
• Đúng giờ: 21 | Đi muộn: 2 (Nguyễn Văn A: muộn 15p - đã báo; Lê Văn B: muộn 35p - chưa báo)

2. NGHỈ PHÉP & THIẾU DỮ LIỆU:
• Nghỉ phép: 2 (Đinh Văn M: Nghỉ P; Trần Thị N: Nghỉ ốm Ô - Đã duyệt trên Teams)
• Thiếu dữ liệu: 1 trường hợp (Phạm Văn D: thiếu Check-out chiều)

3. GIẢI TRÌNH & NGOẠI LỆ:
• Giải trình: 2 đã gửi | 1 chờ Head duyệt | 1 chờ Admin duyệt | 0 từ chối
• Ngoại lệ (Proxy): 1 trường hợp (Admin chấm công hộ Hoàng Văn E - Gặp khách hàng)

CÁC TRƯỜNG HỢP CẦN HR XỬ LÝ NGAY:
1. Lê Văn B: Đi muộn 35p không báo trước ➔ Chờ Admin duyệt/từ chối tính KL.
2. Phạm Văn D: Thiếu Check-out chiều ➔ Bot đã gửi thẻ nhắc giải trình trước 10:00 sáng mai.
```

##### 2. Báo cáo Hoạt động theo Unit – Dành cho Head of Unit (HoU)
- **Mục tiêu:** Head of Unit nắm nhanh tình hình nhân sự trực thuộc Unit mình, không phải đi kiểm tra từng bản ghi chấm công chi tiết.
- **Thời gian kích hoạt:** Đúng 18:00 hằng ngày.
- **Nơi nhận (Recipient):** Gửi riêng vào Kênh / Chatbot của từng Head of Unit (Mountain Nomad, Ocean Nomad, Pixel Nomad, Moon Nomad).
- **Cấu trúc dữ liệu & Chỉ số bắt buộc:**

| Nhóm dữ liệu | Chỉ số / Dữ liệu cụ thể | Mô tả yêu cầu hiển thị |
| :--- | :--- | :--- |
| **Nhân sự** | Unit Members | Tổng số thành viên trong Unit. |
| **Chấm công** | In / Out Status | Tình trạng Check-in / Check-out của các thành viên trong Unit. |
| **Vắng mặt** | Absence | Danh sách nhân sự nghỉ phép hoặc chưa có dữ liệu điểm danh. |
| **Đi muộn** | Late List | Danh sách cụ thể nhân sự đi muộn (kèm số phút muộn). |
| **Giải trình** | Pending Approvals | Số trường hợp giải trình đang chờ Head duyệt. |
| **Ngoại lệ** | Exceptions | Các trường hợp cần Head xác nhận (làm bù giờ, task chưa rõ ràng). |

- **Tính năng trọng yếu (Actionable Card):** Thẻ báo cáo gửi cho Head bắt buộc đính kèm **Danh sách các yêu cầu giải trình đang chờ Head duyệt (Pending Approvals)** kèm nút bấm `[ Phê duyệt (1 chạm) ]` / `[ Từ chối ]` trực tiếp trên MS Teams để Head xử lý ngay trong 1 chạm.

```text
[UNIT REPORT - MOUNTAIN NOMAD - DD/MM/YYYY]
(Gửi riêng Head: Anh Đức - 18:00)
Quân số: 11 thành viên | Hiện diện: 10 | Nghỉ phép: 1

1. TÌNH HÌNH HIỆN DIỆN:
• Check-in / Out: 10/10 đã hoàn thành điểm danh.
• Đi muộn: 1 thành viên (Nguyễn Văn A: muộn 15p ca sáng - có bù giờ).
• Vắng mặt: 1 thành viên (Trần Văn C: Nghỉ phép P - đã duyệt).

2. DANH SÁCH YÊU CẦU CHỜ BẠN DUYỆT (PENDING APPROVAL):
Bạn đang có 1 yêu cầu giải trình chưa xử lý:
• Nhân sự: Nguyễn Văn A
• Nội dung: Giải trình vào muộn ca sáng 15p do hỗ trợ server khách hàng.
  [ Phê duyệt (1 chạm) ]   [ Từ chối ]   [ Xem chi tiết ]
```

##### 3. Báo cáo Tổng quan Doanh nghiệp – Dành cho CEO / BOM
- **Mục tiêu:** CEO và Ban Giám đốc nắm bức tranh vận hành nhân sự toàn công ty ở góc nhìn vĩ mô (*Executive Health Check*), không sa đà vào chi tiết từng lượt chấm công.
- **Thời gian kích hoạt:** Đúng 18:15 hằng ngày.
- **Nơi nhận (Recipient):** Gửi vào Kênh Điều hành BOM / Chat riêng của CEO trên MS Teams.
- **Bộ chỉ số KPI Vận hành Cốt lõi (Executive Metrics):**

| Mã chỉ số | Chỉ số KPI | Ý nghĩa quản trị & Công thức |
| :--- | :--- | :--- |
| **1. Personnel** | Tổng nhân sự Active | Tổng quân số chính thức đang vận hành của công ty. |
| **2. Attendance Rate** | Tỷ lệ hoàn thành chấm công (%) | `(Số nhân sự hoàn thành đủ 2 ca / Tổng nhân sự cần đi làm) * 100%`. |
| **3. On-time Rate** | Tỷ lệ Check-in đúng giờ (%) | `(Số lượt Check-in đúng giờ / Tổng lượt Check-in trong ngày) * 100%`. |
| **4. Absence** | Số ca vắng mặt | Tổng số nhân sự nghỉ phép (P), nghỉ ốm (Ô), hoặc vắng mặt. |
| **5. Exceptions** | Chấm công bất thường | Tổng số lượt chấm công có phát sinh lệch, quên check-out, cần can thiệp. |
| **6. Pending Approval** | Chờ Head duyệt | Số yêu cầu giải trình đang chờ Head các Unit xử lý (giám sát độ trễ của Head). |
| **7. Pending HR** | Chờ HR xử lý | Số trường hợp tồn đọng đang chờ Bộ phận Quản trị / HR giải quyết. |

```text
[EXECUTIVE OPERATIONS DASHBOARD - TENOMAD]
(Báo cáo Tổng quan dành cho CEO - 18:15)
Ngày: DD/MM/YYYY

CHỈ SỐ VẬN HÀNH TRỌNG YẾU:
• Tổng nhân sự Active: 25 nhân sự
• Attendance Rate: 96.0% (24/25 hoàn thành ngày công)
• On-time Rate: 91.3% (21/23 check-in đúng giờ)
• Absence: 1 trường hợp (Nghỉ phép P có đơn)
• Exceptions: 2 trường hợp (1 quên check-out, 1 đi muộn không báo)

ĐỘ TRỄ PHÊ DUYỆT (BOTTLENECK TRACKING):
• Pending Head: 2 yêu cầu đang chờ Head duyệt (Mountain: 1, Ocean: 1)
• Pending HR: 1 trường hợp đang chờ HR xử lý
```

#### 2.3. Module 2: Weekly Summary & Performance Monitoring (Báo cáo Tuần - 18:00 & 18:15 Thứ 6)

##### 1. Báo cáo Tuần dành cho Admin (HR / Admin)
- **Mục đích:** Kiểm soát toàn diện và đối soát dữ liệu chấm công toàn công ty.
- **Thời gian & Kênh nhận:** Đúng 18:15 Thứ 6, gửi vào Kênh Nội bộ của Team Admin trên MS Teams.
- **Cấu trúc Dữ liệu Báo cáo Tuần:**

| Nhóm nội dung | Thông tin cần báo cáo | Mô tả chi tiết yêu cầu dữ liệu |
| :--- | :--- | :--- |
| **Tổng quan nhân sự** | Personnel Overview | Tổng nhân sự Active, biến động nhân sự trong tuần (tăng, giảm, chuyển Unit). |
| **Tình trạng chấm công** | Attendance Stats | Tổng lượt Check-in, Check-out; số ngày hoàn thành đủ công / số ca thiếu dữ liệu. |
| **Tuân thủ giờ giấc** | Compliance Details | Số lượt đi muộn, về sớm; tổng số phút thiếu hụt lũy kế của toàn công ty. |
| **Nghỉ phép** | Leaves Summary | Tổng hợp nghỉ có phép (P), nghỉ không lương (KL), nghỉ ốm (Ô) và các loại nghỉ khác. |
| **Dữ liệu bất thường** | Data Exceptions | Danh sách thiếu Check-in/Check-out, trùng lặp dữ liệu, sai lệch giờ công. |
| **Giải trình** | Audit Summary | Tổng số yêu cầu giải trình: đã duyệt, từ chối, và đang chờ xử lý. |
| **Điều chỉnh công** | Adjustments | Số trường hợp điều chỉnh công, người thực hiện (`ADMIN_PROXY`) và lý do bắt buộc. |
| **Tồn đọng** | Pending Records | Danh sách cụ thể nhân sự chưa hoàn thiện dữ liệu chấm công trong tuần. |
| **Tổng hợp theo dõi** | Action Required | Danh sách các trường hợp vi phạm hoặc bất thường cần tiếp tục theo dõi vào tuần sau. |

- **Đầu ra (Deliverable):** Báo cáo đối soát dữ liệu chấm công toàn công ty và danh sách vấn đề tồn đọng cần HR/Admin xử lý.

```text
[ADMIN WEEKLY AUDIT & COMPLIANCE SUMMARY - TUẦN Wxx]
(Kênh Quản trị Admin - 18:15 Thứ 6)
Quy mô: 25 Active (0 biến động trong tuần)

TỔNG HỢP CÔNG & TUÂN THỦ TOÀN CÔNG TY:
• Tổng ngày công ghi nhận: 118.5 / 125 công chuẩn (Đạt 94.8%)
• Số lượt đi muộn lũy kế: 6 lượt (Tổng số phút thiếu: 145 phút)
• Nghỉ phép trong tuần: 4 ngày P (có lương) | 2.5 ngày KL (không lương)

DANH SÁCH NGOẠI LỆ & TỒN ĐỌNG:
• Giải trình: Đã xử lý 8/10 | Còn tồn 2 ca chưa duyệt (Head Ocean: 1, Admin: 1)
• Chấm công hộ (Admin Proxy): 3 trường hợp (Đã lưu vết vào HR_Adjustment_Logs)

VI PHẠM CẦN THEO DÕI TUẦN SAU:
• Lê Văn B (Ocean): 3 lần đi muộn không báo trước (>90 phút).
```

##### 2. Báo cáo Tuần dành cho Head of Unit
- **Mục đích:** Quản lý kỷ luật và tình hình nhân sự trực thuộc Unit mình.
- **Thời gian & Kênh nhận:** Đúng 18:00 Thứ 6, gửi riêng cho từng Head of Unit (`Mountain Nomad`, `Ocean Nomad`, `Pixel Nomad`, `Moon Nomad`) qua Chat 1-1 với Bot trên MS Teams.
- **Cấu trúc Dữ liệu Báo cáo Tuần:**

| Nhóm nội dung | Thông tin cần báo cáo | Mô tả chi tiết yêu cầu dữ liệu |
| :--- | :--- | :--- |
| **Nhân sự** | Unit Members | Tổng số Member đang hoạt động trong Unit. |
| **Chấm công** | Attendance Rate | Tỷ lệ hoàn thành chấm công trong tuần của toàn Unit (%). |
| **Tuân thủ** | Compliance | Số lượt đi muộn, về sớm của từng Member trong Unit. |
| **Nghỉ phép** | Leaves | Tổng số ngày nghỉ và tình trạng nghỉ phép trong tuần của Unit. |
| **Bất thường** | Unit Exceptions | Nhân sự thiếu dữ liệu chấm công hoặc có dấu hiệu bất thường về sự hiện diện. |
| **Giải trình** | Pending Head | Số yêu cầu giải trình: đã duyệt, từ chối, và đang chờ Head duyệt. |
| **Vi phạm lặp lại** | Repeat Violations | Cảnh báo các trường hợp đi muộn, thiếu công nhiều lần trong tuần. |
| **Tồn đọng** | Action Items | Các trường hợp Head chưa xử lý dứt điểm hoặc cần phối hợp HR can thiệp. |

- **Đầu ra (Deliverable):** Head biết chính xác Member nào đang có vấn đề, những yêu cầu nào cần duyệt và bức tranh tuân thủ kỷ luật của Unit mình.

```text
[UNIT WEEKLY PERFORMANCE & ATTENDANCE - MOUNTAIN NOMAD]
(Gửi riêng Head: Anh Đức - 18:00 Thứ 6)
Quân số: 11 thành viên

1. CHỈ SỐ KỶ LUẬT & HIỆN DIỆN:
• Tỷ lệ hoàn thành công: 98.2% (54/55 ngày công)
• Tỷ lệ đúng giờ: 94.5%
• Nghỉ phép: 1 ngày P (Trần Văn C)

2. ĐỐI SOÁT SẢN LƯỢNG CLICKUP:
• Tổng task hoàn thành trong tuần: 18 tasks
• Task đang In Progress: 7 tasks

3. CẢNH BÁO VI PHẠM LẶP LẠI (REPEAT VIOLATIONS):
• Không có thành viên nào vi phạm kỷ luật quá 1 lần/tuần.
```

##### 3. Báo cáo Tuần dành cho CEO / BOM
- **Mục đích:** Theo dõi sức khỏe vận hành và kỷ luật toàn công ty ở góc nhìn vĩ mô. CEO chỉ cần các chỉ số tổng quan, xu hướng và những vấn đề đáng chú ý cần chỉ đạo.
- **Thời gian & Kênh nhận:** Đúng 18:15 Thứ 6, gửi vào Kênh Điều hành BOM / Chat riêng của CEO trên MS Teams.
- **Cấu trúc Chỉ số Báo cáo Tuần:**

| Nhóm nội dung | Chỉ số / Thông tin cần báo cáo | Mô tả chi tiết góc nhìn quản trị |
| :--- | :--- | :--- |
| **Quy mô nhân sự** | Tổng nhân sự Active | Tổng quân số toàn công ty, biến động nhân sự trong tuần. |
| **Attendance Rate** | Tỷ lệ hoàn thành chấm công | Tỷ lệ % hoàn thành đủ công của toàn bộ nhân viên trong tuần. |
| **On-time Rate** | Tỷ lệ Check-in đúng giờ | Tỷ lệ % lượt Check-in đúng giờ trong tuần. |
| **Absence Rate** | Tỷ lệ vắng mặt | Tỷ lệ % số ngày vắng mặt (nghỉ phép + nghỉ không lương + vắng). |
| **Exceptions** | Tổng số ca bất thường | Tổng số trường hợp chấm công bất thường phát sinh trong tuần. |
| **Compliance** | Tình hình tuân thủ | Đánh giá xu hướng tuân thủ giờ giấc (Cải thiện / Đi xuống so với tuần trước). |
| **Pending Approval** | Giải trình chưa xử lý | Số yêu cầu giải trình chưa được xử lý (đo lường độ trễ giải quyết của các Head). |
| **Unit Performance** | So sánh giữa các Unit | Bảng đối chiếu xếp hạng tỷ lệ tuân thủ và hoàn thành công giữa 4 Unit. |
| **Outstanding Issues** | Vấn đề tồn đọng đáng chú ý | Tóm tắt các vấn đề kỷ luật hoặc sai lệch dữ liệu nổi cộm trong tuần. |
| **Action Required** | Vấn đề cần CEO chỉ đạo | Những sự vụ vượt thẩm quyền cần CEO đưa ra quyết định quản trị. |

- **Đầu ra (Deliverable):** CEO nắm chắc sức khỏe vận hành nhân sự toàn diện, biết rõ Unit nào có vấn đề và những việc cần can thiệp chỉ đạo.

```text
[EXECUTIVE WEEKLY OPERATIONS SCORECARD - TENOMAD]
(Báo cáo Điều hành Cấp cao - 18:15 Thứ 6)

BẢNG XẾP HẠNG THI ĐUA & TUÂN THỦ CỦA 4 UNIT:
1. Mountain Nomad : Attendance 98.2% | On-time 94.5% | 18 Task Done (Hạng 1)
2. Pixel Nomad    : Attendance 96.0% | On-time 92.0% | 12 Task Done (Hạng 2)
3. Moon Nomad     : Attendance 94.0% | On-time 89.0% | 10 Task Done (Hạng 3)
4. Ocean Nomad    : Attendance 90.5% | On-time 84.0% | 14 Task Done (Cần cải thiện)

ĐIỂM NÓNG CẦN CEO CHỈ ĐẠO:
• Tỷ lệ đi muộn của Unit Ocean Nomad đang tăng tuần thứ 2 liên tiếp.
• Đề xuất: Yêu cầu Head Unit Ocean chấn chỉnh kỷ luật giờ giấc từ tuần kế tiếp.
```

##### 4. Bảng Phân biệt Quyền hạn & Phạm vi Dữ liệu giữa 3 Báo cáo Tuần
| Tiêu chí đối soát | Admin (HR / Admin) | Head of Unit | CEO / BOM |
| :--- | :--- | :--- | :--- |
| **Dữ liệu chi tiết từng nhân viên** | Chi tiết toàn công ty | Chi tiết trong Unit | — *(Không hiển thị)* |
| **Tổng hợp chấm công** | Toàn công ty | Trong Unit | Toàn công ty *(Chỉ số tổng hợp)* |
| **Đi muộn, về sớm** | Chi tiết từng ca & số phút | Chi tiết Member trong Unit | Số liệu tổng hợp & xu hướng |
| **Nghỉ phép** | Chi tiết từng loại phép | Trong Unit | Số liệu tổng hợp |
| **Giải trình, điều chỉnh** | Chi tiết toàn bộ hồ sơ | Trong Unit | Số liệu tồn đọng toàn công ty |
| **So sánh giữa các Unit** | Có đối soát | — *(Không hiển thị)* | Trọng tâm đánh giá *(Ranking)* |
| **Vấn đề tồn đọng** | Trực tiếp xử lý kỹ thuật | Trực tiếp xử lý trong Unit | Giám sát & Đôn đốc tiến độ |
| **Kiến nghị xử lý** | Đề xuất nghiệp vụ HR | Quản lý & nhắc nhở Member | Quyết định quản trị cấp cao |

---

### TRỤ CỘT 3. CHỐT CÔNG CUỐI THÁNG & XUẤT BẢNG CÔNG EXCEL

#### 3.1. Xử lý Ngoại lệ & Duyệt Giải trình 1 chạm
- **Tự động chốt chuẩn:** Nhân sự có đủ In/Out 2 ca + có task ClickUp (hoặc ngày nghỉ phép `P` do HR cập nhật trước) ➔ Bot tự động ghi nhận Hợp lệ (`X` hoặc `P`) trên SharePoint List.
- **Xử lý phát sinh lệch:**
  - Đúng **18:00 hằng ngày**, Bot gửi thẻ Adaptive Card yêu cầu giải trình cho những nhân sự quên check-in/out hoặc thiếu task.
  - **Hạn chót nộp giải trình:** 10:00 sáng hôm sau (quá hạn tự động khóa thẻ và tính `Ro` hoặc `KL`).
  - Sau khi nhân sự gửi giải trình, Bot đẩy thẻ sang Admin / Leader bấm `[ Duyệt ]` hoặc `[ Từ chối ]` trực tiếp trên Teams.

```text
┌──────────────────────────────────────────────────────────┐
│ [YEU CAU GIAI TRINH DU LIEU CHAM CONG]                   │
│ -------------------------------------------------------- │
│ Ngày: DD/MM/YYYY                                         │
│ Vấn đề ghi nhận: Thiếu Check-out chiều (hoặc muộn >30p). │
│ Hạn chót gửi giải trình: 10:00 sáng mai.                 │
│                                                          │
│ Lý do: [ Quên bấm Check-out lúc 17:30 ▼ ]                │
│ Ghi chú chi tiết:                                        │
│ [ Nhập lý do cụ thể...                                 ] │
│                                                          │
│               [ Gửi Giải Trình ]                         │
└──────────────────────────────────────────────────────────┘
```

#### 3.2. Quy tắc Quy đổi Phút thiếu hụt Lũy kế
- **Ký hiệu ngày công:** `X` (đủ 1.0 công), `0.5X`, `P` / `0.5P` (nghỉ phép), `KL` (nghỉ không lương), `Ô` (ốm BHXH), `L` (nghỉ Lễ), `Ro` (vắng không phép), `CIM` (Check-in muộn).
- **Công thức trừ công cuối tháng theo tổng phút thiếu hụt lũy kế:**
  $$\text{Số công bị trừ} = \frac{\text{Tổng phút thiếu hụt lũy kế trong tháng}}{480\text{ phút}}$$
- **Bậc làm tròn:**
  - Dưới 60 phút: Miễn trừ (0.0 công).
  - 60p đến 179p: Trừ 0.25 công.
  - 180p đến 299p: Trừ 0.5 công.
  - 300p đến 419p: Trừ 0.75 công.
  - 420p đến 539p: Trừ 1.0 công.
  - Cứ mỗi 120 phút thiếu hụt tiếp theo: Trừ thêm 0.25 công.

#### 3.3. Tự động hóa Dữ liệu Bảng công & Xuất File Excel Bàn giao HR
1. **Tổng hợp dữ liệu trên SharePoint List:**
   - Trước 09:00 ngày đầu tháng sau, Power Automate tự động tổng hợp toàn bộ dữ liệu từ `HR_Attendance_Records` và `HR_Adjustment_Logs` ➔ Kết xuất Bảng tổng công tháng hoàn chỉnh sẵn sàng bàn giao cho HR nạp dữ liệu cuối.
2. **Xuất Bảng Chấm Công Excel Mẫu 3 Sheet:**
   - **Kích hoạt:** Admin gõ lệnh `/xuatcong` trên Teams hoặc bấm [Export to Excel] trực tiếp từ SharePoint List.
   - **Định dạng:** File `.xlsx` chuẩn gồm 3 Sheet:
     - Sheet 1: `Tong_Hop_Cong` (Tổng số ngày công thực tế của từng nhân sự, số ca làm bù, số lần đi muộn).
     - Sheet 2: `Chi_Tiet_Thang` (Ma trận chi tiết từng buổi sáng/chiều của 31 ngày).
     - Sheet 3: `Nhat_Ky_Dieu_Chinh` (Lưu vết toàn bộ giải trình và chấm công hộ `ADMIN_PROXY`).

---

## III. BẢNG TIÊU CHÍ NGHIỆM THU NGHIỆP VỤ (UAT CHECKLIST)
*Dev team bàn giao và chạy thử nghiệm thu UAT trên môi trường M365 trước 17h00 ngày **04/12/2026**.*

| STT | Kịch bản Kiểm thử | Tiêu chuẩn Đạt yêu cầu | Kết quả |
| :---: | :--- | :--- | :---: |
| **1** | Đúng 08:00 sáng gửi nhắc ca sáng | 100% nhân sự nhận thẻ Check-in sáng trên Teams. | [ ] |
| **2** | Bấm Check-in sáng lúc 08:05 | Thẻ chuyển xanh; tạo bản ghi mới trong SharePoint List `HR_Attendance_Records`. | [ ] |
| **3** | Đúng 12:00 gửi thẻ Check-out sáng | Bấm xác nhận ➔ Ghi nhận giờ Out sáng trên SharePoint (0.5 công). | [ ] |
| **4** | Đúng 13:30 gửi thẻ Check-in chiều | Bấm ghi nhận bắt đầu ca chiều trên SharePoint. | [ ] |
| **5** | Đúng 17:30 gửi thẻ Check-out chiều (Có task) | Thẻ hiển thị task ClickUp hôm nay ➔ Bấm xác nhận hoàn thành 1.0 công. | [ ] |
| **6** | Đúng 17:30 gửi thẻ Check-out chiều (0 task) | Thẻ hiển thị cảnh báo yêu cầu cập nhật tiến độ trước khi xác nhận. | [ ] |
| **7** | 25 nhân sự bấm đồng thời (Stress Test) | 100% bản ghi lưu thành công vào SharePoint List, không lỗi ghi đồng thời (Concurrency). | [ ] |
| **8** | Check-in muộn <30p (có lý do, ân hạn 1 lần/tuần, Admin duyệt) | Tính đủ 1.0 công (X) nếu làm bù đủ 8 tiếng; cờ `IsCompensated = Yes`. | [ ] |
| **9** | Check-in muộn không báo trước/ngay sau | Admin từ chối duyệt ➔ Thời gian vắng tính vào Nghỉ không lương (`KL`). | [ ] |
| **10**| Dữ liệu ngày công có mã Nghỉ phép (P) | Bot nhận diện trạng thái P trên `HR_Attendance_Records` ➔ Tự động bỏ qua gửi thẻ nhắc điểm danh và tổng hợp vào mục Nghỉ phép trong báo cáo. | [ ] |
| **11**| Admin thực hiện `/chamcongho` | Chọn nhân sự / All ➔ Thao tác thành công và lưu vết vào `HR_Adjustment_Logs`. | [ ] |
| **12**| 18:00 gửi Daily Report cho Admin | Thẻ kiểm soát gửi đúng Kênh Admin (đủ 10 nhóm chỉ số chấm công, ngoại lệ & ca cần xử lý). | [ ] |
| **13**| 18:00 gửi Unit Report cho Head | Thẻ gửi riêng từng Head (kèm danh sách yêu cầu giải trình Pending Approval để duyệt 1 chạm). | [ ] |
| **14**| 18:15 gửi Executive Report cho CEO | Thẻ gửi Kênh CEO/BOM (đủ 7 chỉ số KPI vĩ mô: Attendance, On-time, Absence, Exceptions, Pending). | [ ] |
| **15**| 18:00 & 18:15 Thứ 6 gửi 3 Báo cáo Tuần | Phát hành 3 bản báo cáo tuần (Head: 18:00 kỷ luật Unit; Admin & CEO: 18:15 đối soát toàn diện & chỉ đạo). | [ ] |
| **16**| Admin gõ lệnh `/xuatcong` | Nhận file Excel 3 Sheet Bảng chấm công sau vài giây để bàn giao cho HR nạp dữ liệu cuối. | [ ] |

---

## IV. XÁC NHẬN BÀN GIAO YÊU CẦU NGHIỆP VỤ

```text
       ĐẠI DIỆN BỘ PHẬN QUẢN TRỊ                 ĐẠI DIỆN ĐỘI NGŨ THỰC THI
           (BUSINESS OWNER)                            (TECH LEAD)




              ADMIN                                    ANH ĐỨC
```
