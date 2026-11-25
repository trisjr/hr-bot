import type { ShiftName } from '../model/attendance.js';
import type { LocalDate } from '../time.js';
import type { DailyLogwork } from './logwork.js';
import type { ReportAudience, ReportDocument } from './reports.js';

export type CardTarget =
  | { kind: 'person'; personnelId: string }
  | { kind: 'conversation'; conversationId: string };

type WithDate<T> = T & { workDate: LocalDate };

/** Ý định thẻ: nơi gọi nói gửi gì, `teams-bot` quyết dựng thẻ thế nào. */
export type CardIntent =
  | WithDate<{ kind: 'CHECK_IN'; shift: ShiftName }>
  | WithDate<{ kind: 'CHECK_OUT'; shift: ShiftName; logwork: DailyLogwork | null }>
  | WithDate<{ kind: 'OT_PUNCH'; punch: 'In' | 'Out'; requestId: string }>
  | WithDate<{
      kind: 'EXPLANATION';
      requestType: 'MISSING_PUNCH' | 'NO_LOGWORK';
      shift: ShiftName | null;
      deadline: Date;
    }>
  | WithDate<{ kind: 'APPROVAL'; requestId: string }>
  | WithDate<{
      kind: 'REPORT';
      period: 'Ngày' | 'Tuần';
      audience: ReportAudience;
      document: ReportDocument;
    }>
  | WithDate<{ kind: 'EXPORT_READY'; month: string; url: string }>
  | WithDate<{ kind: 'ADMIN_ALERT'; alertId: string; message: string }>;

export interface SentCard {
  conversationId: string;
  activityId: string;
}

/** Cài bởi `teams-bot`. */
export interface CardSender {
  /** Ném lỗi khi không gửi được, kể cả khi người nhận chưa có conversation reference. */
  send(target: CardTarget, intent: CardIntent): Promise<SentCard>;
  update(sent: SentCard, intent: CardIntent): Promise<void>;
}

function discriminator(intent: CardIntent): string[] {
  switch (intent.kind) {
    case 'CHECK_IN':
    case 'CHECK_OUT':
      return [intent.shift];
    case 'OT_PUNCH':
      return [intent.punch, intent.requestId];
    case 'EXPLANATION':
      return intent.shift === null ? [intent.requestType] : [intent.requestType, intent.shift];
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

/** Khóa chống gửi trùng: `CARD-<workDate>-<kind>[-<phân biệt>]-<người nhận>`. */
export function cardKey(target: CardTarget, intent: CardIntent): string {
  const recipient = target.kind === 'person' ? target.personnelId : target.conversationId;
  return ['CARD', intent.workDate, intent.kind, ...discriminator(intent), recipient].join('-');
}
