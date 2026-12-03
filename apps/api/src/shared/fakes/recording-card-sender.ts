import type { CardIntent, CardSender, CardTarget } from '../ports/card-sender.js';
import type { Clock } from '../ports/clock.js';

const targetKey = (t: CardTarget) =>
  t.kind === 'person' ? `person:${t.personnelId}` : t.kind === 'email' ? `email:${t.email.toLowerCase()}` : 'admin-group';

/** Ghi lại mọi thẻ đã gửi và mọi lần cập nhật thẻ: gửi cho ai, thẻ gì, lúc nào. */
export class RecordingCardSender implements CardSender {
  readonly sent: { target: CardTarget; intent: CardIntent; at: Date }[] = [];
  readonly updates: { target: CardTarget; intent: CardIntent; at: Date }[] = [];
  private readonly failures = new Map<string, Error>();

  constructor(private readonly clock: Clock) {}

  /** Từ giờ, gửi tới `target` sẽ lỗi. */
  failFor(target: CardTarget, error = new Error(`Không gửi được tới ${targetKey(target)}`)): void {
    this.failures.set(targetKey(target), error);
  }

  send(target: CardTarget, intent: CardIntent): Promise<void> {
    const failure = this.failures.get(targetKey(target));
    if (failure) return Promise.reject(failure);
    this.sent.push({ target: structuredClone(target), intent: structuredClone(intent), at: this.clock.now() });
    return Promise.resolve();
  }

  update(target: CardTarget, intent: CardIntent): Promise<void> {
    const failure = this.failures.get(targetKey(target));
    if (failure) return Promise.reject(failure);
    this.updates.push({ target: structuredClone(target), intent: structuredClone(intent), at: this.clock.now() });
    return Promise.resolve();
  }
}
