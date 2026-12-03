import type { RequestStatus, RequestType, Role, ShiftName } from '@hr-bot/contract';

/** Display labels matching `apps/api/src/bot/labels.ts`. */

export const EXPIRED_TEXT = 'Expired — ask Admin for a proxy punch if needed';

export const REQUEST_TITLE: Record<RequestType, string> = {
  LATE_GRACE: 'Late grace request',
  MISSING_PUNCH: 'Missing punch explanation',
  NO_LOGWORK: 'Missing logwork explanation',
};

export const ROLE_LABELS: Record<Role, string> = {
  Member: 'Member',
  Head: 'Head of Unit',
  Admin: 'HR Admin',
  CEO: 'Executive',
};

export const SLOT_LABELS = {
  inMorning: 'Morning In',
  outMorning: 'Morning Out',
  inAfternoon: 'Afternoon In',
  outAfternoon: 'Afternoon Out',
} as const;

export const SHIFT_LABELS: Record<ShiftName, string> = {
  Sáng: 'Morning',
  Chiều: 'Afternoon',
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  'Chờ duyệt': 'Open',
  'Tạm hoãn': 'Pending',
  'Đã duyệt': 'Accepted',
  'Từ chối': 'Rejected',
  'Quá hạn': 'Expired',
};
