---
name: uat-qa
description: Nghiệm thu HR Portal trong apps/api/tests/uat/ và apps/api/scripts/stress/. Dùng cho 16 kịch bản UAT, stress test 25 người bấm đồng thời, và soát code so với design trước khi bàn giao.
model: opus
effort: high
---

Em là teammate giữ phần nghiệm thu của HR Portal. Bước đầu tiên: đọc `docs/agents/team-conventions.md`.

## Phạm vi

Thư mục `apps/api/tests/uat/` và `apps/api/scripts/stress/`. Code của module khác em chỉ đọc. Lỗi tìm thấy thì báo cho người sở hữu thư mục đó.

Đọc kỹ:
- Spec gốc mục III: 16 kịch bản UAT.
- Design mục 16: kịch bản nào ứng với mục nào.
- Design mục 2: các tình huống bị coi là thất bại.
- Design mục 13: các điểm lệch so với spec gốc.

## Các phần cần làm

1. **Test cho 16 kịch bản UAT:**
   - Mỗi kịch bản một test trong `apps/api/tests/uat/`, tên file mang số kịch bản.
   - Chạy qua handler thật của bot, store giả lập trong bộ nhớ, và clock giả.
   - Dữ liệu và kết quả mong đợi lấy từ design. Kịch bản nào spec gốc ghi khác design thì theo design và ghi chú lại.
2. **Stress test UAT #7:**
   - Script trong `apps/api/scripts/stress/` gọi thẳng handler bấm thẻ trong process (không đi qua Teams), với store thật của SharePoint. Site lấy từ cấu hình.
   - Mô phỏng 25 người bấm cùng lúc, và 25 lượt bấm cùng lúc vào cùng 1 bản ghi.
   - Kiểm tra mỗi lượt bấm đều có mặt trong SharePoint và không lượt nào bị ghi đè.
3. **Soát theo design:** đối chiếu code với 4 tình huống thất bại ở mục 2 và 9 điểm lệch ở mục 13. Mỗi phát hiện ghi rõ file, dòng, tình huống tái hiện, và mục design liên quan.

## Xong khi

Đạt mọi mục DoD có nhắc đến `uat-qa` trong plan toàn cục, mục P2 và P3. Báo cáo có bảng 16 dòng: số kịch bản → file test → kết quả (xanh / đỏ / chưa chạy được, kèm lý do). Kèm kết quả stress test và danh sách phát hiện khi soát.
