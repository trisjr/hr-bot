import type { LocalDate } from '../time.js';
import type { ShiftName } from './attendance.js';
import type { REQUEST_STATUSES } from './enums.js';

export type RequestType = 'LATE_GRACE' | 'MISSING_PUNCH' | 'NO_LOGWORK';

/** `Chờ duyệt`: đang mở, chưa ai xử lý. `Tạm hoãn`: Admin chọn Pending, đơn vẫn mở. */
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Đơn còn mở: chưa có kết quả cuối, Admin còn quyết được. */
export const isOpenRequest = (status: RequestStatus): boolean => status === 'Chờ duyệt' || status === 'Tạm hoãn';

/** Một item của `HR_Requests`, khóa là `requestId`. */
export interface HrRequest {
  /** Cột `Title`, xem `requestIdOf`. */
  requestId: string;
  type: RequestType;
  personnelId: string;
  workDate: LocalDate;
  shift: ShiftName | null;
  reason: string;
  note: string | null;
  status: RequestStatus;
  /** PersonnelID người được giao duyệt; `null` khi không tìm được người duyệt. */
  approver: string | null;
  /** PersonnelID người xử lý gần nhất (Accept, Pending hoặc Reject); `null` khi đơn mới hoặc vừa mở lại. */
  decidedBy: string | null;
  decidedAt: Date | null;
  submitDeadline: Date | null;
  /** Cột `CreatedAt` (D10), không dùng cột có sẵn `Created`. */
  createdAt: Date;
  /** Tăng sau mỗi lần xử lý hoặc mở lại; lượt xử lý mang phiên bản cũ thì bị từ chối (ai ghi trước thắng). */
  version: number;
}

export type NewHrRequest = Omit<HrRequest, 'requestId' | 'createdAt' | 'version'>;

export function requestIdOf(
  type: RequestType,
  date: LocalDate,
  personnelId: string,
  shift: ShiftName | null,
): string {
  const base = `REQ-${date.replaceAll('-', '')}-${personnelId}-${type}`;
  return shift === null ? base : `${base}-${shift}`;
}
