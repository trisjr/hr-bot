# Thiết kế giao diện

**Hướng:** sổ công và con dấu chấm công. Nền xám lục như giấy sổ, mực ngả lục, một màu nhấn duy nhất là xanh cobalt của mực dấu. Chữ hai họ, đều có glyph tiếng Việt và tự host (fontsource): Bricolage Grotesque cho tiêu đề và con số giờ, Hanken Grotesk cho nội dung. Dấu ấn nhớ được: nút chấm công `Button size="punch"` (cao 64px, bóng cứng như con dấu, bấm thì lún) và con số giờ lớn, hẹp trên thẻ chấm công; mọi thứ còn lại giữ yên lặng.

**Nền tảng:** Tailwind CSS v4 + shadcn/ui, component chép vào `src/components/ui/` và đã đổi kiểu theo hướng trên. Token ở `src/styles/tokens.css` (vai trò màu của shadcn cộng `success`, `warning`, `info`, bản `-soft`; dark theo `prefers-color-scheme`, không có nút chuyển tay). Ghép sẵn (không viết lại): `AppShell`, `PageHeader`, `Field`, `ChoiceRow`, `DataTable`, `EmptyState`, `ErrorState`, `LoadingState`. Xem thử: `pnpm --filter @hr-bot/web dev` rồi mở `/ui-showcase.html?role=Admin` (chỉ dev, không vào bản build).

**Quy tắc cho mọi trang:**
1. Chỉ dùng component trong `src/components/ui/` và class Tailwind theo token (`bg-card`, `text-muted-foreground`, `text-destructive`...). Không viết màu hex, `px` cố định hay CSS riêng; cần vai trò mới thì thêm token trước.
2. Điện thoại là chuẩn: một cột, nút chấm công và nút hành động chính dùng `size="punch"` hoặc `default` tràn ngang, mọi vùng chạm >= 44px, thao tác chính nằm trong tầm ngón cái. Desktop (`lg`) chỉ mở rộng: form và thẻ chấm công giới hạn `max-w-xl`, bảng báo cáo dùng hết bề rộng.
3. Mỗi thẻ chấm công là một `Card` với `tone` theo trạng thái (primary: đang mở, success: đã ghi, destructive: hết hạn, bỏ trống: chưa mở); giờ hiển thị bằng `<time>` cỡ `text-time`, `font-display`, `tabular-nums`. Trạng thái luôn có chữ (`Badge`, `Alert`), màu chỉ làm rõ thêm.
4. Mọi trang có đủ bốn trạng thái: đang tải (`LoadingState`), rỗng (`EmptyState`, nói rõ làm gì tiếp), lỗi (`ErrorState` có Thử lại), 403/404. Lỗi đặt cạnh chỗ gây ra nó (`Field error`, `Alert`), không dùng toast. Nút gửi dùng `loading`; chữ nút là hành động cụ thể ("Gửi giải trình", không phải "Gửi"), câu sentence case, không in hoa toàn bộ.
5. Tương phản >= AA ở cả hai theme (viền ô nhập >= 3:1), vòng focus luôn thấy, chuyển động chỉ để xác nhận thao tác và tắt khi `prefers-reduced-motion`.
