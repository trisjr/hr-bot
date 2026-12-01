import type { LocalDate } from '../time.js';
import type { ShiftName } from './attendance.js';

export type RequestType = 'LATE_GRACE' | 'MISSING_PUNCH' | 'NO_LOGWORK' | 'OT' | 'LATE_NOTICE';

export type RequestStatus = 'Chờ duyệt' | 'Đã duyệt' | 'Từ chối' | 'Quá hạn' | 'Đã ghi nhận';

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
  preNotified: boolean;
  status: RequestStatus;
  /** PersonnelID người được giao duyệt; `null` với `LATE_NOTICE`. */
  approver: string | null;
  /** PersonnelID người thực sự bấm duyệt hoặc từ chối. */
  decidedBy: string | null;
  decidedAt: Date | null;
  submitDeadline: Date | null;
  otStart: Date | null;
  otEnd: Date | null;
  /** Cột `CreatedAt` (D10), không dùng cột có sẵn `Created`. */
  createdAt: Date;
}

export type NewHrRequest = Omit<HrRequest, 'requestId' | 'createdAt'>;

export function requestIdOf(
  type: RequestType,
  date: LocalDate,
  personnelId: string,
  shift: ShiftName | null,
): string {
  const base = `REQ-${date.replaceAll('-', '')}-${personnelId}-${type}`;
  return shift === null ? base : `${base}-${shift}`;
}
