import type { CardIntent, CardTarget } from '../ports/card-sender.js';
import type { LocalDate } from '../time.js';

/** Item `Kind = CONVERSATION` của `HR_Bot_State`, `Title = CONV-<aadObjectId>`. */
export interface ConversationEntry {
  aadObjectId: string;
  upn: string;
  /** `null` khi UPN không khớp ai trong `HR_Employees`. */
  personnelId: string | null;
  conversationId: string;
  /** Conversation reference của Teams SDK, lưu dạng JSON. */
  reference: unknown;
  updatedAt: Date;
}

export type CardStatus = 'Đang gửi' | 'Đã gửi' | 'Lỗi';

/** Item `Kind = CARD` của `HR_Bot_State`, `Title = key`. */
export interface CardLogEntry {
  /** Xem `cardKey`. */
  key: string;
  workDate: LocalDate;
  cardKind: CardIntent['kind'];
  status: CardStatus;
  target: CardTarget;
  intent: CardIntent;
  conversationId: string | null;
  activityId: string | null;
  error: string | null;
  updatedAt: Date;
}
