import { expect, test } from 'vitest';
import type { CardLogEntry } from '../shared/model/bot-state.js';
import { parseLocalDate } from '../shared/time.js';
import { SharePointBotStateRepo } from './bot-state-repo.js';
import { PAYLOAD_MAX_CHARS } from './codecs.js';
import { fakeSite } from './testing/fake-site.js';

const workDate = parseLocalDate('2026-12-07');
const deadline = new Date('2026-12-08T03:00:00Z');
const card: Omit<CardLogEntry, 'updatedAt'> = {
  key: 'CARD-2026-12-07-EXPLANATION-MISSING_PUNCH-Chiều-TNM001',
  workDate,
  cardKind: 'EXPLANATION',
  status: 'Đang gửi',
  target: { kind: 'person', personnelId: 'TNM001' },
  intent: { kind: 'EXPLANATION', workDate, requestType: 'MISSING_PUNCH', shift: 'Chiều', deadline },
  conversationId: null,
  activityId: null,
  error: null,
};

async function setup() {
  const site = await fakeSite();
  return { site, repo: new SharePointBotStateRepo(site.store('HR_Bot_State'), site.clock) };
}

test('trường Date trong intent của thẻ giữ nguyên sau khi qua SharePoint', async () => {
  const { site, repo } = await setup();
  await repo.putCard(card);
  expect(typeof site.fake.itemsOf('HR_Bot_State')[0]!.Payload).toBe('string');
  const got = await repo.getCard(card.key);
  const intent = got!.intent as { deadline: unknown };
  expect(intent.deadline).toBeInstanceOf(Date);
  expect(intent.deadline).toEqual(deadline);
});

test('listConversations không trả item CARD', async () => {
  const { repo } = await setup();
  await repo.putCard(card);
  await repo.upsertConversation({ aadObjectId: 'a', upn: 'a@x', personnelId: 'TNM001', conversationId: 'c', reference: {} });
  const all = await repo.listConversations();
  expect(all.map((c) => c.aadObjectId)).toEqual(['a']);
  expect(await repo.getConversation(card.key)).toBeNull();
  expect(await repo.getCard('CONV-a')).toBeNull();
});

test('updatedAt lấy từ cột UpdatedAt theo clock', async () => {
  const { site, repo } = await setup();
  await repo.putCard(card);
  site.clock.advance(5 * 60_000);
  await repo.putCard({ ...card, status: 'Đã gửi' });
  const raw = site.fake.itemsOf('HR_Bot_State')[0]!;
  expect(raw).toMatchObject({ Kind: 'CARD', CreatedAt: '2026-12-07T01:00:00Z', UpdatedAt: '2026-12-07T01:05:00Z' });
  expect((await repo.getCard(card.key))!.updatedAt).toEqual(new Date('2026-12-07T01:05:00Z'));
});

test('Payload quá dài thì putCard ném lỗi và không ghi gì', async () => {
  const { site, repo } = await setup();
  const huge = { ...card, error: null, intent: { kind: 'ADMIN_ALERT' as const, workDate, alertId: 'x', message: 'x'.repeat(PAYLOAD_MAX_CHARS) } };
  await expect(repo.putCard(huge)).rejects.toThrow(/vượt giới hạn/);
  expect(site.fake.itemsOf('HR_Bot_State')).toHaveLength(0);
});
