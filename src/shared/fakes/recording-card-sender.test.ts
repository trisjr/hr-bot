import { expect, test } from 'vitest';
import type { CardTarget } from '../ports/card-sender.js';
import { parseLocalDate } from '../time.js';
import { FakeClock } from './fake-clock.js';
import { RecordingCardSender } from './recording-card-sender.js';

const workDate = parseLocalDate('2026-12-07');
const a: CardTarget = { kind: 'person', personnelId: 'TNM001' };
const b: CardTarget = { kind: 'person', personnelId: 'TNM002' };
const intent = { kind: 'CHECK_IN', workDate, shift: 'Sáng' } as const;

test('send ghi đúng người nhận, intent, thời điểm; mỗi lần một activityId', async () => {
  const clock = new FakeClock(new Date('2026-12-07T01:00:00Z'));
  const sender = new RecordingCardSender(clock);
  const first = await sender.send(a, intent);
  clock.advance(1_000);
  const second = await sender.send(b, intent);

  expect(first.activityId).not.toBe(second.activityId);
  expect(sender.sent.map((s) => [s.target, s.intent, s.at.toISOString()])).toEqual([
    [a, intent, '2026-12-07T01:00:00.000Z'],
    [b, intent, '2026-12-07T01:00:01.000Z'],
  ]);
});

test('update ghi vào updated', async () => {
  const sender = new RecordingCardSender(new FakeClock(new Date('2026-12-07T01:00:00Z')));
  const sent = await sender.send(a, intent);
  await sender.update(sent, intent);
  expect(sender.updated).toHaveLength(1);
  expect(sender.updated[0]!.sent).toEqual(sent);
});

test('failFor làm lỗi riêng người đó, không ghi vào sent', async () => {
  const sender = new RecordingCardSender(new FakeClock(new Date('2026-12-07T01:00:00Z')));
  sender.failFor(a);
  await expect(sender.send(a, intent)).rejects.toThrow();
  await expect(sender.send(b, intent)).resolves.toBeDefined();
  expect(sender.sent.map((s) => s.target)).toEqual([b]);
});
