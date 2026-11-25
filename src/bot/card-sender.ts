import type { Card } from '../cards/common.js';
import type { CardIntent, CardSender, CardTarget, SentCard } from '../shared/ports/card-sender.js';
import { renderIntent, type ViewDeps } from './views.js';

/** Lớp mỏng trên Teams SDK; `app.ts` cài, test dùng bản giả. */
export interface TeamsTransport {
  send(conversationId: string, card: Card): Promise<{ id: string }>;
  update(conversationId: string, activityId: string, card: Card): Promise<void>;
}

/** `CardSender` thật: dựng thẻ từ dữ liệu hiện tại rồi gửi qua Teams. */
export class TeamsCardSender implements CardSender {
  constructor(
    private readonly deps: ViewDeps,
    private readonly transport: TeamsTransport,
  ) {}

  async send(target: CardTarget, intent: CardIntent): Promise<SentCard> {
    let conversationId: string;
    let personnelId: string | null = null;
    if (target.kind === 'person') {
      // Contract chỉ tra theo aadObjectId, nên đọc cả danh sách (giả định 9).
      const entry = (await this.deps.botState.listConversations()).find((c) => c.personnelId === target.personnelId);
      if (!entry) throw new Error(`Chưa có conversation reference của ${target.personnelId}`);
      conversationId = entry.conversationId;
      personnelId = target.personnelId;
    } else {
      conversationId = target.conversationId;
    }
    const card = await renderIntent(this.deps, personnelId, intent, this.deps.clock.now());
    const { id } = await this.transport.send(conversationId, card);
    return { conversationId, activityId: id };
  }

  async update(sent: SentCard, intent: CardIntent): Promise<void> {
    const entry = (await this.deps.botState.listConversations()).find((c) => c.conversationId === sent.conversationId);
    const card = await renderIntent(this.deps, entry?.personnelId ?? null, intent, this.deps.clock.now());
    await this.transport.update(sent.conversationId, sent.activityId, card);
  }
}
