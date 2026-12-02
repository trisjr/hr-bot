/**
 * DTO dùng chung giữa `apps/api` và `apps/web`: chỉ kiểu JSON thuần, không import từ `apps/api`.
 * Mỗi kiểu phản chiếu một kiểu trong `apps/api/src`, với `Date` → chuỗi ISO 8601 và
 * `LocalDate` (`YYYY-MM-DD`) / `LocalTime` (`HH:MM`) → `string`.
 */

/** Chuỗi ISO 8601, bản JSON của `Date`. */
export type IsoDateTime = string;
/** Ngày theo giờ VN, dạng `YYYY-MM-DD`. */
export type LocalDateStr = string;

export type Role = 'Member' | 'Head' | 'Admin' | 'CEO';
export type ShiftName = 'Sáng' | 'Chiều';
/** Loại nghỉ phép, như `LeaveType` của domain. */
export type LeaveType = 'P' | 'Ô' | 'KL';
export type RequestType = 'LATE_GRACE' | 'MISSING_PUNCH' | 'NO_LOGWORK' | 'OT' | 'LATE_NOTICE';
export type RequestStatus = 'Chờ duyệt' | 'Đã duyệt' | 'Từ chối' | 'Quá hạn' | 'Đã ghi nhận';

export interface MeDto {
  upn: string;
  isOwner: boolean;
  employee: { personnelId: string; fullName: string; role: Role; unit: string | null } | null;
}

/** Bản JSON của `HrRequest` (`shared/model/request.ts`). */
export interface HrRequestDto {
  requestId: string;
  type: RequestType;
  personnelId: string;
  workDate: LocalDateStr;
  shift: ShiftName | null;
  reason: string;
  note: string | null;
  preNotified: boolean;
  status: RequestStatus;
  approver: string | null;
  decidedBy: string | null;
  decidedAt: IsoDateTime | null;
  submitDeadline: IsoDateTime | null;
  otStart: IsoDateTime | null;
  otEnd: IsoDateTime | null;
  createdAt: IsoDateTime;
}

/** Bản JSON của `DailyLogwork` (`shared/ports/logwork.ts`); `time` là `HH:MM`. */
export interface DailyLogworkDto {
  status: 'Có' | 'Không' | 'Lỗi đọc';
  lines: { time: string; category: string; content: string; status: string }[];
  error: string | null;
}

/** Bốn mốc bấm của `AttendanceRecord` mà thẻ duyệt đơn hiển thị. */
export interface ApprovalPunchesDto {
  inMorning: IsoDateTime | null;
  outMorning: IsoDateTime | null;
  inAfternoon: IsoDateTime | null;
  outAfternoon: IsoDateTime | null;
}

export type LatePromptDto =
  | { kind: 'none' }
  | { kind: 'askReason'; lateMinutes: number }
  | { kind: 'ineligible'; lateMinutes: number; why: 'TOO_LATE' | 'WEEK_USED' }
  | { kind: 'graceRequested'; lateMinutes: number; preNotified: boolean }
  | { kind: 'reasonSkipped'; lateMinutes: number };

export interface CheckInViewDto {
  personnelId: string;
  workDate: LocalDateStr;
  shift: ShiftName;
  state:
    | { kind: 'open' }
    | { kind: 'expired'; inAt: IsoDateTime | null; outAt: IsoDateTime | null }
    | { kind: 'done'; inAt: IsoDateTime; late: LatePromptDto; outAt: IsoDateTime | null; canLeaveEarly: boolean };
}

export interface CheckOutViewDto {
  personnelId: string;
  workDate: LocalDateStr;
  shift: ShiftName;
  logwork: DailyLogworkDto | null;
  state:
    | { kind: 'open' }
    | { kind: 'choices' }
    | { kind: 'expired'; outAt: IsoDateTime | null }
    | { kind: 'done'; outAt: IsoDateTime };
}

export interface OtPunchViewDto {
  personnelId: string;
  requestId: string;
  workDate: LocalDateStr;
  punch: 'In' | 'Out';
  otStart: IsoDateTime;
  otEnd: IsoDateTime;
  state: { kind: 'open' } | { kind: 'expired'; at: IsoDateTime | null } | { kind: 'done'; at: IsoDateTime };
}

export interface ExplanationViewDto {
  personnelId: string;
  workDate: LocalDateStr;
  requestType: 'MISSING_PUNCH' | 'NO_LOGWORK';
  shift: ShiftName | null;
  deadline: IsoDateTime;
  issue: string;
  state:
    | { kind: 'open'; hint?: string }
    | { kind: 'expired' }
    | { kind: 'resolved' }
    | { kind: 'submitted'; status: RequestStatus };
}

export interface ApprovalViewDto {
  request: HrRequestDto;
  requester: { personnelId: string; fullName: string; unit: string | null };
  punches: ApprovalPunchesDto | null;
  state:
    | { kind: 'pending'; approveBlocked: 'WEEK_USED' | null }
    | { kind: 'decided'; status: RequestStatus; decidedByName: string; decidedAt: IsoDateTime; retry?: boolean }
    | { kind: 'forbidden' };
}

