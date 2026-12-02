import type { RequestStatus, RequestType, Role, ShiftName } from '@hr-bot/contract';

/** Display labels matching `apps/api/src/bot/labels.ts`. */

export const EXPIRED_TEXT = 'Expired — please submit an explanation';

export const EXPLANATION_REASONS: Record<'MISSING_PUNCH' | 'NO_LOGWORK', string[]> = {
  MISSING_PUNCH: ['Forgot to punch', 'Network or device issue', 'Working offsite', 'Other'],
  NO_LOGWORK: ['Forgot to update ClickUp', 'Work has no task', 'Other'],
};

export const REQUEST_TITLE: Record<RequestType, string> = {
  LATE_GRACE: 'Late grace request',
  MISSING_PUNCH: 'Missing punch explanation',
  NO_LOGWORK: 'Missing logwork explanation',
  OT: 'OT request',
  LATE_NOTICE: 'Late notice',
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
  'Chờ duyệt': 'Pending',
  'Đã duyệt': 'Approved',
  'Từ chối': 'Rejected',
  'Quá hạn': 'Expired',
  'Đã ghi nhận': 'Recorded',
};
