import type { ShiftName } from '../model/attendance.js';
import type { LocalDate } from '../time.js';
import type { DailyLogwork } from './logwork.js';
import type { ReportAudience } from './reports.js';

/** `email` cho người không có trong `HR_Employees` (owner). `adminChat`: Nhóm Admin (group chat của các Admin và bot). */
export type CardTarget = { kind: 'person'; personnelId: string } | { kind: 'email'; email: string } | { kind: 'adminChat' };

/** Kết quả hiện trên thẻ đơn trong Nhóm Admin sau mỗi lần xử lý hoặc mở lại: "Accepted by Ngọc at 09:12". */
export interface ApprovalOutcome {
  status: 'Accepted' | 'Pending' | 'Rejected' | 'Reopened';
  /** Tên người xử lý. */
  by: string;
  at: Date;
}

type WithDate<T> = T & { workDate: LocalDate };

/** Ý định thông báo: nơi gọi nói gửi gì, `NotificationSender` quyết dựng thẻ thế nào. */
export type CardIntent =
  | WithDate<{ kind: 'CHECK_IN'; shift: ShiftName }>
  | WithDate<{ kind: 'CHECK_OUT'; shift: ShiftName; logwork: DailyLogwork | null }>
  | WithDate<{ kind: 'APPROVAL'; requestId: string; outcome: ApprovalOutcome | null }>
  | WithDate<{ kind: 'REPORT'; period: 'Ngày' | 'Tuần'; audience: ReportAudience }>
  | WithDate<{ kind: 'EXPORT_READY'; month: string; url: string }>
  | WithDate<{ kind: 'ADMIN_ALERT'; alertId: string; message: string }>;

export interface CardSender {
  /** Ném lỗi khi không gửi được, kể cả khi không tìm được email của người nhận. */
  send(target: CardTarget, intent: CardIntent): Promise<void>;
  /** Thay thẻ đã gửi tới `target` có cùng `cardKey` bằng thẻ dựng từ `intent`; chưa gửi thẻ đó thì không làm gì. */
  update(target: CardTarget, intent: CardIntent): Promise<void>;
}

function discriminator(intent: CardIntent): string[] {
  switch (intent.kind) {
    case 'CHECK_IN':
    case 'CHECK_OUT':
      return [intent.shift];
    case 'APPROVAL':
      return [intent.requestId];
    case 'REPORT':
      return intent.audience.role === 'Head'
        ? [intent.period, intent.audience.role, intent.audience.unit]
        : [intent.period, intent.audience.role];
    case 'EXPORT_READY':
      return [intent.month];
    case 'ADMIN_ALERT':
      return [intent.alertId];
  }
}

/** Mã người nhận trong khóa thẻ, log và cảnh báo: PersonnelID, email viết thường, hoặc `ADMIN_CHAT` (Nhóm Admin). */
export function targetLabel(target: CardTarget): string {
  switch (target.kind) {
    case 'person':
      return target.personnelId;
    case 'email':
      return target.email.toLowerCase();
    case 'adminChat':
      return 'ADMIN_CHAT';
  }
}

/** Khóa chống gửi trùng: `CARD-<workDate>-<kind>[-<phân biệt>]-<người nhận>`; email viết thường. */
export function cardKey(target: CardTarget, intent: CardIntent): string {
  return ['CARD', intent.workDate, intent.kind, ...discriminator(intent), targetLabel(target)].join('-');
}
