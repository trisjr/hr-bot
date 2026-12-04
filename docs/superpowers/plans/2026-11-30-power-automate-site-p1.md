# Power Automate + site HR, giai đoạn 1: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bỏ Teams bot. Thông báo đi qua Power Automate, mọi thao tác làm trên site HR, sẵn sàng go-live 07/12/2026.

**Architecture:** Giữ một process Node như cũ. Lõi (domain, repo SharePoint, ClickUp, báo cáo, Excel, lịch chạy) không đổi. `CardSender` được cài bằng `NotificationSender`: mỗi thông báo là một item trong list `HR_Notifications`, và một flow Power Automate đọc list đó để gửi tin Teams. Handler trả `View` thay vì Adaptive Card. Site là HTML dựng phía server bằng Hono, đăng nhập bằng Entra ID (OIDC).

**Tech Stack:** Node ≥ 24, TypeScript, Vitest, zod, `hono` 4, `@hono/node-server` 1, `openid-client` 6, Microsoft Graph, Power Automate.

**Spec:** [2026-11-30-power-automate-site-design.md](../specs/2026-11-30-power-automate-site-design.md). Mọi quy tắc không nhắc tới ở đó lấy theo [design gốc](../specs/2026-11-25-hr-portal-design.md).

## Global Constraints

- Chạy test: `TZ=UTC pnpm test`. Trước mỗi commit: `pnpm typecheck`, `pnpm lint` và test đều phải sạch.
- Commit message 1 dòng: `<type>(<scope>): <short summary>`. Không viết body, không thêm trailer.
- Không sửa `src/domain/`, `src/integrations/clickup/`, `src/export/`.
- Site chỉ ghi dữ liệu qua handler trong `src/bot/` (`writeDay`, `submitRequest`, …), không gọi `mutate` hay `create` của repo trực tiếp.
- `GET` không bao giờ ghi dữ liệu. Mọi `POST` phải có header `Origin` đúng bằng `new URL(SITE_BASE_URL).origin`; sai hoặc thiếu thì trả 403.
- Mọi chuỗi đưa vào HTML đều phải được escape (dùng `html` của `hono/html`, không ghép chuỗi tay).
- Câu chữ hiển thị viết bằng tiếng Việt. Giờ hiển thị theo GMT+7, định dạng bằng `formatTime`, `formatDate`, `formatDateTime`.
- Giữ giá trị `SourceAudit` `Tự bấm Teams` (đây là Choice đã có trên site; đổi tên phải migrate dữ liệu). Mốc bấm trên site vẫn ghi giá trị này.
- Giữ nguyên các cột của `HR_Portal_State` trên SharePoint; chỉ bỏ phần code đọc ghi `CONVERSATION`.
- Giai đoạn 1 không có giao diện cho `/baomuon`, `/dangkyot` và thẻ OT. Code nghiệp vụ của chúng vẫn giữ.
- Mỗi task phải để build xanh: không được để code dang dở chờ task sau mới chạy được.

## Review Focus

1. **Phiên đăng nhập hết hạn lúc đang bấm:** lượt `POST` không được ghi gì; người dùng được chuyển sang đăng nhập rồi quay lại đúng trang trước. Test ở Task 6.
2. **Trang mở từ trước lúc khung giờ đóng:** bấm Check-in lúc 12:01 trên trang mở lúc 11:59 phải ra "Đã hết hạn", không ghi mốc. Test ở Task 7.
3. **Bấm hai lần hoặc mở hai tab:** hai `POST` Check-in gần như cùng lúc chỉ ghi một mốc, và cả hai đều nhận trạng thái đã check-in. Test ở Task 7.
4. **Không có người nhận hợp lệ:** người không tìm được email làm thông báo vào trạng thái `Lỗi` và có `ADMIN_ALERT`. Không có Admin nào `Active` thì cảnh báo vẫn tới owner. Test ở Task 3.
5. **Mã đơn và ca có dấu trong URL** (`Sáng`, `Chiều`): link trong thông báo phải mở đúng trang. Test ở Task 3 (dựng link) và Task 8 (đọc link).

---

## Bản đồ file

| File | Trách nhiệm |
| :--- | :--- |
| `src/shared/model/notification.ts`, `src/data/notification-repo.ts` | Item `HR_Notifications` và repo |
| `src/notify/notification-card.ts` | Dựng thẻ tĩnh và link cho từng `CardIntent` |
| `src/notify/notification-sender.ts` | `CardSender` ghi vào `HR_Notifications` |
| `src/bot/view.ts` | Kiểu `View`, `ActionResult` và các view (chuyển từ `src/cards/`) |
| `src/bot/labels.ts` | Câu chữ dùng chung giữa handler và site (`SLOT_LABELS`, `REQUEST_TITLE`, `EXPLANATION_REASONS`, `EXPIRED_TEXT`) |
| `src/shared/format.ts` | `formatTime`, `formatDate`, `formatDateTime` (chuyển từ `src/cards/common.ts`) |
| `src/site/app.ts` | `createSite`: ghép route và middleware |
| `src/site/auth.ts`, `src/site/session.ts`, `src/site/viewer.ts` | OIDC, cookie phiên, người xem |
| `src/site/layout.ts`, `src/site/render/*.ts` | HTML chung và HTML của từng `View` |
| `src/site/pages/*.ts` | Route của từng trang |
| `src/site/pending.ts`, `src/site/reports.ts` | Đơn chờ của người xem; dựng `ReportDocument` cho trang báo cáo |
| `src/site/testing.ts` | Auth giả, cookie phiên và gửi form cho test |

---

### Task 1: List `HR_Notifications` và repo

**Files:**
- Create: `src/shared/model/notification.ts`, `src/data/notification-repo.ts`, `src/data/notification-repo.test.ts`
- Modify: `src/shared/ports/repos.ts`, `src/data/schema.ts`, `src/data/index.ts`, `src/shared/fakes/in-memory-repos.ts`, `src/data/testing/repo-contract.ts`, `scripts/provision/README.md`

**Interfaces:**
- Produces:
  ```ts
  export type NotificationStatus = 'Chờ gửi' | 'Đã gửi' | 'Lỗi';
  export interface NotificationEntry {
    key: string; recipient: string; kind: CardIntent['kind']; workDate: LocalDate;
    card: unknown; status: NotificationStatus; error: string | null; createdAt: Date; updatedAt: Date;
  }
  export type NewNotification = Pick<NotificationEntry, 'key' | 'recipient' | 'kind' | 'workDate' | 'card'>;
  export interface NotificationRepo {
    /** Tạo item `Chờ gửi`. `key` đã có thì không làm gì, kể cả khi `card` khác. */
    enqueue(n: NewNotification): Promise<void>;
    /** Lọc theo `WorkDate`, lấy cả hai đầu. */
    listInRange(from: LocalDate, to: LocalDate): Promise<NotificationEntry[]>;
  }
  ```
