/**
 * UAT #17 (plan bỏ Entra, T13). Đăng nhập magic link đầu cuối: service dựng bằng `buildService` trên file SQLite tạm,
 * thông báo đi qua `createFlowClient` thật tới một máy chủ HTTP giả đóng vai flow Power Automate (ghi lại body, kiểm
 * `X-HR-Secret`), site qua `createServer`.
 * Spec: mục 6 (hàng đợi `notifications`, thử lại 2, 4, 8, 16 phút, tối đa 5 lần), mục 7 (magic link dùng một lần, phiên
 * `hr_session`), Review Focus 1 và 5 của plan (link dùng đúng một lần; khởi động lại vẫn gửi tiếp dòng `Chờ gửi`,
 * `login_tokens` không chứa token thô).
 */
import { mkdtempSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MeDto } from '@hr-bot/contract';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SHIFTS, vn } from '../../src/bot/testing/fixtures.js';
import { createSqliteRepos, type SqliteRepos } from '../../src/data/sqlite/index.js';
import { createFlowClient } from '../../src/notify/flow-client.js';
import { createServer } from '../../src/server.js';
import { buildService, type Service } from '../../src/service.js';
import type { Config } from '../../src/shared/config.js';
import { FakeClock } from '../../src/shared/fakes/fake-clock.js';
import { FakeLogworkSource } from '../../src/shared/fakes/fake-logwork-source.js';
import { parseLocalDate } from '../../src/shared/time.js';
import { loadReport } from '../../src/site/reports.js';
import { postForm, TEST_ORIGIN } from '../../src/site/testing.js';
import { listOf } from './support.js';

const D = parseLocalDate('2026-12-08');
const BASE = TEST_ORIGIN;
const SECRET = 'flow-secret-uat-17';
const MEMBER = 'tnm001@tenomad.test';
const ADMIN = 'tnm020@tenomad.test';
const MIN = 60_000;

const config: Config = {
  appEnv: 'development',
  port: 3978,
  goLiveDate: D,
  shifts: SHIFTS,
  site: { baseUrl: BASE, sessionSecret: 'uat-17-session-secret-0123456789abcdef' },
  ownerEmail: 'owner@tenomad.test',
  data: { dir: './khong-dung', backupDir: './khong-dung/backups' },
  notify: { flowUrls: [], flowSecret: SECRET },
  clickup: { apiToken: 'unused', teamId: 'unused' },
  devClockStart: null,
};

interface FlowCall {
  secret: string | undefined;
  body: { key: string; recipient: string; kind: string; card: { actions?: { url: string }[] } };
}

