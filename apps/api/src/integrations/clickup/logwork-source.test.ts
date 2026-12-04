import { describe, expect, it } from 'vitest';
import type { LocalDate } from '../../shared/time.js';
import { loadFixture } from './fixtures.js';
import type { FixtureTask } from './fixtures.js';
import { LogworkReadError } from './errors.js';
import { createClickUpLogworkSource } from './logwork-source.js';
import { createVirtualTime } from './virtual-time.js';

const START = new Date('2026-11-25T10:30:00Z');
const d = (s: string) => s as LocalDate;

type Behavior = 'serve' | 'http500' | 'network' | 'rate-limit';

/** Mã nhân sự → ClickUp user id. Hai mã khác nhau để thấy adapter tự đổi mã. */
const PEOPLE: Record<string, string | null> = {
  TNM001: '1001',
  TNM003: '1003',
  TNM004: '1004',
  TNM005: '1005',
  TNM006: '1006',
  TNM007: '1007',
  TNM008: null,
  TNM999: '9999',
};

function setup(
  sources: (string | FixtureTask)[],
  extra: { onWarning?: (m: string) => void; people?: Record<string, string | null> } = {},
) {
  const vt = createVirtualTime(START);
  const { people = PEOPLE, ...options } = extra;
  const employees = {
    list: () =>
      Promise.resolve(Object.entries(people).map(([personnelId, clickUpUserId]) => ({ personnelId, clickUpUserId }))),
  };
  const fixtures: FixtureTask[] = sources.map((s) => (typeof s === 'string' ? loadFixture(s) : s));
  const urls: URL[] = [];
  let behavior: Behavior = 'serve';
  const fakeFetch = ((input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    urls.push(url);
    if (behavior === 'http500') return Promise.resolve(new Response('{}', { status: 500 }));
    if (behavior === 'network') return Promise.reject(new TypeError('fetch failed'));
    if (behavior === 'rate-limit') {
      const reset = String(vt.clock.now().getTime() / 1000 + 60);
      return Promise.resolve(new Response('{}', { status: 429, headers: { 'X-RateLimit-Reset': reset } }));
    }
    const wanted = url.searchParams.getAll('assignees[]');
    const tasks = fixtures.filter((t) => t.assignees.some((a) => wanted.includes(String(a.id))));
    return Promise.resolve(new Response(JSON.stringify({ tasks }), { status: 200 }));
  }) as typeof fetch;
  const source = createClickUpLogworkSource({
    apiToken: 'pk_test',
    teamId: 'T1',
    clock: vt.clock,
    fetch: fakeFetch,
    sleep: vt.sleep,
    employees,
    ...options,
  });
  return {
    vt,
    urls,
    source,
    setBehavior: (b: Behavior) => {
      behavior = b;
    },
    daily: (id: string, date: string) => vt.run(source.getDailyLogwork(id, d(date))),
  };
}

const MS_PX = ['synthetic-ms-w48.json', 'synthetic-px-w48.json'];