- `SharePointRepos.notifications: NotificationRepo`. `createInMemoryRepos(clock).notifications` là `InMemoryNotificationRepo`, có thêm `markSent(key)` và `markFailed(key, error)` để test giả lập flow.

- [ ] **Step 1:** Thêm `HR_Notifications` vào `ListName` và `SCHEMA` theo design mục 5.2: `Title` unique và indexed; `Recipient` text; `Kind` choice `CARD_KINDS`; `WorkDate` dateOnly indexed; `Card` json; `Status` choice `NOTIFICATION_STATUSES`; `Error` note; `CreatedAt`, `UpdatedAt`.
- [ ] **Step 2:** Viết `SharePointNotificationRepo`. `enqueue` dùng `ListStore.upsertByTitle(key, current => current === null ? fields : null)`, tức là có rồi thì không ghi. `listInRange` dùng `queryDateRange('WorkDate', from, to)`.
- [ ] **Step 3:** Viết bản in-memory, thêm contract chung vào `repo-contract.ts` cho cả hai bản, và nối vào `createSharePointRepos`.
- [ ] **Step 4:** Test (contract, chạy cho cả fake Graph lẫn in-memory):
  - `enqueue` rồi `listInRange` trả đúng 1 item, `status = 'Chờ gửi'`, `card` giữ nguyên (`toEqual` với object đã đưa vào).
  - Lần `enqueue` thứ hai cùng `key` (khác `card`), kể cả sau `markSent`, vẫn chỉ có 1 item, `card` cũ, `status` không đổi.
  - `listInRange('2026-12-07', '2026-12-08')` lấy cả item ngày 07 và 08, bỏ ngày 06 và 09.
  - Test schema: `HR_Notifications.title` có `unique: true, indexed: true`, cột `WorkDate` có `indexed: true`.
