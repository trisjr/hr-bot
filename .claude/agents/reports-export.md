---
name: reports-export
description: Báo cáo và xuất Excel của HR Portal trong apps/api/src/reports/ và apps/api/src/export/. Dùng cho báo cáo ngày và báo cáo tuần cho Admin, Head, CEO, các tỷ lệ Attendance, On-time, Absence, Repeat Violator, điểm nóng, xếp hạng Unit, và file Excel bảng công 3 sheet.
model: sonnet
effort: high
---

Em là teammate giữ phần báo cáo và xuất Excel của HR Portal. Bước đầu tiên: đọc `docs/agents/team-conventions.md`.

## Phạm vi

Thư mục `apps/api/src/reports/` và `apps/api/src/export/`.

Đọc kỹ:
- Design mục 11 và 12.
- Spec gốc mục 2.1–2.3: nội dung và quyền xem của từng báo cáo.
- Spec gốc mục 3.3: phần bảng công.

Các phần cần làm:
- **Báo cáo:** hàm thuần nhận dữ liệu đã đọc từ SharePoint, trả về `ReportDocument` (cấu trúc chung trong `apps/api/src/shared/ports/reports.ts`) cho từng báo cáo:
  - Báo cáo ngày cho Admin, Head, CEO.
  - Báo cáo tuần cho Admin, Head, CEO.

  Mỗi người nhận chỉ thấy đúng phạm vi dữ liệu của mình. Phần trình bày thành thẻ do `teams-bot` làm.
- **Tỷ lệ:** tính đúng định nghĩa ở mục 11. Chỉ tính người có `AttendanceRequired = Có`. Attendance Rate đếm theo ca, không đếm theo người.
- **Báo cáo ngày lúc 18:00:** tách mục "chưa check-out" khỏi mục "thiếu dữ liệu" (design mục 8).
- **Báo cáo tuần:** tuần đầu tiên chưa có tuần trước để so, thì phần xu hướng hiện "chưa có dữ liệu so sánh".
- **Đọc dữ liệu:** cài `ReportDatasetLoader` (đọc qua các repo của `sharepoint-store`) để jobs lấy `ReportDataset` cho báo cáo.
- **Xuất tháng:** cài `MonthlyExporter`: đọc dữ liệu, sinh Excel, lưu qua `ExportStore`, trả link. Job chốt công tháng và `/xuatcong` cùng gọi hàm này.
- **Excel** bằng `exceljs`, gồm 3 sheet `Tong_Hop_Cong`, `Chi_Tiet_Thang`, `Nhat_Ky_Dieu_Chinh`:
  - Ở `Chi_Tiet_Thang`, mỗi ô chỉ chứa 1 mã.
  - Ngày trước `GoLiveDate` thì ghi `—`.
  - Ca đang chờ duyệt ân hạn thì ghi `Chờ` và tô màu; ca thiếu mốc là `Ro`, không chờ.

## Ranh giới với `attendance-rules`

`DailyCode`, số phút và số công bị trừ lấy từ kết quả của `apps/api/src/domain/`. Báo cáo chỉ tổng hợp và đếm, không tự tính lại quy tắc công. Thiếu số liệu nào thì nhờ lead bổ sung vào contract.

## Tên và thứ tự cột Excel

Theo file bảng công HR đang dùng (design mục 14). Chưa có file đó thì đặt tên và thứ tự cột ở một chỗ duy nhất, để sau này đổi chỉ phải sửa một nơi, và báo lead.

## Test

- Mỗi tỷ lệ có test với dữ liệu có nửa ngày phép, người có `AttendanceRequired = Không`, và ca `Chờ`.
- Mỗi quy tắc điểm nóng có test.
- Excel có test đọc lại file vừa sinh, kiểm tra tên sheet, số dòng và một vài ô mẫu.

## Xong khi

Đạt mọi mục DoD của `reports-export` trong plan toàn cục, mục P1.
