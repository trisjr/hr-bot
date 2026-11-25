import { KeyedQueue } from '../shared/keyed-queue.js';
import type { CardLogEntry, ConversationEntry } from '../shared/model/bot-state.js';
import type { CardIntent, CardTarget } from '../shared/ports/card-sender.js';
import type { Clock } from '../shared/ports/clock.js';
import type { BotStateRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';
import type { ListStore, StoredItem } from './list-store.js';

const conversationTitle = (aadObjectId: string) => `CONV-${aadObjectId}`;

/** `HR_Bot_State`: một list cho 2 loại item, phân biệt bằng cột `Kind` (design mục 6). */
export class SharePointBotStateRepo implements BotStateRepo {
  private readonly queue = new KeyedQueue();

  constructor(
    private readonly store: ListStore,
    private readonly clock: Clock,
  ) {}

  upsertConversation(entry: Omit<ConversationEntry, 'updatedAt'>): Promise<void> {
    return this.put(conversationTitle(entry.aadObjectId), {
      Kind: 'CONVERSATION',
      AadObjectId: entry.aadObjectId,
      UPN: entry.upn,
      PersonnelID: entry.personnelId,
      ConversationId: entry.conversationId,
      Payload: entry.reference,
    });
  }

  async getConversation(aadObjectId: string): Promise<ConversationEntry | null> {
    const item = await this.store.findByTitle(conversationTitle(aadObjectId));
    return item?.fields.Kind === 'CONVERSATION' ? toConversation(item) : null;
  }

  async listConversations(): Promise<ConversationEntry[]> {
    return (await this.store.queryEq('Kind', 'CONVERSATION')).map(toConversation);
  }

  async getCard(key: string): Promise<CardLogEntry | null> {
    const item = await this.store.findByTitle(key);
    return item?.fields.Kind === 'CARD' ? toCard(item) : null;
  }

  /** `Payload` vượt giới hạn ký tự thì ném lỗi trước khi ghi, không ghi nửa chừng. */
  putCard(entry: Omit<CardLogEntry, 'updatedAt'>): Promise<void> {
    return this.put(entry.key, {
      Kind: 'CARD',
      WorkDate: entry.workDate,
      CardKind: entry.cardKind,
      CardStatus: entry.status,
      ConversationId: entry.conversationId,
      ActivityId: entry.activityId,
      Error: entry.error,
      Payload: { target: entry.target, intent: entry.intent },
    });
  }

  async listCards(workDate: LocalDate): Promise<CardLogEntry[]> {
    const items = await this.store.queryDateRange('WorkDate', workDate, workDate, { column: 'Kind', eq: 'CARD' });
    return items.map(toCard);
  }

  private put(title: string, fields: Record<string, unknown>): Promise<void> {
    return this.queue.run(title, async () => {
      await this.store.upsertByTitle(title, (current) => {
        const now = this.clock.now();
        return current === null ? { ...fields, CreatedAt: now, UpdatedAt: now } : { ...fields, UpdatedAt: now };
      });
    });
  }
}

function toConversation(item: StoredItem): ConversationEntry {
  const f = item.fields;
  return {
    aadObjectId: f.AadObjectId as string,
    upn: f.UPN as string,
    personnelId: f.PersonnelID as string | null,
    conversationId: f.ConversationId as string,
    reference: f.Payload,
    updatedAt: f.UpdatedAt as Date,
  };
}

function toCard(item: StoredItem): CardLogEntry {
  const f = item.fields;
  const payload = f.Payload as { target: CardTarget; intent: CardIntent };
  return {
    key: f.Title as string,
    workDate: f.WorkDate as LocalDate,
    cardKind: f.CardKind as CardIntent['kind'],
    status: f.CardStatus as CardLogEntry['status'],
    target: payload.target,
    intent: payload.intent,
    conversationId: f.ConversationId as string | null,
    activityId: f.ActivityId as string | null,
    error: f.Error as string | null,
    updatedAt: f.UpdatedAt as Date,
  };
}
