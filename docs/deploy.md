# Triển khai lên VPS

Một VPS, một tiến trình Node.js (đúng 1 instance, vì jobs và hàng đợi ghi chạy trong bộ nhớ), Caddy đứng trước cấp HTTPS. Site HR và API cùng một origin, một cổng: API phục vụ `/api/*`, `/auth/*` và bản build của web (`apps/web/dist`), nên cookie phiên `hr_session` dùng chung và không có CORS. Biến môi trường: xem bảng trong [README.md](../README.md#biến-môi-trường).

## 1. Build

Trên VPS (hoặc build ở nơi khác rồi chép `apps/web/dist` lên):

```bash
git pull
pnpm install --frozen-lockfile      # cài đủ, không dùng --prod: API chạy bằng tsx (devDependency)
pnpm --filter @hr-bot/web build     # tạo apps/web/dist, gồm cả font self-hosted
```

Dữ liệu nằm trong SQLite qua module có sẵn `node:sqlite` (không cần thư viện native). Kiểm ngày 01/12/2026 trên Node `v26.11.1`: `node --input-type=module -e "import('node:sqlite').then(()=>console.log(process.version))"` không in `ExperimentalWarning`. Trên VPS chạy lại đúng lệnh này với bản Node thật; có cảnh báo thì service vẫn chạy được.

`pnpm build` ở gốc repo là lệnh tương đương. Bản build chỉ có file tĩnh (không script inline; font nằm trong `dist/assets`, riêng subset cyrillic-ext đủ nhỏ nên Vite nhúng thành `data:` trong CSS), nên CSP chặt ở mục 3 dùng được.

> **Không chạy `pnpm dev` trên VPS.** `dev-fake` nghe `127.0.0.1:3978`, đúng cổng Caddy proxy tới, và có `/dev-login` đăng nhập không cần mật khẩu. Script đã từ chối khi `APP_ENV` khác `development` hoặc `NODE_ENV=production`, nhưng đừng dựa vào đó: trên máy chủ chỉ chạy qua systemd (`hr-bot`).

## 2. Chạy API production

Đặt biến môi trường trong `/etc/hr-bot.env` (quyền 600, không commit): `APP_ENV=production`, `GO_LIVE_DATE`, `SITE_BASE_URL=https://<subdomain>`, `SESSION_SECRET`, `OWNER_EMAIL`, các biến Entra (`ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`), `SHAREPOINT_SITE_ID`, ClickUp (`CLICKUP_API_TOKEN`, `CLICKUP_TEAM_ID`). Các biến còn lại (giờ ca, `PORT`...) có mặc định, xem README. `WEB_DIST_DIR` bỏ trống thì API dùng `apps/web/dist` trong repo; đặt khi dist nằm chỗ khác (đường dẫn tương đối tính từ thư mục chạy).

`SITE_BASE_URL` phải trùng đúng origin người dùng gõ vào trình duyệt, vì mọi `POST` phải có `Origin` khớp nó và link trong thông báo trỏ về đó. Redirect URI của app Entra: `<SITE_BASE_URL>/auth/callback`.

Ví dụ unit systemd `/etc/systemd/system/hr-bot.service` (tự khởi động lại khi crash hoặc VPS reboot, log vào journal):

```ini
[Unit]
Description=HR bot
After=network-online.target
Wants=network-online.target

[Service]
User=hrbot
WorkingDirectory=/opt/hr-bot
EnvironmentFile=/etc/hr-bot.env
ExecStart=/usr/bin/pnpm --filter @hr-bot/api start
Restart=always
RestartSec=5
# API chờ tối đa 10 giây cho request đang chạy rồi dừng jobs khi nhận SIGTERM.
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now hr-bot
journalctl -u hr-bot -f
```

`pnpm start` chạy `NODE_ENV=production node --import tsx src/main.ts` trong `apps/api`. Service nghe `PORT` (mặc định 3978) trên mọi interface của máy; chặn cổng này ở firewall và chỉ mở 80/443 ra ngoài để Caddy là đường vào duy nhất.

Thiếu `apps/web/dist/index.html` thì service vẫn khởi động (bot và `/api/*` chạy), các trang web trả 503 kèm hướng dẫn build, và log có dòng "Chưa có bản build của web".

## 3. Caddy: một origin, một cổng, header an toàn

Toàn bộ lưu lượng đi qua một `reverse_proxy` tới API. Không tách `/api` và file tĩnh sang hai nơi, kẻo cookie và kiểm `Origin` lệch. Caddy giữ nguyên header `Origin` của trình duyệt, đúng thứ API cần.

API chỉ tự đặt `X-Content-Type-Options: nosniff` và `Cache-Control` cho file tĩnh. Các header an toàn còn lại đặt ở Caddy. Ví dụ `/etc/caddy/Caddyfile`:

```caddyfile
hr.example.com {
	encode zstd gzip

	header {
		Strict-Transport-Security "max-age=31536000"
		X-Frame-Options "DENY"
		Referrer-Policy "strict-origin-when-cross-origin"
		Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://login.microsoftonline.com"
		-Server
	}

	# Dữ liệu cá nhân: không để trình duyệt hay proxy giữ lại.
	@api path /api/*
	header @api Cache-Control "no-store"

	reverse_proxy 127.0.0.1:3978
}
```

Vì sao CSP như vậy:

- `script-src 'self'`, `font-src 'self' data:`: bản build không có script inline và dùng font self-hosted (`@fontsource-variable`), không gọi CDN hay Google Fonts. `data:` cần vì Vite nhúng subset font nhỏ (Hanken Grotesk cyrillic-ext) thành `url(data:font/woff2;base64,...)` trong CSS; thiếu thì khi trang có ký tự Cyrillic mở rộng, trình duyệt báo "Refused to load the font".
- `style-src 'self' 'unsafe-inline'`: React và Radix gắn `style="..."` lên phần tử (vị trí popover, độ rộng), CSP chặn thuộc tính này nếu thiếu `'unsafe-inline'`. Script vẫn bị khóa chặt.
- `connect-src 'self'`: FE chỉ gọi `/api/*` cùng origin.
- `frame-ancestors 'none'` cùng `X-Frame-Options: DENY`: không cho nhúng site vào iframe (clickjacking); header cũ giữ cho trình duyệt đời cũ.
- `form-action 'self' https://login.microsoftonline.com`: nút Đăng xuất là form `POST /auth/logout`, sau đó redirect qua `/auth/login` tới Entra; Chrome áp `form-action` lên cả chuỗi redirect nên phải cho phép host Entra, thiếu thì đăng xuất bị chặn.

Sau khi đổi Caddyfile: `sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy`. Mở site, bảng điều khiển trình duyệt không được có lỗi "Refused to ..." (CSP) ở trang Hôm nay, bấm Check-in và Đăng xuất.

## 4. Health check

Route của web (mọi đường dẫn ngoài `/api` và `/auth`) nhận cả `GET` lẫn `HEAD`; `HEAD` trả cùng status và header như `GET`, không có body (không phiên thì 302 sang `/auth/login`), nên `curl -I` hay monitor mặc định dùng `HEAD` đều dùng được. Service chưa có endpoint `/health` riêng; `GET /api/me` không phiên trả 401 JSON, đủ cho thấy tiến trình đang trả lời:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://hr.example.com/api/me      # 401 là khỏe
curl -s -o /dev/null -w '%{http_code}\n' https://hr.example.com/            # 302 sang /auth/login khi chưa đăng nhập
```

Với monitor bên ngoài, đặt mã mong đợi là 401 cho `/api/me`.

## 5. Cập nhật phiên bản

```bash
cd /opt/hr-bot && git pull && pnpm install --frozen-lockfile && pnpm build
sudo systemctl restart hr-bot
```

Phiên đăng nhập là cookie ký bằng `SESSION_SECRET`, nên giữ nguyên khóa này thì người dùng không bị đăng xuất khi restart. API đọc `index.html` mỗi lần có request, nên bản build mới có hiệu lực ngay cả khi chưa restart; restart chỉ cần khi code API đổi.
