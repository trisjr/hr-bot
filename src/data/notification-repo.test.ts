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
  const warnings: string[] = [];
  const make = () => new SharePointNotificationRepo(site.store('HR_Notifications'), site.clock, (m) => warnings.push(m));
  return { site, warnings, make, repo: make() };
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
  const { site, make } = await setup();
  const a = make();
  const b = make();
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

test('Kind là Text: giá trị ngoài CARD_KINDS thì bỏ item và cảnh báo', async () => {
  const { site, warnings, repo } = await setup();
  await repo.enqueue(n);
  await repo.enqueue({ ...n, key: 'CARD-sai-kind' });
  const bad = site.fake.itemsOf('HR_Notifications').find((i) => i.Title === 'CARD-sai-kind')!;
  site.fake.editItem('HR_Notifications', bad.id as string, { Kind: 'Duyệt đơn' });
  const got = await repo.listInRange(n.workDate, n.workDate);
  expect(got.map((e) => e.key)).toEqual([n.key]);
  expect(warnings).toEqual([`HR_Notifications item ${bad.id as string} bị bỏ qua: kind: Duyệt đơn không hợp lệ`]);
});
