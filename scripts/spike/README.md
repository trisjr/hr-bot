# Spike go/no-go (P0)

Kiểm tra 3 điều của mục go/no-go trong roadmap (mục 4): lưu conversation reference, gửi chủ động 1 thẻ, bấm `Action.Execute` thì thẻ đổi nội dung.

- SDK: `@microsoft/teams.apps` 2.2.1.
- Cần E1a: IT admin cho phép upload custom app.

## Các bước

1. Cài Dev Tunnels CLI rồi tạo tunnel cố định (chỉ làm lần đầu):

   ```bash
   devtunnel user login
   devtunnel create hr-bot-dev
   devtunnel port create hr-bot-dev -p 3978
   devtunnel access create hr-bot-dev -p 3978 --anonymous
   ```

2. Trong Entra ID, tạo App registration (single tenant), tạo client secret.
3. Trong Teams Developer Portal:
   - Tạo bot dùng App registration ở bước 2, messaging endpoint là `https://<tunnel>/api/messages`.
   - Tạo app "HR Bot (Dev)", gắn bot ở trên, scope `personal`.
4. Điền `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` vào `.env`.
5. Chạy tunnel và spike ở 2 terminal:

   ```bash
   devtunnel host hr-bot-dev
   ```

   ```bash
   node --env-file=.env node_modules/.bin/tsx scripts/spike/go-no-go.ts
   ```

6. Cài app "HR Bot (Dev)" cho 1 tài khoản dev (upload custom app). Log phải có dòng "Đã lưu conversation", và `.spike/conversations.json` có 1 mục.
7. Gửi thẻ:

   ```bash
   curl -X POST http://127.0.0.1:3979/spike/send
   ```

   Thẻ phải đến chat của tài khoản dev.
8. Bấm **Ping** trên thẻ. Thẻ phải đổi thành "Đã nhận lúc ...".

Chụp ảnh bước 6, 7, 8 và ghi vào "Kết quả DoD" của `docs/superpowers/plans/p0-foundation.md`.

## Nếu thất bại

Ghi lỗi gặp phải, báo lead để xin E8 (BO xác nhận Azure Bot F0), rồi đăng ký bot qua Azure Bot F0 và làm lại từ bước 5.
