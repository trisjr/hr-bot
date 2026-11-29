import type { CardLogEntry } from '../shared/model/bot-state.js';
import { cardKey, type CardIntent, type CardSender, type CardTarget, type SentCard } from '../shared/ports/card-sender.js';
import type { BotStateRepo } from '../shared/ports/repos.js';

/**
 * Nhật ký thẻ `REPORT` không lưu nội dung báo cáo (chốt 29/11/2026): `Payload` của `HR_Bot_State` giới hạn
 * 60.000 ký tự, báo cáo ngày nhiều đơn chờ vượt mức đó. Jobs dựng lại báo cáo khi gửi bù nên không cần `document`.
 */
function loggedIntent(intent: CardIntent): CardIntent {
  return intent.kind === 'REPORT' ? { ...intent, document: { title: intent.document.title, sections: [] } } : intent;
}

/**
 * Ghi nhật ký thẻ vào `HR_Bot_State` quanh mỗi lần gửi (B3): `Đang gửi`, rồi `Đã gửi` hoặc `Lỗi`.
 * Không chống gửi trùng; việc đó và gửi bù nằm ở `src/jobs/`.
 */
export class LoggingCardSender implements CardSender {
  constructor(
    private readonly inner: CardSender,
    private readonly botState: BotStateRepo,
  ) {}

  async send(target: CardTarget, intent: CardIntent): Promise<SentCard> {
    const base: Omit<CardLogEntry, 'updatedAt' | 'status'> = {
      key: cardKey(target, intent),
      workDate: intent.workDate,
      cardKind: intent.kind,
      target,
      intent: loggedIntent(intent),
      conversationId: null,
      activityId: null,
      error: null,
    };
    // Không ghi được `Đang gửi` thì không gửi: thẻ không được đi mà nhật ký không biết.
    await this.botState.putCard({ ...base, status: 'Đang gửi' });

    let sent: SentCard;
    try {
      sent = await this.inner.send(target, intent);
    } catch (e) {
      try {
        await this.botState.putCard({ ...base, status: 'Lỗi', error: String(e) });
      } catch {
        // Nhật ký vẫn ở `Đang gửi`; jobs sẽ gửi lại.
      }
      throw e;
    }

    try {
      await this.botState.putCard({ ...base, status: 'Đã gửi', ...sent });
    } catch {
      // Thẻ đã đến tay người nhận; nhật ký còn `Đang gửi` thì jobs có thể gửi lại 1 lần (design mục 5).
    }
    return sent;
  }

  update(sent: SentCard, intent: CardIntent): Promise<void> {
    return this.inner.update(sent, intent);
  }
}
