// Đăng nhập bằng magic link gửi vào Teams (spec mục 7).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { loginLinkCard } from '../notify/notification-card.js';
import type { Clock } from '../shared/ports/clock.js';
import type { LoginService, LoginStore } from '../shared/ports/login.js';
import type { NotificationOutbox } from '../shared/ports/outbox.js';
import type { EmployeeRepo } from '../shared/ports/repos.js';
import { safeReturnTo } from './return-to.js';

export const TOKEN_TTL_MS = 600_000;
export const EMAIL_LIMIT = 3;
export const IP_LIMIT = 200;
export const WINDOW_MS = 900_000;
export const PRUNE_AFTER_MS = 86_400_000;

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const normalize = (email: string) => email.trim().toLowerCase();

export function createLoginService(d: {
  store: LoginStore;
  outbox: NotificationOutbox;
  /** Repo gốc, không qua cache: người vừa nạp bằng `import:hr` đăng nhập được ngay. */
  employees: EmployeeRepo;
  clock: Clock;
  /** Không có `/` ở cuối. */
  baseUrl: string;
  ownerEmail: string;
  /** Báo dispatcher gửi ngay, để người xin link không phải chờ vòng gửi 60 giây. */
  kick?: () => void;
}): LoginService {
  const owner = normalize(d.ownerEmail);

  /** Nhân viên `Active` hoặc owner. */
  async function isAllowed(email: string): Promise<boolean> {
    if (email === '') return false;
    if (email === owner) return true;
    return (await d.employees.list()).some((e) => e.active && normalize(e.email) === email);
  }

  /** Tạo token mới (vô hiệu token cũ của email) và trả URL. */
  async function newLink(email: string, now: Date, returnTo: string | undefined): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await d.store.replaceToken(email, hashOf(token), new Date(now.getTime() + TOKEN_TTL_MS), now);
    const target = safeReturnTo(returnTo);
    const query = target === '/' ? '' : `&returnTo=${encodeURIComponent(target)}`;
    return `${d.baseUrl}/auth/verify?token=${token}${query}`;
  }

  return {
    async requestLink(i) {
      const email = normalize(i.email);
      const now = d.clock.now();
      const since = new Date(now.getTime() - WINDOW_MS);
      if (!(await isAllowed(email))) {
        await d.store.recordAttempt('ip', i.ip, now);
        return;
      }
      if ((await d.store.countAttempts('ip', i.ip, since)) >= IP_LIMIT) return;
      if ((await d.store.countAttempts('email', email, since)) >= EMAIL_LIMIT) return;
      await d.store.recordAttempt('email', email, now);
      await d.store.prune(new Date(now.getTime() - PRUNE_AFTER_MS));
      await d.outbox.cancelPendingLoginLinks(email, 'Đã thay bằng link mới');
      const url = await newLink(email, now, i.returnTo);
      await d.outbox.enqueueLoginLink({ key: `LOGIN-${randomUUID()}`, recipient: email, card: loginLinkCard(url) });
      d.kick?.();
    },

    async consume(token) {
      if (token === '') return null;
      const email = await d.store.consume(hashOf(token), d.clock.now());
      return email === null ? null : normalize(email);
    },

    async issueLink(rawEmail, returnTo) {
      const email = normalize(rawEmail);
      if (!(await isAllowed(email))) return null;
      return newLink(email, d.clock.now(), returnTo);
    },
  };
}
