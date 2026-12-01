import type { CardLogEntry } from '../../shared/model/bot-state.js';
import type { CardIntent, CardTarget } from '../../shared/ports/card-sender.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { BotStateRepo } from '../../shared/ports/repos.js';
import type { LocalDate } from '../../shared/time.js';
import { decodeJson, encodeJson } from './codec.js';
import { upsertSql, type Database } from './db.js';

interface Row {
  key: string;
  work_date: string;
  card_kind: string;
  status: string;
  target: unknown;
  intent: unknown;
  conversation_id: string | null;
  activity_id: string | null;
  error: string | null;
  updated_at: Date;
}

const UPSERT = upsertSql('bot_state', 'key', [
  'key', 'work_date', 'card_kind', 'status', 'target', 'intent', 'conversation_id', 'activity_id', 'error', 'updated_at',
]);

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
    updatedAt: r.updated_at,
  };
}

/** Nhật ký thẻ (bảng `bot_state`). */
export class PgBotStateRepo implements BotStateRepo {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async getCard(key: string): Promise<CardLogEntry | null> {
    const { rows } = await this.db.query<Row>('SELECT * FROM bot_state WHERE key = $1', [key]);
    return rows[0] ? toCard(rows[0]) : null;
  }

  async putCard(entry: Omit<CardLogEntry, 'updatedAt'>): Promise<void> {
    await this.db.query(UPSERT, [
      entry.key,
      entry.workDate,
      entry.cardKind,
      entry.status,
      encodeJson(entry.target),
      encodeJson(entry.intent),
      entry.conversationId,
      entry.activityId,
      entry.error,
      this.clock.now(),
    ]);
  }

  async listCards(workDate: LocalDate): Promise<CardLogEntry[]> {
    const { rows } = await this.db.query<Row>('SELECT * FROM bot_state WHERE work_date = $1 ORDER BY key COLLATE "C"', [workDate]);
    return rows.map(toCard);
  }
}
