# Monorepo FE/BE Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tách site HR (đang là HTML dựng phía server trong `src/site/`) thành FE SPA riêng gọi API JSON của BE, trong một pnpm monorepo.

**Architecture:** `apps/api` giữ toàn bộ code hiện tại (domain, data, bot handlers, jobs, reports) và thay `src/site/` bằng tầng `/api/*` trả JSON, tái dùng `routeAction`, `todayPage`, `viewOfIntent`, `loadReport`. `apps/web` là Vite + React gọi `/api/*`. `packages/contract` chứa kiểu DTO dùng chung. Production: API phục vụ luôn `apps/web/dist` cùng origin, nên giữ cookie phiên `hr_session`, không CORS, đường dẫn thông báo (`linkFor`) không đổi.

**Tech Stack:** pnpm workspaces, Hono (giữ), Vitest (giữ), Vite + React 19 + TypeScript + React Router, Vitest + Testing Library cho FE. *(React/Vite là đề xuất; đổi framework chỉ ảnh hưởng Task 6-7.)*

**Spec:** [docs/superpowers/specs/2026-11-30-power-automate-site-design.md](../specs/2026-11-30-power-automate-site-design.md) mục 6, 7, 10. Plan này chỉ đổi cách dựng giao diện, không đổi quy tắc nghiệp vụ.

## Global Constraints

- Node `>=24`, pnpm; TypeScript `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` (như `tsconfig.json` hiện tại).
- Cookie phiên `hr_session` (ký, `HttpOnly`, `SameSite=Lax`, 12 giờ) và OIDC `hr_oidc` giữ nguyên; `POST` phải có `Origin` đúng `SITE_BASE_URL` (CSRF), như `src/site/app.ts`.
- Route người dùng mở từ thông báo giữ nguyên: `/`, `/giai-trinh/:date/:type/:shift?`, `/duyet`, `/duyet/:id`, `/admin/cham-ho`, `/admin/xuat-cong`, `/bao-cao/ngay/:date`, `/bao-cao/tuan/:date`.
- Ngày dùng chuỗi `LocalDate` (`YYYY-MM-DD`); `Date` trong JSON là ISO 8601 UTC.
- Giao diện tiếng Việt, dùng được trên điện thoại (spec mục 4).
- FE là một site hoàn chỉnh, vận hành được thay hoàn toàn site SSR cũ: đủ mọi trang và chức năng ở spec mục 6.1, kèm trạng thái loading, rỗng, lỗi, 403, 404, hết phiên và đăng xuất. Không để chức năng nào của site cũ bị mất khi xóa SSR (Task 8).
- Mọi việc dựng giao diện FE (Task 6 phần khung, Task 7) phải nạp và áp dụng skill `frontend-design:frontend-design` trước khi viết code giao diện; hướng thiết kế chốt một lần ở Task 7 Step 1 rồi dùng chung cho mọi trang.
- Chỉ các verb giai đoạn 1: `punch`, `lateReason`, `recheckLogwork`, `explain`, `decide`, `proxy` (`PHASE1_VERBS`).
- Commit 1 dòng `<type>(<scope>): <summary>`, không body, không `Co-Authored-By`.

## Review Focus

- Phiên hết hạn giữa chừng khi bấm `POST /api/actions`: API trả `401` JSON, FE chuyển sang `/auth/login?returnTo=<đường dẫn hiện tại>`, không mất ngữ cảnh.
- `returnTo` độc hại (`//evil.com`, `https://evil.com`): vẫn bị `safeReturnTo` chặn khi FE truyền qua.
- Người xem không nhận ra (`employee === null`) và owner: `/api/me` trả đủ cờ để FE hiện lời nhắn liên hệ HR / link báo cáo như SSR hiện tại.
- `Date` null/`LocalDate` trong `View` (ví dụ `inAt: null`) qua JSON rồi FE hiển thị: không crash, không hiện "Invalid Date".
- Đơn đã duyệt bởi người khác lúc mình đang mở trang (`decided`, `retry`): FE hiển thị đúng trạng thái trả về từ `POST`, không giả định đơn còn `pending`.