describe('getDailyLogwork', () => {
  it('4 trường hợp: Có, Không, Lỗi đọc (định dạng), Lỗi đọc (API)', async () => {
    const has = await setup(MS_PX).daily('TNM001', '2026-11-23');
    expect(has.status).toBe('Có');
    expect(has.lines.map((l) => l.time)).toEqual(['09:30', '10:00', '11:00', '14:00', '15:20']);
    expect(has.error).toBeNull();

    expect(await setup(MS_PX).daily('TNM001', '2026-11-26')).toEqual({ status: 'Không', lines: [], error: null });

    const unreadable = await setup(['synthetic-bad-weekday.json']).daily('TNM003', '2026-11-25');
    expect(unreadable.status).toBe('Lỗi đọc');
    expect(unreadable.error).not.toBeNull();

    const apiDown = setup(MS_PX);
    apiDown.setBehavior('http500');
    const failed = await apiDown.daily('TNM001', '2026-11-23');
    expect(failed.status).toBe('Lỗi đọc');
    expect(failed.error).toContain('500');
  });

  it('đọc theo mã nhân sự: gọi ClickUp bằng ClickUp user id của người đó', async () => {
    const t = setup(MS_PX);
    expect((await t.daily('TNM001', '2026-11-23')).status).toBe('Có');
    expect(t.urls[0]!.searchParams.getAll('assignees[]')).toEqual(['1001']);
  });

  it('không có task nào → Không', async () => {
    expect(await setup([]).daily('TNM001', '2026-11-23')).toEqual({ status: 'Không', lines: [], error: null });
  });

  it('task gần giống tên → Lỗi đọc', async () => {
    const r = await setup(['synthetic-bad-near-name.json']).daily('TNM005', '2026-11-23');
    expect(r.status).toBe('Lỗi đọc');
  });

  it('mô tả rỗng → Không; thiếu trường markdown_description → Lỗi đọc', async () => {
    expect((await setup(['synthetic-empty.json']).daily('TNM006', '2026-11-23')).status).toBe('Không');
    expect((await setup(['synthetic-no-markdown-field.json']).daily('TNM007', '2026-11-23')).status).toBe('Lỗi đọc');
  });

  it('một task đọc được, một task không đọc được: có dòng thì Có, không có dòng thì Lỗi đọc', async () => {
    const broken = { ...loadFixture('synthetic-bad-no-headings.json'), assignees: [{ id: 1001 }] };
    expect((await setup(['synthetic-ms-w48.json', broken]).daily('TNM001', '2026-11-23')).status).toBe('Có');
    const r = await setup(['synthetic-ms-w48.json', broken]).daily('TNM001', '2026-11-26');
    expect(r.status).toBe('Lỗi đọc');
    expect(r.error).toContain('9012');
  });

  it.each(['', 'abc', '10a', null])('clickUpUserId %j không hợp lệ → Lỗi đọc, không gọi fetch', async (id) => {
    const t = setup(MS_PX, { people: { TNM100: id } });
    const r = await t.daily('TNM100', '2026-11-23');
    expect(r.status).toBe('Lỗi đọc');
    expect(t.urls).toHaveLength(0);
  });

  describe('tuần giáp năm', () => {
    it('W52: 2026-12-21 → Có', async () => {
      const r = await setup(['synthetic-ms-w52.json']).daily('TNM001', '2026-12-21');
      expect(r.status).toBe('Có');
      expect(r.lines).toHaveLength(1);
    });

    it('2026-12-28 là W53, chỉ có task W52 → Không', async () => {
      expect(await setup(['synthetic-ms-w52.json']).daily('TNM001', '2026-12-28')).toEqual({
        status: 'Không',
        lines: [],
        error: null,
      });
    });

    it('2027-01-01 thuộc W53 của 2026, truy vấn lùi tới 2026-12-26T17:00Z', async () => {
      const t = setup(['synthetic-ms-w53.json']);
      const r = await t.daily('TNM001', '2027-01-01');
      expect(r.status).toBe('Có');
      expect(r.lines).toHaveLength(1);
      expect(r.lines[0]!.time).toBe('16:00');
      expect(t.urls[0]!.searchParams.get('date_updated_gt')).toBe(String(Date.parse('2026-12-26T17:00:00Z')));
    });

    it('2027-01-04 là W01 2027: chỉ nhận dòng của task W01 2027, không sinh dòng giả từ W01 2026', async () => {
      const both = await setup(['synthetic-ms-w01-2026.json', 'synthetic-ms-w01-2027.json']).daily('TNM001', '2027-01-04');
      expect(both.status).toBe('Có');
      expect(both.lines).toHaveLength(1);
      expect(both.lines[0]!.time).toBe('09:00');
      expect(both.lines[0]!.content).toBe('New year setup');

      const oldOnly = await setup(['synthetic-ms-w01-2026.json']).daily('TNM001', '2027-01-04');
      expect(oldOnly).toEqual({ status: 'Không', lines: [], error: null });
    });

    it('2025-12-29 thuộc W01 2026 → Có', async () => {
      const r = await setup(['synthetic-ms-w01-2026.json']).daily('TNM001', '2025-12-29');
      expect(r.status).toBe('Có');
      expect(r.lines).toHaveLength(1);
    });
  });

  it('gộp lời gọi trùng đang chạy dở, không cache sau khi xong', async () => {
    const t = setup(MS_PX);
    const [a, b] = await t.vt.run(
      Promise.all([t.source.getDailyLogwork('TNM001', d('2026-11-23')), t.source.getDailyLogwork('TNM001', d('2026-11-23'))]),
    );
    expect(a).toEqual(b);
    expect(t.urls).toHaveLength(1);
    await t.daily('TNM001', '2026-11-23');
    expect(t.urls).toHaveLength(2);
  });

  it('lời gọi lỗi không bị giữ lại', async () => {
    const t = setup(MS_PX);
    t.setBehavior('network');
    expect((await t.daily('TNM001', '2026-11-23')).status).toBe('Lỗi đọc');
    t.setBehavior('serve');
    expect((await t.daily('TNM001', '2026-11-23')).status).toBe('Có');
  });

  it('hạn chót 20 giây: gặp 429 hẹn reset sau 60 giây thì Lỗi đọc trong hạn chót', async () => {
    const t = setup(MS_PX);
    t.setBehavior('rate-limit');
    const r = await t.daily('TNM001', '2026-11-23');
    expect(r.status).toBe('Lỗi đọc');
    expect(t.vt.clock.now().getTime() - START.getTime()).toBeLessThanOrEqual(20_000);
  });

  it('25 lời gọi lúc 17:30 gặp 429 đều xong trong hạn chót', async () => {
    // 25 người khác nhau, để không bị gộp thành một lời gọi
    const ids = Array.from({ length: 25 }, (_, i) => String(2000 + i));
    const t = setup(MS_PX, { people: Object.fromEntries(ids.map((id) => [`TNM${id}`, id])) });
    t.setBehavior('rate-limit');
    const calls = ids.map((id) => t.source.getDailyLogwork(`TNM${id}`, d('2026-11-23')));
    const results = await t.vt.run(Promise.all(calls));
    expect(results.every((r) => r.status === 'Lỗi đọc')).toBe(true);
    expect(t.vt.clock.now().getTime() - START.getTime()).toBeLessThanOrEqual(20_000);
    // 429 dừng cả scheduler: chỉ các request đã đang bay (tối đa 4 đồng thời) tới được fetch
    expect(t.urls.length).toBeLessThanOrEqual(4);
  });
});

