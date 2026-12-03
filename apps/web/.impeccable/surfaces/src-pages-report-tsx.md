---
version: 1
slug: "src-pages-report-tsx"
primary_target: "src/pages/Report.tsx"
related_targets: []
---

# Surface brief: Báo cáo (Report)

Scope: `src/pages/Report.tsx` (`/bao-cao/ngay/:date`, `/bao-cao/tuan/:date`; `/bao-cao` và `/tong-quan` chuyển về báo cáo ngày hôm nay). Mode: Operate, code-led. Người xem: Admin/owner (desktop là chính), Head có Unit (điện thoại nhiều), CEO. Server chọn nội dung theo vai (`audienceFor`); FE dựng đúng `ReportDto` nhận được, tổng quát theo `kind` (`metrics` / `list` / `table`), không theo tên hay thứ tự section. Theme sáng mặc định, tối là bản chuẩn của thế giới.

Audience & job: mở báo cáo hôm nay (từ nav Overview/Reports hoặc link Teams), quét chỉ số chính trong vài giây, đọc các danh sách có mục (đi muộn, thiếu mốc, đơn chờ), mở đơn bằng "View request", chuyển ngày/tuần trước sau hoặc chọn ngày.

Constraints: chỉ đổi giao diện; giữ route, redirect, lời gọi API, ngày ±1 / tuần ±7, "View request" chỉ khi người xem có `employee`, 403/404, `document.title` theo tiêu đề server, chữ đang có (test là chuẩn). Không sửa `apps/api`, `packages/contract`. Không dùng vòng ngày. Contract chưa có tín hiệu mức độ: không tô màu vi phạm theo đoán.

## Direction contract

THESIS: Báo cáo là bảng điều phối của một lượt chạy: mỗi section là một vùng có nhãn mono, metrics là dải snapshot quét được trong vài giây, list là nhật ký dòng dày, bảng là bảng event so theo cột. Từ chối lưới card KPI bo tròn có bóng, badge đếm viền và toolbar card bo 12px.

OWN-WORLD: Event Display: panel phẳng viền Hairline góc 4px; h2 là nhãn label-caps Label Blue đặt trên vùng, số đọc bên phải Muted Gray; ô chỉ số ngăn Hairline, nhãn Label Muted Gray, số JetBrains Mono 24px tabular, phần ngoặc mono 12px Muted dưới số; dòng list Be Vietnam 14px, số trong dòng mono; list rỗng là panel viền đứt một dòng Muted; bảng event cột số căn phải; công tắc kỳ như nút lọc Approvals (đang chọn viền Amber Edge nền amber mềm).

STORY: người xem quét dải snapshot, đọc list có mục, mở đơn cần xử lý, rồi lùi hoặc tiến một ngày/tuần hay về Today.

FIRST VIEWPORT: 1440: PageHeader (tiêu đề server, mô tả); toolbar một dòng, trái Daily/Weekly, phải ‹ Previous day · ô ngày mono · Next day › · Today; rồi dải snapshot (metrics liền nhau chung hàng, rộng theo số chỉ số, tối đa 16rem mỗi ô), sau đó list và bảng tràn ngang theo đúng thứ tự server. 390: toolbar hai dòng cao 44px (công tắc chia đôi; chevron 44px hai bên ô ngày), ô chỉ số hai cột, bảng cuộn ngang với cột đầu dính. Motion: chỉ đổi màu 150ms ease-out, tắt khi reduced motion.

FORM: một cột kèm dải snapshot; seed: none (pinned) "theo `apps/web/DESIGN.md` (North Star "The Event Display")" + "Báo cáo đọc như bảng điều phối của phòng thí nghiệm, kiểu "RUN SNAPSHOT" trong ảnh tham chiếu" / anh chọn "Một cột + dải snapshot", "Cuộn ngang, cột đầu dính", "Số chính to, ngoặc nhỏ dưới".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Tín hiệu màu: contract đã có `tone` do server quyết cho ô chỉ số (`figure`), phần `breakdown`, dòng `ranking` và ô `matrix`; dòng list và ô bảng vẫn chưa có. Chưa có mục tiêu cho tỷ lệ nên meter chỉ có vạch kỳ trước, không có vùng tốt/xấu.
- Dòng list là chữ tự do: không tách cột tên/chi tiết; đề xuất field có cấu trúc.
- Báo cáo có `sections: []` không có trạng thái riêng (giữ như cũ, server thật luôn có section).
