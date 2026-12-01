// Nguồn duy nhất cho tên cột, kiểu cột, index, unique của các list (design mục 6).
// Provisioning và repo đều đọc bảng này.

export type ColumnType =
  | 'text'
  | 'note'
  | 'number'
  | 'boolean'
  | 'dateOnly'
  | 'dateTime'
  | 'choice'
  | 'multiChoice'
  | 'json';

export interface ColumnSpec {
  /** Tên nội bộ của cột trên SharePoint. */
  name: string;
  /** Trường của model; `null` nghĩa là cột chỉ để ghi (`Kind`, `CreatedAt` của attendance, ...). */
  field: string | null;
  type: ColumnType;
  choices?: readonly string[];
  indexed?: boolean;
  unique?: boolean;
  required?: boolean;
  /** Giá trị mặc định của cột Yes/No khi người nhập trên giao diện bỏ trống (design mục 6). */
  defaultValue?: boolean;
}

export type ListName =
  | 'HR_Employees'
  | 'HR_Leaves'
  | 'HR_Holidays'
  | 'HR_Attendance_Records'
  | 'HR_Requests'
  | 'HR_Adjustment_Logs'
  | 'HR_Bot_State'
  | 'HR_Notifications'
  | 'HR_Exports';

export interface ListSpec {
  name: ListName;
  template: 'genericList' | 'documentLibrary';
  /** Cột `Title` có sẵn; `field` là trường model ánh xạ vào `Title`. */
  title: { field: string | null; indexed: boolean; unique: boolean; required: boolean };
  columns: readonly ColumnSpec[];
}

export const SHIFT_STATUSES = [
  'Đúng giờ',
  'Muộn',
  'Nghỉ phép (P)',
  'Nghỉ ốm (Ô)',
  'Nghỉ không lương (KL)',
  'Nghỉ lễ (L)',
  'Vắng (Ro)',
  'Chờ giải trình',
] as const;
export const SOURCE_AUDITS = ['Tự bấm Teams', 'Tự điền', 'Giải trình duyệt', 'ADMIN_PROXY'] as const;
export const LOGWORK_STATUSES = ['Có', 'Không', 'Đã giải trình', 'Lỗi đọc', 'Không áp dụng'] as const;
export const ATTENDANCE_FLAGS = ['AUTO_OUT_MORNING'] as const;
export const ROLES = ['Member', 'Head', 'Admin', 'CEO'] as const;
export const LEAVE_TYPES = ['P', 'Ô', 'KL'] as const;
export const LEAVE_HALVES = ['Cả ngày', 'Sáng', 'Chiều'] as const;
export const SHIFTS = ['Sáng', 'Chiều'] as const;
export const REQUEST_TYPES = ['LATE_GRACE', 'MISSING_PUNCH', 'NO_LOGWORK', 'OT', 'LATE_NOTICE'] as const;
export const REQUEST_STATUSES = ['Chờ duyệt', 'Đã duyệt', 'Từ chối', 'Quá hạn', 'Đã ghi nhận'] as const;
export const ADJUSTMENT_SOURCES = ['ADMIN_PROXY', 'Giải trình duyệt', 'Tự điền'] as const;
export const BOT_STATE_KINDS = ['CONVERSATION', 'CARD'] as const;
export const CARD_KINDS = [
  'CHECK_IN',
  'CHECK_OUT',
  'OT_PUNCH',
  'EXPLANATION',
  'APPROVAL',
  'REPORT',
  'EXPORT_READY',
  'ADMIN_ALERT',
] as const;
/** Nhãn tiếng Việt của từng `CARD_KINDS`, để báo cáo không lộ mã. */
export const CARD_KIND_LABELS: Record<(typeof CARD_KINDS)[number], string> = {
  CHECK_IN: 'Check-in',
  CHECK_OUT: 'Check-out',
  OT_PUNCH: 'Chấm giờ OT',
  EXPLANATION: 'Giải trình',
  APPROVAL: 'Duyệt đơn',
  REPORT: 'Báo cáo',
  EXPORT_READY: 'Bảng công',
  ADMIN_ALERT: 'Cảnh báo',
};
export const CARD_STATUSES = ['Đang gửi', 'Đã gửi', 'Lỗi'] as const;
export const NOTIFICATION_STATUSES = ['Chờ gửi', 'Đã gửi', 'Lỗi'] as const;

const hrTitle = { field: null, indexed: false, unique: false, required: false };
const keyTitle = (field: string | null) => ({ field, indexed: true, unique: true, required: true });

