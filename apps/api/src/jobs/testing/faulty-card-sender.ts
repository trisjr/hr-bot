// Chỉ test dùng. `RecordingCardSender.failFor` không gỡ được lỗi và `src/shared/` không sửa, nên lỗi gửi
// bật/tắt được nằm ở lớp bọc này.
import type { CardIntent, CardSender, CardTarget } from '../../shared/ports/card-sender.js';

const keyOf = (t: CardTarget) =>
  t.kind === 'person' ? `person:${t.personnelId}` : t.kind === 'email' ? `email:${t.email.toLowerCase()}` : 'admin-group';

/** Bọc một `CardSender`: gửi tới người nhận đang bị đặt lỗi thì reject, còn lại chuyển cho `inner`. */
export class FaultyCardSender implements CardSender {
  private readonly failing = new Map<string, string>();
  /** Gửi bị treo: promise không bao giờ xong, để thử hạn mỗi slot. */
  hang = false;

  constructor(private readonly inner: CardSender) {}

  failFor(target: CardTarget, message = `Không gửi được tới ${keyOf(target)}`): void {
    this.failing.set(keyOf(target), message);
  }

  heal(target: CardTarget): void {
    this.failing.delete(keyOf(target));
  }

  send(target: CardTarget, intent: CardIntent): Promise<void> {
    if (this.hang) return new Promise(() => undefined);
    const message = this.failing.get(keyOf(target));
    if (message !== undefined) return Promise.reject(new Error(message));
    return this.inner.send(target, intent);
  }

  update(target: CardTarget, intent: CardIntent): Promise<void> {
    if (this.hang) return new Promise(() => undefined);
    const message = this.failing.get(keyOf(target));
    if (message !== undefined) return Promise.reject(new Error(message));
    return this.inner.update(target, intent);
  }
}
