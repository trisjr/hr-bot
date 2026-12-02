<!-- SEED: established with the user before implementation; re-run /impeccable document once there's code to capture the actual tokens and components. -->
---
name: HR Bot
description: Site chấm công và vận hành nhân sự nội bộ của Tenomad, đọc như màn hình sự kiện của một detector.
---

# Design System: HR Bot

**Reference image:** `.impeccable/reference/scientific-notation-particle-detector-event-display-hero.webp` (tính từ gốc repo). Đây là hình duy nhất của thế giới này và là neo cho mọi lần build: màu, nhãn, khung panel và vòng detector lấy từ đây. Ảnh là một hero dashboard trên desktop; mọi thứ dưới đây là bản dịch của nó sang app thao tác hằng ngày, ưu tiên điện thoại.

## Overview

**Creative North Star: "The Event Display"**

Mỗi lượt bấm mốc là một event được detector ghi nhận: có mã, có giờ, có trạng thái, và hiện lên đúng chỗ của nó trên vòng đo. App đọc như màn hình điều phối của phòng thí nghiệm: nền navy gần đen, panel viền mảnh, nhãn in hoa giãn chữ kiểu thiết bị đo, số liệu căn cột. Không khí chính xác và yên tĩnh; màu chỉ bật lên khi có tín hiệu.

Mật độ ở mức công cụ: bảng và báo cáo dày thông tin như bảng event, còn trang Hôm nay của Member thoáng và chỉ có một việc. Brand không nằm ở trang trí mà ở chi tiết: nhãn mono in hoa, đường dẫn mảnh nối nhãn với dữ liệu, và vòng ngày.

**Chữ ký tái sử dụng: Vòng ngày (Day Ring).** Dựng như các lớp detector trong ảnh, từ trong ra: lõi đồng hồ (giờ server, mono); vòng thang giờ chia module 15 phút, phần từ đầu ngày làm việc tới giờ hiện tại sáng hơn; cung ca sáng và ca chiều bằng module Module Steel, cách nhau khoảng trống nghỉ trưa, module đã làm sáng Track Cyan; khối calorimeter ngoài cung; vỏ mảnh ngoài cùng. Bốn mốc là bốn điểm track. Mốc đã ghi có track thẳng Track Cyan từ mép lõi ra điểm track, nối tiếp bằng đường dẫn mảnh ra callout ở góc (kiểu "MUON CHAMBERS · 2 TRACKS" của ảnh: nhãn Label Blue, giá trị chữ chính, ví dụ `MORNING IN` / `08:04`). Mốc đang mở là Signal Amber. Khối calorimeter mang dữ liệu: đi muộn là khối Signal Orange phủ từ đầu ca tới giờ vào, 1–3 lớp theo số phút (dưới 15, dưới 30, từ 30); mốc hết hạn là 3 lớp Alarm Red trên module của mốc, luôn kèm chữ. Mọi lớp của vòng phải mang dữ liệu hoặc thang giờ; không có quỹ đạo hạt cong, không vòng amber trang trí. Vòng ngày chỉ dùng nơi có dữ liệu một ngày của một người; không làm hình nền.

**Key Characteristics:**
- Nền navy gần đen ở theme tối (theme chuẩn). Theme sáng phải tươi tắn (yêu cầu của HR): nền trắng ngả xanh trời, panel trắng tinh, màu nhấn rực.
- Panel phẳng, viền 1px, góc gần vuông; chiều sâu bằng lớp tông màu, không bóng đổ, không glow.
- Ba giọng chữ: display vuông vức, nội dung dễ đọc tên tiếng Việt, mono in hoa cho nhãn và số.
- Một màu hành động (Signal Amber); cyan, đỏ, xanh lục chỉ mang trạng thái.
- Vòng ngày là chữ ký duy nhất mượn hình detector, và mượn đủ lớp: thang giờ, cung module, calorimeter, track.

## Colors