describe('getWeeklyTaskCounts', () => {
  const weekly = (t: ReturnType<typeof setup>, ids: string[], year: number, week: number) =>
    t.vt.run(t.source.getWeeklyTaskCounts(ids, { year, week }));

  it('gộp dòng trùng, khóa gồm task', async () => {
    expect(await weekly(setup(MS_PX), ['TNM001'], 2026, 48)).toEqual({ TNM001: { done: 4, inProgress: 2 } });
  });

  it('id không có task → 0, và chỉ 1 lượt fetch cho cả lô', async () => {
    const t = setup(MS_PX);
    const r = await weekly(t, ['TNM001', 'TNM999'], 2026, 48);
    expect(r).toEqual({ TNM001: { done: 4, inProgress: 2 }, TNM999: { done: 0, inProgress: 0 } });
    expect(t.urls).toHaveLength(1);
    expect(t.urls[0]!.searchParams.getAll('assignees[]')).toEqual(['1001', '9999']);
  });

  it('người không có ClickUp user id hoặc không có trong danh sách nhân viên → 0, không cảnh báo, không gọi fetch', async () => {
    const warnings: string[] = [];
    const t = setup(MS_PX, { onWarning: (m) => warnings.push(m) });
    expect(await weekly(t, ['TNM008', 'TNM404'], 2026, 48)).toEqual({
      TNM008: { done: 0, inProgress: 0 },
      TNM404: { done: 0, inProgress: 0 },
    });
    expect(warnings).toEqual([]);
    expect(t.urls).toHaveLength(0);
  });

  it('tuần giáp năm', async () => {
    expect(await weekly(setup(['synthetic-ms-w53.json']), ['TNM001'], 2026, 53)).toEqual({
      TNM001: { done: 1, inProgress: 0 },
    });
    expect(await weekly(setup(['synthetic-ms-w01-2026.json']), ['TNM001'], 2027, 1)).toEqual({
      TNM001: { done: 0, inProgress: 0 },
    });
    expect(await weekly(setup(['synthetic-ms-w01-2026.json']), ['TNM001'], 2026, 1)).toEqual({
      TNM001: { done: 1, inProgress: 1 },
    });
  });

  it('API lỗi → reject bằng LogworkReadError, không trả 0', async () => {
    const t = setup(MS_PX);
    t.setBehavior('http500');
    await expect(weekly(t, ['TNM001'], 2026, 48)).rejects.toBeInstanceOf(LogworkReadError);
  });

  it('id không hợp lệ bị bỏ, cảnh báo, không gọi fetch', async () => {
    const warnings: string[] = [];
    const t = setup(MS_PX, { onWarning: (m) => warnings.push(m), people: { TNM100: 'abc' } });
    expect(await weekly(t, ['TNM100'], 2026, 48)).toEqual({ TNM100: { done: 0, inProgress: 0 } });
    expect(warnings).toHaveLength(1);
    expect(t.urls).toHaveLength(0);
  });

  it('task không đọc được bị bỏ và cảnh báo', async () => {
    const warnings: string[] = [];
    const t = setup(['synthetic-bad-no-headings.json'], { onWarning: (m) => warnings.push(m) });
    expect(await weekly(t, ['TNM004'], 2026, 48)).toEqual({ TNM004: { done: 0, inProgress: 0 } });
    expect(warnings.length).toBeGreaterThan(0);
  });
});
