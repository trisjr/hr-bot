---
status: accepted
---

# Unit là danh mục, nhân viên và chấm công tham chiếu bằng id

Unit từng là chuỗi tự do trên hồ sơ nhân viên và được chép tên vào từng bản ghi chấm công, nên gõ sai tên là báo cáo có thêm Unit "ma" không có Head. Ta tạo danh mục Unit do Admin và owner quản lý; `employees` và `attendance` lưu `unit_id` có khóa ngoại tới danh mục, không lưu tên. Bản ghi chấm công vẫn giữ Unit tại từng ngày (để báo cáo xếp đúng người chuyển Unit giữa tuần), nhưng giữ bằng id nên đổi tên Unit áp dụng cả cho các ngày đã qua.

## Considered Options

- Giữ tên dạng text, khóa ngoại tới `units(name)` với `ON UPDATE CASCADE`: ít sửa code hơn vì mọi tầng đang so sánh chuỗi, nhưng tên vẫn là định danh và đổi tên phải ghi lại toàn bộ lịch sử chấm công. Không chọn.

## Consequences

- Code mang Unit dạng `{ id, name }`: lọc, đếm, xếp hạng so sánh theo id; tiêu đề, Excel, thông báo dùng tên.
- Không xóa được Unit đã từng có nhân viên hay bản ghi chấm công; chỉ ngừng dùng, và chỉ khi không còn nhân viên đang hoạt động.
- CSV nhân viên vẫn dùng tên Unit; tên lạ hoặc Unit ngừng dùng bị báo lỗi theo dòng, không tự tạo Unit.
- `unitHistory` là ghi chú văn bản, không đổi khi Unit đổi tên.