const createdAt = (field: string | null): ColumnSpec => ({ name: 'CreatedAt', field, type: 'dateTime' });
const updatedAt = (field: string | null): ColumnSpec => ({ name: 'UpdatedAt', field, type: 'dateTime' });

export const SCHEMA: Record<ListName, ListSpec> = {
  HR_Employees: {
    name: 'HR_Employees',
    template: 'genericList',
    title: hrTitle,
    columns: [
      { name: 'PersonnelID', field: 'personnelId', type: 'text', indexed: true, unique: true, required: true },
      { name: 'FullName', field: 'fullName', type: 'text', required: true },
      { name: 'Email', field: 'email', type: 'text', indexed: true, unique: true, required: true },
      { name: 'Unit', field: 'unit', type: 'text' },
      { name: 'Role', field: 'role', type: 'choice', choices: ROLES, required: true },
      { name: 'ClickUpUserId', field: 'clickUpUserId', type: 'text' },
      { name: 'AttendanceRequired', field: 'attendanceRequired', type: 'boolean', defaultValue: true },
      { name: 'LogworkRequired', field: 'logworkRequired', type: 'boolean', defaultValue: true },
      { name: 'Active', field: 'active', type: 'boolean', defaultValue: true },
      { name: 'StartDate', field: 'startDate', type: 'dateOnly', required: true },
      { name: 'EndDate', field: 'endDate', type: 'dateOnly' },
      { name: 'UnitHistory', field: 'unitHistory', type: 'note' },
    ],
  },
  HR_Leaves: {
    name: 'HR_Leaves',
    template: 'genericList',
    title: hrTitle,
    columns: [
      { name: 'PersonnelID', field: 'personnelId', type: 'text', indexed: true, required: true },
      { name: 'Date', field: 'date', type: 'dateOnly', indexed: true, required: true },
      { name: 'Type', field: 'type', type: 'choice', choices: LEAVE_TYPES, required: true },
      { name: 'Half', field: 'half', type: 'choice', choices: LEAVE_HALVES, required: true },
    ],
  },
  HR_Holidays: {
    name: 'HR_Holidays',
    template: 'genericList',
    title: hrTitle,
    columns: [
      { name: 'Date', field: 'date', type: 'dateOnly', indexed: true, required: true },
      { name: 'Name', field: 'name', type: 'text', required: true },
    ],
  },
  HR_Attendance_Records: {
    name: 'HR_Attendance_Records',
    template: 'genericList',
    title: keyTitle('recordId'),
    columns: [
      { name: 'WorkDate', field: 'workDate', type: 'dateOnly', indexed: true },
      { name: 'PersonnelID', field: 'personnelId', type: 'text', indexed: true },
      { name: 'FullName', field: 'fullName', type: 'text' },
      { name: 'Unit', field: 'unit', type: 'text' },
      { name: 'InMorning', field: 'inMorning', type: 'dateTime' },
      { name: 'OutMorning', field: 'outMorning', type: 'dateTime' },
      { name: 'InAfternoon', field: 'inAfternoon', type: 'dateTime' },
      { name: 'OutAfternoon', field: 'outAfternoon', type: 'dateTime' },
      { name: 'Shift1Status', field: 'shift1Status', type: 'choice', choices: SHIFT_STATUSES },
      { name: 'Shift2Status', field: 'shift2Status', type: 'choice', choices: SHIFT_STATUSES },
      { name: 'DailyCode', field: 'dailyCode', type: 'text' },
      { name: 'LateMinutes', field: 'lateMinutes', type: 'number' },
      { name: 'EarlyMinutes', field: 'earlyMinutes', type: 'number' },
      { name: 'ShortfallMinutes', field: 'shortfallMinutes', type: 'number' },
      { name: 'OTMinutes', field: 'otMinutes', type: 'number' },
      { name: 'IsCompensated', field: 'isCompensated', type: 'boolean' },
      { name: 'LogworkStatus', field: 'logworkStatus', type: 'choice', choices: LOGWORK_STATUSES },
      { name: 'ClickUpTasks', field: 'clickUpTasks', type: 'note' },
      { name: 'SourceAudit', field: 'sourceAudit', type: 'multiChoice', choices: SOURCE_AUDITS },
      { name: 'Flags', field: 'flags', type: 'multiChoice', choices: ATTENDANCE_FLAGS },
      createdAt(null),
      updatedAt(null),
    ],
  },
  HR_Requests: {
    name: 'HR_Requests',
    template: 'genericList',
    title: keyTitle('requestId'),
    columns: [
      { name: 'Type', field: 'type', type: 'choice', choices: REQUEST_TYPES },
      { name: 'PersonnelID', field: 'personnelId', type: 'text', indexed: true },
      { name: 'WorkDate', field: 'workDate', type: 'dateOnly', indexed: true },
      { name: 'Shift', field: 'shift', type: 'choice', choices: SHIFTS },
      { name: 'Reason', field: 'reason', type: 'note' },
      { name: 'Note', field: 'note', type: 'note' },
      { name: 'PreNotified', field: 'preNotified', type: 'boolean' },
      { name: 'Status', field: 'status', type: 'choice', choices: REQUEST_STATUSES },
      { name: 'Approver', field: 'approver', type: 'text' },
      { name: 'DecidedBy', field: 'decidedBy', type: 'text' },
      { name: 'DecidedAt', field: 'decidedAt', type: 'dateTime' },
      { name: 'SubmitDeadline', field: 'submitDeadline', type: 'dateTime' },
      { name: 'OTStart', field: 'otStart', type: 'dateTime' },
      { name: 'OTEnd', field: 'otEnd', type: 'dateTime' },
      createdAt('createdAt'),
      updatedAt(null),
    ],
  },
  HR_Adjustment_Logs: {
    name: 'HR_Adjustment_Logs',
    template: 'genericList',
    // `Title` mang RecordID cho dễ đọc trên giao diện; trường `recordId` đọc từ cột `RecordID`.
    title: { field: null, indexed: false, unique: false, required: false },
    columns: [
      { name: 'At', field: 'at', type: 'dateTime', indexed: true },
      { name: 'Actor', field: 'actor', type: 'text' },
      { name: 'Subject', field: 'subject', type: 'text' },
      { name: 'Source', field: 'source', type: 'choice', choices: ADJUSTMENT_SOURCES },
      { name: 'RecordID', field: 'recordId', type: 'text' },
      { name: 'Field', field: 'field', type: 'text' },
      { name: 'OldValue', field: 'oldValue', type: 'note' },
      { name: 'NewValue', field: 'newValue', type: 'note' },
      { name: 'Reason', field: 'reason', type: 'note' },
      createdAt(null),
      updatedAt(null),
    ],
  },
  HR_Bot_State: {
    name: 'HR_Bot_State',
    template: 'genericList',
    title: keyTitle(null),
    columns: [
      { name: 'Kind', field: null, type: 'choice', choices: BOT_STATE_KINDS, indexed: true },
      { name: 'AadObjectId', field: 'aadObjectId', type: 'text' },
      { name: 'UPN', field: 'upn', type: 'text' },
      { name: 'PersonnelID', field: 'personnelId', type: 'text' },
      { name: 'ConversationId', field: 'conversationId', type: 'text' },
      // `reference` của CONVERSATION, hoặc `{ target, intent }` của CARD.
      { name: 'Payload', field: 'payload', type: 'json' },
      { name: 'WorkDate', field: 'workDate', type: 'dateOnly', indexed: true },
      { name: 'CardKind', field: 'cardKind', type: 'choice', choices: CARD_KINDS },
      { name: 'CardStatus', field: 'status', type: 'choice', choices: CARD_STATUSES },
      { name: 'ActivityId', field: 'activityId', type: 'text' },
      { name: 'Error', field: 'error', type: 'note' },
      createdAt(null),
      updatedAt('updatedAt'),
    ],
  },
  // Hàng chờ thông báo: flow Power Automate đọc item mới và gửi thẻ (design Power Automate mục 5.2).
  HR_Notifications: {
    name: 'HR_Notifications',
    template: 'genericList',
    title: keyTitle('key'),
    columns: [
      { name: 'Recipient', field: 'recipient', type: 'text' },
      // Text theo design Power Automate mục 5.2; repo kiểm giá trị thuộc `CARD_KINDS` khi đọc.
      { name: 'Kind', field: 'kind', type: 'text' },
      { name: 'WorkDate', field: 'workDate', type: 'dateOnly', indexed: true },
      { name: 'Card', field: 'card', type: 'json' },
      { name: 'Status', field: 'status', type: 'choice', choices: NOTIFICATION_STATUSES },
      { name: 'Error', field: 'error', type: 'note' },
      createdAt('createdAt'),
      updatedAt('updatedAt'),
    ],
  },
  HR_Exports: {
    name: 'HR_Exports',
    template: 'documentLibrary',
    title: hrTitle,
    columns: [],
  },
};

export const LIST_NAMES = Object.keys(SCHEMA) as ListName[];

export function columnOf(spec: ListSpec, name: string): ColumnSpec {
  const col = spec.columns.find((c) => c.name === name);
  if (!col) throw new Error(`List ${spec.name} không có cột ${name}`);
  return col;
}
