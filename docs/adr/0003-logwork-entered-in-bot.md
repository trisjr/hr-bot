---
status: proposed
---

# Logwork nhập thẳng vào bot, bỏ đọc ClickUp

Spec v1.0 lấy logwork từ ClickUp làm "Proof-of-Work độc lập", nhưng thực tế nhân viên chỉ tự khai văn bản tự do trong mô tả một task report mỗi tuần, và team không dùng ClickUp cho việc gì khác. Bot phải parse markdown nên sinh trạng thái `Lỗi đọc`, phụ thuộc token, giới hạn request và định dạng API của ClickUp. Ta cho nhân viên nhập logwork có cấu trúc (hạng mục, nội dung, trạng thái; không có giờ) trên site HR (màn Check-out chiều và trang Logwork), lưu ở database của bot. Logwork không khóa; ngày thiếu logwork vẫn do Admin xử lý như ADR 0001. Chờ BOM xác nhận việc bỏ tính "độc lập" của ClickUp.

## Consequences

- Cắt hẳn vào một ngày Thứ 2, không chạy song song. Ngày cũ giữ `LogworkStatus` và `ClickUpTasks` đã lưu, không import từ ClickUp.
- `Lỗi đọc` chỉ còn cho dữ liệu cũ; bỏ báo lỗi đọc lúc 18:00 và việc đọc lại ClickUp ở job cuối ngày. Bỏ `ClickUpUserId`, chỉ dựa vào `LogworkRequired`.
- Báo cáo tuần vẫn gộp dòng trùng hạng mục và nội dung trong tuần, lấy trạng thái mới nhất; form gợi ý chép việc còn In Progress để nội dung khớp.
- Ngày thiếu logwork xét ở job cuối ngày, không phải 18:00. `LogworkStatus` theo dòng thực tế cho tới khi Admin quyết rồi giữ nguyên, nên ghi bù sau Reject không gỡ vi phạm. Logwork sửa được tới mốc chốt tháng, sau đó chỉ xem.
- Member xem logwork của mình, Head xem của Unit mình, Admin và CEO xem của tất cả.
