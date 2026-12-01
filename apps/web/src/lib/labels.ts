/** Chữ hiển thị lấy nguyên từ `apps/api/src/bot/labels.ts` (nguồn SSR). */

export const EXPIRED_TEXT = 'Đã hết hạn, vui lòng giải trình';

export const EXPLANATION_REASONS: Record<'MISSING_PUNCH' | 'NO_LOGWORK', string[]> = {
  MISSING_PUNCH: ['Quên bấm', 'Lỗi mạng hoặc thiết bị', 'Làm việc bên ngoài', 'Khác'],
  NO_LOGWORK: ['Quên cập nhật ClickUp', 'Việc không có task', 'Khác'],
};
