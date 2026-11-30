// Q11: cache phủ [đầu tháng trước, hôm nay + 62], vượt khoảng thì đọc repo gốc; ghi xuyên thắng `refresh` đang chạy;
// `refresh` lỗi giữ cache cũ.
import { describe, expect, test } from 'vitest';
import { FIXTURE_EMPLOYEES, vn } from '../bot/testing/fixtures.js';
import { FakeClock } from '../shared/fakes/fake-clock.js';
import { createInMemoryRepos } from '../shared/fakes/in-memory-repos.js';
import type { ConversationEntry } from '../shared/model/bot-state.js';
import { parseLocalDate } from '../shared/time.js';
import { createRepoCache } from './cache.js';

const d = parseLocalDate;

function setup() {
  const clock = new FakeClock(vn('2026-12-15', '09:00'));
  const repos = createInMemoryRepos(clock);
  repos.employees.seed(FIXTURE_EMPLOYEES.slice(0, 2));
  const cache = createRepoCache(repos, clock);
  return { clock, repos, cache };
}

const conv = (aadObjectId: string, personnelId: string | null) => ({
  aadObjectId,
  upn: `${aadObjectId}@x`,
  personnelId,
  conversationId: `conv-${aadObjectId}`,
  reference: {},
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('createRepoCache', () => {
  test('chưa làm mới lần nào: đọc thẳng repo gốc', async () => {
    const { repos, cache } = setup();
    repos.leaves.seed([{ personnelId: 'TNM001', date: d('2026-12-15'), type: 'P', half: 'Cả ngày' }]);
    expect(await cache.leaves.listInRange(d('2026-12-15'), d('2026-12-15'))).toHaveLength(1);
    expect(await cache.employees.list()).toHaveLength(2);
  });

  test('trong khoảng phủ: trả bản đã làm mới, HR sửa chỉ hiện sau lần làm mới kế tiếp', async () => {
    const { repos, cache } = setup();
    await cache.refresh();
    repos.employees.seed([FIXTURE_EMPLOYEES[2]!]);
    repos.leaves.seed([{ personnelId: 'TNM001', date: d('2026-12-16'), type: 'P', half: 'Sáng' }]);
    repos.holidays.seed([{ date: d('2026-12-24'), name: 'Lễ' }]);
    expect(await cache.employees.list()).toHaveLength(2);
    expect(await cache.leaves.listInRange(d('2026-11-01'), d('2027-02-15'))).toEqual([]);
    expect(await cache.holidays.listInRange(d('2026-12-01'), d('2026-12-31'))).toEqual([]);

    await cache.refresh();
    expect(await cache.employees.list()).toHaveLength(3);
    expect(await cache.leaves.listInRange(d('2026-12-16'), d('2026-12-16'))).toHaveLength(1);
    expect(await cache.holidays.listInRange(d('2026-12-01'), d('2026-12-31'))).toHaveLength(1);
  });

  test('vượt khoảng phủ (trước đầu tháng trước hoặc sau hôm nay + 62): đọc repo gốc, không trả thiếu', async () => {
    const { repos, cache } = setup();
    await cache.refresh();
    repos.leaves.seed([
      { personnelId: 'TNM001', date: d('2026-10-30'), type: 'P', half: 'Cả ngày' },
      { personnelId: 'TNM001', date: d('2027-02-16'), type: 'P', half: 'Cả ngày' },
    ]);
    repos.holidays.seed([{ date: d('2026-10-31'), name: 'Cũ' }]);
    // Biên phủ: 2026-11-01 tới 2027-02-15 (hôm nay 2026-12-15).
    expect(await cache.leaves.listInRange(d('2026-11-01'), d('2027-02-15'))).toEqual([]);
    expect(await cache.leaves.listInRange(d('2026-10-01'), d('2026-12-31'))).toHaveLength(1);
    expect(await cache.leaves.listInRange(d('2026-12-01'), d('2027-02-16'))).toHaveLength(1);
    expect(await cache.holidays.listInRange(d('2026-10-31'), d('2026-11-30'))).toHaveLength(1);
  });

  test('kết quả là bản sao: nơi gọi sửa không làm hỏng cache', async () => {
    const { cache } = setup();
    await cache.refresh();
    const list = await cache.employees.list();
    list[0]!.fullName = 'Đã sửa';
    list.pop();
    expect((await cache.employees.list()).map((e) => e.fullName)).toEqual(FIXTURE_EMPLOYEES.slice(0, 2).map((e) => e.fullName));
  });

  test('upsertConversation ghi xuyên: repo gốc có ngay, cache có ngay (cả getConversation lẫn listConversations)', async () => {
    const { clock, repos, cache } = setup();
    await cache.refresh();
    clock.set(vn('2026-12-15', '09:05'));
    await cache.botState.upsertConversation(conv('aad-new', 'TNM001'));
    expect((await repos.botState.getConversation('aad-new'))?.personnelId).toBe('TNM001');
    expect(await cache.botState.getConversation('aad-new')).toMatchObject({ personnelId: 'TNM001', updatedAt: vn('2026-12-15', '09:05') });
    expect((await cache.botState.listConversations()).map((c) => c.aadObjectId)).toEqual(['aad-new']);
  });

  test('ghi xuyên thắng refresh đang chạy dở: danh sách cũ đọc trước lượt ghi không đè mất conversation mới', async () => {
    const { repos } = setup();
    await repos.botState.upsertConversation(conv('aad-1', null));
    const gate = deferred<ConversationEntry[]>();
    const stale = await repos.botState.listConversations();
    const inner = { ...repos, botState: Object.assign(Object.create(repos.botState) as typeof repos.botState, { listConversations: () => gate.promise }) };
    const slowCache = createRepoCache(inner, new FakeClock(vn('2026-12-15', '09:00')));

    const refreshing = slowCache.refresh();
    await slowCache.botState.upsertConversation(conv('aad-1', 'TNM001'));
    gate.resolve(stale);
    await refreshing;

    expect((await slowCache.botState.getConversation('aad-1'))?.personnelId).toBe('TNM001');
    expect((await slowCache.botState.listConversations()).map((c) => c.personnelId)).toEqual(['TNM001']);
  });

  test('refresh lỗi: reject và giữ nguyên cache cũ, không thay bằng rỗng', async () => {
    const { repos, cache } = setup();
    repos.leaves.seed([{ personnelId: 'TNM001', date: d('2026-12-15'), type: 'P', half: 'Cả ngày' }]);
    await cache.refresh();
    const original = repos.employees.list.bind(repos.employees);
    repos.employees.list = () => Promise.reject(new Error('Graph 503'));
    repos.leaves.seed([{ personnelId: 'TNM002', date: d('2026-12-15'), type: 'P', half: 'Cả ngày' }]);

    await expect(cache.refresh()).rejects.toThrow('Graph 503');
    expect(await cache.employees.list()).toHaveLength(2);
    expect(await cache.leaves.listInRange(d('2026-12-15'), d('2026-12-15'))).toHaveLength(1);

    repos.employees.list = original;
    await cache.refresh();
    expect(await cache.leaves.listInRange(d('2026-12-15'), d('2026-12-15'))).toHaveLength(2);
  });

  test('nhật ký thẻ luôn đi thẳng repo gốc', async () => {
    const { repos, cache } = setup();
    await cache.refresh();
    const intent = { kind: 'CHECK_IN', workDate: d('2026-12-15'), shift: 'Sáng' } as const;
    const entry = {
      key: 'CARD-1',
      workDate: d('2026-12-15'),
      cardKind: 'CHECK_IN' as const,
      status: 'Đã gửi' as const,
      target: { kind: 'person' as const, personnelId: 'TNM001' },
      intent,
      conversationId: null,
      activityId: null,
      error: null,
    };
    await cache.botState.putCard(entry);
    expect((await repos.botState.getCard('CARD-1'))?.status).toBe('Đã gửi');
    await repos.botState.putCard({ ...entry, status: 'Lỗi' });
    expect((await cache.botState.getCard('CARD-1'))?.status).toBe('Lỗi');
    expect(await cache.botState.listCards(d('2026-12-15'))).toHaveLength(1);
  });
});