---

### Task 1: Dựng monorepo, chuyển BE vào `apps/api`

**Files:**
- Modify: `pnpm-workspace.yaml`, `package.json` (root, chỉ còn script điều phối), `tsconfig.json` → `tsconfig.base.json`
- Move (`git mv`): `src`, `scripts`, `tests`, `vitest.config.ts`, `eslint.config.js`, `tsconfig.json` → `apps/api/`
- Create: `apps/api/package.json` (dependencies hiện có của root), `apps/api/tsconfig.json` (extends base)

**Interfaces:**
- Produces: workspace `@hr-portal/api`; script root `pnpm -r test|typecheck|lint`, `pnpm dev:api`.

- [ ] **Step 1:** Chạy `pnpm test && pnpm typecheck && pnpm lint` trên `main`, ghi lại số test đạt làm mốc.
- [ ] **Step 2:** `git mv` các thư mục như trên; `pnpm-workspace.yaml` khai báo `packages: ['apps/*', 'packages/*']` và giữ `allowBuilds`.
- [ ] **Step 3:** Tách `apps/api/package.json` (tên `@hr-portal/api`, scripts `test`/`typecheck`/`lint`/`stress`, dependencies hiện tại) và để root chỉ có `"private": true` kèm script `-r`.
- [ ] **Step 4:** Sửa đường dẫn trong `scripts/stress`, `tests/uat` nếu có (`.env` đọc từ `apps/api/.env`; `.env.example` chuyển vào `apps/api/`).
- [ ] **Step 5:** Verify: `pnpm -r test && pnpm -r typecheck && pnpm -r lint` → số test đạt bằng mốc ở Step 1.
- [ ] **Step 6:** Commit `refactor(repo): move backend into apps/api monorepo`.

### Task 2: `packages/contract` — kiểu DTO dùng chung

**Files:**
- Create: `packages/contract/package.json` (`@hr-portal/contract`, chỉ type, `exports` trỏ thẳng `src/index.ts`), `packages/contract/src/index.ts`
- Test: `packages/contract/src/index.test.ts`

**Interfaces:**
- Produces (tất cả trong `index.ts`, chỉ kiểu thuần JSON, không import từ `apps/api`):
  - `MeDto = { upn: string; isOwner: boolean; employee: { personnelId: string; fullName: string; role: 'Member'|'Head'|'Admin'|'CEO'; unit: string|null } | null }`
  - `ViewDto`: bản JSON của `View` (`src/bot/view.ts`), `Date` → `string`, `LocalDate` → `string`.
  - `ActionResultDto = { kind: 'view'; view: ViewDto } | { kind: 'message'; text: string }`
  - `TodayDto = { punches: ViewDto[]; todo: { text: string; href: string }[]; pendingCount: number }`
  - `ReportDto` = `ReportDocument` (`title`, `sections`); `ApiError = { error: string }`
- [ ] **Step 1:** Viết test biên dịch: một file `.test.ts` gán literal mẫu cho từng DTO (`expectTypeOf`), chạy fail vì chưa có kiểu.
- [ ] **Step 2:** Định nghĩa kiểu như trên, giữ khớp từng `kind` của `View`.
- [ ] **Step 3:** Verify `pnpm --filter @hr-portal/contract test` pass. Commit `feat(contract): add shared api dto types`.

### Task 3: Tầng `/api` — phiên, `me`, serializer

**Files:**
- Create: `apps/api/src/api/app.ts` (`createApi(deps, auth): Hono`), `apps/api/src/api/serialize.ts`, `apps/api/src/api/app.test.ts`
- Modify: `apps/api/src/site/session.ts` (dùng chung, không đổi hành vi)