- [ ] **Step 5:** Ghi trong README provisioning rằng chạy provisioning lại để tạo list mới. Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`.
- [ ] **Step 6:** Commit `feat(data): add hr_notifications list and repo`

### Task 2: Flow Power Automate và spike (anh làm tay)

Không có code. Đây là bước go/no-go thay cho spike Teams cũ.

- [ ] **Step 1:** Chạy provisioning trên `HR-Portal-Dev` theo `scripts/provision/README.md`. Phải thấy list `HR_Notifications`.
- [ ] **Step 2:** Tạo flow trên tài khoản của anh, đúng theo design mục 5.1:
  - Trigger "When an item is created", site `HR-Portal-Dev`, list `HR_Notifications`.
  - Action "Post card in a chat or channel": Post as `Flow bot`, Post in `Chat with Flow bot`, Recipient = `Recipient`, Adaptive Card = `Card`.
  - "Update item": `Status = Đã gửi`.
  - Nhánh song song có *Configure run after = has failed* trên action gửi: "Update item" với `Status = Lỗi`, `Error` = `outputs` của action gửi.
- [ ] **Step 3:** Tạo tay một item với `Recipient` là UPN của anh và `Card` là thẻ mẫu dưới đây. Kết quả cần thấy: tin nhắn từ "Workflows" đến, nút mở đúng link, item chuyển `Đã gửi`. Ghi lại số phút từ lúc tạo item tới lúc tin nhắn đến.
  ```json
  {"type":"AdaptiveCard","$schema":"http://adaptivecards.io/schemas/adaptive-card.json","version":"1.4",
   "body":[{"type":"TextBlock","text":"HR Portal: thử thông báo","weight":"Bolder","wrap":true}],
   "actions":[{"type":"Action.OpenUrl","title":"Mở trang","url":"https://example.com/"}]}
  ```
- [ ] **Step 4:** Tạo item với `Recipient = khong-ton-tai@tenomad.com`. Kết quả cần thấy: item chuyển `Lỗi` và `Error` có nội dung.
- [ ] **Step 5:** Ghi kết quả vào mục "Kết quả DoD" cuối plan này. **Dừng lại và báo** nếu flow không gửi được tin 1-1 hoặc trễ quá 5 phút (design mục 5.1).

### Task 3: Bỏ Teams, gửi thông báo qua `HR_Notifications`

**Files:**
- Create: `src/notify/notification-card.ts`, `src/notify/notification-sender.ts` (kèm test)
- Modify: `src/shared/config.ts`, `.env.example`, `src/shared/ports/card-sender.ts`, `src/jobs/recipients.ts`, `src/jobs/reports.ts`, `src/jobs/scheduler.ts`, `src/jobs/send.ts`, `src/jobs/month-close.ts`, `src/bot/logging-card-sender.ts`, `src/bot/router.ts`, `src/bot/identity.ts`, `src/service.ts`, `src/main.ts`, `src/shared/fakes/recording-card-sender.ts`, `src/jobs/testing/faulty-card-sender.ts`, `src/jobs/testing/harness.ts`, `package.json` cùng các test liên quan
- Delete: `src/bot/app.ts`, `src/bot/card-sender.ts`, `src/bot/card-sender.test.ts`, `src/bot/dev/`, `src/bot/manifest.test.ts`, `appPackage/`, `scripts/spike/`

**Interfaces:**
- Consumes: `NotificationRepo` (Task 1).
- Produces:
  ```ts
  // config
  Config.site: { baseUrl: string; sessionSecret: string }   // SITE_BASE_URL, SESSION_SECRET
  Config.ownerEmail: string                                  // OWNER_EMAIL
  // Bỏ Config.reports. BotDeps.config đổi thành Pick<Config, 'shifts' | 'goLiveDate' | 'site' | 'ownerEmail'>.
  // card-sender.ts
  export type CardTarget = { kind: 'person'; personnelId: string } | { kind: 'email'; email: string };
  // REPORT bỏ `document`: WithDate<{ kind: 'REPORT'; period: 'Ngày' | 'Tuần'; audience: ReportAudience }>
  export interface CardSender { send(target: CardTarget, intent: CardIntent): Promise<void> } // bỏ update, SentCard
  // recipients.ts (thay reportRecipients)
  export function adminTargets(employees: Employee[], ownerEmail: string): CardTarget[];
  // jobs/reports.ts
  export async function reportItems(ctx: JobContext, date: LocalDate, periods: ('Ngày' | 'Tuần')[]): Promise<SendItem[]>;
  // notify
  export interface NotificationCard { type: 'AdaptiveCard'; $schema: string; version: '1.4'; body: unknown[]; actions: [{ type: 'Action.OpenUrl'; title: string; url: string }] }
  export function linkFor(intent: CardIntent, baseUrl: string): string;
  export function notificationCard(intent: CardIntent, baseUrl: string): NotificationCard;
  export class NotificationSender implements CardSender {
    constructor(deps: { employees: EmployeeRepo; notifications: NotificationRepo; baseUrl: string });
  }
  ```

- [ ] **Step 1: Config.** Thêm `SITE_BASE_URL` (URL hợp lệ, bỏ `/` ở cuối; bắt buộc `https:` khi `APP_ENV=production`), `SESSION_SECRET` (ít nhất 32 ký tự) và `OWNER_EMAIL` (email). Bỏ `ADMIN_REPORT_CONVERSATION_ID` và `CEO_REPORT_CONVERSATION_ID`. Cập nhật `.env.example`.
- [ ] **Step 2: Người nhận.**
  - `cardKey` lấy người nhận là `personnelId`, hoặc `email` viết thường.
  - `adminTargets` trả mọi Admin `Active` (theo `personnelId` tăng dần) rồi tới owner. Owner trùng email với một Admin (không phân biệt hoa thường) thì không thêm lần nữa.
  - `sendAdminAlert` gửi tới từng target, mỗi target tra nhật ký riêng.
  - `closeMonth` gửi `EXPORT_READY` tới mọi target. Nó lấy lại `url` từ bất kỳ dòng nhật ký nào của tháng đó đã có link, và chỉ coi là xong khi mọi target `Đã gửi`.
  - `reportPlans` thành: `CHAIN_1800` → `['Ngày']`; `CHAIN_1815` → `['Tuần']` nếu là ngày làm việc cuối tuần, ngược lại `[]`. Báo cáo luôn ở vai Admin, gửi tới `adminTargets`.
  - Bỏ `prepare` và `EMPTY_DOCUMENT` trong `reportItems`, bỏ `loggedIntent` trong `LoggingCardSender`.
- [ ] **Step 3: Thẻ và link.**
  - `linkFor` theo design mục 5.4:
    - `CHECK_IN`, `CHECK_OUT`, `OT_PUNCH` → `${base}/`
    - `EXPLANATION` → `${base}/giai-trinh/${workDate}/${requestType}` và thêm `/${encodeURIComponent(shift)}` khi có ca
    - `APPROVAL` → `${base}/duyet/${encodeURIComponent(requestId)}`
    - `REPORT` → `${base}/bao-cao/ngay/${workDate}` hoặc `${base}/bao-cao/tuan/${workDate}`
    - `EXPORT_READY` → `url` giữ nguyên
    - `ADMIN_ALERT` → `${base}/bao-cao/ngay/${workDate}`
  - `notificationCard`: TextBlock đầu đậm, có tiền tố `HR Portal: `, và đúng một nút `Action.OpenUrl` trỏ tới `linkFor`. Câu chữ:

    | Kind | Tiêu đề | Dòng nội dung | Nút |
    | :--- | :--- | :--- | :--- |
    | `CHECK_IN` / `CHECK_OUT` | `Check-in ca sáng` (đổi theo loại và ca) | `Đã tới giờ check-in ca sáng ngày dd/MM/yyyy.` | `Mở trang chấm công` |
    | `EXPLANATION` | `Cần giải trình` | `Ca sáng ngày dd/MM/yyyy thiếu mốc giờ.` hoặc `Ngày dd/MM/yyyy chưa có logwork.`, kèm `Hạn nộp: HH:mm dd/MM/yyyy.` | `Giải trình` |
    | `APPROVAL` | `Có đơn cần duyệt` | `Có một đơn mới đang chờ bạn duyệt.` | `Xem đơn` |
    | `REPORT` | `Báo cáo ngày dd/MM/yyyy` hoặc `Báo cáo tuần Wnn` | `Báo cáo đã sẵn sàng.` | `Xem báo cáo` |
    | `EXPORT_READY` | `Bảng công tháng MM/YYYY` | `File bảng công đã tạo xong.` | `Mở file` |
    | `ADMIN_ALERT` | `Cảnh báo` | `message` | `Mở báo cáo hôm nay` |
    | `OT_PUNCH` | `Chấm giờ OT` | `Đã tới giờ chấm OT ngày dd/MM/yyyy.` | `Mở trang chấm công` |

- [ ] **Step 4: Sender và wiring.**
  - `NotificationSender.send`: target `person` lấy `email` của nhân viên trong `employees.list()`; không có người đó hoặc email rỗng thì ném `Error` có `personnelId` trong nội dung. Target `email` dùng email đó. Sau đó gọi `enqueue({ key: cardKey(target, intent), recipient, kind, workDate, card: notificationCard(...) })`.
  - `LoggingCardSender` ghi `conversationId: null, activityId: null`.
  - `buildService(config, { graph, logwork?, clock?, logger? })` không còn `transport`. `main.ts` không còn Teams `App`: làm mới cache, rồi `jobs.bootstrap()` và `jobs.start()`. Site được gắn vào ở Task 6.
  - Xóa `respondToAction`, `InvokeResponse`, `handleInstall`, `asConversationType` và các file trong danh sách Delete. Gỡ `@microsoft/teams.apps` khỏi `package.json`, chạy `pnpm install`.
  - Harness: thay `ceoConversationId` và `HARNESS_ADMIN_CONVERSATION` bằng `ownerEmail` (mặc định `owner@tenomad.com`).
- [ ] **Step 5: Test.**
  - Config: thiếu cả 3 biến mới thì `ConfigError.variables` chứa đủ 3 tên; `SESSION_SECRET` 31 ký tự thì lỗi; `SITE_BASE_URL=http://…` với `APP_ENV=production` thì lỗi; thiếu `ADMIN_REPORT_CONVERSATION_ID` thì vẫn hợp lệ.
  - `adminTargets`: 2 Admin `Active` (`TNM009`, `TNM002`), 1 Admin không `Active` và owner → `[TNM002, TNM009, email owner]`. Owner trùng email `TNM002` (khác hoa thường) → chỉ còn 2 person. Không có Admin `Active` → `[email owner]`.
  - `cardKey({ kind: 'email', email: 'Owner@Tenomad.com' }, alert)` kết thúc bằng `-owner@tenomad.com`.
  - `linkFor`: `EXPLANATION` `MISSING_PUNCH` ca `Sáng` ngày `2026-12-07` với base `https://hr.example.com` → `https://hr.example.com/giai-trinh/2026-12-07/MISSING_PUNCH/S%C3%A1ng`. Có thêm một assert cho mỗi kind còn lại theo bảng ở Step 3.
  - `notificationCard`: `actions` dài đúng 1, `url === linkFor(...)`. Body của `ADMIN_ALERT` chứa `message`.
  - `NotificationSender`: gửi tới person thì `recipient` là email của nhân viên. Gửi tới personnelId lạ thì reject và không có item nào. Gửi hai lần cùng intent thì chỉ có 1 item.
  - Jobs (harness): `CHAIN_1800` ngày Thứ 6 gửi `REPORT` `Ngày` đúng cho mỗi admin target và không gửi cho Head. `CHAIN_1815` Thứ 6 gửi `REPORT` `Tuần` cho admin target và không gửi gì cho CEO. `CHAIN_1815` Thứ 5 không gửi gì. `ADMIN_ALERT` tới mọi admin target. `MONTH_CLOSE` xuất đúng 1 file và gửi `EXPORT_READY` tới mọi target. Chạy lại sau khi mới có một target `Đã gửi` thì không xuất file mới.
  - Harness dùng `LoggingCardSender(new NotificationSender(...))` với một nhân viên có `email` rỗng, chạy slot `CHECK_IN_AM` → nhật ký thẻ người đó là `Lỗi`, và có `ADMIN_ALERT` `SEND-FAILED-…` tới owner (Review Focus 4).