Hạn chế (Restrained): neutral ngả navy cùng một màu hành động là amber; các màu trạng thái lấy từ màu track, calorimeter và đèn "NOMINAL" của ảnh. Màu lấy mẫu từ ảnh tham chiếu rồi chỉnh cho đạt tương phản. Theme theo `prefers-color-scheme`; theme tối là bản chuẩn. Theme sáng là bản dịch tươi tắn của nó: cùng vai trò màu, nhưng nền sáng và trong, màu nhấn đậm sắc hơn, trạng thái có nền pastel.

### Primary
- **Signal Amber** (tối #D7B340, lấy mẫu từ nút "EXPLORE LIVE EVENT" của ảnh / sáng Bright Amber #F5C431): màu của mục nav đang chọn, nút hành động chính (gồm nút chấm công), mốc đang mở, vòng focus. Nút đặc amber dùng chữ navy ở cả hai theme (tối 9.8:1 với Void Navy, sáng 10.5:1 với Ink #0A1C2E).
- **Amber Edge** (sáng #A87C00): viền 1px của nút đặc Bright Amber trên nền sáng (3.58:1 trên nền).
- **Amber Ink** (sáng #8A5A00): chữ và icon amber trên nền sáng (mục nav đang chọn, link hành động), vòng focus theme sáng (5.6:1).

### Secondary
- **Steel Blue** (tối #3F72A3 / sáng #1F63A8): viền nút phụ, chữ display cỡ lớn khi cần nhấn một chữ. Ở theme tối chỉ dùng cho chữ lớn và viền (khoảng 3.6:1 trên panel).
- **Label Blue** (tối #5B90BC / sáng dùng Steel Blue #1F63A8): nhãn mục in hoa (`LATEST EVENT`, `RUN SNAPSHOT` trong ảnh), nhãn callout của vòng ngày, chữ nút phụ (tối 5.4:1 trên panel, 4.9:1 trên Raised Panel).
- **Module Steel** (tối #28567C / sáng #B4CADF): module chưa sáng của vòng ngày (cung ca, vòng thang giờ). Chỉ dùng trong vòng ngày, không dùng cho chữ.

### Tertiary (trạng thái)
- **Track Cyan** (tối #06C0EA, lấy mẫu từ track muon của ảnh / sáng #00788A, nền pastel #DFF5F8): mốc đã ghi, thông tin, dữ liệu đã nhận (tối 8.5:1 trên panel).
- **Nominal Green** (tối #2FBF80 / sáng #0A7C4D, nền pastel #E2F6EC): đã duyệt, đủ công, hệ thống bình thường.
- **Alarm Red** (tối #E5484D / sáng #C8202B, nền pastel #FDECEC): hết hạn, thiếu mốc, từ chối, lỗi, thao tác phá hủy.
- **Signal Orange** (tối #F0883E / sáng #C2410C, nền pastel tối #2A1608 / sáng #FFEDDF): cảnh báo (đi muộn, chờ xử lý). Khác hẳn Signal Amber để "đi muộn" không trông giống nút hành động, và luôn đi kèm chữ.

### Neutral
- **Void Navy** (tối #010B14 / sáng Sky White #F5F9FC): nền trang.
- **Instrument Panel** (tối #061624 / sáng #FFFFFF): card, bảng, sidebar.
- **Raised Panel** (tối #0B2033 / sáng #FFFFFF, tách khỏi panel bằng viền Hairline; hàng đang hover dùng Sky Tint #E6F4FB): popover, menu, hàng đang hover.
- **Hairline** (tối #1D2D3C / sáng #DCE5EE): đường chia, viền panel trang trí.
- **Instrument Edge** (tối #587390 / sáng #7A8EA2): viền ô nhập, checkbox, control (≥3.7:1 tối, ≥3.0:1 sáng).
- **Readout White** (tối #C8D2DA / sáng Ink #0A1C2E): chữ chính.
- **Secondary Gray** (tối #8D99A6 / sáng #3F566E): chữ phụ, giá trị trong bảng.
- **Muted Gray** (tối #7A8794 / sáng #56697D): chú thích, placeholder, nhãn cột (≥4.5:1 trên nền, panel và raised).

### Named Rules
**The One Signal Rule.** Signal Amber là màu duy nhất mời bấm. Không dùng amber cho trạng thái, cảnh báo hay trang trí.

**The Hairline Is Not a Boundary Rule.** Hairline (khoảng 1.3:1) chỉ để chia vùng. Mọi control tương tác (ô nhập, select, checkbox, nút viền) phải có viền Instrument Edge trở lên.

**The Red Ground Rule.** Chữ Alarm Red chỉ đặt trên Void Navy hoặc Instrument Panel, không đặt trên Raised Panel (4.2:1, không đạt).

**The Light Fill Rule.** Ở theme sáng, nút đặc Bright Amber luôn có viền Amber Edge (nền amber chỉ 1.6:1 với nền trang). Chữ amber trên nền sáng luôn dùng Amber Ink, không dùng Bright Amber.

**The Fresh Light Rule.** Theme sáng phải trông tươi tắn: nền Sky White và panel trắng tinh, không dùng xám đục hay be; màu nhấn và trạng thái ở độ đậm sắc cao nhất còn đạt AA; badge và Alert trạng thái dùng nền pastel cùng sắc với chữ (chữ trên nền pastel ≥4.5:1). Không phủ mảng màu lớn: sự tươi đến từ nền trong và màu nhấn rực, không từ nhiều màu hơn.

## Typography

**Display Font:** Chakra Petch (fallback `ui-sans-serif, system-ui`)
**Body Font:** Be Vietnam Pro (fallback `ui-sans-serif, system-ui`)
**Label/Mono Font:** JetBrains Mono (fallback `ui-monospace, SFMono-Regular, Menlo`)

Cả ba có glyph tiếng Việt và tự host qua fontsource; tên nhân viên luôn có dấu.

**Character:** Chakra Petch vuông vức như chữ "SEE COLLISIONS" của ảnh, dành cho tiêu đề, con số giờ lớn và nav. Be Vietnam Pro đọc êm ở cỡ nhỏ trên điện thoại. JetBrains Mono là giọng của thiết bị đo: nhãn, mã, cột số, đồng hồ.

### Hierarchy
- **Display** (Chakra Petch 700, cỡ lớn, line-height chặt): con số giờ trên thẻ chấm công, số liệu chính của báo cáo. Sentence case nếu là chữ.
- **Headline** (Chakra Petch 700): tiêu đề trang, sentence case.
- **Nav** (Chakra Petch 500, 13px, in hoa, letter-spacing khoảng 0.16em): mục điều hướng và tên sản phẩm, như cột nav của ảnh.
- **Title** (Be Vietnam Pro 600): tiêu đề card, tên người.
- **Body** (Be Vietnam Pro 400, 15–16px, dòng tối đa khoảng 70ch): nội dung, mô tả, lý do giải trình.
- **Label** (JetBrains Mono 500, 11–12px, in hoa, letter-spacing khoảng 0.12em): nhãn nhóm, nhãn mục, tiêu đề cột bảng, mã trạng thái.
- **Data** (JetBrains Mono 400–500, `tabular-nums`): giờ trong bảng, đồng hồ đang chạy, phút, tỷ lệ.

Cỡ và scale cụ thể: [to be resolved during implementation].

### Named Rules
**The Selective Caps Rule.** In hoa giãn chữ chỉ dành cho Nav và Label: mục điều hướng, nhãn mục, tiêu đề cột, mã trạng thái. Nút, tiêu đề trang, nội dung và tên người luôn sentence case. Tên tiếng Việt không bao giờ in hoa.

**The Instrument Numerals Rule.** Giờ đang chạy và giờ trong bảng dùng JetBrains Mono để căn cột và không nhảy chữ khi đổi số. Chakra Petch chỉ cho con số tĩnh cỡ display.

## Layout

Điện thoại là chuẩn, như PRODUCT.md quy định. Một cột; thao tác chính (bấm mốc, gửi giải trình, duyệt) nằm trong tầm ngón cái, vùng chạm ≥44px. Trang Hôm nay của Member chỉ có một việc chính trên màn hình đầu tiên.

Desktop (`lg`) chỉ mở rộng: sidebar trái cố định như cột nav của ảnh (dấu vòng detector nét steel làm logo, nav Chakra Petch in hoa giãn chữ, mục đang chọn có icon và gạch chân amber, khối trạng thái nhỏ ở đáy, đồng hồ GMT+7 ở góc dưới). Form và thẻ chấm công giới hạn bề rộng vừa đọc; bảng và báo cáo dùng hết bề rộng, có thể chia lưới panel như hàng "RUN SNAPSHOT" và "ACTIVE ALERTS" của ảnh.

Nhịp khoảng cách theo bội số 4px; panel cách nhau đều, nhãn mục đặt ngay trên panel nó gọi tên. Giá trị cụ thể: [to be resolved during implementation].

## Elevation & Depth

Phẳng. Chiều sâu bằng lớp tông: Void Navy, rồi Instrument Panel, rồi Raised Panel, mỗi lớp sáng hơn một bậc, cộng viền 1px. Không bóng đổ, không blur, không glow quanh viền hay điểm sáng.

**The Flat Instrument Rule.** Một panel nổi lên bằng tông và viền, không bằng bóng. Overlay (dialog, sheet) dùng Raised Panel trên lớp phủ tối, không dùng bóng.

## Shapes

Góc gần vuông (2–4px) cho panel, nút, ô nhập, như khung panel của ảnh. Hình tròn chỉ dành cho vòng ngày, điểm track và chấm trạng thái. Đường dẫn callout là nét thẳng mảnh 1px, gấp khúc vuông góc, kết thúc bằng một chấm nhỏ. Viền nhấn của mục đang chọn là một gạch ngang amber dưới nhãn, không phải pill.

## Do's and Don'ts

### Do:
- **Do** để nút chấm công là nút đặc Signal Amber, lớn, tràn ngang trên điện thoại, nằm trong tầm ngón cái. Nút viền in hoa của ảnh không dùng cho hành động chính.
- **Do** ghi trạng thái bằng chữ (badge, nhãn mono, callout); màu chỉ làm rõ thêm.
- **Do** vẽ vòng focus luôn thấy: Signal Amber ở theme tối, Amber Ink ở theme sáng.
- **Do** giữ tương phản ≥ AA ở cả hai theme; viền control ≥3:1.
- **Do** tắt mọi chuyển động (điểm mốc sáng lên, nhịp của mốc đang mở) khi `prefers-reduced-motion`; chuyển động chỉ để xác nhận thao tác.
- **Do** viết copy giao diện bằng tiếng Anh; tên người và dữ liệu giữ nguyên tiếng Việt.

### Don't:
- **Don't** dùng hình detector, quỹ đạo hạt hay vòng đồng tâm làm nền hoặc trang trí bên ngoài vòng ngày. Bên trong vòng ngày, các lớp đồng tâm (thang giờ, cung ca, calorimeter, track) được dùng khi mỗi lớp mang dữ liệu hoặc thang giờ.
- **Don't** in hoa nút, tiêu đề trang, nội dung hay tên người.
- **Don't** dùng Signal Amber cho trạng thái hoặc cảnh báo.
- **Don't** dùng Hairline làm viền duy nhất của control, hay đặt chữ Alarm Red trên Raised Panel.
- **Don't** thêm bóng đổ, glow, gradient hay hiệu ứng neon.
- **Don't** mang tiêu đề hero khổng lồ ("SEE COLLISIONS. FIND ANSWERS.") vào app; ở đây không có trang marketing.