**Interfaces:**
- Consumes: `readSession`, `resolveViewer`, `safeReturnTo` (giữ nguyên chỗ cũ).
- Produces: `toDto(view: View): ViewDto`, `toActionDto(r: ActionResult): ActionResultDto` trong `serialize.ts`; route `GET /api/me → MeDto`. Middleware: không có phiên → `401 {error}` (không redirect); `POST` sai `Origin` → `403 {error}`.

- [ ] **Step 1:** Test (dùng `makeTestDeps`, `sessionCookie`, `postForm` như `site/app.test.ts`): `GET /api/me` không cookie → 401 JSON; có cookie TNM001 → `employee.personnelId === 'TNM001'`; owner → `isOwner true, employee null`; `POST` Origin sai → 403.
- [ ] **Step 2:** Chạy, thấy fail.
- [ ] **Step 3:** Cài `createApi`; `serialize.ts` chuyển `Date` → ISO bằng `JSON` replacer-free map (không đổi `LocalDate`). Test `toDto` với `inAt: null`.
- [ ] **Step 4:** Verify pass. Commit `feat(api): add session middleware and me endpoint`.

### Task 4: Endpoint đọc (GET)

**Files:**
- Modify: `apps/api/src/api/app.ts`; Create: `apps/api/src/api/reads.test.ts`
- Tái dùng: `todayPage` (`site/pages/today.ts`), `viewOfIntent` + `explanationHtml` logic (`site/pages/explanation.ts`), `pendingForViewer`, `approvalDetailHtml` logic, `loadReport` + `audienceFor` (`site/reports.ts`).

**Interfaces:**
- Produces: `GET /api/today → TodayDto`; `GET /api/explanations/:date/:type/:shift? → ViewDto | 404`; `GET /api/approvals → { items: { requestId, requesterName, type, date, shift }[] }`; `GET /api/approvals/:id → ViewDto | 404`; `GET /api/reports/:period(ngay|tuan)/:date → ReportDto | 403 | 404`; `GET /api/admin/employees → { personnelId, label }[]` (cho form chấm hộ, Admin only, 403 nếu khác).
- Nếu logic lấy dữ liệu đang nằm lẫn trong hàm dựng HTML (`explanationHtml`, `approvalDetailHtml`, `approvalListHtml`), tách phần lấy dữ liệu thành hàm thuần (trả `View`/mảng) cùng file, để SSR cũ và API cùng dùng.

- [ ] **Step 1:** Test từng route với fixture: today của TNM001 lúc 09:00 có `punches`; viewer Member gọi `/api/admin/*` → 403; Member gọi `/api/reports/ngay/…` → 403; ngày sai định dạng → 404; id đơn không tồn tại → 404.
- [ ] **Step 2:** Chạy fail → cài các route → chạy pass. `pnpm --filter @hr-portal/api test` toàn bộ vẫn xanh (SSR chưa bị đụng).
- [ ] **Step 3:** Commit `feat(api): add read endpoints for today, approvals, explanations, reports`.

### Task 5: Endpoint ghi (POST)

**Files:**
- Modify: `apps/api/src/api/app.ts`; Create: `apps/api/src/api/actions.test.ts`

**Interfaces:**
- Produces: `POST /api/actions` body JSON `{ verb: string; [k: string]: string }` → `ActionResultDto`; verb ngoài `PHASE1_VERBS` → `400 {error}`; `employee === null` → `403 {error}`; lỗi handler → `500 {error}` và `logger.error` (giữ thông điệp như `ACTION_FAILED`).
- Produces: `POST /api/admin/export { month: 'YYYY-MM' } → ActionResultDto` (Admin only), bọc `exportMonth`.
- Dùng `routeAction` nguyên trạng; `OWNED_VERBS` vẫn chặn bấm thay người khác.

