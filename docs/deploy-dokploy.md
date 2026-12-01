# Triển khai bằng Dokploy

Cách triển khai đang dùng: Dokploy build image từ `Dockerfile` ở gốc repo, chạy **đúng 1 container**, Traefik của Dokploy cấp HTTPS cho `hr-bot.nomad.id.vn`. Dữ liệu SQLite nằm trong volume `hr-bot-data` gắn vào `/data`. Những gì không nói ở đây (ý nghĩa biến, `import:hr`, sao lưu, CSP, đăng nhập, health check) giống [deploy.md](deploy.md); bỏ qua phần systemd và Caddy ở đó.

Image đã đặt sẵn `APP_ENV=production`, `NODE_ENV=production`, `DATA_DIR=/data`, `TRUST_PROXY=private`, chạy bằng user `node` và nghe cổng 3978. Header an toàn (CSP, HSTS, X-Frame-Options, Referrer-Policy, `no-store` cho `/api/*`) do app tự đặt, không cần middleware Traefik.

## 1. DNS

Bản ghi `A` `hr-bot.nomad.id.vn` trỏ về IP VPS. Nếu dùng Cloudflare thì để **DNS only** (mây xám): bật proxy thì phần tử cuối của `X-Forwarded-For` là IP Cloudflare, giới hạn tốc độ theo IP sẽ gộp mọi người làm một.

## 2. Tạo Application trong Dokploy

1. Project → **Create Service → Application**, đặt tên `hr-bot`.
2. **General → Provider:** GitHub, repo `hr-bot`, branch `main`. **Build Type:** `Dockerfile`, Docker File `Dockerfile`, Docker Context Path `.`.
3. **Environment:** dán các biến dưới (không commit chỗ khác):

   ```bash
   GO_LIVE_DATE=2026-12-07
   SITE_BASE_URL=https://hr-bot.nomad.id.vn
   SESSION_SECRET=<openssl rand -hex 32>
   OWNER_EMAIL=<email Microsoft 365 của owner>
   NOTIFY_FLOW_URLS=<URL bản 1>,<URL bản 2>,...
   NOTIFY_FLOW_SECRET=<secret của flow>
   CLICKUP_API_TOKEN=...
   CLICKUP_TEAM_ID=...
   ```

   `SITE_BASE_URL` phải đúng origin trên (https, không `/` cuối), nếu không mọi `POST` bị 403.
4. **Advanced → Volumes:** thêm **Volume Mount**, Volume Name `hr-bot-data`, Mount Path `/data`. Không dùng bind mount vào thư mục code: deploy lại không được làm mất dữ liệu.
5. **Advanced → Cluster Settings:** Replicas `1`. **Advanced → Swarm Settings → Update Config:**

   ```json
   { "Parallelism": 1, "Order": "stop-first", "FailureAction": "rollback" }
   ```

   Bắt buộc `stop-first`: jobs và dispatcher thông báo chạy trong tiến trình, hai container cùng lúc sẽ gửi thông báo đôi và cùng ghi một file SQLite. Container cũ nhận SIGTERM và có 10 giây dừng gọn.
6. **Advanced → Ports:** để trống. Chỉ Traefik được nói chuyện với container; `TRUST_PROXY=private` tin `X-Forwarded-For` từ mạng nội bộ nên không được mở cổng 3978 ra ngoài.
7. **Domains:** Host `hr-bot.nomad.id.vn`, Path `/`, Container Port `3978`, bật **HTTPS**, Certificate **Let's Encrypt**.

## 3. Deploy lần đầu và nạp dữ liệu

Production không tự tạo DB. Bấm **Deploy**: build xong, container khởi động lại liên tục với log `Chưa có cơ sở dữ liệu /data/hr-bot.db`. Đúng như mong đợi. SSH vào VPS và nạp dữ liệu bằng chính image và biến môi trường của service:

