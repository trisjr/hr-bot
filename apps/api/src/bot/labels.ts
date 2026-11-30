import type { RequestType } from '../shared/model/request.js';
import type { PunchSlot } from './action-data.js';

export const SLOT_LABELS: Record<PunchSlot, string> = {
  inMorning: 'In sáng',
  outMorning: 'Out sáng',
  inAfternoon: 'In chiều',
  outAfternoon: 'Out chiều',
};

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

export const EXPIRED_TEXT = 'Đã hết hạn, vui lòng giải trình';
