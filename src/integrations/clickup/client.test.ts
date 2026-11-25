import { describe, expect, it } from 'vitest';
import { createClickUpClient } from './client.js';
import type { ClickUpClientOptions } from './client.js';
import { createRequestScheduler } from './scheduler.js';
import { createVirtualTime } from './virtual-time.js';

const START = new Date('2026-11-25T10:30:00Z');
const TOKEN = 'pk_secret_token_123';
const UPDATED_AFTER = new Date('2026-11-21T17:00:00Z');

type Responder = (call: number, url: URL, init: RequestInit | undefined) => Response | Promise<Response>;

function setup(respond: Responder, extra: Partial<ClickUpClientOptions> = {}) {
  const vt = createVirtualTime(START);
  const calls: { url: URL; init: RequestInit | undefined; at: number }[] = [];
  const fakeFetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    calls.push({ url, init, at: vt.clock.now().getTime() });
    return Promise.resolve(respond(calls.length - 1, url, init));
  }) as typeof fetch;
  const scheduler = createRequestScheduler({ clock: vt.clock, sleep: vt.sleep });
  const client = createClickUpClient({
    apiToken: TOKEN,
    teamId: 'T1',
    fetch: fakeFetch,
    clock: vt.clock,
    sleep: vt.sleep,
    scheduler,
    ...extra,
  });
  const list = (ids: string[] = ['1001'], deadlineMs = 20_000) =>
    vt.run(
      client.listAssignedTasks({
        assigneeIds: ids,
        updatedAfter: UPDATED_AFTER,
        deadlineAt: vt.clock.now().getTime() + deadlineMs,
      }),
    );
  return { vt, calls, list };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const tasks = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${from + i}`, name: `task ${from + i}`, assignees: [{ id: 1001 }] }));

describe('createClickUpClient', () => {
  it('gửi đúng request', async () => {
    const { calls, list } = setup(() => json({ tasks: [] }));
    await list(['1001', '1002']);
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(init?.method).toBe('GET');
    expect(url.pathname).toBe('/api/v2/team/T1/task');
    expect(url.searchParams.getAll('assignees[]')).toEqual(['1001', '1002']);
    expect(url.searchParams.get('include_closed')).toBe('true');
    expect(url.searchParams.get('subtasks')).toBe('true');
    expect(url.searchParams.get('include_markdown_description')).toBe('true');
    expect(url.searchParams.get('order_by')).toBe('updated');
    expect(url.searchParams.get('date_updated_gt')).toBe(String(UPDATED_AFTER.getTime()));
    expect(url.searchParams.get('page')).toBe('0');
    expect((init?.headers as Record<string, string>).Authorization).toBe(TOKEN);
  });

  it('chuẩn hóa assignee id số thành chuỗi và giữ markdown_description vắng mặt hay null', async () => {
    const { list } = setup(() =>
      json({
        tasks: [
          { id: 1, name: 'a', assignees: [{ id: 1001 }] },
          { id: '2', name: 'b', assignees: [{ id: '1002' }], markdown_description: null },
          { id: '3', name: 'c', assignees: [], markdown_description: '### x' },
        ],
      }),
    );
    const r = await list();
    expect(r.failure).toBeNull();
    expect(r.tasks[0]).toEqual({ id: '1', name: 'a', assignees: [{ id: '1001' }] });
    expect(r.tasks[0]!.markdown_description).toBeUndefined();
    expect(r.tasks[1]!.markdown_description).toBeNull();
    expect(r.tasks[2]!.markdown_description).toBe('### x');
  });

  it('phân trang: 100, 100, 3 → 203 task, 3 request', async () => {
    const { calls, list } = setup((call) => json({ tasks: tasks(call < 2 ? 100 : 3, call * 100) }));
    const r = await list();
    expect(r.tasks).toHaveLength(203);
    expect(r.failure).toBeNull();
    expect(calls.map((c) => c.url.searchParams.get('page'))).toEqual(['0', '1', '2']);
  });

  it('trang đầy đúng 100 rồi rỗng → 100 task, 2 request', async () => {
    const { calls, list } = setup((call) => json({ tasks: call === 0 ? tasks(100) : [] }));
    const r = await list();
    expect(r.tasks).toHaveLength(100);
    expect(r.failure).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it('quá 20 trang → shape, giữ task đã lấy', async () => {
    const { calls, list } = setup((call) => json({ tasks: tasks(100, call * 100) }));
    const r = await list();
    expect(calls).toHaveLength(20);
    expect(r.failure?.kind).toBe('shape');
    expect(r.tasks).toHaveLength(2000);
  });

  it('429 chờ tới mốc reset rồi thử lại', async () => {
    const resetSec = START.getTime() / 1000 + 10;
    const { vt, calls, list } = setup((call) =>
      call === 0 ? json({}, 429, { 'X-RateLimit-Reset': String(resetSec) }) : json({ tasks: tasks(1) }),
    );
    const r = await list();
    expect(r.failure).toBeNull();
    expect(r.tasks).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(vt.clock.now().getTime() - START.getTime()).toBeGreaterThanOrEqual(10_000);
    expect(calls[1]!.at - calls[0]!.at).toBeGreaterThanOrEqual(10_000);
  });

  it('429 không có header: chờ 2s, 4s, 8s rồi bỏ cuộc sau 4 request', async () => {
    const { calls, list } = setup(() => json({}, 429), {});
    const r = await list(['1001'], 60_000);
    expect(calls).toHaveLength(4);
    expect(calls.slice(1).map((c, i) => c.at - calls[i]!.at)).toEqual([2000, 4000, 8000]);
    expect(r.failure?.kind).toBe('http');
    expect(r.failure?.status).toBe(429);
  });

  it('5xx: 500, 500, 200 thành công; 500 ba lần thì lỗi', async () => {
    const ok = setup((call) => (call < 2 ? json({}, 500) : json({ tasks: tasks(2) })));
    const r1 = await ok.list();
    expect(r1.failure).toBeNull();
    expect(r1.tasks).toHaveLength(2);
    expect(ok.calls).toHaveLength(3);

    const bad = setup(() => json({}, 500));
    const r2 = await bad.list();
    expect(r2.failure?.kind).toBe('http');
    expect(r2.failure?.status).toBe(500);
    expect(bad.calls).toHaveLength(3);
  });

  it('lỗi mạng được thử lại; hết lần thì network', async () => {
    const flaky = setup((call) => {
      if (call < 1) throw new TypeError('fetch failed');
      return json({ tasks: tasks(1) });
    });
    expect((await flaky.list()).failure).toBeNull();
    expect(flaky.calls).toHaveLength(2);

    const down = setup(() => {
      throw new TypeError('fetch failed');
    });
    const r = await down.list();
    expect(r.failure?.kind).toBe('network');
    expect(down.calls).toHaveLength(3);
  });

  it('401 không thử lại', async () => {
    const { calls, list } = setup(() => json({ err: 'Token invalid' }, 401));
    const r = await list();
    expect(calls).toHaveLength(1);
    expect(r.failure?.status).toBe(401);
  });

  it('phản hồi sai hình dạng → shape', async () => {
    const noTasks = await setup(() => json({ foo: 1 })).list();
    expect(noTasks.failure?.kind).toBe('shape');
    const notJson = await setup(() => new Response('<html>', { status: 200 })).list();
    expect(notJson.failure?.kind).toBe('shape');
  });

  it('lỗi giữa chừng giữ kết quả một phần', async () => {
    const { list } = setup((call) => (call === 0 ? json({ tasks: tasks(100) }) : json({}, 500)));
    const r = await list();
    expect(r.tasks).toHaveLength(100);
    expect(r.failure).not.toBeNull();
  });

  it('hạn chót: 429 hẹn reset sau 30 giây khi hạn chót là 20 giây → timeout', async () => {
    const resetSec = START.getTime() / 1000 + 30;
    const { vt, calls, list } = setup(() => json({}, 429, { 'X-RateLimit-Reset': String(resetSec) }));
    const r = await list(['1001'], 20_000);
    expect(r.failure?.kind).toBe('timeout');
    expect(calls).toHaveLength(1);
    expect(vt.clock.now().getTime() - START.getTime()).toBeLessThanOrEqual(20_000);
  });

  it('hạn chót bó cả request đang chạy dở: fetch treo mãi thì trả timeout và hủy request', async () => {
    let signal: AbortSignal | null | undefined;
    const { vt, calls, list } = setup((_call, _url, init) => {
      signal = init?.signal;
      return new Promise<Response>(() => undefined);
    });
    const r = await list(['1001'], 20_000);
    expect(r.failure?.kind).toBe('timeout');
    expect(calls).toHaveLength(1);
    expect(signal?.aborted).toBe(true);
    expect(vt.clock.now().getTime() - START.getTime()).toBe(20_000);
  });

  it('không lộ token trong thông báo lỗi', async () => {
    const cases: Responder[] = [
      () => json({ err: TOKEN }, 401),
      () => json({ err: TOKEN }, 500),
      () => json({ err: TOKEN }, 429),
      () => new Response(TOKEN, { status: 200 }),
      () => {
        throw new TypeError(`fetch failed ${TOKEN}`);
      },
    ];
    for (const respond of cases) {
      const r = await setup(respond).list(['1001'], 120_000);
      expect(r.failure).not.toBeNull();
      expect(r.failure!.message).not.toContain(TOKEN);
    }
  });
});
