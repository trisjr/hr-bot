import { expect, test } from 'vitest';
import type { NewNotification } from '../shared/model/notification.js';
import { parseLocalDate } from '../shared/time.js';
import { SharePointNotificationRepo } from './notification-repo.js';
import { fakeSite } from './testing/fake-site.js';

const n: NewNotification = {
  key: 'CARD-2026-12-07-APPROVAL-REQ-1-TNM010',
  recipient: 'head@tenomad.com',
  kind: 'APPROVAL',
  workDate: parseLocalDate('2026-12-07'),
  card: { type: 'AdaptiveCard', actions: [{ type: 'Action.OpenUrl', url: 'https://hr/requests/REQ-1' }] },
};

async function setup() {
  const site = await fakeSite();
  return { site, repo: new SharePointNotificationRepo(site.store('HR_Notifications'), site.clock) };
}

test('item lưu trên SharePoint là thứ flow đọc: Card là chuỗi JSON, Status Chờ gửi', async () => {
  const { site, repo } = await setup();
  await repo.enqueue(n);
  const [raw] = site.fake.itemsOf('HR_Notifications');
  expect(raw).toMatchObject({
    Title: n.key,
    Recipient: 'head@tenomad.com',
    Kind: 'APPROVAL',
    Status: 'Chờ gửi',
    CreatedAt: '2026-12-07T01:00:00Z',
    UpdatedAt: '2026-12-07T01:00:00Z',
  });
  expect(JSON.parse(raw!.Card as string)).toEqual(n.card);
  expect(raw).not.toHaveProperty('Error');
});

test('hai instance enqueue cùng key song song chỉ tạo một item', async () => {
  const { site } = await setup();
  const a = new SharePointNotificationRepo(site.store('HR_Notifications'), site.clock);
  const b = new SharePointNotificationRepo(site.store('HR_Notifications'), site.clock);
  await Promise.all([a.enqueue(n), b.enqueue({ ...n, card: {} })]);
  expect(site.fake.itemsOf('HR_Notifications')).toHaveLength(1);
});

test('flow ghi Lỗi thì đọc lại được status và error', async () => {
  const { site, repo } = await setup();
  await repo.enqueue(n);
  const [raw] = site.fake.itemsOf('HR_Notifications');
  site.fake.editItem('HR_Notifications', raw!.id as string, { Status: 'Lỗi', Error: 'Recipient not found' });
  const [got] = await repo.listInRange(n.workDate, n.workDate);
  expect(got).toMatchObject({ status: 'Lỗi', error: 'Recipient not found' });
});
