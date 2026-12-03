// Chỉ test dùng: thông báo mẫu, để thêm trường vào `NotificationEntry` chỉ phải sửa một chỗ.
import type { NewNotification, NotificationEntry } from '../model/notification.js';
import { parseLocalDate } from '../time.js';

const AT = new Date('2026-12-07T01:00:00Z');

/** Thông báo CHECK_IN 1-1 ngày 2026-12-07; `patch` ghi đè trường test cần. */
export function newNotification(patch: Partial<NewNotification> = {}): NewNotification {
  return {
    key: 'CARD-TEST',
    recipient: 'a@tenomad.test',
    target: 'user',
    kind: 'CHECK_IN',
    workDate: parseLocalDate('2026-12-07'),
    card: {},
    ...patch,
  };
}

/** Như `newNotification`, ở trạng thái `Chờ gửi` tạo lúc 2026-12-07 08:00 giờ VN. */
export function notificationEntry(patch: Partial<NotificationEntry> = {}): NotificationEntry {
  return { ...newNotification(), status: 'Chờ gửi', error: null, createdAt: AT, updatedAt: AT, ...patch };
}
