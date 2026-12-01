import type { RequestType } from '../shared/model/request.js';
import type { PunchSlot } from './action-data.js';

export const SLOT_LABELS: Record<PunchSlot, string> = {
  inMorning: 'In sáng',
  outMorning: 'Out sáng',
  inAfternoon: 'In chiều',
  outAfternoon: 'Out chiều',
};

export const REQUEST_TITLE: Record<RequestType, string> = {
  LATE_GRACE: 'Đơn xin ân hạn đi muộn',
  MISSING_PUNCH: 'Giải trình thiếu mốc chấm công',
  NO_LOGWORK: 'Giải trình thiếu logwork',
  OT: 'Đơn đăng ký OT',
  LATE_NOTICE: 'Báo trước đi muộn',
};
