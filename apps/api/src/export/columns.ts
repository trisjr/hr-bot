import type { AdjustmentLog } from '../shared/model/adjustment-log.js';
import type { ShiftName } from '../shared/model/attendance.js';
import type { HrRequest } from '../shared/model/request.js';
import type { LocalDate } from '../shared/time.js';
import { formatDate, formatDateTime } from '../reports/format.js';

/**
 * Tên sheet, tên cột và thứ tự cột của file Excel nằm hết ở đây (design 12, 14). Khi có file bảng
 * công HR đang dùng (E5) thì chỉ sửa file này: workbook và dữ liệu từng dòng không khai báo lại
 * tiêu đề hay thứ tự cột.
 */
export const SHEET_NAMES = {
  summary: 'Tong_Hop_Cong',
  detail: 'Chi_Tiet_Thang',
  log: 'Nhat_Ky_Dieu_Chinh',
} as const;

export interface ColumnDef<Row> {
  key: string;
  header: string;
  width: number;
  numFmt?: string;
  value(row: Row): string | number | null;
}

export interface SummaryRow {
  personnelId: string;
  fullName: string;
  unit: string | null;
  /** Tổng `X` và `0.5X`, chưa trừ công bị trừ. */
  totalWork: number;
  x: number;
  p: number;
  sick: number;
  /** Chỉ ngày nghỉ `KL` thật trong `HR_Leaves`, không gồm công bị trừ. */
  kl: number;
  l: number;
  ro: number;
  lateCount: number;
  /** Tổng phút thiếu hụt của tháng. */
  shortfallMinutes: number;
  /** `monthlyDeduction(shortfallMinutes)`, tính một lần. */
  deduction: number;
  compensatedCount: number;
  otWeekdayHours: number;
  otWeekendHours: number;
  otHolidayHours: number;
}

/** Một ô của `Chi_Tiet_Thang`: đúng một mã, hoặc trống (`null`). */
export type ExcelCell = {
  code: 'X' | 'P' | 'Ô' | 'KL' | 'L' | 'Ro' | 'Chờ' | '—' | null;
  weekend: boolean;
};

export interface DetailRow {
  personnelId: string;
  fullName: string;
  unit: string | null;
  /** Khóa `DD-S` (sáng) và `DD-C` (chiều), ví dụ `07-S`. */
  cells: Record<string, ExcelCell>;
}

export interface PendingShift {
  person: string;
  date: LocalDate;
  shift: ShiftName;
}

export interface MonthRows {
  summary: SummaryRow[];
  detail: DetailRow[];
  pendingShifts: PendingShift[];
  logs: AdjustmentLog[];
  requests: HrRequest[];
  daysInMonth: number;
}

/** Khối "Ca chờ xử lý" ở cuối `Tong_Hop_Cong` (ca ghi `Chờ` trong bản nháp). */
export const PENDING_BLOCK = {
  title: 'Ca chờ xử lý',
  headers: ['Họ và tên', 'Ngày', 'Ca'],
} as const;

const NUM = '0.0';

export const SUMMARY_COLUMNS: ColumnDef<SummaryRow>[] = [
  { key: 'personnelId', header: 'Mã nhân viên', width: 14, value: (r) => r.personnelId },
  { key: 'fullName', header: 'Họ và tên', width: 26, value: (r) => r.fullName },
  { key: 'unit', header: 'Unit', width: 14, value: (r) => r.unit },
  { key: 'totalWork', header: 'Tổng công thực tế', width: 18, numFmt: NUM, value: (r) => r.totalWork },
  { key: 'x', header: 'X', width: 7, numFmt: NUM, value: (r) => r.x },
  { key: 'p', header: 'P', width: 7, numFmt: NUM, value: (r) => r.p },
  { key: 'sick', header: 'Ô', width: 7, numFmt: NUM, value: (r) => r.sick },
  { key: 'kl', header: 'KL', width: 7, numFmt: NUM, value: (r) => r.kl },
  { key: 'l', header: 'L', width: 7, numFmt: NUM, value: (r) => r.l },
  { key: 'ro', header: 'Ro', width: 7, numFmt: NUM, value: (r) => r.ro },
  { key: 'lateCount', header: 'Số lần đi muộn', width: 16, value: (r) => r.lateCount },
  { key: 'shortfallMinutes', header: 'Phút thiếu hụt lũy kế', width: 22, value: (r) => r.shortfallMinutes },
  { key: 'deduction', header: 'Công bị trừ', width: 14, numFmt: '0.00', value: (r) => r.deduction },
  { key: 'compensatedCount', header: 'Số ca làm bù', width: 14, value: (r) => r.compensatedCount },
  { key: 'otWeekdayHours', header: 'OT ngày thường (giờ)', width: 20, numFmt: '0.00', value: (r) => r.otWeekdayHours },
  { key: 'otWeekendHours', header: 'OT cuối tuần (giờ)', width: 20, numFmt: '0.00', value: (r) => r.otWeekendHours },
  { key: 'otHolidayHours', header: 'OT ngày lễ (giờ)', width: 20, numFmt: '0.00', value: (r) => r.otHolidayHours },
];

