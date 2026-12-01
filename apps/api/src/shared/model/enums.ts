// Các tập giá trị enum của model, dùng chung cho mọi lớp lưu trữ và báo cáo.

export const SHIFT_STATUSES = [
  'Đúng giờ',
  'Muộn',
  'Nghỉ phép (P)',
  'Nghỉ ốm (Ô)',
  'Nghỉ không lương (KL)',
  'Nghỉ lễ (L)',
  'Vắng (Ro)',
  'Chờ giải trình',
] as const;
export const SOURCE_AUDITS = ['Tự bấm Teams', 'Tự điền', 'Giải trình duyệt', 'ADMIN_PROXY'] as const;
export const LOGWORK_STATUSES = ['Có', 'Không', 'Đã giải trình', 'Lỗi đọc', 'Không áp dụng'] as const;
export const ATTENDANCE_FLAGS = ['AUTO_OUT_MORNING'] as const;
export const ROLES = ['Member', 'Head', 'Admin', 'CEO'] as const;
export const LEAVE_TYPES = ['P', 'Ô', 'KL'] as const;
export const LEAVE_HALVES = ['Cả ngày', 'Sáng', 'Chiều'] as const;
export const SHIFTS = ['Sáng', 'Chiều'] as const;
export const REQUEST_TYPES = ['LATE_GRACE', 'MISSING_PUNCH', 'NO_LOGWORK', 'OT', 'LATE_NOTICE'] as const;
export const REQUEST_STATUSES = ['Chờ duyệt', 'Đã duyệt', 'Từ chối', 'Quá hạn', 'Đã ghi nhận'] as const;
export const ADJUSTMENT_SOURCES = ['ADMIN_PROXY', 'Giải trình duyệt', 'Tự điền'] as const;
export const BOT_STATE_KINDS = ['CONVERSATION', 'CARD'] as const;
export const CARD_KINDS = [
  'CHECK_IN',
  'CHECK_OUT',
  'OT_PUNCH',
  'EXPLANATION',
  'APPROVAL',
  'REPORT',
  'EXPORT_READY',
  'ADMIN_ALERT',
] as const;
/** Nhãn tiếng Việt của từng `CARD_KINDS`, để báo cáo không lộ mã. */
export const CARD_KIND_LABELS: Record<(typeof CARD_KINDS)[number], string> = {
  CHECK_IN: 'Check-in',
  CHECK_OUT: 'Check-out',
  OT_PUNCH: 'Chấm giờ OT',
  EXPLANATION: 'Giải trình',
  APPROVAL: 'Duyệt đơn',
  REPORT: 'Báo cáo',
  EXPORT_READY: 'Bảng công',
  ADMIN_ALERT: 'Cảnh báo',
};
export const CARD_STATUSES = ['Đang gửi', 'Đã gửi', 'Lỗi'] as const;
export const NOTIFICATION_STATUSES = ['Chờ gửi', 'Đã gửi', 'Lỗi'] as const;
