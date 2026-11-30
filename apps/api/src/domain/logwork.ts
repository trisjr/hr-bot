import type { LogworkStatus } from '../shared/model/attendance.js';
import type { Leave } from '../shared/model/leave.js';
import type { HrRequest } from '../shared/model/request.js';
import type { DayInput, LogworkStatusInput } from '../shared/ports/attendance-rules.js';
import { explanationDeadline } from './calendar.js';

function isFullDayLeave(leaves: Leave[]): boolean {
  const halves = new Set(leaves.map((l) => l.half));
  return halves.has('Cả ngày') || (halves.has('Sáng') && halves.has('Chiều'));
}

function noLogworkRequest(requests: HrRequest[]): HrRequest | undefined {
  return requests.find((r) => r.type === 'NO_LOGWORK');
}

/**
 * Quy kết quả đọc ClickUp, nghỉ phép và đơn từ thành `LogworkStatus` (design mục 10).
 * `daily = null` mà chưa có đơn `NO_LOGWORK` đã duyệt thì là `Lỗi đọc`: bot không đọc được
 * thì không được biến thành thiếu logwork của nhân viên.
 */
export function logworkStatusOf(input: LogworkStatusInput): LogworkStatus {
  const { employee, daily, leaves, requests } = input;
  if (!employee.logworkRequired || employee.clickUpUserId === null || isFullDayLeave(leaves)) {
    return 'Không áp dụng';
  }
  if (noLogworkRequest(requests)?.status === 'Đã duyệt') return 'Đã giải trình';
  if (daily === null) return 'Lỗi đọc';
  return daily.status;
}

/**
 * Ngày thiếu logwork là vi phạm khi `LogworkRequired`, `LogworkStatus = Không`, và đơn `NO_LOGWORK`
 * bị từ chối hoặc qua hạn mà không nộp. `Lỗi đọc` không bao giờ là vi phạm.
 * Nơi gọi chỉ gọi cho ngày trong phạm vi.
 */
export function isLogworkViolation(input: DayInput): boolean {
  if (!input.employee.logworkRequired || input.record?.logworkStatus !== 'Không') return false;
  const request = noLogworkRequest(input.requests);
  if (request !== undefined) return request.status === 'Từ chối';
  return input.now.getTime() >= explanationDeadline(input.workDate, input.holidays).getTime();
}