- [ ] **Step 6:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`.
- [ ] **Step 7:** Commit `feat(notify): send notifications through power automate instead of teams bot`

### Task 4: Bỏ conversation; mục "Thông báo gửi lỗi"

**Files:**
- Modify: `src/shared/model/bot-state.ts`, `src/shared/ports/repos.ts`, `src/data/bot-state-repo.ts`, `src/shared/fakes/in-memory-repos.ts`, `src/data/testing/repo-contract.ts`, `src/jobs/cache.ts`, `src/jobs/rescan.ts`, `src/jobs/send.ts`, `src/jobs/scheduler.ts`, `src/bot/identity.ts`, `src/bot/router.ts`, `src/bot/testing/fixtures.ts`, `src/jobs/testing/harness.ts`, `scripts/stress/stress.ts`, `src/shared/ports/reports.ts`, `src/reports/dataset-loader.ts`, `src/reports/metrics/data-errors.ts`, `src/reports/daily/admin.ts`, `src/reports/labels.ts`, `src/reports/testing/fixtures.ts`, `src/service.ts` cùng các test liên quan

**Interfaces:**
- Consumes: `NotificationRepo`, `NotificationEntry` (Task 1).
- Produces:
  ```ts
  // BotStateRepo chỉ còn getCard, putCard, listCards. ConversationEntry bị xóa.
  export async function employeeByUpn(deps: Pick<BotDeps, 'employees'>, upn: string): Promise<Employee | null>; // identity.ts
  export async function routeAction(deps: BotDeps, i: { actor: Employee; verb: string; data: unknown }): Promise<CardResult>;
  // ReportDataset: bỏ `conversations`, thêm `notifications: NotificationEntry[]`
  export interface NotificationFailure { recipient: string; kind: CardIntent['kind']; error: string | null }
  export function notificationFailures(dataset: ReportDataset, date: LocalDate, now: Date): NotificationFailure[]; // metrics/data-errors.ts
  ```

- [ ] **Step 1:** Xóa mọi code `CONVERSATION`:
  - Bỏ ba method conversation của `BotStateRepo` và phần conversation của cache.
  - Bỏ `linkConversations` trong rescan và `resendAfterInstall` trong scheduler.
  - `shouldSend` gặp `Lỗi` thì luôn trả `false`, và hàm không còn tham số `conversations`.
  - `resolveActor` đổi thành `employeeByUpn`, so `Email` không phân biệt hoa thường và chỉ lấy người `Active`.
  - `routeAction` nhận `actor` trực tiếp và giữ kiểm tra "Thẻ này không phải của bạn."
  - Stress script dựng actor từ `employees`.
  - Harness bỏ bước seed conversation.
  - Helper trong fixtures bị bỏ trống thì xóa luôn.
- [ ] **Step 2:** Đổi phần báo cáo:
  - Loader đọc `notifications.listInRange(from, to)`.
  - Bỏ `UPN_UNMATCHED` và `notInstalled`.
  - Báo cáo ngày Admin thay mục "Chưa cài bot" bằng mục heading `Thông báo gửi lỗi`, `emptyText` `Mọi thông báo đã gửi`. Mỗi dòng là `${recipient}: ${kind} (${error ?? 'chưa gửi sau 15 phút'})`.
  - `notificationFailures` lấy item có `workDate === date` và thỏa một trong hai điều kiện: `status === 'Lỗi'`, hoặc `status === 'Chờ gửi'` và `now − createdAt ≥ 15 phút`.
- [ ] **Step 3: Test.**
  - `notificationFailures` với ngày `D`, `now = D 18:00`: item `Lỗi` → có. `Chờ gửi` tạo lúc 17:45 → có, `error` là `null` (đúng mốc 15 phút). `Chờ gửi` tạo lúc 17:46 → không. `Đã gửi` → không. `Lỗi` của ngày khác → không.
  - Báo cáo ngày Admin có section `Thông báo gửi lỗi` và không còn chuỗi `Chưa cài bot`.
  - `shouldSend` với `Lỗi` trả `false` ở cả `tick` lẫn `bootstrap`.
  - `employeeByUpn('TRISJR@tenomad.com')` khớp `trisjr@tenomad.com`. Người không `Active` → `null`.
  - `routeAction` với `punch` của personnelId khác actor → `notice('Thẻ này không phải của bạn.')`.
- [ ] **Step 4:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`.
- [ ] **Step 5:** Commit `refactor(bot): drop teams conversations and report notification failures`

### Task 5: Handler trả `View` thay vì Adaptive Card

Đây là refactor cơ học: kịch bản và kết quả nghiệp vụ của từng test giữ nguyên, chỉ đổi phần assert từ thẻ sang view. Các file trong `src/cards/` **chưa xóa**: chúng nhận đúng kiểu view, và Task 7–10 chép câu chữ từ đó sang HTML rồi xóa dần.

**Files:**
- Create: `src/bot/view.ts`, `src/bot/labels.ts`, `src/shared/format.ts`, `src/bot/testing/views.ts`
- Move: `src/cards/action-data.ts` (+test) → `src/bot/action-data.ts`
- Modify: mọi handler trong `src/bot/handlers/`, `src/bot/commands/{proxy,late-notice,ot-request,export}.ts`, `src/bot/views.ts`, `src/bot/deps.ts`, `src/bot/router.ts`, `src/bot/requests.ts`, các file `src/cards/*.ts` (đổi import kiểu), `tests/uat/support.ts`, `tests/uat/*.test.ts`, các test của `src/bot/`
- Delete: `src/bot/commands/parse.ts` (+test), `routeMessage` và `HELP_TEXT` trong router, `showLateNoticeForm`, `showOtRequestForm`, `showProxyForm`, `Reply`

**Interfaces:**
- Produces:
  ```ts
  // src/bot/view.ts — CheckInView, CheckOutView, OtPunchView, LatePrompt, ExplanationView, ApprovalView,
  // ApprovalPunches được chuyển nguyên từ src/cards/ sang đây.
  export type View =
    | { kind: 'checkIn'; view: CheckInView }
    | { kind: 'checkOut'; view: CheckOutView }
    | { kind: 'otPunch'; view: OtPunchView }
    | { kind: 'explanation'; view: ExplanationView }
    | { kind: 'approval'; view: ApprovalView }
    | { kind: 'exportReady'; month: string; url: string }
    | { kind: 'notice'; title: string; lines: string[] };
  export type ActionResult = { kind: 'view'; view: View } | { kind: 'message'; text: string };
  export const viewResult: (view: View) => ActionResult;
  // deps.ts: notice(text) giữ nguyên, trả ActionResult. CardResult và cardResult bị xóa.
  export type ViewIntent = Extract<CardIntent, { kind: 'CHECK_IN' | 'CHECK_OUT' | 'OT_PUNCH' | 'EXPLANATION' | 'APPROVAL' }>;
  export async function viewOfIntent(deps: ViewDeps, personnelId: string | null, intent: ViewIntent, now: Date): Promise<View>; // thay renderIntent
  // late.ts: expiredCheckInView, checkInDoneView; approval.ts: approvalView, canDecide (export)
  export async function routeAction(deps: BotDeps, i: { actor: Employee; verb: string; data: unknown }): Promise<ActionResult>;
  export async function exportMonth(deps: BotDeps, actor: Employee, monthText: string): Promise<ActionResult>; // thay runExport
  ```

