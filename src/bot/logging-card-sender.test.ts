import { describe, expect, test } from 'vitest';
import type { CardLogEntry } from '../shared/model/bot-state.js';
import { cardKey, type CardIntent, type CardTarget } from '../shared/ports/card-sender.js';
import type { BotStateRepo } from '../shared/ports/repos.js';
import { LoggingCardSender } from './logging-card-sender.js';
import { D, makeTestDeps, vn } from './testing/fixtures.js';

const TARGET: CardTarget = { kind: 'person', personnelId: 'TNM001' };
const INTENT: CardIntent = { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' };
const KEY = cardKey(TARGET, INTENT);

/** Ghi lại mọi lần `putCard`; `failOn` chọn lần thứ mấy bị lỗi (đếm từ 1). */
function trackingState(inner: BotStateRepo, failOn: number[] = []) {
  const puts: Omit<CardLogEntry, 'updatedAt'>[] = [];
  const repo: BotStateRepo = {
    ...inner,
    upsertConversation: (e) => inner.upsertConversation(e),
    getConversation: (id) => inner.getConversation(id),
    listConversations: () => inner.listConversations(),
    getCard: (k) => inner.getCard(k),
    listCards: (d) => inner.listCards(d),
    putCard: (e) => {
      puts.push(structuredClone(e));
      if (failOn.includes(puts.length)) return Promise.reject(new Error('SharePoint 503'));
      return inner.putCard(e);
    },
  };
  return { repo, puts };
}

describe('LoggingCardSender', () => {
  test('LoggingCardSender: Đang gửi rồi Đã gửi kèm activityId', async () => {
    const t = makeTestDeps(vn('2026-12-07', '08:00'));
    const { repo, puts } = trackingState(t.repos.botState);
    const sender = new LoggingCardSender(t.cards, repo);
    const sent = await sender.send(TARGET, INTENT);
    expect(puts.map((p) => p.status)).toEqual(['Đang gửi', 'Đã gửi']);
    expect(await t.repos.botState.getCard(KEY)).toMatchObject({
      key: KEY,
      workDate: D,
      cardKind: 'CHECK_IN',
      status: 'Đã gửi',
      target: TARGET,
      intent: INTENT,
      conversationId: sent.conversationId,
      activityId: sent.activityId,
      error: null,
    });
    expect(t.cards.sent).toHaveLength(1);
  });

  test('LoggingCardSender: gửi lỗi ghi Lỗi kèm error rồi ném lại', async () => {
    const t = makeTestDeps(vn('2026-12-07', '08:00'));
    t.cards.failFor(TARGET, new Error('chưa cài app'));
    const sender = new LoggingCardSender(t.cards, t.repos.botState);
    await expect(sender.send(TARGET, INTENT)).rejects.toThrow('chưa cài app');
    expect(await t.repos.botState.getCard(KEY)).toMatchObject({ status: 'Lỗi', error: 'Error: chưa cài app' });
  });

  test('LoggingCardSender: ghi Đang gửi lỗi thì không gửi', async () => {
    const t = makeTestDeps(vn('2026-12-07', '08:00'));
    const { repo } = trackingState(t.repos.botState, [1]);
    const sender = new LoggingCardSender(t.cards, repo);
    await expect(sender.send(TARGET, INTENT)).rejects.toThrow('SharePoint 503');
    expect(t.cards.sent).toEqual([]);
  });

  test('ghi Đã gửi lỗi thì vẫn trả SentCard', async () => {
    const t = makeTestDeps(vn('2026-12-07', '08:00'));
    const { repo } = trackingState(t.repos.botState, [2]);
    const sender = new LoggingCardSender(t.cards, repo);
    await expect(sender.send(TARGET, INTENT)).resolves.toMatchObject({ activityId: 'activity-1' });
    expect((await t.repos.botState.getCard(KEY))?.status).toBe('Đang gửi');
  });

  test('LoggingCardSender: gửi 2 lần cùng key thì gửi cả 2, không chống trùng', async () => {
    const t = makeTestDeps(vn('2026-12-07', '08:00'));
    const sender = new LoggingCardSender(t.cards, t.repos.botState);
    await sender.send(TARGET, INTENT);
    await sender.send(TARGET, INTENT);
    expect(t.cards.sent).toHaveLength(2);
  });

  test('update chuyển thẳng cho sender bên trong', async () => {
    const t = makeTestDeps(vn('2026-12-07', '08:00'));
    const sender = new LoggingCardSender(t.cards, t.repos.botState);
    await sender.update({ conversationId: 'c', activityId: 'a' }, INTENT);
    expect(t.cards.updated).toHaveLength(1);
  });
});
