import { expect, test } from 'vitest';
import { openTestDatabase } from '../testing/pglite.js';
import { PgLoginStore } from './login-store.js';

const T0 = new Date('2026-12-07T01:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);

async function setup() {
  const db = await openTestDatabase();
  return { db, store: new PgLoginStore(db) };
}

test('consume đúng một lần, lần hai null', async () => {
  const { store } = await setup();
  await store.replaceToken('a@x.com', 'h1', at(600_000), T0);
  expect(await store.consume('h1', at(1))).toBe('a@x.com');
  expect(await store.consume('h1', at(2))).toBeNull();
});

test('consume đúng lúc expiresAt thì null, trước đó 1 ms thì dùng được', async () => {
  const { store } = await setup();
  await store.replaceToken('a@x.com', 'h1', at(600_000), T0);
  await store.replaceToken('b@x.com', 'h2', at(600_000), T0);
  expect(await store.consume('h1', at(600_000))).toBeNull();
  expect(await store.consume('h2', at(599_999))).toBe('b@x.com');
});

test('consume hash lạ thì null', async () => {
  const { store } = await setup();
  expect(await store.consume('khong-co', T0)).toBeNull();
});

test('replaceToken vô hiệu token cũ chưa dùng của cùng email, không đụng email khác', async () => {
  const { store } = await setup();
  await store.replaceToken('a@x.com', 'h1', at(600_000), T0);
  await store.replaceToken('b@x.com', 'h2', at(600_000), T0);
  await store.replaceToken('a@x.com', 'h3', at(700_000), at(100_000));
  expect(await store.consume('h1', at(200_000))).toBeNull();
  expect(await store.consume('h2', at(200_000))).toBe('b@x.com');
  expect(await store.consume('h3', at(200_000))).toBe('a@x.com');
});

test('countAttempts chỉ đếm bản ghi at >= since đúng scope và key', async () => {
  const { store } = await setup();
  await store.recordAttempt('email', 'a@x.com', at(0));
  await store.recordAttempt('email', 'a@x.com', at(1_000));
  await store.recordAttempt('email', 'a@x.com', at(2_000));
  await store.recordAttempt('email', 'b@x.com', at(2_000));
  await store.recordAttempt('ip', 'a@x.com', at(2_000));
  expect(await store.countAttempts('email', 'a@x.com', at(1_000))).toBe(2);
  expect(await store.countAttempts('email', 'a@x.com', at(0))).toBe(3);
  expect(await store.countAttempts('ip', 'a@x.com', at(0))).toBe(1);
  expect(await store.countAttempts('ip', '1.2.3.4', at(0))).toBe(0);
});

test('prune xóa token và lượt trước mốc, giữ phần từ mốc trở đi', async () => {
  const { db, store } = await setup();
  await store.replaceToken('a@x.com', 'old', at(600_000), at(0));
  await store.replaceToken('b@x.com', 'new', at(600_000), at(5_000));
  await store.recordAttempt('email', 'a@x.com', at(4_999));
  await store.recordAttempt('email', 'a@x.com', at(5_000));
  await store.prune(at(5_000));
  const hashes = (await db.query<{ token_hash: string }>('SELECT token_hash FROM login_tokens')).rows.map((r) => r.token_hash);
  expect(hashes).toEqual(['new']);
  expect(await store.countAttempts('email', 'a@x.com', at(0))).toBe(1);
});