- [ ] **Step 1:** Tạo `view.ts`, `labels.ts`, `format.ts`, chuyển kiểu và câu chữ dùng chung sang đó. `src/cards/*.ts` import ngược lại từ các file mới.
- [ ] **Step 2:** Đổi mọi lệnh gọi `renderX(v)` trong handler và command thành `viewResult({ kind: 'x', view: v })`. `renderNotice(title, lines)` thành `{ kind: 'notice', title, lines }`. Đổi `renderIntent` thành `viewOfIntent` (không còn nhánh `REPORT`, `EXPORT_READY`, `ADMIN_ALERT`).
- [ ] **Step 3:** `exportMonth`: `monthText` rỗng nghĩa là tháng hiện tại, còn lại là `MM/YYYY` (dùng `parseMonthArg`). Sai định dạng thì trả message `Tháng phải có dạng MM/YYYY, ví dụ 11/2026.`. Thành công thì trả view `exportReady`. Giữ hàng đợi theo tháng và `rescanLeaves()`.
- [ ] **Step 4:** Viết helper test `expectView(result, kind)` để thu hẹp kiểu và ném lỗi nếu sai kind. Chuyển test của `src/bot/` và bộ UAT sang assert trên view: `TeamsSim` thành `SiteSim`, với `viewFor(personnelId, intent)` gọi `viewOfIntent` và `press(personnelId, verb, data)` gọi `routeAction`. Test chỉ dành cho hành vi Teams đã xóa (cài app, update message gốc, lệnh gõ chữ, manifest) thì bỏ, và liệt kê tên các test bị bỏ trong mục "Kết quả DoD".
- [ ] **Step 5:** Chạy `TZ=UTC pnpm test`. Số `it` chỉ được giảm đúng bằng số test đã liệt kê ở Step 4. Chạy thêm `pnpm typecheck`, `pnpm lint`.
- [ ] **Step 6:** Commit `refactor(bot): return views from handlers instead of adaptive cards`

### Task 6: Khung site: server, đăng nhập, phiên

**Files:**
- Create: `src/site/app.ts`, `src/site/deps.ts`, `src/site/auth.ts`, `src/site/session.ts`, `src/site/viewer.ts`, `src/site/layout.ts`, `src/site/pages/home.ts`, `src/site/testing.ts`, `src/site/app.test.ts`
- Modify: `package.json` (thêm `hono`, `@hono/node-server`, `openid-client`), `src/service.ts`, `src/main.ts`

**Interfaces:**
- Consumes: `employeeByUpn` (Task 4), `Config.site`, `Config.ownerEmail` (Task 3).
- Produces:
  ```ts
  export type SiteDeps = BotDeps & { reports: ReportBuilder; loader: ReportDatasetLoader };
  export interface AuthProvider {
    begin(redirectUri: string): Promise<{ url: string; pending: string }>;
    /** Kiểm state, nonce, PKCE; trả `preferred_username` (rơi về claim `upn`, rồi `email`). Ném lỗi khi không hợp lệ. */
    complete(callbackUrl: URL, pending: string, redirectUri: string): Promise<string>;
  }
  export function createEntraAuth(entra: Config['entra']): AuthProvider; // issuer https://login.microsoftonline.com/<tenant>/v2.0, scope "openid profile email"
  export interface Viewer { upn: string; employee: Employee | null; isOwner: boolean }
  export function createSite(deps: SiteDeps, auth: AuthProvider): Hono<{ Variables: { viewer: Viewer } }>;
  export function layout(viewer: Viewer, title: string, body: HtmlEscapedString | Promise<HtmlEscapedString>): Promise<HtmlEscapedString>;
  export function safeReturnTo(value: string | undefined): string; // chỉ nhận path bắt đầu bằng "/" và không bắt đầu bằng "//"; còn lại "/"
  // Service trả thêm siteDeps: SiteDeps
  // testing.ts: testAuth(upn), sessionCookie(deps, upn, now), postForm(app, path, fields, cookie)
  ```

- [ ] **Step 1: Route đăng nhập.**
  - `GET /auth/login?returnTo=` gọi `auth.begin`, ghi cookie `hr_oidc` (signed, 10 phút, chứa `pending` và `returnTo`), rồi 302 sang URL Entra.
  - `GET /auth/callback` gọi `auth.complete`, ghi cookie `hr_session`, xóa `hr_oidc`, rồi 302 về `returnTo`. Lỗi thì trả 400 `Đăng nhập không thành công, thử lại.` và không đặt cookie.
  - `POST /auth/logout` xóa `hr_session` rồi 302 về `/auth/login`.
- [ ] **Step 2: Phiên.**
  - `hr_session` là signed cookie (`setSignedCookie` với `SESSION_SECRET`), giá trị `${upn}|${hếtHạnEpochGiây}`, hạn 12 giờ. Cờ `HttpOnly`, `SameSite=Lax`, `Path=/`, và `Secure` khi `baseUrl` là `https`. Hết hạn tính theo `deps.clock`.
  - Middleware cho mọi route khác:
    - Chưa có phiên với `GET`: 302 `/auth/login?returnTo=<path+query>`.
    - Chưa có phiên với `POST`: 302 `/auth/login?returnTo=<path của Referer hoặc "/">`, không chạy handler.
    - `POST` có `Origin` sai hoặc thiếu: 403 `Yêu cầu không hợp lệ.`.
    - Có phiên hợp lệ: đặt `viewer`. `isOwner` so email không phân biệt hoa thường.
- [ ] **Step 3: Layout và trang chủ.**
  - `layout`: HTML5, `<meta name="viewport" content="width=device-width, initial-scale=1">`, một khối `<style>` nhỏ ưu tiên điện thoại, header có tên người xem và nút Đăng xuất, nav theo vai (Hôm nay; Duyệt đơn cho Head, Admin, CEO; Chấm hộ và Xuất công cho Admin; Báo cáo cho Admin, Head, CEO và owner).
  - `GET /` tạm thời:
    - Có `employee`: hiện `Xin chào <FullName>`.
    - Không có `employee` và không phải owner: hiện `Chưa nhận ra bạn, liên hệ HR.`.
    - Owner không có trong `HR_Employees`: hiện link `/bao-cao/ngay/<hôm nay>`.
