# Image chạy HR Portal trên Dokploy: một container, một tiến trình, dữ liệu trong PostgreSQL (DATABASE_URL), file xuất công trong volume /data. Xem docs/deploy-dokploy.md.
FROM node:24-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN npm install -g pnpm@12.11.2
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contract/package.json packages/contract/
# Cài đủ, không --prod: API chạy bằng tsx (devDependency).
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# pnpm_config_verify_deps_before_run: pnpm không tự chạy install trước mỗi script (user node không ghi được node_modules).
ENV NODE_ENV=production APP_ENV=production DATA_DIR=/data TRUST_PROXY=private pnpm_config_verify_deps_before_run=false
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3978
# Gọi node trực tiếp (giống `pnpm start`) để SIGTERM tới thẳng tiến trình, service dừng gọn khi Dokploy deploy lại.
WORKDIR /app/apps/api
CMD ["node", "--import", "tsx", "src/main.ts"]