```bash
SVC=$(docker service ls --format '{{.Name}}' | grep hr-bot)     # tên service Dokploy đặt, ví dụ hr-bot-abc123
IMAGE=$(docker service inspect "$SVC" --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}')
VOL=$(docker volume ls --format '{{.Name}}' | grep hr-bot-data)  # volume Dokploy đã tạo
(umask 077; docker service inspect "$SVC" --format '{{range .Spec.TaskTemplate.ContainerSpec.Env}}{{println .}}{{end}}' > /root/hr-bot.env)

hrbot() {  # hrbot <script> [tham số...]: chạy script vận hành trong container tạm, cùng image, env và volume với service
  docker run --rm -it --env-file /root/hr-bot.env -v "$VOL":/data -v /root/hr-bot-import:/import:ro "$IMAGE" pnpm "$@"
}
```

Chép các file CSV (định dạng ở [deploy.md mục 4.1](deploy.md#41-nạp-dữ-liệu-lần-đầu-bằng-importhr)) vào `/root/hr-bot-import/` (`chmod 644` để user `node` trong container đọc được), rồi:

```bash
hrbot import:hr --employees /import/nhan-vien.csv --leaves /import/nghi-phep.csv --holidays /import/ngay-le.csv          # chạy thử
hrbot import:hr --employees /import/nhan-vien.csv --leaves /import/nghi-phep.csv --holidays /import/ngay-le.csv --apply  # tạo DB
```

Trong vòng vài giây Swarm khởi động lại container, lần này có DB. Log trong Dokploy (tab **Logs**) có `Service đã khởi động` và `Đã sao lưu cơ sở dữ liệu`. Xong thì `rm /root/hr-bot.env` (file có secret); lần sau cần thì tạo lại bằng lệnh trên.

Kiểm tra:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://hr-bot.nomad.id.vn/dang-nhap   # 200
curl -s -o /dev/null -w '%{http_code}\n' https://hr-bot.nomad.id.vn/api/me      # 401
curl -sI 'https://hr-bot.nomad.id.vn/auth/verify?token=x' | grep -i referrer     # same-origin
```

## 4. Vận hành

- **Sửa dữ liệu** (`import:hr`, [deploy.md mục 4.2](deploy.md#42-sửa-dữ-liệu-trước-khi-có-trang-quản-trị)): chạy được khi service đang chạy, dùng `hrbot import:hr ...` như trên, hoặc mở **Docker Terminal** của app trong Dokploy rồi gõ `pnpm import:hr ...` (thư mục làm việc đã là `apps/api`; file CSV phải nằm trong container, ví dụ chép vào `/data/import/`).
- **Link đăng nhập khi flow lỗi:** Docker Terminal của app, `pnpm login-link owner@congty.com`.
- **Cập nhật phiên bản:** merge vào `main` rồi bấm **Deploy** (hoặc bật Autodeploy). Migration DB chạy khi khởi động; giữ nguyên `SESSION_SECRET` thì người dùng không bị đăng xuất.
- **Đổi biến môi trường:** sửa ở tab Environment rồi **Redeploy**.

## 5. Sao lưu ra ngoài VPS

Service tự sao lưu mỗi ngày vào `/data/backups` (30 bản, xem [deploy.md mục 5](deploy.md#5-sao-lưu)), nhưng vẫn nằm trên đĩa VPS. **Bắt buộc trước go-live** chép ra ngoài, một trong hai cách:

- **Volume Backups** của Dokploy (app → Volume Backups) tới một Destination S3/R2/B2, chạy hằng ngày.
- `rclone` trên VPS từ thư mục của volume: `docker volume inspect "$VOL" --format '{{.Mountpoint}}'` cho đường dẫn, rồi cron `rclone copy <Mountpoint>/backups offsite:hr-bot-backups` mỗi ngày sau 01:00 giờ VN.

**Khôi phục:** scale app về 0 (hoặc Stop), chép bản sao lưu thành `hr-bot.db` trong volume (xóa `hr-bot.db-wal`, `hr-bot.db-shm` cũ, chủ `1000:1000`), rồi Start.
