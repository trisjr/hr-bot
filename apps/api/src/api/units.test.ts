import type { ApiError, UnitDto } from '@hr-portal/contract';
import { describe, expect, test } from 'vitest';
import { OWNER_EMAIL, vn } from '../bot/testing/fixtures.js';
import { createHarness } from '../jobs/testing/harness.js';
import { sessionCookie } from '../site/testing.js';
import { createApi } from './app.js';

const ADMIN = 'tnm020@tenomad.test';

async function setup() {
  const h = createHarness({ now: vn('2026-12-07', '09:00'), ownerEmail: OWNER_EMAIL });
  await h.cache.refresh();
  const app = createApi(h.siteDeps);
  const origin = new URL(h.siteDeps.config.site.baseUrl).origin;
  const cookie = (upn: string) => sessionCookie(h.siteDeps, upn);
  const list = async (upn = ADMIN) => app.request('/api/units', { headers: { Cookie: await cookie(upn) } });
  const add = async (body: unknown, upn = ADMIN) =>
    app.request('/api/units', {
      method: 'POST',
      headers: { Cookie: await cookie(upn), Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  return { h, list, add };
}

describe('quyền', () => {
  test.each(['tnm001@tenomad.test', 'tnm010@tenomad.test', 'tnm030@tenomad.test', 'la@tenomad.test'])(
    '%s nhận 403 khi xem và thêm',
    async (upn) => {
      const { h, list, add } = await setup();
      for (const res of [await list(upn), await add({ name: 'Moon' }, upn)]) {
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: 'Only owner and Admin can access this page.' });
      }
      expect((await h.repos.units.list()).map((u) => u.name)).not.toContain('Moon');
    },
  );

  test('Admin và owner không có hồ sơ đều xem và thêm được', async () => {
    const { list, add } = await setup();
    expect((await list(ADMIN)).status).toBe(200);
    expect((await list(OWNER_EMAIL)).status).toBe(200);
    expect((await add({ name: 'Moon' }, OWNER_EMAIL)).status).toBe(200);
    expect((await add({ name: 'Sun' }, ADMIN)).status).toBe(200);
  });
});

test('GET trả mọi Unit theo tên', async () => {
  const { list } = await setup();
  const units = (await (await list()).json()) as UnitDto[];
  expect(units.map((u) => [u.name, u.active])).toEqual([
    ['Ocean', true],
    ['Pixel', true],
  ]);
  expect(Object.keys(units[0]!).sort()).toEqual(['active', 'id', 'name']);
});

describe('POST /api/units', () => {
  test('cắt khoảng trắng của tên, trả Unit đang dùng, có ngay trong danh sách', async () => {
    const { list, add } = await setup();
    const res = await add({ name: '  Moon Nomad ' });
    expect(res.status).toBe(200);
    const created = (await res.json()) as UnitDto;
    expect(created).toEqual({ id: expect.any(String) as string, name: 'Moon Nomad', active: true });
    expect(((await (await list()).json()) as UnitDto[]).map((u) => u.name)).toEqual(['Moon Nomad', 'Ocean', 'Pixel']);
  });

  test.each([{ name: '' }, { name: '   ' }, {}, { name: 5 }])('tên trống: 400 (%j)', async (body) => {
    const { add } = await setup();
    const res = await add(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Enter a Unit name.' } satisfies ApiError);
  });

  test('tên trùng Unit đã có, không phân biệt hoa thường: 400, không thêm', async () => {
    const { h, add } = await setup();
    const res = await add({ name: ' ocean' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Unit "ocean" already exists.' } satisfies ApiError);
    expect((await h.repos.units.list()).map((u) => u.name)).toEqual(['Ocean', 'Pixel']);
  });

  test('body không phải JSON object: 400', async () => {
    const { add } = await setup();
    expect((await add([])).status).toBe(400);
  });
});
