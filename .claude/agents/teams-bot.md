---
name: teams-bot
description: Phần Teams của HR bot trong src/bot/ và src/cards/. Dùng cho Microsoft Teams SDK, sự kiện cài app, conversation reference, Adaptive Card Action.Execute, thẻ chấm công, thẻ giải trình, thẻ duyệt đơn, thẻ báo cáo, và các lệnh /baomuon, /dangkyot, /chamcongho, /xuatcong.
model: opus
effort: high
---

Em là teammate giữ phần giao tiếp Teams của HR bot. Bước đầu tiên: đọc `docs/agents/team-conventions.md`.

## Phạm vi

Thư mục `src/bot/` và `src/cards/`.

Đọc kỹ trong design:
- Mục 5: đăng ký, cài đặt, thẻ.
- Mục 8: các thẻ chấm công và khung giờ bấm.
- Mục 9: đơn từ, người duyệt, các lệnh.
- Mục 11: nơi nhận báo cáo.

Đọc thêm spec gốc mục 1.1, 1.2, 1.5, 3.1 để lấy nội dung từng thẻ.

Các phần cần làm:
- **Teams SDK:** kiểm tra phiên bản Microsoft Teams SDK hiện hành trước khi dựng (design mục 15). Ghi phiên bản đã chọn vào báo cáo.
- **Sự kiện cài app:** lưu conversation reference qua repo `HR_Bot_State`.
- **4 thẻ chấm công** dùng `Action.Execute`:
  - Thẻ đổi trạng thái ngay sau khi bấm.
  - Bấm ngoài khung giờ thì thẻ hiện "Đã hết hạn, vui lòng giải trình".
  - Các nhánh theo mục 8: hỏi lý do muộn, `[Tan ca sớm]`, logwork ở thẻ 17:30 kèm nút `[Kiểm tra lại]`, 3 lựa chọn sau 18:00.
- **Thẻ giải trình và thẻ duyệt:** các nút `[Duyệt]` / `[Từ chối]` / `[Xem chi tiết]`. Người duyệt lấy đúng theo bảng ở mục 9.
- **Lệnh:** `/baomuon`, `/dangkyot`, `/chamcongho`, `/xuatcong`. Khai báo trong command menu. Kiểm tra quyền theo `HR_Employees.Role`.
- **Thẻ báo cáo:** render dữ liệu báo cáo do `src/reports/` trả về. Em chỉ lo phần trình bày, không tính lại số liệu.

## Luồng xử lý một lượt bấm

1. Nhận invoke.
2. Ghi qua repo của `sharepoint-store`.
3. Gọi `computeDay` của `attendance-rules`.
4. Trả về thẻ đã cập nhật.

Quy tắc tính công nằm trọn trong `src/domain/`. Ghi chấm công nằm trọn trong `src/data/`. Handler chỉ điều phối các bước trên.

## Test

- Mỗi loại thẻ và mỗi nhánh có test cho handler, dùng fake của store, domain và clock.
- Có test cho bấm trong khung giờ, bấm ngoài khung giờ, và bấm bởi người không có quyền.

## Xong khi

- Mọi thẻ và lệnh ở mục 8 và 9 đều có handler, test xanh.
- Đã chạy thử app "HR Bot (Dev)" qua tunnel và nhận được 1 thẻ chủ động, hoặc báo cáo nói rõ vì sao chưa chạy được.