- [ ] **Step 4:** `main.ts`: sau `cache.refresh()`, chạy `serve({ fetch: createSite(service.siteDeps, createEntraAuth(config.entra)).fetch, port: config.port })`, rồi `jobs.bootstrap()` và `jobs.start()`. Khi dừng thì đóng server.
- [ ] **Step 5: Test** (`app.request` với `testAuth`, deps in-memory):
  - `GET /` không cookie → 302 tới `/auth/login?returnTo=%2F`.
  - Đi hết luồng login → callback thì có `Set-Cookie: hr_session`, 302 về `returnTo`. `returnTo=//evil.com` → 302 về `/`.
  - Cookie bị sửa một ký tự → bị coi như không có phiên. Phiên quá 12 giờ theo `FakeClock` → 302 sang login.
  - `POST /action` không có `Origin`, hoặc `Origin: https://evil.com` → 403. Không có phiên → 302 sang login, và repo chấm công vẫn rỗng (Review Focus 1).
  - UPN lạ → trang có `Chưa nhận ra bạn, liên hệ HR.`. Owner không có trong employees → trang có link báo cáo hôm nay.
  - `auth.complete` ném lỗi → 400 và không có `Set-Cookie: hr_session`.
- [ ] **Step 6:** Kiểm tay (spike bước 3 của design): đăng nhập thật bằng Entra trên VPS hoặc localhost (redirect URI `http://localhost:<PORT>/auth/callback`) và thấy tên của mình. Ghi vào "Kết quả DoD".
- [ ] **Step 7:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`. Commit `feat(site): add http server with entra login and sessions`

### Task 7: Trang Hôm nay và `POST /action`

**Files:**
- Create: `src/site/pages/today.ts`, `src/site/pages/action.ts`, `src/site/pending.ts`, `src/site/render/view.ts`, `src/site/render/punch.ts` (kèm test)
- Modify: `src/site/app.ts` (`/` dùng trang Hôm nay thay trang tạm)
- Delete: `src/cards/punch-cards.ts` (+test)

**Interfaces:**
- Consumes: `viewOfIntent`, `routeAction`, `View` (Task 5); `isScheduled`, `isOnLeave` (`src/jobs/recipients.ts`).
- Produces:
  ```ts
  export interface TodoItem { text: string; href: string }
  export async function todayPage(deps: SiteDeps, employee: Employee, now: Date): Promise<{ punches: View[]; todo: TodoItem[]; pendingCount: number }>;
  export async function pendingForViewer(deps: SiteDeps, employee: Employee, today: LocalDate): Promise<HrRequest[]>;
  export function renderView(view: View, returnTo: string): HtmlEscapedString; // Task 8–9 bổ sung các kind còn lại
  ```

- [ ] **Step 1: `todayPage`.**
  - Ngày làm việc và `isScheduled` đúng: với mỗi ca người đó không nghỉ, thêm `viewOfIntent` của `CHECK_IN` rồi `CHECK_OUT` (`logwork: null`).
  - Không có ca nào: trang hiện `Hôm nay bạn không có ca chấm công.`.
  - `todo`: duyệt bản ghi của người đó trong `[max(today − 14, goLiveDate), today]`, dùng đúng điều kiện của `explanationItems`. Riêng `NO_LOGWORK` chỉ xét ngày trước hôm nay, hoặc hôm nay từ 18:00 trở đi. Chỉ giữ mục mà `viewOfIntent` `EXPLANATION` có `state.kind === 'open'`. Text: `Giải trình thiếu mốc ca sáng dd/MM, hạn HH:mm dd/MM` hoặc `Giải trình thiếu logwork ngày dd/MM, hạn …`; `href` theo `linkFor` của Task 3 nhưng không có base.
  - `pendingForViewer`: đơn `Chờ duyệt` trong `[goLiveDate, today]`. Admin thấy mọi đơn; Head và CEO chỉ thấy đơn có `approver === personnelId`; Member không thấy gì.
- [ ] **Step 2: Render Check-in, Check-out.** Mỗi khối là một `<form method="post" action="/action">` với input ẩn `verb`, `personnelId`, `workDate`, `shift`, `card`, `returnTo`. Mỗi nút là `<button name="choice" value="…">`. Câu chữ và các trạng thái chép từ `src/cards/punch-cards.ts`:
  - `open` → nút Check-in hoặc Check-out.
  - `done` → `Đã check-in lúc HH:mm` (kèm số phút muộn). `LatePrompt.askReason` hiện textarea `reason` và nút `Gửi lý do` (`verb=lateReason`). Hiện nút `Tan ca sớm` khi `canLeaveEarly` và chưa có Out.
  - `choices` → 2 nút `Quên bấm` (`forgot`) và `Ghi giờ ra thực tế` (`actual`).
  - `expired` → `EXPIRED_TEXT` cùng các mốc đã ghi.
  - Check-out chiều đang `open` mà `logwork === null` → nút `Kiểm tra logwork` (`verb=recheckLogwork`). Có logwork thì liệt kê các dòng; không có dòng nào thì hiện cảnh báo kèm nút `Kiểm tra lại`.
- [ ] **Step 3: `POST /action`.**
  - Đọc body bằng `parseBody()`. `viewer.employee === null` thì trả trang với message `Chưa nhận ra bạn, liên hệ HR.`.
  - Gọi `routeAction`. Nếu ném lỗi thì ghi log và trả message `Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.`.
  - Trang kết quả hiện message hoặc `renderView(view)`, kèm link `← Quay lại` tới `safeReturnTo(body.returnTo)`.
  - `GET /` hiện các khối chấm công, mục "Việc cần làm" và link `Duyệt đơn (n)` khi `pendingCount > 0`.
- [ ] **Step 4: Test** (harness, người `TNM001`, ngày Thứ 2 `2026-12-07`):
  - 08:05 `GET /` có nút Check-in ca sáng. `POST` `punch confirm` → bản ghi có `inMorning = 08:05` và HTML có `Đã check-in lúc 08:05`.
  - 08:20 `POST` `punch confirm` → HTML có textarea `reason`. `POST` `lateReason` với `Kẹt xe` → có một đơn `LATE_GRACE` `Chờ duyệt`.
  - Trang mở lúc 11:59, `POST` lúc 12:01 → HTML có `EXPIRED_TEXT` và không có mốc In nào được ghi (Review Focus 2).
  - Hai `POST` `punch confirm` chạy song song lúc 08:05 → đúng 1 bản ghi, `inMorning = 08:05`, cả hai response đều 200 và có `Đã check-in` (Review Focus 3).
  - Nghỉ phép ca `Sáng` → chỉ có khối ca chiều.
  - Hôm qua ca sáng `Chờ giải trình` → `todo` có href `/giai-trinh/<hôm qua>/MISSING_PUNCH/S%C3%A1ng`. Qua hạn thì không còn mục này.
  - `LogworkStatus = Không` hôm nay: lúc 17:50 không có mục, lúc 18:01 có mục `NO_LOGWORK`.
  - `POST` `punch` với `personnelId` của người khác → HTML có `Thẻ này không phải của bạn.`.
  - `FullName` chứa `<script>` → HTML chứa `&lt;script&gt;`.
- [ ] **Step 5:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`. Commit `feat(site): add today page with punch actions`