const pad = (n: number) => String(n).padStart(2, '0');

/** Khóa ô của `DetailRow.cells`. */
export const cellKey = (day: number, shift: ShiftName): string => `${pad(day)}-${shift === 'Sáng' ? 'S' : 'C'}`;

/** 3 cột định danh, rồi 2 cột Sáng/Chiều cho mỗi ngày của tháng. */
export function detailColumns(daysInMonth: number): ColumnDef<DetailRow>[] {
  const columns: ColumnDef<DetailRow>[] = [
    { key: 'personnelId', header: 'Mã nhân viên', width: 14, value: (r) => r.personnelId },
    { key: 'fullName', header: 'Họ và tên', width: 26, value: (r) => r.fullName },
    { key: 'unit', header: 'Unit', width: 14, value: (r) => r.unit },
  ];
  for (let day = 1; day <= daysInMonth; day++) {
    for (const shift of ['Sáng', 'Chiều'] as const) {
      const key = cellKey(day, shift);
      columns.push({
        key,
        header: `${pad(day)} ${shift}`,
        width: 8,
        value: (r) => r.cells[key]?.code ?? null,
      });
    }
  }
  return columns;
}

export const LOG_COLUMNS: ColumnDef<AdjustmentLog>[] = [
  { key: 'at', header: 'Thời điểm', width: 18, value: (r) => formatDateTime(r.at) },
  { key: 'actor', header: 'Người thực hiện', width: 16, value: (r) => r.actor },
  { key: 'subject', header: 'Người bị áp dụng', width: 16, value: (r) => r.subject },
  { key: 'source', header: 'Nguồn', width: 18, value: (r) => r.source },
  { key: 'recordId', header: 'Mã bản ghi', width: 26, value: (r) => r.recordId },
  { key: 'field', header: 'Trường', width: 16, value: (r) => r.field },
  { key: 'oldValue', header: 'Giá trị cũ', width: 22, value: (r) => r.oldValue },
  { key: 'newValue', header: 'Giá trị mới', width: 22, value: (r) => r.newValue },
  { key: 'reason', header: 'Lý do', width: 30, value: (r) => r.reason },
];

export const REQUEST_COLUMNS: ColumnDef<HrRequest>[] = [
  { key: 'requestId', header: 'Mã đơn', width: 38, value: (r) => r.requestId },
  { key: 'type', header: 'Loại đơn', width: 16, value: (r) => r.type },
  { key: 'personnelId', header: 'Người nộp', width: 16, value: (r) => r.personnelId },
  { key: 'workDate', header: 'Ngày công', width: 14, value: (r) => formatDate(r.workDate) },
  { key: 'shift', header: 'Ca', width: 10, value: (r) => r.shift },
  { key: 'reason', header: 'Lý do', width: 30, value: (r) => r.reason },
  { key: 'status', header: 'Trạng thái', width: 14, value: (r) => r.status },
  { key: 'approver', header: 'Người được giao duyệt', width: 22, value: (r) => r.approver },
  { key: 'decidedBy', header: 'Người bấm duyệt', width: 18, value: (r) => r.decidedBy },
  { key: 'createdAt', header: 'Thời điểm tạo', width: 18, value: (r) => formatDateTime(r.createdAt) },
];
