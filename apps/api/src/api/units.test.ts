import type { ApiError, EmployeeDto, UnitDto } from '@hr-portal/contract';
import ExcelJS from 'exceljs';
import { describe, expect, test } from 'vitest';
import { OWNER_EMAIL, vn } from '../bot/testing/fixtures.js';
import { createHarness } from '../jobs/testing/harness.js';
import { makeRecord, punch } from '../reports/testing/fixtures.js';
import { recordIdOf } from '../shared/model/attendance.js';
import { parseLocalDate } from '../shared/time.js';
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
  const rename = async (id: string, body: unknown, upn = ADMIN) =>
    app.request(`/api/units/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { Cookie: await cookie(upn), Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  /** Id của Unit trong danh mục của harness. */
  const unitId = async (name: string) => (await h.repos.units.list()).find((u) => u.name === name)!.id;
  return { h, app, origin, cookie, list, add, rename, unitId };
}

describe('quyền', () => {
  test.each(['tnm001@tenomad.test', 'tnm010@tenomad.test', 'tnm030@tenomad.test', 'la@tenomad.test'])(
    '%s nhận 403 khi xem, thêm và đổi tên',
    async (upn) => {
      const { h, list, add, rename, unitId } = await setup();
      const ocean = await unitId('Ocean');
      for (const res of [await list(upn), await add({ name: 'Moon' }, upn), await rename(ocean, { name: 'Biển' }, upn)]) {
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: 'Only owner and Admin can access this page.' });
      }
      expect((await h.repos.units.list()).map((u) => u.name)).toEqual(['Ocean', 'Pixel']);
    },
  );

  test('Admin và owner không có hồ sơ đều xem, thêm và đổi tên được', async () => {
    const { list, add, rename, unitId } = await setup();
    expect((await rename(await unitId('Ocean'), { name: 'Biển' }, OWNER_EMAIL)).status).toBe(200);
    expect((await rename(await unitId('Pixel'), { name: 'Điểm' }, ADMIN)).status).toBe(200);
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

describe('PUT /api/units/:id', () => {
  test('cắt khoảng trắng, trả Unit đã đổi tên, giữ id', async () => {
    const { list, rename, unitId } = await setup();
    const id = await unitId('Ocean');
    const res = await rename(id, { name: '  Biển ' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, name: 'Biển', active: true } satisfies UnitDto);
    expect(((await (await list()).json()) as UnitDto[]).map((u) => [u.id, u.name])).toEqual([
      [id, 'Biển'],
      [await unitId('Pixel'), 'Pixel'],
    ]);
  });

  test('chỉ đổi hoa thường của chính Unit đó: được', async () => {
    const { rename, unitId } = await setup();
    const res = await rename(await unitId('Ocean'), { name: 'OCEAN' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as UnitDto).name).toBe('OCEAN');
  });

  test.each([{ name: '' }, { name: '   ' }, {}, { name: 5 }])('tên trống: 400 (%j)', async (body) => {
    const { h, rename, unitId } = await setup();
    const res = await rename(await unitId('Ocean'), body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Enter a Unit name.' } satisfies ApiError);
    expect((await h.repos.units.list()).map((u) => u.name)).toEqual(['Ocean', 'Pixel']);
  });

  test('tên trùng Unit khác, không phân biệt hoa thường: 400, không đổi', async () => {
    const { h, rename, unitId } = await setup();
    const res = await rename(await unitId('Pixel'), { name: 'ocean ' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Unit "ocean" already exists.' } satisfies ApiError);
    expect((await h.repos.units.list()).map((u) => u.name)).toEqual(['Ocean', 'Pixel']);
  });

  test('Unit không có: 404', async () => {
    const { rename } = await setup();
    const res = await rename('999999', { name: 'Biển' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Unit not found.' } satisfies ApiError);
  });
});

describe('sau khi đổi tên', () => {
  const RENAMED = 'Biển';
  const get = async (s: Awaited<ReturnType<typeof setup>>, path: string, upn = ADMIN) =>
    s.app.request(path, { headers: { Cookie: await s.cookie(upn) } });

  test('danh sách nhân viên hiện tên mới; UnitHistory giữ nguyên', async () => {
    const s = await setup();
    const tnm001 = (await s.h.repos.employees.list()).find((e) => e.personnelId === 'TNM001')!;
    s.h.repos.employees.update(tnm001.id, { unitHistory: '01/2026: chuyển từ Pixel sang Ocean' });
    await s.h.cache.refresh();
    expect((await s.rename(await s.unitId('Ocean'), { name: RENAMED })).status).toBe(200);
    const list = (await (await get(s, '/api/employees')).json()) as EmployeeDto[];
    const ocean = list.filter((e) => e.unit?.id === tnm001.unit!.id).map((e) => [e.personnelId, e.unit!.name]);
    expect(ocean).toEqual([
      ['TNM001', RENAMED],
      ['TNM010', RENAMED],
    ]);
    const stored = (await s.h.repos.employees.list()).find((e) => e.personnelId === 'TNM001')!;
    expect(stored.unitHistory).toBe('01/2026: chuyển từ Pixel sang Ocean');
  });

  test('báo cáo một ngày cũ có chấm công của thành viên Unit hiện tên mới', async () => {
    const s = await setup();
    const day = '2026-12-04';
    const ocean = { id: await s.unitId('Ocean'), name: 'Ocean' };
    await s.h.repos.attendance.mutate(recordIdOf(parseLocalDate(day), 'TNM001'), () =>
      makeRecord('TNM001', day, { unit: ocean, inMorning: punch(day, '08:20'), shift1Status: 'Muộn', lateMinutes: 20 }),
    );
    expect((await s.rename(ocean.id, { name: RENAMED })).status).toBe(200);
    for (const [path, upn] of [
      [`/api/reports/ngay/${day}`, 'tnm010@tenomad.test'],
      [`/api/reports/tuan/${day}`, 'tnm030@tenomad.test'],
    ] as const) {
      const res = await get(s, path, upn);
      expect(res.status, path).toBe(200);
      // "Phạm Head Ocean" là họ tên, không phải tên Unit.
      const text = JSON.stringify(await res.json()).replaceAll('Phạm Head Ocean', '');
      expect(text, path).toContain(RENAMED);
      expect(text, path).not.toContain('Ocean');
    }
  });

  test('file Excel bảng công hiện tên mới', async () => {
    const s = await setup();
    expect((await s.rename(await s.unitId('Ocean'), { name: RENAMED })).status).toBe(200);
    const res = await s.app.request('/api/admin/export', {
      method: 'POST',
      headers: { Cookie: await s.cookie(ADMIN), Origin: s.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ month: '2026-12' }),
    });
    expect(res.status).toBe(200);
    const [bytes] = [...s.h.exportStore.files.values()];
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes!) as unknown as ExcelJS.Buffer);
    const cells: string[] = [];
    wb.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => cells.push(cell.text))));
    expect(cells).toContain(RENAMED);
    expect(cells.some((c) => c.replaceAll('Phạm Head Ocean', '').includes('Ocean'))).toBe(false);
  });
});