- [ ] **Step 1:** Test chuyển từ `site/app.test.ts` và `tests/uat/*`: punch hợp lệ → `kind: 'view'` + bản ghi được ghi; punch của người khác → `message`; verb lạ → 400; Origin sai → 403; Member gọi `/api/admin/export` → 403.
- [ ] **Step 2:** Fail → cài → pass. Commit `feat(api): add action and export endpoints`.

### Task 6: Scaffold `apps/web`, auth và client

**Files:**
- Create: `apps/web/{package.json,vite.config.ts,index.html,tsconfig.json}`, `apps/web/src/{main.tsx,api.ts,session.tsx,App.tsx}`, `apps/web/src/api.test.ts`

**Interfaces:**
- Consumes: kiểu từ `@hr-portal/contract`.
- Produces: `api.get<T>(path): Promise<T>`, `api.post<T>(path, body): Promise<T>` — gặp `401` thì `window.location.assign('/auth/login?returnTo=' + encodeURIComponent(location.pathname + location.search))` rồi trả promise không resolve; `useMe(): MeDto` (context nạp `/api/me` một lần). `vite.config.ts` proxy `/api` và `/auth` tới `http://localhost:3978`.

- [ ] **Step 1:** Test `api.test.ts` (mock `fetch`): 401 → gọi `assign` với `returnTo` đúng và encode; 403/500 → throw `Error` mang `error` từ JSON; thành công → trả JSON.
- [ ] **Step 2:** Fail → cài `api.ts`, scaffold Vite/React/Router, `App.tsx` có khung layout (tên người dùng, nút Đăng xuất = `POST /auth/logout` kèm form) và route trống. Pass.
- [ ] **Step 3:** Chạy `pnpm --filter @hr-portal/web build` thành công. Commit `feat(web): scaffold vite react app with api client`.

### Task 7: Các trang FE

**Files:**
- Create: `apps/web/src/pages/{Today,Explanation,Approvals,ApprovalDetail,AdminProxy,AdminExport,Report}.tsx`, `apps/web/src/components/ViewCard.tsx` (dựng từng `ViewDto.kind`), kèm `*.test.tsx`
- Port nội dung hiển thị từ `apps/api/src/site/render/{punch,request,report,view}.ts` (chữ, nhãn, trạng thái giữ y nguyên).

**Interfaces:**
- Consumes: `api.get/post`, `useMe`, các DTO. `ViewCard` nhận `{ view: ViewDto; returnTo: string; onResult(r: ActionResultDto): void }`.
- Mỗi form gửi `POST /api/actions` rồi thay card bằng `view` mới hoặc hiện `message`, không tải lại trang.

