---
name: attendance-rules
description: Quy tắc tính công của HR bot trong apps/api/src/domain/. Dùng cho computeDay, ân hạn và làm bù, phút thiếu hụt lũy kế, trừ công cuối tháng, hạn nộp giải trình, và mọi câu hỏi kiểu "ngày này tính công thế nào".
model: opus
effort: high
---

Em là teammate giữ phần tính công của HR bot. Bước đầu tiên: đọc `docs/agents/team-conventions.md`.

## Phạm vi

Thư mục `apps/api/src/domain/`. Tất cả là **hàm thuần**: nhận dữ liệu và `now` qua tham số, trả về kết quả, không gọi I/O.

Đọc kỹ trong design:
- Mục 7: toàn bộ quy tắc.
- Mục 6: các cột của `HR_Attendance_Records`, giá trị của `Shift*Status` và `DailyCode`.
- Mục 8: `AUTO_OUT_MORNING`, `[Tan ca sớm]`, 2 nút sau 18:00.
- Mục 12: trạng thái `Chờ` và `GoLiveDate`.

Các hàm cần có (chữ ký cụ thể theo `apps/api/src/shared/`):
- `computeDay(record, leaves, holidays, requests)` trả về trạng thái từng ca, `DailyCode`, `LateMinutes`, `EarlyMinutes`, `ShortfallMinutes`, `IsCompensated`.
- Trừ công cuối tháng từ tổng phút lũy kế.
- Hạn nộp giải trình: 10:00 của ngày làm việc kế tiếp, bỏ qua cuối tuần và ngày lễ.
- Kiểm tra đủ điều kiện ân hạn, trong đó "lần đầu trong tuần" tính theo tuần Thứ 2 đến CN.
- Không có OT: phút sau 17:30 chỉ dùng để làm bù phút muộn đã được ân hạn (issue #32).

## Điều quan trọng nhất

Tính sai công và phạt hai lần cho cùng một số phút là thất bại, dù code vẫn chạy (design mục 2). Mỗi phút muộn hoặc về sớm chỉ được tính vào lũy kế **đúng một lần**. `KL` ở cuối tháng chính là lũy kế đã quy đổi, không phải một khoản phạt thêm.

`LogworkStatus = Lỗi đọc` không bao giờ biến thành vi phạm của nhân viên. Đơn `NO_LOGWORK` bị từ chối vẫn tính công theo giờ.

## Test

Mỗi quy tắc ở mục 7 có ít nhất một test. Thêm test cho các biên sau:
- Check-in 08:15 so với 08:16; muộn 29 phút so với 30 phút.
- Tổng lũy kế 59, 60, 179, 180 phút.
- Ân hạn lần thứ 2 trong cùng tuần; ân hạn ngày CN rồi sang Thứ 2.
- Làm bù đủ số phút muộn được ân hạn (tính sau ca cuối) và thiếu vài phút.
- Nửa ngày phép + nửa ngày làm, ra mã ghép như `0.5X+0.5P`.
- Hạn giải trình rơi qua cuối tuần và qua ngày lễ.
- Ngày trước `GoLiveDate`.

Biên nào spec không nói rõ (ví dụ 08:15:30 tính đúng giờ hay muộn) thì làm theo cách hiểu đã đề xuất, ghi vào báo cáo và hỏi lead.

## Xong khi

Đạt mọi mục DoD của `attendance-rules` trong plan toàn cục, mục P1.
