import type { CardIntent, CardSender, CardTarget } from '../shared/ports/card-sender.js';
import { cardKey } from '../shared/ports/card-sender.js';
import type { EmployeeRepo, NotificationRepo } from '../shared/ports/repos.js';
import { notificationCard } from './notification-card.js';

export interface NotificationSenderDeps {
  employees: EmployeeRepo;
  notifications: NotificationRepo;
  /** Không có `/` ở cuối. */
  baseUrl: string;
  /** ID group chat của Nhóm Admin (`NOTIFY_ADMIN_CHAT_ID`); `null` thì không gửi được tới `adminGroup`. */
  adminChatId: string | null;
  /** Báo dispatcher gửi ngay, gọi sau khi `enqueue` xong. */
  kick?: () => void;
}

/**
 * `CardSender` thật: "gửi" nghĩa là tạo item `HR_Notifications`; flow Power Automate gửi item đó tới Teams
 * (design Power Automate mục 5.1). `Title = cardKey` unique nên một thông báo không bao giờ có hai item.
 */
export class NotificationSender implements CardSender {
  constructor(private readonly deps: NotificationSenderDeps) {}

  async send(target: CardTarget, intent: CardIntent): Promise<void> {
    const recipient = await this.recipientOf(target);
    await this.deps.notifications.enqueue({
      key: cardKey(target, intent),
      recipient,
      target: target.kind === 'adminGroup' ? 'group' : 'user',
      kind: intent.kind,
      workDate: intent.workDate,
      card: notificationCard(intent, this.deps.baseUrl),
    });
    this.deps.kick?.();
  }

  /** Thay thẻ của item cùng `cardKey`; dispatcher cập nhật tin Teams đã gửi (hoặc gửi thẻ mới nếu tin chưa đi). */
  async update(target: CardTarget, intent: CardIntent): Promise<void> {
    const replaced = await this.deps.notifications.replaceCard(cardKey(target, intent), notificationCard(intent, this.deps.baseUrl));
    if (replaced) this.deps.kick?.();
  }

  private async recipientOf(target: CardTarget): Promise<string> {
    if (target.kind === 'email') return target.email;
    if (target.kind === 'adminGroup') {
      if (this.deps.adminChatId === null) throw new Error('Chưa cấu hình NOTIFY_ADMIN_CHAT_ID (group chat Nhóm Admin)');
      return this.deps.adminChatId;
    }
    const employee = (await this.deps.employees.list()).find((e) => e.personnelId === target.personnelId);
    const email = employee?.email.trim() ?? '';
    if (email === '') throw new Error(`Không có email của ${target.personnelId} trong HR_Employees`);
    return email;
  }
}