/** Máy chủ HTTP giả đóng vai flow: sai secret thì 401, đúng thì ghi lại body và trả 200. */
async function startFlow() {
  const calls: FlowCall[] = [];
  const server: Server = createHttpServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    req.on('end', () => {
      const secret = req.headers['x-hr-secret'] as string | undefined;
      if (secret !== SECRET) {
        res.writeHead(401).end();
        return;
      }
      calls.push({ secret, body: JSON.parse(raw) as FlowCall['body'] });
      res.writeHead(200).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/flow`;
  let closed = false;
  const close = () => {
    if (closed) return Promise.resolve();
    closed = true;
    server.closeAllConnections();
    return new Promise<void>((resolve) => server.close(() => resolve()));
  };
  return { calls, url, close };
}

type Flow = Awaited<ReturnType<typeof startFlow>>;

/** Dọn sau mỗi ca: dừng service, đóng DB, tắt flow giả. */
const cleanups: (() => Promise<void>)[] = [];
async function cleanup() {
  while (cleanups.length > 0) await cleanups.pop()!();
}

const PEOPLE = [
  { personnelId: 'TNM001', fullName: 'Nguyễn Văn A', email: MEMBER, unit: 'Ocean', role: 'Member' as const },
  { personnelId: 'TNM020', fullName: 'Hoàng Admin', email: ADMIN, unit: null, role: 'Admin' as const },
];

/** Service trên file DB `dir/hr-bot.db` (tạo nếu `create`), gửi thông báo tới `flowUrl`. */
async function startService(dir: string, flowUrl: string, clock: FakeClock, create: boolean) {
  const sqlite: SqliteRepos = createSqliteRepos({
    dbFile: join(dir, 'hr-bot.db'),
    exportsDir: join(dir, 'exports'),
    baseUrl: BASE,
    clock,
    create,
  });
  if (create) {
    for (const p of PEOPLE) {
      await sqlite.writer.upsertEmployee({
        ...p,
        clickUpUserId: null,
        attendanceRequired: true,
        logworkRequired: false,
        active: true,
        startDate: parseLocalDate('2026-01-01'),
        endDate: null,
        unitHistory: null,
      });
    }
  }
  const service: Service = await buildService(config, {
    repos: sqlite.repos,
    outbox: sqlite.outbox,
    loginStore: sqlite.loginStore,
    exportReader: sqlite.exportReader,
    flows: [createFlowClient({ url: flowUrl, secret: SECRET, clock })],
    logwork: new FakeLogworkSource(),
    clock,
    logger: { info: () => undefined, error: () => undefined },
  });
  await service.cache.refresh();
  const app = createServer(service.siteDeps, service.login, { distDir: join(dir, 'khong-co-dist') });
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await service.jobs.stop();
    await service.dispatcher.stop();
    sqlite.db.close();
  };
  cleanups.push(stop);
  return { sqlite, service, app, stop };
}

const tempDir = () => mkdtempSync(join(tmpdir(), 'hr-bot-uat17-'));
const sessionOf = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith('hr_session='))?.split(';')[0];
const verify = (app: Parameters<typeof postForm>[0], token: string) => postForm(app, '/auth/verify', { token, returnTo: '/' });

describe('UAT #17: magic link qua flow giả, trên SQLite', () => {
  let flow: Flow;
  let s: Awaited<ReturnType<typeof startService>>;
  let link: URL;
  let session: string | undefined;

  beforeAll(async () => {
    flow = await startFlow();
    cleanups.push(flow.close);
    s = await startService(tempDir(), flow.url, new FakeClock(vn(D, '09:00')), true);
  });
  afterAll(cleanup);

  it('(1) Member xin link: flow nhận ngay (qua kick, không chờ vòng 60 giây) đúng một POST LOGIN_LINK tới email Member', async () => {
    const res = await postForm(s.app, '/auth/request', { email: MEMBER, returnTo: '/' });
    expect(res.status).toBe(200);

    // Không gọi `drain`: `requestLink` tự `kick` dispatcher.
    await vi.waitFor(() => expect(flow.calls).toHaveLength(1));
    await s.service.dispatcher.drain();

    expect(flow.calls).toHaveLength(1);
    const [call] = flow.calls;
    expect(call!.secret).toBe(SECRET);
    expect(call!.body).toMatchObject({ recipient: MEMBER, kind: 'LOGIN_LINK' });
    link = new URL(call!.body.card.actions![0]!.url);
    expect(`${link.origin}${link.pathname}`).toBe(`${BASE}/auth/verify`);
    expect(link.searchParams.get('token')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('(2) mở link rồi xác nhận: có cookie hr_session, /api/me trả đúng nhân viên', async () => {
    const page = await s.app.request(`${link.pathname}${link.search}`);
    expect(page.status).toBe(200);

    const res = await verify(s.app, link.searchParams.get('token')!);
    expect(res.status).toBe(302);
    session = sessionOf(res);
    expect(session).toBeDefined();

    const me = await s.app.request('/api/me', { headers: { Cookie: session! } });
    expect(me.status).toBe(200);
    expect((await me.json()) as MeDto).toMatchObject({
      upn: MEMBER,
      isOwner: false,
      employee: { personnelId: 'TNM001', fullName: 'Nguyễn Văn A', role: 'Member' },
    });
  });

  it('(3) dùng lại link: 400, không có phiên', async () => {
    const res = await verify(s.app, link.searchParams.get('token')!);
    expect(res.status).toBe(400);
    expect(sessionOf(res)).toBeUndefined();
  });
});

describe('UAT #17: flow chết và khởi động lại', () => {
  afterEach(cleanup);

  it('(4) flow tắt: thông báo thường thử đủ 5 lần (2, 4, 8, 16 phút) rồi Lỗi, có trong báo cáo ngày Admin', async () => {
    const flow = await startFlow();
    await flow.close();
    const clock = new FakeClock(vn(D, '07:50'));
    const s = await startService(tempDir(), flow.url, clock, true);
    await s.service.jobs.bootstrap();
    clock.set(vn(D, '08:00'));
    // Slot 08:00 ghi thông báo Check-in và gọi `kick`; `drain` này chờ chính lượt đó (lần thử 1).
    await s.service.jobs.tick();
    await s.service.dispatcher.drain();

    const rows = () =>
      s.sqlite.db
        .prepare("SELECT recipient, kind, status, attempts FROM notifications WHERE kind = 'CHECK_IN' ORDER BY recipient")
        .all() as { recipient: string; kind: string; status: string; attempts: number }[];
    expect(rows().map((r) => [r.recipient, r.status, r.attempts])).toEqual([
      [MEMBER, 'Chờ gửi', 1],
      [ADMIN, 'Chờ gửi', 1],
    ]);

    for (const [i, delay] of [2, 4, 8, 16].entries()) {
      // Chưa tới mốc thử lại thì không thử.
      clock.advance(delay * MIN - 1000);
      await s.service.dispatcher.drain();
      expect(rows().every((r) => r.attempts === i + 1)).toBe(true);
      clock.advance(1000);
      await s.service.dispatcher.drain();
      expect(rows().every((r) => r.attempts === i + 2)).toBe(true);
    }
    expect(rows().map((r) => r.status)).toEqual(['Lỗi', 'Lỗi']);

    // Thêm một lượt sau mốc 32 phút: không thử lần thứ 6.
    clock.advance(32 * MIN);
    await s.service.dispatcher.drain();
    expect(rows().every((r) => r.attempts === 5)).toBe(true);

    const doc = await loadReport(s.service.siteDeps, { period: 'Ngày', audience: { role: 'Admin' }, date: D });
    const failures = listOf(doc, 'Thông báo gửi lỗi');
    expect(failures).toEqual([
      `${MEMBER}: Check-in (Lỗi gọi flow: fetch failed)`,
      `${ADMIN}: Check-in (Lỗi gọi flow: fetch failed)`,
    ]);
  });

  it('(5) khởi động lại trên cùng file DB sau khi bật lại flow: drain gửi tiếp các dòng Chờ gửi còn sót', async () => {
    const dir = tempDir();
    const clock = new FakeClock(vn(D, '09:00'));
    const dead = await startFlow();
    await dead.close();
    const first = await startService(dir, dead.url, clock, true);

    await postForm(first.app, '/auth/request', { email: MEMBER, returnTo: '/' });
    await first.sqlite.repos.notifications.enqueue({
      key: 'NOTI-UAT17-RESTART',
      recipient: ADMIN,
      workDate: D,
      kind: 'ADMIN_ALERT',
      card: {},
    });
    await first.service.dispatcher.drain();
    const pending = first.sqlite.db
      .prepare('SELECT key, kind, card, status, attempts FROM notifications ORDER BY kind')
      .all() as { key: string; kind: string; card: string; status: string; attempts: number }[];
    expect(pending.map((r) => [r.kind, r.status, r.attempts])).toEqual([
      ['ADMIN_ALERT', 'Chờ gửi', 1],
      ['LOGIN_LINK', 'Chờ gửi', 1],
    ]);
    const token = /token=([A-Za-z0-9_-]+)/.exec(pending.find((r) => r.kind === 'LOGIN_LINK')!.card)![1]!;
    // Token thô chỉ nằm trong thẻ chờ gửi; `login_tokens` chỉ có hash.
    expect(JSON.stringify(first.sqlite.db.prepare('SELECT * FROM login_tokens').all())).not.toContain(token);
    await first.stop();

    const flow = await startFlow();
    cleanups.push(flow.close);
    clock.advance(2 * MIN);
    const second = await startService(dir, flow.url, clock, false);
    await second.service.dispatcher.drain();

    expect(flow.calls.map((c) => c.body.key).sort()).toEqual(pending.map((r) => r.key).sort());
    const after = second.sqlite.db.prepare('SELECT status FROM notifications').all() as { status: string }[];
    expect(after.map((r) => r.status)).toEqual(['Đã gửi', 'Đã gửi']);
    // Link gửi sau khởi động lại vẫn dùng được (chưa quá 10 phút).
    const res = await verify(second.app, token);
    expect(res.status).toBe(302);
    expect(sessionOf(res)).toBeDefined();
  });
});
