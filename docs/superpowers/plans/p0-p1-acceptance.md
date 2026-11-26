# Nghiệm thu P0 và P1

Người nghiệm thu: lead (Claude), ngày 26/11/2026. Nguồn DoD: [roadmap](2026-11-25-hr-bot-roadmap.md) mục 3–5.

## Kết luận

- **Lần 1** (commit `ac30d09`): P0 và P1 **chưa đạt**. Kiểm tĩnh bằng 6 người soát độc lập, rồi lead tự đọc code xác nhận các phát hiện chính.
- **Sau khi sửa** (commit `9e745d7` đến `afb2440`): mọi mục *không cần điều kiện ngoài* đã có code và test. Còn 2 việc trước khi chốt "đạt":
  1. Chạy `pnpm install --frozen-lockfile && pnpm test && pnpm typecheck && pnpm lint` trên bản clone sạch bằng Node 24 (DoD chung #1). Hiện bị pnpm chặn theo `minimumReleaseAge`, vì gói mới nhất trong lockfile (vitest 5.1.2) phát hành 25/11 lúc 11:42 UTC.
  2. Chạy 3 file test của `src/export` cần `exceljs` (có `workbook.test.ts` vừa đổi kỳ vọng ô trước go-live).
- Mục treo đúng quy định: E1a (go/no-go, chạy thật teams-bot), E1b (provisioning, smoke SharePoint), E3 (smoke ClickUp), E4 (parser trên task thật), E5 (cột Excel). Vì vậy P1 hiện chỉ có thể là *xong có điều kiện*.

## Bằng chứng chạy (node_modules cũ, chưa khớp lockfile)

- `TZ=UTC vitest run`: 922/922 test xanh. 7 file không nạp được, đều do thiếu `exceljs` hoặc `@azure/identity`.
- 4 file cần `@azure/identity` chạy với stub: 129/129 xanh. 3 file cần `exceljs`: chưa chạy.
- `TZ=America/Los_Angeles`: chỉ thêm lỗi của `smoke.test.ts` (cố ý đòi `TZ=UTC`).
- Typecheck, lint: sạch ngoài các lỗi do thiếu 2 gói.
- Test mới của các lần sửa đã được chạy trên code cũ: đều đỏ (23 test ở lần sửa đầu, cùng các test của config, scheduler, provisioning, hàng đợi).

## Đã sửa

| Phần | Phát hiện | Sửa | Commit |
|---|---|---|---|
| P0 | `DEV_CLOCK_START` sai ngày giờ vẫn khởi động | Từ chối, báo tên biến | `9e745d7` |
| P0 | Bảng cột → trường thiếu `CreatedAt`/`UpdatedAt` | Bổ sung cột chỉ ghi | (docs) |
| P0 | Test fake repo yếu | Đọc lại đủ trường; test hàng đợi bắt được khi bỏ queue | `afb2440` |
| attendance-rules | Lũy kế bỏ phút của mọi ca không hợp lệ | Anh chốt: ca `Ro` và ca Out < In không góp phút; ca chờ giải trình, ca đang mở tạm cộng (R39) | `43d9f0b`, `f82c6f5` |
| attendance-rules | 2 quy tắc mục 7 chưa có test | R40 (Shift trống), R41 (nghỉ phép cuối tuần) | `43d9f0b` |
| teams-bot | Thẻ hết hạn ghi đè, mất giờ In | Anh chốt: cập nhật "Đã hết hạn", giữ mốc đã ghi | `2f8408e` |
| teams-bot | Danh sách logwork hiện sau 18:00 | Ẩn; vẫn đọc lại `LogworkStatus` | `2f8408e` |
| teams-bot | Không bắt lỗi chung; `/chamcongho` cả công ty dừng khi 1 người lỗi | Bắt lỗi cho bấm thẻ và lệnh gõ; xử lý từng người | `2f8408e`, `e9900dd` |
| teams-bot | Nhánh chỉ test ở hàm phụ; `asConversationType` chưa test | Test qua handler; tách và test hàm | `e9900dd` |
| teams-bot | `/baomuon` gửi lại báo sai lý do | Trả lời theo đơn đang lưu | `e9900dd` |
| clickup-logwork | Tiêu đề ngày viết lạ ra `Không` | Ra `Lỗi đọc`; ghi chú con không bị coi là tiêu đề | `04879b0`, `0508f03` |
| clickup-logwork | Hạn 20 giây không giữ cho job đang xếp hàng | Từ chối đúng lúc hết hạn | `0508f03` |
| clickup-logwork | Test mẫu thật xanh mà không chứng minh gì | Đòi ≥3 file, ≥2 project, so `expected`; chưa có mẫu thì hiện TREO (cần E4) | `0508f03` |
| reports-export | Ngoại lệ thiếu "điều chỉnh công" | Đếm log `Giải trình duyệt` | `4327cc1` |
| reports-export | Đơn không có người duyệt biến mất | Vào hàng chờ Admin, "Chờ Admin" của CEO | `4327cc1` |
| reports-export | Test báo cáo ngày trên dữ liệu không thể xảy ra | Sửa fixture, thêm test trên domain thật | `4327cc1` |
| reports-export | Ngày trước go-live rơi cuối tuần để trống | Ghi `—` | `15cf63a` |
| reports-export | Nhãn "Chờ HR xử lý" | "Chờ Admin" | `15cf63a` |
| sharepoint-store | Provisioning báo khớp khi index/unique chưa áp dụng | Trả 1, báo chưa áp dụng | `afb2440` |
| sharepoint-store | Cột Yes/No không có mặc định | `AttendanceRequired`, `LogworkRequired`, `Active` mặc định Có | `afb2440` |
| Design | Khóa thẻ, thử lại 503, cột `KL`, giả định báo cáo, các quyết định trên | Đã ghi vào design | (docs) |

## Còn lại, không chặn P1

- `/dangkyot` gửi lại cho đơn OT chưa bị từ chối: câu trả lời in giờ vừa gõ trong khi đơn giữ giờ cũ (`src/bot/commands/ot-request.ts:47`), cùng kiểu lỗi `/baomuon` đã sửa.
- Cuối tuần ngoài `StartDate`–`EndDate` vẫn để trống trong Excel, trong khi `describeDay` trả `—`.
- Cột Yes/No đã có sẵn trên site không được đặt mặc định; chưa xác minh Graph nhận `'1'` hay `'true'` (bước kiểm tay khi có E1b).
- Contract `mutate` chưa đúng khi lần ghi đã vào SharePoint mà response lỗi: `oldValue` của log có thể sai (rủi ro đã chấp nhận ở design mục 5).
- Phân trang ClickUp theo `order_by=updated` có thể sót task khi có người sửa task giữa hai trang.
- `package.json` chưa ghim `packageManager`, nên phiên bản pnpm khác nhau cho kết quả cài khác nhau.
