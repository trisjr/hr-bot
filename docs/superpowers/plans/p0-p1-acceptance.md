# Nghiệm thu P0 và P1

Người nghiệm thu: lead (Claude), ngày 26/11/2026. Nguồn DoD: [roadmap](2026-11-25-hr-portal-roadmap.md) mục 3–5.

## Kết luận

- **Lần 1** (commit `ac30d09`): P0 và P1 **chưa đạt**. Kiểm tĩnh bằng 6 người soát độc lập, rồi lead tự đọc code xác nhận các phát hiện chính.
- **Sau khi sửa** (commit `9e745d7` đến `afb2440`): mọi mục DoD *không cần điều kiện ngoài* đã có code và test (bảng điểm dưới), nhưng chưa chốt "đạt" vì còn 2 việc kiểm chứng:
  1. Chạy `pnpm install --frozen-lockfile && pnpm test && pnpm typecheck && pnpm lint` trên bản clone sạch bằng Node 24 (DoD chung #1). Hiện bị pnpm chặn theo `minimumReleaseAge`, vì gói mới nhất trong lockfile (vitest 5.1.2) phát hành 25/11 lúc 11:42 UTC.
  2. Chạy 3 file test của `src/export` cần `exceljs` (có `workbook.test.ts` vừa đổi kỳ vọng ô trước go-live).
- Mục treo đúng quy định: E1a (go/no-go, chạy thật teams-bot), E1b (provisioning, smoke SharePoint), E3 (smoke ClickUp), E4 (parser trên task thật), E5 (cột Excel). Vì vậy P1 hiện chỉ có thể là *xong có điều kiện*.

## Bằng chứng chạy (node_modules cũ, chưa khớp lockfile)

- `TZ=UTC vitest run`: 922/922 test xanh. 7 file không nạp được, đều do thiếu `exceljs` hoặc `@azure/identity`.
- 4 file cần `@azure/identity` chạy với stub: 129/129 xanh. 3 file cần `exceljs`: chưa chạy.
- `TZ=America/Los_Angeles`: chỉ thêm lỗi của `smoke.test.ts` (cố ý đòi `TZ=UTC`).
- Typecheck, lint: sạch ngoài các lỗi do thiếu 2 gói.
- Chạy test mới trên code cũ để chắc test bắt được lỗi: lần sửa đầu, 23 test đỏ (domain, bot, reports, clickup); config 4 test đỏ; scheduler 2 test, provisioning, mặc định Yes/No và hàng đợi fake mỗi phần có test đỏ (người sửa tự chạy). Các test còn lại của lần sửa thứ hai chưa được chạy trên code cũ.

## Bảng điểm DoD ở HEAD

| Phần | Đạt | Treo | Chưa kiểm được |
|---|---|---|---|
| DoD chung | không skip; không secret, env đủ; design đã sửa ở các chỗ lệch đã biết; plan có Kết quả DoD | – | #1 test/typecheck/lint trên clone sạch |
| P0 | khung; kiểu dữ liệu và bảng cột; interface; bảng phân công; fake có test; config fail-fast; cơ chế quét lại nghỉ phép | go/no-go (E1a) | – |
| attendance-rules | 11/11 | – | – |
| sharepoint-store | repo + Graph giả; 25 lượt song song; trùng/412/429; log đủ trường | provisioning, smoke (E1b) | – |
| teams-bot | 6/6 mục không cần E1a | chạy thật (E1a) | – |
| clickup-logwork | 4/4 mục không cần E3/E4 | parser task thật (E4), smoke (E3) | – |
| reports-export | 12/12 mục không cần E5 | cột khớp file HR (E5) | Excel: 3 file test cần `exceljs` (có `workbook.test.ts` vừa đổi kỳ vọng mà chưa chạy) |

Ghi chú: báo cáo ngày Admin, nhóm Check-in/out chỉ liệt kê tên người chưa làm, cờ đi muộn chỉ có "đã báo/chưa báo"; cả hai khớp ví dụ ở spec gốc 2.2 nên tính đạt.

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

Các phát hiện mức thấp của lần nghiệm thu đầu, chưa xử lý:
- reports-export: mục "Ngoại lệ" của Head ngày chưa có test; đơn chờ cũ hơn đầu tháng trước rơi khỏi báo cáo ngày; báo cáo tuần Admin thiếu so sánh giữa Unit và lý do điều chỉnh (spec 2.3); ca `Ro` có In thiếu Out không nằm ở danh sách check-out nào (design mục 11 đã ghi là nằm ở Vắng).
- teams-bot: ca Out sớm hơn In không có đường giải trình (`explanation.ts:60`, `approval.ts:63`); `forgot`/`actual` được nhận cho ca sáng; test log khi giải trình được duyệt điền 2 mốc chỉ kiểm tên cột, chưa kiểm giá trị cũ/mới.
- attendance-rules: ô `Chờ` vẫn hiện khi ca không còn muộn (`evaluate-day.ts`, `LATE_GRACE` đang chờ); test R26, R11 yếu; quy ước G8 (`workDate ± 6`) chưa vào design; `logworkStatusOf` không loại ngày nghỉ (P2 không được gọi cho ngày nghỉ).
- clickup-logwork: báo cáo tuần bỏ qua task không đọc được nên có thể đếm thấp; bộ lọc `date_updated` chưa được test tác dụng.
- P0: phần "Produces" của Task 4 trong plan P0 còn chữ ký cũ trước khi đóng băng contract.

Khác:

- `/dangkyot` gửi lại cho đơn OT chưa bị từ chối: câu trả lời in giờ vừa gõ trong khi đơn giữ giờ cũ (`src/bot/commands/ot-request.ts:47`), cùng kiểu lỗi `/baomuon` đã sửa.
- Cuối tuần ngoài `StartDate`–`EndDate` vẫn để trống trong Excel, trong khi `describeDay` trả `—`.
- Cột Yes/No đã có sẵn trên site không được đặt mặc định; chưa xác minh Graph nhận `'1'` hay `'true'` (bước kiểm tay khi có E1b).
- Contract `mutate` chưa đúng khi lần ghi đã vào SharePoint mà response lỗi: `oldValue` của log có thể sai (rủi ro đã chấp nhận ở design mục 5).
- Phân trang ClickUp theo `order_by=updated` có thể sót task khi có người sửa task giữa hai trang.
- `package.json` chưa ghim `packageManager`, nên phiên bản pnpm khác nhau cho kết quả cài khác nhau.
