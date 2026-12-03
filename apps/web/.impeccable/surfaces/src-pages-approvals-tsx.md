---
version: 1
slug: "src-pages-approvals-tsx"
primary_target: "src/pages/Approvals.tsx"
related_targets: ["src/pages/ApprovalDetail.tsx","src/components/view-cards/ApprovalCard.tsx"]
---

# Surface brief: Duyệt đơn (Approvals, Request details)

Scope: `src/pages/Approvals.tsx` (`/duyet`) cùng `src/pages/ApprovalDetail.tsx` và `src/components/view-cards/ApprovalCard.tsx` (`/duyet/:id`). Mode: Operate, code-led. Người dùng là Admin (code và test chỉ cho Admin vào; Head, CEO nhận 403), làm chủ yếu trên desktop (1440x900), điện thoại (390x844) vẫn phải dùng tốt. Theme sáng mặc định, tối là bản chuẩn của thế giới.

Audience & job: Admin quét danh sách đơn còn mở, mở một đơn, đối chiếu lý do với bốn mốc trong ngày, rồi quyết: Accept, Pending, Reject (kèm ghi chú), hoặc với ca vắng chọn P/KL/Ro. Sau quyết định có thể mở lại đơn hoặc thử cập nhật lại.

Constraints: chỉ đổi giao diện; giữ route, API, body POST `/api/actions`, quyền xem, `document.title` và chữ đang có (test là chuẩn cho chữ); giữ đúng 5 tiêu đề cột; không thêm nút trong `main` ở trạng thái đã quyết hoặc forbidden; không dùng vòng ngày.

## Direction contract

THESIS: Duyệt đơn là đọc bản ghi event: danh sách là bảng event dày, chi tiết là một bản ghi có panel bằng chứng và panel quyết định. Từ chối card bo tròn có bóng, avatar amber, nút lọc amber đặc và ba nút ngang hàng.

OWN-WORLD: Event Display của DESIGN.md: panel phẳng viền Hairline 4px, nhãn JetBrains Mono in hoa Label Blue ở dòng đầu panel, tiêu đề cột label-caps Muted Gray, ngày và giờ mono tabular, mốc đã ghi Track Cyan có chấm, thiếu là "—" Muted. Loại đơn là ô vuông 8px màu theo họ trạng thái kèm tên. Amber chỉ ở Accept/Confirm và viền panel quyết định khi nút đó bấm được; lọc đang chọn viền Amber Edge nền amber mềm như ChoiceRow. Accept bị khóa thành nút viền có icon khóa.

STORY: Admin quét người nộp, loại, ngày công kèm tuổi ngày công và ca; mở đơn, đọc lý do và bốn mốc, bấm một nút amber hoặc nút phụ; panel đổi sang trạng thái có chữ và màu.

FIRST VIEWPORT: 1440 /duyet: PageHeader; thanh lọc hai dòng cố định (ô tìm kiếm 20rem, dòng dưới là nhóm loại đơn; bốn nút loại cộng ô tìm kiếm rộng hơn 68rem nên một dòng không chứa nổi); bảng một panel, ô Date hai dòng (ngày mono, tuổi mono nhỏ), View căn phải. 390: mỗi đơn là panel dọc nhãn trái giá trị phải, View tràn ngang 44px ở đáy. 1440 /duyet/:id: cột trái panel đơn (nhãn loại · mã, badge trạng thái, h2, các dòng REQUESTER…NOTE) và panel bốn mốc chia hairline; cột phải 22rem panel ADMIN DECISION dính khi cuộn, Accept tràn ngang, Pending và Reject chia đôi. 390: một cột, quyết định sau bằng chứng. Motion: đổi màu 150ms, dialog fade; tắt khi reduced motion.

FORM: bảng event và bản ghi hai cột; seed: none (pinned) "Danh sách đọc như một bảng event: dày thông tin, quét nhanh được người nộp, loại đơn, ngày, ca và thời gian chờ" / "Trang chi tiết có một hành động chính rõ ràng: Duyệt là nút Signal Amber duy nhất, Từ chối là nút phụ".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Thời gian chờ: `ApprovalListItemDto` không có `createdAt`; anh chọn hiện tuổi của ngày công (Today / n days ago) dưới ngày, không phải giờ nộp.
- Quyền: brief và PRODUCT.md ghi Head duyệt đơn Unit; code, nav và test chỉ cho Admin. Giữ Admin-only.
- ViewCard đặt Alert lỗi/tin nhắn dưới cả thẻ; trên desktop nó nằm xa panel quyết định. Không dời trong PR này.
