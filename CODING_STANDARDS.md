# Coding standards

Reviewer áp các quy tắc này lên diff. CI đã chạy lint, typecheck, test và build, nên ở đây chỉ có những gì công cụ không bắt được.

## Tên

- Identifier của một khái niệm nghiệp vụ dùng đúng tên tiếng Anh trong `GLOSSARY.md`, ở mọi dạng viết: Nhóm Admin là `AdminChat`, nên `adminChat`, `ADMIN_CHAT`, `NOTIFY_ADMIN_CHAT_ID`.
- Tên lệch glossary mà nằm trong giá trị được lưu (khóa thẻ `cardKey`, cột, giá trị enum ghi vào DB) là lỗi nặng: đổi sau khi chạy thật sẽ lệch với dữ liệu cũ.

## Cấu hình

- Biến môi trường mới có trong `apps/api/.env.example`. Biến production bắt buộc còn có trong khối env của `docs/deploy.md` và `docs/deploy-dokploy.md`.

## Quyết định đã chốt

- Thay đổi trái với một ADR trong `docs/adr/` hoặc với `GLOSSARY.md` phải kèm ADR mới hoặc sửa glossary trong cùng PR.
