/** Một dòng `Chờ gửi` đã tới hạn gửi. */
export interface PendingNotification {
  key: string;
  recipient: string;
  kind: string;
  card: unknown;
  attempts: number;
  createdAt: Date;
}

/** Hàng đợi gửi thông báo qua flow (spec mục 6). Chỉ bản Postgres cài. */
export interface NotificationOutbox {
  /** `kind = 'LOGIN_LINK'`, `workDate` là ngày VN hiện tại. `key` đã có thì không làm gì. */
  enqueueLoginLink(n: { key: string; recipient: string; card: unknown }): Promise<void>;
  /** Dòng `Chờ gửi` có `next_attempt_at <= now`: `LOGIN_LINK` trước, rồi theo `created_at` tăng. */
  listPending(limit: number, now: Date): Promise<PendingNotification[]>;
  /** `Đã gửi`; `LOGIN_LINK` bị xóa `card`. */
  markSent(key: string): Promise<void>;
  /**
   * `attempts += 1`, ghi `error`. `retryAt = null` thì `Lỗi` (`LOGIN_LINK` bị xóa `card`),
   * ngược lại thử lại từ `retryAt`.
   */
  markAttemptFailed(key: string, error: string, retryAt: Date | null): Promise<void>;
  /** Mọi `LOGIN_LINK` `Chờ gửi` của `recipient` (không phân biệt hoa thường) thành `Lỗi` với `error = reason`. */
  cancelPendingLoginLinks(recipient: string, reason: string): Promise<void>;
}
