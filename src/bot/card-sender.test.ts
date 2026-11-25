import { describe, expect, test } from 'vitest';
import { allText } from '../cards/testing.js';
import { TeamsCardSender } from './card-sender.js';
import { D, FakeTransport, makeTestDeps, seedRecord, vn } from './testing/fixtures.js';

const at = (t: string) => vn('2026-12-07', t);

describe('TeamsCardSender', () => {
  test('TeamsCardSender: gửi tới person dùng conversation của người đó; chưa có conversation thì reject', async () => {
    const t = makeTestDeps(at('08:00'));
    const transport = new FakeTransport();
    const sender = new TeamsCardSender(t.deps, transport);
    const sent = await sender.send({ kind: 'person', personnelId: 'TNM001' }, { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' });
    expect(sent).toEqual({ conversationId: 'conv-TNM001', activityId: 'act-1' });
    expect(transport.sent[0]!.conversationId).toBe('conv-TNM001');
    expect(allText(transport.sent[0]!.card)).toContain('Check-in sáng');

    t.repos.employees.seed([{ ...t.employee('TNM001'), personnelId: 'TNM099', email: 'new@tenomad.test' }]);
    await expect(
      sender.send({ kind: 'person', personnelId: 'TNM099' }, { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' }),
    ).rejects.toThrow('Chưa có conversation reference của TNM099');
  });

  test('gửi tới conversation dùng thẳng conversationId', async () => {
    const t = makeTestDeps(at('18:00'));
    const transport = new FakeTransport();
    const sender = new TeamsCardSender(t.deps, transport);
    await sender.send({ kind: 'conversation', conversationId: '19:admins' }, { kind: 'ADMIN_ALERT', workDate: D, alertId: 'a', message: 'm' });
    expect(transport.sent[0]!.conversationId).toBe('19:admins');
  });

  test('TeamsCardSender.update dựng lại thẻ theo dữ liệu hiện tại', async () => {
    const t = makeTestDeps(at('08:00'));
    const transport = new FakeTransport();
    const sender = new TeamsCardSender(t.deps, transport);
    const intent = { kind: 'CHECK_IN' as const, workDate: D, shift: 'Sáng' as const };
    const sent = await sender.send({ kind: 'person', personnelId: 'TNM001' }, intent);
    await seedRecord(t, 'TNM001', { inMorning: at('08:03') });
    t.clock.set(at('08:04'));
    await sender.update(sent, intent);
    expect(transport.updated[0]).toMatchObject({ conversationId: 'conv-TNM001', activityId: 'act-1' });
    expect(allText(transport.updated[0]!.card)).toContain('Đã check-in lúc 08:03');
  });
});
