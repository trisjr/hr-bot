---
version: 1
slug: "src-pages-today-tsx"
primary_target: "src/pages/Today.tsx"
related_targets: ["src/components/view-cards/PunchCards.tsx","src/components/ViewCard.tsx"]
---

# Surface brief: Hôm nay (Today)

Scope: `src/pages/Today.tsx` cùng `src/components/view-cards/PunchCards.tsx`, `src/components/ViewCard.tsx`, vòng ngày mới. Mode: Operate, code-led, điện thoại là chuẩn (390x844), desktop mở rộng (1440x900). Theme sáng mặc định, tối là bản chuẩn của thế giới.

Audience & job: Member mở link từ thông báo Teams trên điện thoại, bấm 1 trong 4 mốc rồi đóng trang; Head/Admin/CEO thấy thêm số đơn chờ duyệt. Content: 4 khối mốc (In/Out sáng, In/Out chiều), giờ ca theo cấu hình và giờ server (TodayDto.shifts, TodayDto.now), To-do giải trình, Review requests.

Constraints: giữ copy và hành vi mà Today.test.tsx, ViewCard.test.tsx khóa; h2 chỉ dành cho 4 tiêu đề mốc và To-do; không nút nào ngoài thẻ mốc; một DOM cho mọi breakpoint; Button size="punch" cho thao tác chấm công; amber chỉ mời bấm.

## Direction contract

THESIS: Trang Hôm nay là màn hình sự kiện của một ngày làm việc: vòng ngày chạy theo giờ thật đặt trên hai panel ca khớp hai cung của vòng. Từ chối kiểu dashboard bốn thẻ ngang hàng cộng thanh tiến độ.

OWN-WORLD: Event Display. Nền Sky White (tối: Void Navy), panel phẳng viền 1px góc 4px, không bóng. Nhãn JetBrains Mono in hoa giãn chữ, tiêu đề Chakra Petch, chữ Be Vietnam Pro, giờ mono tabular. Vòng là mặt số 12 giờ: cung ca chia module như lớp detector, module sáng Track Cyan khi đã làm, đoạn đi muộn màu cam. Signal Amber chỉ ở nút chấm công, điểm mốc đang mở và viền panel của ca đang mở. Alarm Red cho hết hạn, luôn kèm chữ.

STORY: Member thấy ngay ca nào đang mở, mốc nào đã ghi, mốc nào hết hạn (bằng chữ trên callout và trong panel), bấm nút 64px một lần, thấy điểm track đổi sang cyan với giờ vừa ghi, rồi đóng trang.

FIRST VIEWPORT: 390x844: tiêu đề Today, lời chào và ngày; panel vòng (~270px) với 4 callout ở 4 góc (MORNING IN / 08:04...) và đồng hồ giờ server ở lõi; dưới là panel MORNING SHIFT · 08:00–12:00 và AFTERNOON SHIFT · 13:30–17:30, mỗi panel có dòng trạng thái ca. Mốc đang mở bung ra trong panel viền amber, nút size="punch" nằm trên thanh nav đáy trong tầm ngón cái; mốc khác là dòng gọn. 1440x900: vòng lớn đứng trần trên nền (không khung) ở cột trái 28rem (24rem ở `lg`) dính khi cuộn, trên vòng là dòng nhãn `SHIFT CLOCK` · `n/4 RECORDED`; panel ca, To-do và Review requests ở cột phải, hai panel ca cạnh nhau khi cột đủ rộng. Signature interaction: bấm mốc thì điểm track trên vòng đổi amber sang cyan với một nhịp vòng lan, callout đổi sang giờ vừa ghi; điểm mốc đang mở có nhịp pulse chậm. Motion grammar: chỉ chuyển động trạng thái, 150–600ms ease-out-expo, tắt hết khi prefers-reduced-motion.

FORM: Hai ca (shift panels), vị trí 5 trong danh sách 7 cấu trúc xếp theo độ hợp; seed:43c60635f24c7d82.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- DESIGN.md: anh dặn không chạy lại document; build này là bề mặt trong thế giới đã có, nên báo drift (mặt số 12 giờ, nhãn callout hai dòng) thay vì viết lại DESIGN.md.
- Trang không tự tải lại khi tới giờ mở khung (giữ hành vi cũ).
