# HR Bot

Chấm công 2 ca mỗi ngày qua Teams, kiểm tra logwork ClickUp, báo cáo và bảng công tháng cho Tenomad. Mỗi thuật ngữ ghi tên tiếng Việt dùng trong tài liệu, kèm tên tiếng Anh dùng trong code.

## Con người

**Admin** (`Admin`):
Role duyệt đơn `LATE_GRACE`, đơn của Head, chấm hộ và nhận báo cáo vận hành. Người làm HR mang role này.
_Avoid_: HR (khi nói về role), quản trị viên

**HR**:
Chức năng nhập và sửa dữ liệu nhân sự, nghỉ phép, ngày lễ trực tiếp trên SharePoint. Không phải một role.
_Avoid_: dùng "HR" để chỉ người duyệt đơn

**Head** (`Head`):
Role trưởng một Unit, duyệt đơn của các thành viên Unit đó. Mỗi Unit phải có đúng 1 Head đang hoạt động.
_Avoid_: leader, trưởng nhóm

**Unit**:
Một trong các đơn vị của công ty (Mountain, Ocean, Pixel, Moon Nomad). Member và Head bắt buộc thuộc 1 Unit; Admin và CEO có thể không thuộc Unit nào.
_Avoid_: team, phòng ban

## Chấm công

**Ca** (`Shift`):
Một nửa ngày làm việc (sáng hoặc chiều). Mỗi ca hợp lệ được 0.5 công.
_Avoid_: buổi, session

**Mốc** (`Punch`):
Một thời điểm In hoặc Out của một ca. Mỗi ngày có 4 mốc: In sáng, Out sáng, In chiều, Out chiều.
_Avoid_: lượt bấm, timestamp, check

**Ca đang mở** (`OpenShift`):
Ca mà khung giờ bấm mốc chưa đóng và chưa đủ mốc. Ca đang mở chưa có trạng thái. Đếm theo ca.
_Avoid_: thiếu dữ liệu (đó là ca đã đóng mà vẫn thiếu mốc), chưa check-out (đó là đếm theo người)

**Chưa check-out** (`checkOut.notYet`):
Người có ít nhất một ca đang mở đã có mốc In mà chưa có mốc Out. Đếm theo người; người đó có thể vẫn đang làm hoặc làm bù.
_Avoid_: ca đang mở (đó là đếm theo ca), thiếu mốc Out (đó là ca đã đóng)

**Nguồn mốc** (`SourceAudit`):
Cách một mốc được ghi: tự bấm, tự điền, giải trình được duyệt, hoặc chấm hộ. Một bản ghi chấm công mang tập các nguồn đã ghi mốc vào nó.
_Avoid_: audit, PunchSource

**Tự điền** (`AutoFill`):
Mốc do bot tự ghi theo quy tắc, không cần ai duyệt. Ví dụ: Out sáng 12:00 khi người đó quên bấm nhưng vẫn check-in chiều.
_Avoid_: auto punch

**Chấm hộ** (`ProxyPunch`):
Mốc do Admin ghi thay cho nhân viên, bắt buộc có lý do.
_Avoid_: ADMIN_PROXY (đó là giá trị lưu, không phải tên khái niệm)

## Vi phạm và trừ công

**Phút thiếu hụt** (`Shortfall`):
Số phút đi muộn và về sớm của một ngày bị tính vào lũy kế, sau khi đã trừ phần được ân hạn và làm bù.
_Avoid_: phút phạt, penalty

**Phút thiếu hụt lũy kế** (`MonthlyShortfall`):
Tổng phút thiếu hụt của mọi ngày trong tháng. Đây là con số tính ra, không phải một bộ đếm riêng.
_Avoid_: bộ đếm lũy kế, counter

**Ân hạn** (`Grace`):
Quyền được làm bù cuối ngày cho một lần đi muộn dưới 30 phút, khi Admin duyệt. Mỗi tuần tối đa 1 lần; đơn bị từ chối không tính là đã dùng.
_Avoid_: miễn trừ, tha muộn

**Báo trước** (`LateNotice`):
Lời nhân viên báo trước sẽ đi muộn ở một ca. Không cần duyệt và không tính là đã dùng ân hạn.
_Avoid_: xin phép muộn, đơn đi muộn

**Làm bù** (`Compensation`):
Ở lại sau giờ kết thúc ca cuối để bù phút muộn đã được ân hạn; chỉ tính phút làm sau giờ đó (design mục 7).
_Avoid_: bù giờ, OT (làm bù không phải OT)

**Giải trình** (`Explanation`):
Đơn nhân viên nộp để giải thích một ca thiếu mốc hoặc một ngày thiếu logwork.
_Avoid_: khiếu nại, appeal
