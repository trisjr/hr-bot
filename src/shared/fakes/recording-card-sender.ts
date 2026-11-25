import type { CardIntent, CardSender, CardTarget, SentCard } from '../ports/card-sender.js';
import type { Clock } from '../ports/clock.js';

const targetKey = (t: CardTarget) =>
  t.kind === 'person' ? `person:${t.personnelId}` : `conversation:${t.conversationId}`;

/** Ghi lại mọi thẻ đã gửi: gửi cho ai, thẻ gì, lúc nào. */
export class RecordingCardSender implements CardSender {
  readonly sent: { target: CardTarget; intent: CardIntent; at: Date; sentCard: SentCard }[] = [];
  readonly updated: { sent: SentCard; intent: CardIntent; at: Date }[] = [];
  private readonly failures = new Map<string, Error>();
  private seq = 0;

  constructor(private readonly clock: Clock) {}

  /** Từ giờ, gửi tới `target` sẽ lỗi. */
  failFor(target: CardTarget, error = new Error(`Không gửi được tới ${targetKey(target)}`)): void {
    this.failures.set(targetKey(target), error);
  }

  send(target: CardTarget, intent: CardIntent): Promise<SentCard> {
    const failure = this.failures.get(targetKey(target));
    if (failure) return Promise.reject(failure);
    const sentCard: SentCard = { conversationId: targetKey(target), activityId: `activity-${++this.seq}` };
    this.sent.push({ target: structuredClone(target), intent: structuredClone(intent), at: this.clock.now(), sentCard });
    return Promise.resolve({ ...sentCard });
  }

  update(sent: SentCard, intent: CardIntent): Promise<void> {
    this.updated.push({ sent: { ...sent }, intent: structuredClone(intent), at: this.clock.now() });
    return Promise.resolve();
  }
}