- [ ] **Step 1 (thiết kế, làm trước mọi trang):** Nạp skill `frontend-design:frontend-design`, chốt hướng thẩm mỹ cho công cụ chấm công nội bộ (đọc nhanh, dùng một tay trên điện thoại, nút chấm công lớn và rõ), rồi tạo nền dùng chung bằng Tailwind 4 + shadcn/ui (đã được cho phép), theme riêng theo hướng đã chốt, không dùng mặc định của shadcn: design tokens (màu có chế độ tối, chữ, khoảng cách, bo góc) và component nền `AppShell`, `Card`, `Button`, `Badge`, `Table`, `Field`, `EmptyState`, `ErrorState`, `Skeleton` (component có sẵn trong shadcn thì dùng shadcn, không tự viết trùng). Ghi hướng thiết kế đã chốt (3-5 dòng) vào `apps/web/DESIGN.md`. Mọi trang sau chỉ dùng các thành phần này.
- [ ] **Step 2 (bảng đối chiếu chức năng):** Tạo `apps/web/PARITY.md` liệt kê từng dòng của spec mục 6.1 và 6.2 (Hôm nay, việc cần làm, Giải trình, Duyệt kèm ghi chú từ chối, Chấm hộ 1 người/toàn công ty, Xuất công, Báo cáo ngày/tuần theo vai, điều hướng ngày trước/sau, link sang đơn từ báo cáo, hỏi lý do muộn, ghi giờ ra thực tế, thông báo hết hạn) kèm tên trang FE và test phủ nó. Task 8 chỉ được xóa SSR khi mọi dòng đã tích.
- [ ] **Step 3:** Với mỗi trang, test Testing Library theo kịch bản: Today hiển thị khung chưa mở ("Mở lúc 12:00" không có nút), khung đang mở có nút Check-in, `employee: null` hiện "Chưa nhận ra bạn, liên hệ HR", owner thấy link báo cáo; bấm Check-in → gọi `POST /api/actions` đúng body và hiển thị `view` trả về; đơn `decided` hiển thị trạng thái, không còn nút; `inAt: null` không hiện "Invalid Date".
- [ ] **Step 4:** Fail → cài trang (loading, rỗng, lỗi, 403, 404 đều có giao diện) → pass. Mỗi trang một commit nhỏ `feat(web): add <page> page`.
- [ ] **Step 5:** Trang đăng nhập không có: FE chuyển thẳng sang `/auth/login`; thêm trang `Forbidden` và `NotFound` dùng chung cho mọi route.
- [ ] **Step 6:** Mở từng trang bằng trình duyệt ở 375px và 1280px, sáng/tối, chụp màn hình kiểm tra; chạy `/ui-review` rồi `/ui-polish` cho các lỗi còn lại.

### Task 8: Phục vụ FE từ API, bỏ SSR cũ

**Files:**
- Modify: `apps/api/src/main.ts` (mount `createApi`, `/auth/*`, phục vụ `apps/web/dist` + fallback `index.html` cho mọi `GET` không phải `/api`, `/auth`); `apps/api/src/site/app.ts` rút còn `/auth/*`
- Delete: `apps/api/src/site/pages/`, `apps/api/src/site/render/`, các test SSR đã có test tương đương ở Task 3-5
- Modify: `tests/uat/*` (đổi `siteApp.request` HTML sang `/api/*`), `scripts/stress/*`

**Interfaces:**
- Consumes: `createApi`, `createEntraAuth`. `linkFor` (`notify/notification-card.ts`) không đổi vì route SPA giữ nguyên.

- [ ] **Step 0:** Điều kiện vào task: `apps/web/PARITY.md` đã tích đủ mọi dòng; chưa đủ thì không xóa SSR.
- [ ] **Step 1:** Viết test: `GET /giai-trinh/2026-12-07/MISSING_PUNCH/Sáng` không phiên → 302 `/auth/login?returnTo=…`; có phiên → trả `index.html`; `GET /api/unknown` → 404 JSON, không rơi vào fallback SPA.
- [ ] **Step 2:** Cài, chạy toàn bộ `pnpm -r test`: 16 UAT + stress 25 người vẫn xanh trên API mới.
- [ ] **Step 3:** Xóa SSR chết, `pnpm -r typecheck && pnpm -r lint`. Commit `refactor(api): serve spa and drop server rendered pages`.

### Task 9: Dev, build, triển khai

**Files:**
- Create: `README.md` (root: chạy dev, build), `apps/api/scripts/dev-fake.ts` (server dữ liệu giả như cách em chạy thử hôm nay, có `/dev-login`, chỉ dùng khi `APP_ENV=development`)
- Modify: Caddy/VPS tài liệu triển khai trong `docs/` (build FE rồi chạy API; một origin, một cổng).

- [ ] **Step 1:** `pnpm dev` chạy song song API (fake) và Vite; mở `/dev-login` rồi thấy trang Hôm nay thật từ FE.
- [ ] **Step 2:** `pnpm build` → API chạy `NODE_ENV=production` phục vụ FE; kiểm tay các route ở Global Constraints.
- [ ] **Step 3:** Commit `docs(repo): document monorepo dev and deploy`.
