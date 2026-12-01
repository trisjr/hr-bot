import { expect, test } from 'vitest';
import { FakeClock } from '../../shared/fakes/fake-clock.js';
import { parseLocalDate } from '../../shared/time.js';
import { openTestDatabase } from '../testing/pglite.js';
import { PgNotificationRepo } from './notification-repo.js';

const d = parseLocalDate;
const T0 = new Date('2026-12-07T01:00:00Z');
const card = { type: 'AdaptiveCard', body: [{ type: 'TextBlock', text: 'x' }] };

async function setup() {
  const clock = new FakeClock(T0);
  const db = await openTestDatabase();
  const repo = new PgNotificationRepo(db, clock);
  const row = async (key: string) =>
    (
      await db.query<{ status: string; attempts: number; error: string | null; card: unknown }>(
        'SELECT status, attempts, error, card FROM notifications WHERE key = $1',
        [key],
      )
    ).rows[0]!;
  return { clock, db, repo, row };
}

const checkIn = (key: string, recipient = 'a@x.com') => ({
  key,
  recipient,
  kind: 'CHECK_IN' as const,
  workDate: d('2026-12-07'),
  card,
});

test('listPending xếp LOGIN_LINK trước thông báo thường dù vào sau', async () => {
  const { clock, repo } = await setup();
  await repo.enqueue(checkIn('N1'));
  clock.advance(1_000);
  await repo.enqueueLoginLink({ key: 'L1', recipient: 'a@x.com', card });
  const got = await repo.listPending(5, clock.now());
  expect(got.map((n) => n.key)).toEqual(['L1', 'N1']);
  expect(got[0]).toEqual({ key: 'L1', recipient: 'a@x.com', kind: 'LOGIN_LINK', card, attempts: 0, createdAt: clock.now() });
  expect(await repo.listPending(1, clock.now())).toHaveLength(1);
});

test('markAttemptFailed hẹn lại thì chờ tới mốc, null thì thành Lỗi', async () => {
  const { clock, repo, row } = await setup();
  await repo.enqueue(checkIn('N1'));
  const now = clock.now();
  const retryAt = new Date(now.getTime() + 120_000);
  await repo.markAttemptFailed('N1', 'x', retryAt);
  expect(await row('N1')).toMatchObject({ status: 'Chờ gửi', attempts: 1, error: 'x' });
  expect(await repo.listPending(5, now)).toEqual([]);
  expect((await repo.listPending(5, retryAt)).map((n) => n.key)).toEqual(['N1']);

  await repo.markAttemptFailed('N1', 'y', null);
  expect(await row('N1')).toMatchObject({ status: 'Lỗi', attempts: 2, error: 'y' });
  expect(await repo.listPending(5, new Date('2030-01-01T00:00:00Z'))).toEqual([]);
});

test('LOGIN_LINK sau markSent không còn card; thông báo thường giữ card', async () => {
  const { repo, row } = await setup();
  await repo.enqueueLoginLink({ key: 'L1', recipient: 'a@x.com', card });
  await repo.enqueue(checkIn('N1'));
  await repo.markSent('L1');
  await repo.markSent('N1');
  expect(await row('L1')).toMatchObject({ status: 'Đã gửi', card: null });
  expect((await row('N1')).card).not.toBeNull();
});

test('LOGIN_LINK thành Lỗi sau lần thử cuối thì không còn card', async () => {
  const { repo, row } = await setup();
  await repo.enqueueLoginLink({ key: 'L1', recipient: 'a@x.com', card });
  await repo.markAttemptFailed('L1', 'hết lượt', null);
  expect(await row('L1')).toMatchObject({ status: 'Lỗi', card: null });
});

test('listInRange không trả LOGIN_LINK', async () => {
  const { repo } = await setup();
  await repo.enqueue(checkIn('N1'));
  await repo.enqueueLoginLink({ key: 'L1', recipient: 'a@x.com', card });
  const got = await repo.listInRange(d('2026-12-07'), d('2026-12-07'));
  expect(got.map((n) => n.key)).toEqual(['N1']);
});

test('enqueue lại cùng key sau markAttemptFailed không đặt lại attempts', async () => {
  const { clock, repo, row } = await setup();
  await repo.enqueue(checkIn('N1'));
  await repo.markAttemptFailed('N1', 'x', new Date(clock.now().getTime() + 60_000));
  await repo.enqueue(checkIn('N1'));
  expect(await row('N1')).toMatchObject({ status: 'Chờ gửi', attempts: 1, error: 'x' });
  expect(await repo.listPending(5, clock.now())).toEqual([]);
});

test('cancelPendingLoginLinks chỉ hủy LOGIN_LINK Chờ gửi của đúng email', async () => {
  const { repo, row } = await setup();
  await repo.enqueueLoginLink({ key: 'L1', recipient: 'a@x.com', card });
  await repo.enqueueLoginLink({ key: 'L2', recipient: 'b@x.com', card });
  await repo.enqueue(checkIn('N1', 'a@x.com'));
  await repo.cancelPendingLoginLinks('A@x.com', 'r');
  expect(await row('L1')).toEqual({ status: 'Lỗi', attempts: 0, error: 'r', card: null });
  expect(await row('L2')).toMatchObject({ status: 'Chờ gửi', error: null });
  expect((await row('L2')).card).not.toBeNull();
  expect(await row('N1')).toMatchObject({ status: 'Chờ gửi', error: null });
});
