import type { AdjustmentLog } from '../model/adjustment-log.js';
import type { AttendanceRecord } from '../model/attendance.js';
import type { CardLogEntry, ConversationEntry } from '../model/bot-state.js';
import type { Employee } from '../model/employee.js';
import type { Holiday, Leave } from '../model/leave.js';
import type { NewNotification, NotificationEntry } from '../model/notification.js';
import type { HrRequest, NewHrRequest } from '../model/request.js';
import type { LocalDate } from '../time.js';

// Mọi khoảng ngày (`from`, `to`) lấy cả hai đầu.

export interface EmployeeRepo {
  /** Trả cả người không `Active`. */
  list(): Promise<Employee[]>;
}

export interface LeaveRepo {
  listInRange(from: LocalDate, to: LocalDate): Promise<Leave[]>;
}

export interface HolidayRepo {
  listInRange(from: LocalDate, to: LocalDate): Promise<Holiday[]>;
}

export interface AttendanceRepo {
  get(recordId: string): Promise<AttendanceRecord | null>;
  listInRange(from: LocalDate, to: LocalDate): Promise<AttendanceRecord[]>;
  /**
   * Cách ghi duy nhất. Các lượt cùng `recordId` chạy tuần tự.
   * `fn` phải thuần, không sửa `current`, và có thể bị gọi lại nhiều lần khi thử lại.
   * `fn` phải đặt giá trị tuyệt đối, không cộng dồn: một lần ghi đã thành công nhưng response
   * lỗi có thể khiến `fn` chạy lại trên chính kết quả của nó.
   * `current` của lần gọi `fn` cuối cùng chính là bản ghi bị thay thế (dùng làm giá trị cũ cho log).
   * `fn` ném lỗi thì bản ghi giữ nguyên và promise reject với lỗi đó.
   */
  mutate(
    recordId: string,
    fn: (current: AttendanceRecord | null) => AttendanceRecord,
  ): Promise<AttendanceRecord>;
}

export interface RequestRepo {
  /**
   * Trùng mã đơn thì trả đơn đã có, không ném lỗi. Ngoại lệ: đơn `OT` đang `Từ chối`
   * thì ghi đè bằng dữ liệu mới, `status = 'Chờ duyệt'`, `decidedBy` và `decidedAt` về `null`.
   */
  create(req: NewHrRequest): Promise<HrRequest>;
  get(requestId: string): Promise<HrRequest | null>;
  listInRange(from: LocalDate, to: LocalDate): Promise<HrRequest[]>;
  /** Cùng ngữ nghĩa với `AttendanceRepo.mutate`. Đơn không tồn tại thì reject. */
  mutate(requestId: string, fn: (current: HrRequest) => HrRequest): Promise<HrRequest>;
}

export interface AdjustmentLogRepo {
  /** Không tự thử lại khi gặp 5xx hoặc timeout (tránh log trùng); lỗi thì reject cho nơi gọi. */
  append(entries: Omit<AdjustmentLog, 'id'>[]): Promise<void>;
  /** Lọc theo ngày của `at` tính theo giờ VN. */
  listInRange(from: LocalDate, to: LocalDate): Promise<AdjustmentLog[]>;
}

export interface BotStateRepo {
  /** Khóa là `aadObjectId`. */
  upsertConversation(entry: Omit<ConversationEntry, 'updatedAt'>): Promise<void>;
  getConversation(aadObjectId: string): Promise<ConversationEntry | null>;
  listConversations(): Promise<ConversationEntry[]>;
  getCard(key: string): Promise<CardLogEntry | null>;
  /** Khóa là `key`: tạo mới hoặc ghi đè. */
  putCard(entry: Omit<CardLogEntry, 'updatedAt'>): Promise<void>;
  listCards(workDate: LocalDate): Promise<CardLogEntry[]>;
}

export interface NotificationRepo {
  /** Tạo item `Chờ gửi`. `key` đã có thì không làm gì, kể cả khi `card` khác. */
  enqueue(n: NewNotification): Promise<void>;
  /** Lọc theo `WorkDate`, lấy cả hai đầu. */
  listInRange(from: LocalDate, to: LocalDate): Promise<NotificationEntry[]>;
}
