# Quy ước chung cho các teammate

Mọi agent trong `.claude/agents/` đọc file này trước khi bắt đầu việc.

## Nguồn sự thật

- Design: `docs/superpowers/specs/2026-11-25-hr-bot-design.md` (gọi tắt "design").
- Spec gốc: `docs/requirements/HR-Bot-Dev-Spec-M365.md`.
- Plan toàn cục: `docs/superpowers/plans/2026-11-25-hr-bot-roadmap.md`. Đây là nguồn DoD duy nhất. Việc của em xong khi đạt mọi mục DoD của em trong plan này.
- Plan P0: `docs/superpowers/plans/p0-foundation.md`. Đọc bảng "interface → người cài → module dùng", bảng đối chiếu cột → trường, và mục "Câu hỏi chuyển cho P1" (câu nào giao cho em thì trả lời trong plan P1 của em).
- Thuật ngữ: `GLOSSARY.md` ở gốc repo. Dùng đúng tên tiếng Anh trong đó cho identifier.
- Hai tài liệu lệch nhau thì **design thắng**. Các điểm lệch đã biết nằm ở mục 13 của design.
- ADR trong `docs/adr/` và `GLOSSARY.md` thắng design: chúng ghi quyết định sau design (phản hồi HR 03/12). Phần design trái với một ADR chỉ còn là lịch sử.
- Chỗ cả hai tài liệu đều không nói rõ: ghi lại chỗ mơ hồ, đề xuất một cách hiểu, rồi hỏi lead. Mọi giả định đều phải ghi trong báo cáo.

## Ranh giới thư mục

Mỗi teammate chỉ sửa thư mục mình sở hữu. Cần thay đổi ở thư mục khác thì nhắn người sở hữu hoặc lead.

| Thư mục | Người sở hữu |
| :--- | :--- |
| `apps/api/src/shared/` (kiểu dữ liệu, interface, config) | lead |
| `apps/api/src/jobs/` (lịch chạy, chuỗi việc theo giờ, gửi bù, chốt công tháng) | lead |
| `apps/api/src/notify/` (outbox thông báo, dispatcher, flow Power Automate) | lead |
| `apps/api/src/api/`, `apps/api/src/site/`, `apps/api/src/service.ts`, `apps/api/src/main.ts` | lead |
| `apps/web/`, `packages/contract/` | lead |
| `apps/api/src/domain/` | `attendance-rules` |
| `apps/api/src/data/`, `apps/api/scripts/provision/` | `sharepoint-store` |
| `apps/api/src/bot/` | `teams-bot` |
| `apps/api/src/integrations/clickup/` | `clickup-logwork` |
| `apps/api/src/reports/`, `apps/api/src/export/` | `reports-export` |
| `apps/api/tests/uat/`, `apps/api/scripts/stress/` | `uat-qa` |
| `docs/superpowers/plans/p1-<tên agent>.md` | teammate có tên đó |

Unit test của module nào đặt cạnh module đó, thuộc người sở hữu module.

## Bắt đầu việc

1. Đọc mục DoD của mình trong plan toàn cục.
2. Viết plan chi tiết vào `docs/superpowers/plans/p1-<tên agent>.md`. Plan nói làm thế nào để đạt từng mục DoD.
3. Gửi plan cho lead và chờ duyệt rồi mới code.
4. Mục DoD có ghi *(cần Ex)* mà chưa có Ex thì để treo, và ghi rõ trong báo cáo.

## Contract

- `apps/api/src/shared/` là contract giữa các module. Gọi module khác qua interface trong đó và dùng fake khi cần test.
- Contract thiếu hoặc sai: nhắn lead, kèm chữ ký (signature) muốn đổi và lý do. Trong lúc chờ, tiếp tục với phần không bị chặn.

## Thời gian

- Lưu mốc giờ dạng UTC, tính toán nghiệp vụ theo `Asia/Ho_Chi_Minh`.
- Code nhận thời điểm hiện tại (`now`) qua tham số hoặc qua clock được inject, để test được với giờ giả.
- Test chạy với múi giờ cố định, không phụ thuộc múi giờ của máy.

## Bí mật

Token, client secret, site ID đọc từ biến môi trường. Thêm tên biến (không kèm giá trị) vào `.env.example`.

## Kết thúc việc

- Chạy toàn bộ test của module và đọc kết quả trước khi báo xong.
- Ghi phần "Kết quả DoD" vào cuối plan chi tiết: từng mục DoD đã đạt, đang treo hay chưa đạt, kèm bằng chứng.
- Mỗi teammate code trong worktree riêng, trên nhánh riêng. Commit theo từng bước commit trong plan, message một dòng `<type>(<scope>): <summary>`, không có body, không có trailer. Không push, không merge. Lead review rồi ghép các nhánh.
- Không sửa `package.json` hay lockfile. Cần dependency mới thì báo lead.
- Báo cáo gồm:
  - Đã làm gì, theo mục nào của design.
  - Lệnh test đã chạy và kết quả thật.
  - Giả định đã đặt và chỗ còn mơ hồ.
  - Việc còn thiếu, hoặc việc cần người quyết.
