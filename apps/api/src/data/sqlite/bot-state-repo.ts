import type { DatabaseSync } from 'node:sqlite';
import type { CardLogEntry } from '../../shared/model/bot-state.js';
import type { CardIntent, CardTarget } from '../../shared/ports/card-sender.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { BotStateRepo } from '../../shared/ports/repos.js';
import type { LocalDate } from '../../shared/time.js';
import { decodeJson, encodeJson, fromIso, iso } from './codec.js';

interface Row {
  key: string;
  work_date: string;
  card_kind: string;
  status: string;
  target: string;
  intent: string;
  conversation_id: string | null;
  activity_id: string | null;
  error: string | null;
  updated_at: string;
}

function toCard(r: Row): CardLogEntry {
  return {
    key: r.key,
    workDate: r.work_date as LocalDate,
    cardKind: r.card_kind as CardIntent['kind'],
    status: r.status as CardLogEntry['status'],
    target: decodeJson<CardTarget>(r.target),
    intent: decodeJson<CardIntent>(r.intent),
    conversationId: r.conversation_id,
    activityId: r.activity_id,
    error: r.error,
    updatedAt: fromIso(r.updated_at)!,
  };
}

/** Nhật ký thẻ (bảng `bot_state`). */
export class SqliteBotStateRepo implements BotStateRepo {
  constructor(
    private readonly db: DatabaseSync,
    private readonly clock: Clock,
  ) {}

  getCard(key: string): Promise<CardLogEntry | null> {
    const row = this.db.prepare('SELECT * FROM bot_state WHERE key = ?').get(key) as Row | undefined;
    return Promise.resolve(row ? toCard(row) : null);
  }

  putCard(entry: Omit<CardLogEntry, 'updatedAt'>): Promise<void> {
    return Promise.resolve().then(() => {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO bot_state (key, work_date, card_kind, status, target, intent,
             conversation_id, activity_id, error, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          entry.key,
          entry.workDate,
          entry.cardKind,
          entry.status,
          encodeJson(entry.target),
          encodeJson(entry.intent),
          entry.conversationId,
          entry.activityId,
          entry.error,
          iso(this.clock.now()),
        );
    });
  }

  listCards(workDate: LocalDate): Promise<CardLogEntry[]> {
    const rows = this.db
      .prepare('SELECT * FROM bot_state WHERE work_date = ? ORDER BY key')
      .all(workDate) as unknown as Row[];
    return Promise.resolve(rows.map(toCard));
  }
}