### Task 8: Trang giải trình và duyệt đơn

**Files:**
- Create: `src/site/pages/explanation.ts`, `src/site/pages/approvals.ts`, `src/site/render/request.ts` (kèm test)
- Modify: `src/site/render/view.ts`, `src/site/app.ts`
- Delete: `src/cards/request-cards.ts` (+test)

**Interfaces:**
- Consumes: `viewOfIntent`, `canDecide` (Task 5), `pendingForViewer` (Task 7).

- [ ] **Step 1: Trang giải trình** `GET /giai-trinh/:date/:type/:shift?`.
  - Giải mã params. `type` phải là `MISSING_PUNCH` (bắt buộc có ca) hoặc `NO_LOGWORK` (không có ca); sai thì 404 `Không tìm thấy trang.`.
  - `deadline = rules.explanationDeadline(date, ngày lễ trong [date, date + 31])`. View tính cho chính `viewer.employee`.
  - Render: `open` → select `reasonChoice` lấy từ `EXPLANATION_REASONS[type]`, textarea `note`, nút `Gửi giải trình` (`verb=explain`). Trạng thái `submitted`, `expired`, `resolved` chép câu chữ từ `request-cards.ts`.
- [ ] **Step 2: Danh sách đơn** `GET /duyet`: bảng các đơn từ `pendingForViewer`, mỗi dòng gồm tên người nộp, `REQUEST_TITLE`, ngày, ca và link `/duyet/<encodeURIComponent(id)>`. Danh sách rỗng thì hiện `Không có đơn chờ bạn duyệt.`.
- [ ] **Step 3: Chi tiết đơn** `GET /duyet/:id`.
  - Chỉ người `canDecide` hoặc chính người nộp được xem; người khác nhận 404.
  - `pending` → textarea `note`, nút `Duyệt` (`decision=approve`) và `Từ chối` (`decision=reject`), `from=approval`. Có `approveBlocked` thì nút Duyệt bị `disabled` và hiện lý do.
  - Đơn đã quyết thì hiện trạng thái và người quyết. Có cờ retry thì hiện nút bấm lại.
- [ ] **Step 4: Test.**
  - 18:05 `TNM001` thiếu Out sáng → trang `/giai-trinh/2026-12-07/MISSING_PUNCH/S%C3%A1ng` có form. `POST` `explain` → có đơn `MISSING_PUNCH` với `approver` là Head của Unit, và `RecordingCardSender` có `APPROVAL` gửi tới Head (Review Focus 5).
  - `TNM002` mở link giải trình của `TNM001` → chỉ thấy view của chính `TNM002`, không lộ dữ liệu `TNM001`.
  - Head `GET /duyet` chỉ thấy đơn của Unit mình; Admin thấy cả đơn có approver là Head.
  - Head `POST` `decide approve` → đơn `Đã duyệt`, mốc được điền giờ chuẩn và có log `Giải trình duyệt`.
  - Tuần đã dùng ân hạn → nút Duyệt `disabled`; `POST` approve vẫn bị từ chối, đơn vẫn `Chờ duyệt`.
  - `GET /duyet/<id có dấu đã encode>` trả 200 đúng đơn đó.
