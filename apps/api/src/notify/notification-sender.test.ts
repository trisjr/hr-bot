import { describe, expect, test } from 'vitest';
import { makeTestDeps, vn, D } from '../bot/testing/fixtures.js';
import { cardKey, type CardIntent } from '../shared/ports/card-sender.js';
import { linkFor } from './notification-card.js';
import { NotificationSender } from './notification-sender.js';

const BASE = 'https://hr.example.com';
const INTENT: CardIntent = { kind: 'CHECK_IN', workDate: D, shift: 'Sáng' };

function setup() {
  const t = makeTestDeps(vn('2026-12-07', '08:00'));
  const sender = new NotificationSender({ employees: t.repos.employees, notifications: t.repos.notifications, baseUrl: BASE });
  const items = () => t.repos.notifications.listInRange(D, D);
  return { t, sender, items };
}

describe('NotificationSender', () => {
  test('gửi tới person: recipient là email nhân viên, item mang key, loại, ngày và thẻ có link', async () => {
    const { t, sender, items } = setup();
    const target = { kind: 'person', personnelId: 'TNM001' } as const;
    await sender.send(target, INTENT);

    const [item, ...rest] = await items();
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      key: cardKey(target, INTENT),
      recipient: t.employee('TNM001').email,
      kind: 'CHECK_IN',
      workDate: D,
      status: 'Chờ gửi',
    });
    expect(JSON.stringify(item!.card)).toContain(linkFor(INTENT, BASE));
  });

  test('gửi tới email: dùng đúng email đó, không cần có trong HR_Employees', async () => {
    const { sender, items } = setup();
    await sender.send({ kind: 'email', email: 'Owner@Tenomad.com' }, { kind: 'ADMIN_ALERT', workDate: D, alertId: 'A1', message: 'x' });
    expect((await items()).map((i) => i.recipient)).toEqual(['Owner@Tenomad.com']);
  });

  test('personnelId lạ: reject, có personnelId trong lỗi, không có item nào', async () => {
    const { sender, items } = setup();
    await expect(sender.send({ kind: 'person', personnelId: 'TNM999' }, INTENT)).rejects.toThrow('TNM999');
    expect(await items()).toEqual([]);
  });

  test('nhân viên có email rỗng: reject, không có item nào', async () => {
    const { t, sender, items } = setup();
    t.repos.employees.seed([{ ...t.employee('TNM001'), personnelId: 'TNM090', email: '  ' }]);
    await expect(sender.send({ kind: 'person', personnelId: 'TNM090' }, INTENT)).rejects.toThrow('TNM090');
    expect(await items()).toEqual([]);
  });

  test('gửi hai lần cùng intent thì chỉ có 1 item', async () => {
    const { sender, items } = setup();
    const target = { kind: 'person', personnelId: 'TNM001' } as const;
    await sender.send(target, INTENT);
    await sender.send(target, INTENT);
    expect(await items()).toHaveLength(1);
  });
});
