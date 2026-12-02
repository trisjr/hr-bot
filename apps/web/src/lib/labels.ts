import type { RequestType, Role } from '@hr-bot/contract';

/** Chữ hiển thị lấy nguyên từ `apps/api/src/bot/labels.ts` (nguồn SSR). */

export const EXPIRED_TEXT = 'Đã hết hạn, vui lòng giải trình';

export const EXPLANATION_REASONS: Record<'MISSING_PUNCH' | 'NO_LOGWORK', string[]> = {
  MISSING_PUNCH: ['Quên bấm', 'Lỗi mạng hoặc thiết bị', 'Làm việc bên ngoài', 'Khác'],
  NO_LOGWORK: ['Quên cập nhật ClickUp', 'Việc không có task', 'Khác'],
};

export const REQUEST_TITLE: Record<RequestType, string> = {
  LATE_GRACE: 'Đơn xin ân hạn đi muộn',
  MISSING_PUNCH: 'Giải trình thiếu mốc chấm công',
  NO_LOGWORK: 'Giải trình thiếu logwork',
  OT: 'Đơn đăng ký OT',
  LATE_NOTICE: 'Báo trước đi muộn',
};

export const ROLE_LABELS: Record<Role, string> = {
  Member: 'Nhân viên',
  Head: 'Trưởng bộ phận',
  Admin: 'HR Admin',
  CEO: 'Ban giám đốc',
};

export const SLOT_LABELS = {
  inMorning: 'In sáng',
  outMorning: 'Out sáng',
  inAfternoon: 'In chiều',
  outAfternoon: 'Out chiều',
} as const;