- [ ] **Step 5:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`. Commit `feat(site): add explanation and approval pages`

### Task 9: Trang chấm hộ và xuất công cho Admin

**Files:**
- Create: `src/site/pages/admin.ts` (kèm test)
- Modify: `src/site/render/view.ts`, `src/site/app.ts`
- Delete: `src/cards/forms.ts` (+test nếu có)

**Interfaces:**
- Consumes: `exportMonth` (Task 5), verb `proxy` của `routeAction`, `SLOT_LABELS`.

- [ ] **Step 1:** Người không phải Admin vào `/admin/*` nhận 403 `Chỉ Admin dùng được trang này.`.
- [ ] **Step 2: Chấm hộ** `GET /admin/cham-ho`.
  - Form gồm: radio `mode` (`one`, `all`); select `personnelId` (người `Active`, `AttendanceRequired = Có`, theo `personnelId` tăng dần); select `slot` theo `SLOT_LABELS`; `workDate` (`type=date`, mặc định hôm nay); `time` (`type=time`, mặc định giờ hiện tại); `reason` (bắt buộc).
  - Gửi về `POST /action` với `verb=proxy`.
- [ ] **Step 3: Xuất công.** `GET /admin/xuat-cong` có ô `month` (mặc định `MM/YYYY` của tháng hiện tại). `POST /admin/xuat-cong` gọi `exportMonth` rồi trả trang kết quả: view `exportReady` hiện link `Mở file bảng công tháng MM/YYYY`, lỗi thì hiện message.
- [ ] **Step 4: Test.**
  - Chấm hộ `one` ghi đè mốc đã có và tạo log `ADMIN_PROXY`.
  - Chấm hộ `all` chỉ điền mốc còn trống.
  - `reason` rỗng → `Lý do là bắt buộc.`.
  - Member `GET /admin/cham-ho` → 403.
  - Xuất công `12/2026` → link là `url` của `InMemoryExportStore`.
  - `month=13/2026` → message hướng dẫn định dạng.
  - Hai `POST` song song cùng tháng → 2 file khác tên.
- [ ] **Step 5:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`. Commit `feat(site): add proxy punch and export pages for admin`

### Task 10: Trang báo cáo

**Files:**
- Create: `src/site/reports.ts`, `src/site/pages/reports.ts`, `src/site/render/report.ts` (kèm test)
- Modify: `src/site/app.ts`, `package.json` (gỡ `@microsoft/teams.cards`)
- Delete: phần còn lại của `src/cards/` (`report-card.ts`, `common.ts`, `testing.ts` và test của chúng)

**Interfaces:**
- Produces:
  ```ts
  export function audienceFor(viewer: Viewer): ReportAudience | null; // owner hoặc Admin → Admin; Head có Unit → Head; CEO → CEO; còn lại null
  export async function loadReport(deps: SiteDeps, r: { period: 'Ngày' | 'Tuần'; audience: ReportAudience; date: LocalDate }): Promise<ReportDocument>;
  export function renderReport(doc: ReportDocument): HtmlEscapedString;
  ```

- [ ] **Step 1: `loadReport`.** Dùng lại logic của `prepare` trong `jobs/reports.ts` trước Task 3:
  - Báo cáo ngày: `ctx.reports.daily(audience, await loader.load(dailyWindow(date)), date, { now, goLiveDate })`.
  - Báo cáo tuần: `weeklyWindow(isoWeekOf(date))`, đếm task qua `logwork.getWeeklyTaskCounts`. Đếm lỗi thì truyền `null` và ghi log.
- [ ] **Step 2: Route.** `GET /bao-cao/ngay/:date` và `GET /bao-cao/tuan/:date`. `date` sai định dạng thì 404. `audienceFor` trả `null` thì 403 `Bạn không có quyền xem báo cáo.`.
- [ ] **Step 3: Render.** Section `metrics` thành bảng 2 cột, `list` thành `<ul>` (hiện `emptyText` khi rỗng; mục có `approvalRequestId` thêm link `/duyet/<encodeURIComponent(id)>`), `table` thành `<table>`. Thêm link sang ngày trước và ngày sau.
- [ ] **Step 4: Test.**
  - Admin xem báo cáo ngày → có `Thông báo gửi lỗi`.
  - Head chỉ thấy số liệu Unit mình.
  - CEO xem được.
  - Member → 403.
  - Owner không có trong employees → thấy vai Admin.
  - Đơn chờ trong báo cáo Head có link `/duyet/<id đã encode>`.
  - Báo cáo tuần khi `FakeLogworkSource` ném lỗi → có chữ `không đọc được ClickUp`.
- [ ] **Step 5:** Gỡ `@microsoft/teams.cards`, chạy `pnpm install`. `grep -r "teams.cards\|src/cards" src tests scripts` phải rỗng.
- [ ] **Step 6:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`. Commit `feat(site): add daily and weekly report pages`

### Task 11: Nghiệm thu và chạy thật trên dev

**Files:**
- Modify: `tests/uat/README.md`, `tests/uat/uat-01-*.test.ts`, `tests/uat/uat-07-stress-25-nguoi.test.ts`, `src/service.test.ts`, `scripts/provision/README.md`, plan này (mục "Kết quả DoD")

- [ ] **Step 1:** Cập nhật `tests/uat/README.md` theo design mục 11, và đổi chữ "thẻ" thành "trang" trong tên, chú thích của các UAT liên quan.
- [ ] **Step 2: Test tích hợp.**
  - UAT #7: 25 `POST /action` `punch confirm` song song qua `createSite(...).request` → đúng 25 bản ghi, không lượt nào lỗi.
  - `src/service.test.ts`: `buildService` trên fake site, chạy slot `CHECK_IN_AM` → `HR_Notifications` có đúng một item cho mỗi người nhận, `Recipient` là email của họ.
- [ ] **Step 3:** Chạy `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint`. Trên site dev chạy `pnpm stress`.
- [ ] **Step 4: Chạy tay trên `HR-Portal-Dev` và VPS** (Caddy: `reverse_proxy 127.0.0.1:<PORT>`). Ghi lại từng mục:
  - 08:00 thông báo tới điện thoại, link mở đúng trang Hôm nay sau khi đăng nhập.
  - Check-in trên điện thoại.
  - 18:00 có thông báo giải trình; nộp giải trình; Head nhận thông báo và duyệt trên site.
  - 18:00 link báo cáo ngày tới HR và owner.
  - Xuất công thành công.
  - Tắt flow 20 phút → mục `Thông báo gửi lỗi` của báo cáo hiện các thông báo `Chờ gửi`.
- [ ] **Step 5:** Commit `test(uat): move uat suites to site and record dod`

---

## Kết quả DoD

Ngày 30/11/2026: Task 1, 3–11 do subagent làm, mỗi task có review riêng. Phần chạy tự động đã xong: `TZ=UTC pnpm test`, `pnpm typecheck`, `pnpm lint` sạch; UAT #7 có thêm test 25 `POST /action` song song qua site; `src/service.test.ts` có test slot `CHECK_IN_AM`. Task 2 và các bước chạy tay ghi ở mục dưới.

### Chờ anh làm tay

- Task 2: provisioning `HR_Notifications` trên `HR-Portal-Dev`, dựng flow, đo độ trễ.
- Task 6 Step 6: đăng nhập Entra thật.
- Task 11 Step 3 (`pnpm stress` trên site dev) và Step 4 (chạy tay trên VPS).

Task 11 Step 4, chạy trên `HR-Portal-Dev` và VPS (Caddy: `reverse_proxy 127.0.0.1:<PORT>`), ghi kết quả từng mục:

- [ ] 08:00 thông báo tới điện thoại, link mở đúng trang Hôm nay sau khi đăng nhập.
- [ ] Check-in trên điện thoại.
- [ ] 18:00 có thông báo giải trình; nộp giải trình; Head nhận thông báo và duyệt trên site.
- [ ] 18:00 link báo cáo ngày tới HR và owner.
- [ ] Xuất công thành công.
- [ ] Tắt flow 20 phút → mục `Thông báo gửi lỗi` của báo cáo hiện các thông báo `Chờ gửi`.

### Test bị bỏ ở Task 3 (Teams transport)

- `src/bot/router.test.ts` (`respondToAction`): "kết quả thẻ thì update message gốc", "update lỗi vẫn trả thẻ", "không có replyToId thì không update", "handler ném lỗi: log, chỉ báo người bấm".
- `src/bot/identity.test.ts`: `handleInstall` (4 test), `asConversationType` (3 test).
- `src/bot/card-sender.test.ts`, `src/bot/manifest.test.ts` (xóa cùng file).
- `src/bot/logging-card-sender.test.ts`: 2 test REPORT cắt `document`, test codec 60.000 ký tự, test `update`.
- `src/jobs/payload-size.test.ts`: 6 test nội dung báo cáo trong nhật ký.
- UAT: `it.skip` E1a ở UAT 13, 14; "message gốc được update" ở UAT 02; "Head/CEO nhận báo cáo" ở UAT 13, 14, 15 (đổi thành "không nhận").

### Test bị bỏ ở Task 5 (lệnh gõ chữ và form)

1. `src/bot/commands/parse.test.ts`: `'/baomuon' và 'baomuon' đều cho tên baomuon`
2. `src/bot/commands/parse.test.ts`: `bỏ mention, không phân biệt hoa thường, giữ tham số`
3. `src/bot/commands/parse.test.ts`: `text lạ thì null`
4. `src/bot/router.test.ts`: `routeMessage: text lạ trả hướng dẫn; /chamcongho của Member bị từ chối`
5. `src/bot/router.test.ts`: `routeMessage: mỗi lệnh mở đúng form`
6. `src/bot/router.test.ts`: `routeMessage: lệnh ném lỗi (gửi form lỗi): log, báo người gõ câu lỗi ngắn`
7. `src/bot/router.test.ts`: `routeMessage: gửi cả câu báo lỗi cũng lỗi: chỉ ghi log, không ném ra ngoài`
8. `src/bot/commands/proxy.test.ts`: `form /chamcongho chỉ hiện cho Admin`
9. `src/bot/commands/late-notice.test.ts`: `form /baomuon có đủ ô workDate, shift, reason`
10. `src/bot/commands/ot-request.test.ts`: `form /dangkyot có đủ ô workDate, start, end, reason`
