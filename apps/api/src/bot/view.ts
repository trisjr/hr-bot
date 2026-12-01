import type { AttendanceRecord, ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { HrRequest, RequestStatus } from '../shared/model/request.js';
import type { DailyLogwork } from '../shared/ports/logwork.js';
import type { LocalDate } from '../shared/time.js';

export type LatePrompt =
  | { kind: 'none' }
  | { kind: 'askReason'; lateMinutes: number }
  | { kind: 'ineligible'; lateMinutes: number; why: 'TOO_LATE' | 'WEEK_USED' }
  | { kind: 'graceRequested'; lateMinutes: number; preNotified: boolean }
  | { kind: 'reasonSkipped'; lateMinutes: number };

export interface CheckInView {
  personnelId: string;
  workDate: LocalDate;
  shift: ShiftName;
  state:
    | { kind: 'open' }
    /** `outAt`: chỉ Out tan ca sớm (trước khi khung Check-in đóng). */
    | { kind: 'expired'; inAt: Date | null; outAt: Date | null }
    | { kind: 'done'; inAt: Date; late: LatePrompt; outAt: Date | null; canLeaveEarly: boolean };
}

export interface CheckOutView {
  personnelId: string;
  workDate: LocalDate;
  shift: ShiftName;
  logwork: DailyLogwork | null;
  state: { kind: 'open' } | { kind: 'choices' } | { kind: 'expired'; outAt: Date | null } | { kind: 'done'; outAt: Date };
}

export interface OtPunchView {
  personnelId: string;
  requestId: string;
  workDate: LocalDate;
  punch: 'In' | 'Out';
  otStart: Date;
  otEnd: Date;
  state: { kind: 'open' } | { kind: 'expired'; at: Date | null } | { kind: 'done'; at: Date };
}

export interface ExplanationView {
  personnelId: string;
  workDate: LocalDate;
  requestType: 'MISSING_PUNCH' | 'NO_LOGWORK';
  shift: ShiftName | null;
  deadline: Date;
  issue: string;
  state:
    | { kind: 'open'; hint?: string }
    | { kind: 'expired' }
    | { kind: 'resolved' }
    | { kind: 'submitted'; status: RequestStatus };
}

export type ApprovalPunches = Pick<AttendanceRecord, 'inMorning' | 'outMorning' | 'inAfternoon' | 'outAfternoon'>;

export interface ApprovalView {
  request: HrRequest;
  requester: Pick<Employee, 'personnelId' | 'fullName' | 'unit'>;
  punches: ApprovalPunches | null;
  state:
    | { kind: 'pending'; approveBlocked: 'WEEK_USED' | null }
    /** `retry`: đơn đã duyệt nhưng chưa cập nhật được bản ghi; bấm lại để thử. */
    | { kind: 'decided'; status: RequestStatus; decidedByName: string; decidedAt: Date; retry?: boolean }
    | { kind: 'forbidden' };
}

/** Nội dung một lượt hiển thị, không gắn với kênh nào: site dựng HTML từ đây. */
export type View =
  | { kind: 'checkIn'; view: CheckInView }
  | { kind: 'checkOut'; view: CheckOutView }
  | { kind: 'otPunch'; view: OtPunchView }
  | { kind: 'explanation'; view: ExplanationView }
  | { kind: 'approval'; view: ApprovalView }
  | { kind: 'exportReady'; month: string; url: string }
  | { kind: 'notice'; title: string; lines: string[] };

/**
 * Kết quả một lượt bấm. `view`: trạng thái mới của màn hình đang xem.
 * `message`: thông báo chỉ cho người bấm, màn hình giữ nguyên.
 */
export type ActionResult = { kind: 'view'; view: View } | { kind: 'message'; text: string };

export const viewResult = (view: View): ActionResult => ({ kind: 'view', view });
