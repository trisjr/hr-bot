import type { CardIntent } from '../ports/card-sender.js';
import type { LocalDate } from '../time.js';

/** Service ghi `Chờ gửi`; flow Power Automate ghi `Đã gửi` hoặc `Lỗi`. */
export type NotificationStatus = 'Chờ gửi' | 'Đã gửi' | 'Lỗi';

/** `user`: chat 1-1 với `recipient` (UPN). `group`: group chat có ID `recipient` (Nhóm Admin). */
export type NotificationTarget = 'user' | 'group';

/** Item của `HR_Notifications`, `Title = key` (design Power Automate mục 5.2). */
export interface NotificationEntry {
  /** Xem `cardKey`. */
  key: string;
  /** UPN người nhận, hoặc ID group chat khi `target = 'group'`. */
  recipient: string;
  target: NotificationTarget;
  kind: CardIntent['kind'];
  workDate: LocalDate;
  /** Adaptive Card do service dựng, lưu dạng JSON. */
  card: unknown;
  status: NotificationStatus;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewNotification = Pick<NotificationEntry, 'key' | 'recipient' | 'target' | 'kind' | 'workDate' | 'card'>;