/** Bản JSON của `View` (`apps/api/src/bot/view.ts`), khớp từng `kind`. */
export type ViewDto =
  | { kind: 'checkIn'; view: CheckInViewDto }
  | { kind: 'checkOut'; view: CheckOutViewDto }
  | { kind: 'otPunch'; view: OtPunchViewDto }
  | { kind: 'explanation'; view: ExplanationViewDto }
  | { kind: 'approval'; view: ApprovalViewDto }
  | { kind: 'exportReady'; month: string; url: string }
  | { kind: 'notice'; title: string; lines: string[] };

/** Bản JSON của `ActionResult`. */
export type ActionResultDto = { kind: 'view'; view: ViewDto } | { kind: 'message'; text: string };

/**
 * Một khối chấm công hôm nay. `opensAt` khác null khi khung check-in/check-out chưa mở:
 * hiện tiêu đề và giờ mở, không có nút (spec 6.2). `view.state` vẫn là `open` trong trường hợp này.
 */
export interface TodayPunchDto {
  view: ViewDto;
  opensAt: IsoDateTime | null;
}

export interface TodayDto {
  punches: TodayPunchDto[];
  todo: { text: string; href: string }[];
  /** Mọi đơn người xem duyệt được, đơn nộp sớm nhất trước. */
  pending: ApprovalListItemDto[];
  /**
   * Nguồn mốc của bản ghi chấm công hôm nay: Out sáng do bot tự điền, và có mốc do Admin chấm hộ.
   * Chấm hộ chỉ báo theo ngày vì `SourceAudit` là tập theo bản ghi, không theo từng mốc. Chưa có bản ghi thì cả hai `false`.
   */
  sources: { autoFilledMorningOut: boolean; hasProxyPunch: boolean };
  /** Lý do cả ngày không có khối chấm công; `null` là ngày làm việc bình thường hoặc người xem không phải chấm công hôm nay. */
  dayOff: { kind: 'holiday'; name: string } | { kind: 'weekend' } | { kind: 'leave'; type: LeaveType } | null;
  /** Ca nghỉ nửa ngày: không có khối chấm công cho ca đó. */
  shiftsOnLeave: { shift: ShiftName; type: LeaveType }[];
  /** Giờ ca theo cấu hình, `HH:MM` giờ VN. */
  shifts: { morning: { start: string; end: string }; afternoon: { start: string; end: string } };
  /** Giờ server lúc trả trang. */
  now: IsoDateTime;
}

export type ReportSectionDto =
  | { kind: 'metrics'; heading: string; items: { label: string; value: string }[] }
  | {
      kind: 'list';
      heading: string;
      emptyText: string;
      /** Khác null thì mục có nút duyệt 1 chạm cho đơn đó. */
      items: { text: string; approvalRequestId: string | null }[];
    }
  | { kind: 'table'; heading: string; columns: string[]; rows: string[][] };

/** Bản JSON của `ReportDocument` (`shared/ports/reports.ts`). */
export interface ReportDto {
  title: string;
  sections: ReportSectionDto[];
}

export interface ApiError {
  error: string;
}

/** Một dòng của `GET /api/approvals`; `date` là ngày công của đơn. */
export interface ApprovalListItemDto {
  requestId: string;
  requesterName: string;
  type: RequestType;
  date: LocalDateStr;
  shift: ShiftName | null;
}

export interface ApprovalListDto {
  items: ApprovalListItemDto[];
}

/** Một dòng của trang Nhân viên (`GET /api/employees`), sắp theo mã nhân viên. */
export interface EmployeeDto {
  personnelId: string;
  fullName: string;
  email: string;
  unit: string | null;
  role: Role;
  attendanceRequired: boolean;
  logworkRequired: boolean;
  active: boolean;
  startDate: LocalDateStr;
  endDate: LocalDateStr | null;
  clickUpUserId: string | null;
}

/** Body của `POST /api/employees` (thêm một người). Chuỗi rỗng ở trường không bắt buộc là bỏ trống. */
export interface NewEmployeeDto {
  personnelId: string;
  fullName: string;
  email: string;
  unit: string;
  role: Role;
  clickUpUserId: string;
  attendanceRequired: boolean;
  logworkRequired: boolean;
  active: boolean;
  startDate: LocalDateStr;
  endDate: LocalDateStr;
}

/** Body của `PUT /api/employees/:personnelId` (sửa một người): mã nhân viên là khóa trên đường dẫn, không đổi được. */
export type EmployeeUpdateDto = Omit<NewEmployeeDto, 'personnelId'>;

/** Kết quả `POST /api/employees/import`: số người thêm mới và số người đã có được ghi đè. */
export interface EmployeeImportResultDto {
  created: number;
  updated: number;
}

/** Lỗi 400 của trang Nhân viên: `errors` là từng lỗi, với file import có dạng `"<số dòng>: <cột> <lý do>"`. */
export interface EmployeeErrorDto extends ApiError {
  errors: string[];
}

/** Một lựa chọn trong form chấm hộ của Admin (`GET /api/admin/employees`). */
export interface AdminEmployeeOptionDto {
  personnelId: string;
  label: string;
}
