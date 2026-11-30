import { expect, test } from 'vitest';
import { SCHEMA } from '../schema.js';
import { FakeGraph, type FakeGraphOptions } from './fake-graph.js';
import { GRAPH_BASE } from './graph-client.js';

async function call(fake: FakeGraph, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const init: RequestInit = { method, headers: { ...headers } };
  if (body instanceof Uint8Array) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }
  const res = await fake.fetch(`${GRAPH_BASE}/${path}`, init);
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: (text ? JSON.parse(text) : null) as Record<string, unknown> };
}

async function setup(o: FakeGraphOptions = {}) {
  const fake = new FakeGraph(o);
  fake.installSchema(Object.values(SCHEMA));
  const lists = (await call(fake, 'GET', 'sites/s/lists')).body.value as { id: string; displayName: string }[];
  const id = (name: string) => lists.find((l) => l.displayName === name)!.id;
  return { fake, id };
}

const items = (listId: string) => `sites/s/lists/${listId}/items`;

test('Title unique bị trùng thì trả duplicateStatus', async () => {
  for (const duplicateStatus of [400, 409] as const) {
    const { fake, id } = await setup({ duplicateStatus });
    const att = id('HR_Attendance_Records');
    expect((await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1' } })).status).toBe(201);
    const dup = await call(fake, 'POST', items(att), { fields: { Title: 'att-1' } });
    expect(dup.status).toBe(duplicateStatus);
    expect(JSON.stringify(dup.body)).toContain('duplicate values');
  }
});

test('PATCH với If-Match cũ trả 412 và không ghi', async () => {
  const { fake, id } = await setup();
  const att = id('HR_Attendance_Records');
  const created = (await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1', DailyCode: 'X' } })).body;
  const etag = created['@odata.etag'] as string;
  const ok = await call(fake, 'PATCH', `${items(att)}/${String(created.id)}/fields`, { DailyCode: 'P' }, { 'If-Match': etag });
  expect(ok.status).toBe(200);
  expect(ok.body['@odata.etag']).not.toBe(etag);
  const stale = await call(fake, 'PATCH', `${items(att)}/${String(created.id)}/fields`, { DailyCode: 'Ro' }, { 'If-Match': etag });
  expect(stale.status).toBe(412);
  expect(fake.itemsOf('HR_Attendance_Records')[0]!.DailyCode).toBe('P');
});

test('2 PATCH đồng thời cùng ETag: một 200, một 412', async () => {
  const { fake, id } = await setup({ seed: 7 });
  const att = id('HR_Attendance_Records');
  const created = (await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1' } })).body;
  const path = `${items(att)}/${String(created.id)}/fields`;
  const h = { 'If-Match': created['@odata.etag'] as string };
  const statuses = (
    await Promise.all([call(fake, 'PATCH', path, { DailyCode: 'A' }, h), call(fake, 'PATCH', path, { DailyCode: 'B' }, h)])
  ).map((r) => r.status);
  expect(statuses.sort()).toEqual([200, 412]);
});

test('2 POST đồng thời cùng Title: một tạo được, một bị trùng', async () => {
  const { fake, id } = await setup({ seed: 3 });
  const att = id('HR_Attendance_Records');
  const statuses = (
    await Promise.all([
      call(fake, 'POST', items(att), { fields: { Title: 'ATT-1' } }),
      call(fake, 'POST', items(att), { fields: { Title: 'ATT-1' } }),
    ])
  ).map((r) => r.status);
  expect(statuses.sort()).toEqual([201, 400]);
  expect(fake.itemsOf('HR_Attendance_Records')).toHaveLength(1);
});

test('lọc trên cột chưa index thì trả 400', async () => {
  const { fake, id } = await setup();
  const res = await call(fake, 'GET', `${items(id('HR_Attendance_Records'))}?$filter=${encodeURIComponent("fields/DailyCode eq 'X'")}`);
  expect(res.status).toBe(400);
  expect(JSON.stringify(res.body)).toContain('not indexed');
});

test('list vượt ngưỡng: lọc trả quá ngưỡng thì lỗi, lọc hẹp và liệt kê không lọc thì được', async () => {
  const { fake, id } = await setup({ listViewThreshold: 5, pageSize: 4 });
  fake.seedItems(
    'HR_Attendance_Records',
    Array.from({ length: 8 }, (_, i) => ({ Title: `ATT-${i}`, PersonnelID: i < 6 ? 'A' : 'B' })),
  );
  const att = id('HR_Attendance_Records');
  const wide = await call(fake, 'GET', `${items(att)}?$filter=${encodeURIComponent("fields/PersonnelID eq 'A'")}`);
  expect(wide.status).toBe(500);
  expect(JSON.stringify(wide.body)).toContain('list view threshold');
  const narrow = await call(fake, 'GET', `${items(att)}?$filter=${encodeURIComponent("fields/PersonnelID eq 'B'")}`);
  expect(narrow.status).toBe(200);
  const all = await call(fake, 'GET', items(att));
  expect(all.status).toBe(200);
  expect(all.body['@odata.nextLink']).toMatch(/^https:\/\/graph\.microsoft\.com\/v1\.0\//);
});

test('trường null không xuất hiện trong response', async () => {
  const { fake, id } = await setup();
  const att = id('HR_Attendance_Records');
  const created = (await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1', DailyCode: 'X', Unit: null } })).body;
  const fields = created.fields as Record<string, unknown>;
  expect(fields).not.toHaveProperty('Unit');
  const cleared = await call(
    fake,
    'PATCH',
    `${items(att)}/${String(created.id)}/fields`,
    { DailyCode: null },
    { 'If-Match': created['@odata.etag'] as string },
  );
  expect(cleared.body).not.toHaveProperty('DailyCode');
});

test('failNext bơm 429 kèm Retry-After đúng một lần', async () => {
  const { fake, id } = await setup();
  fake.failNext({ method: 'POST' }, { status: 429, retryAfter: 1 });
  const att = id('HR_Attendance_Records');
  const first = await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1' } });
  expect(first.status).toBe(429);
  expect(first.headers.get('Retry-After')).toBe('1');
  expect(fake.itemsOf('HR_Attendance_Records')).toHaveLength(0);
  expect((await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1' } })).status).toBe(201);
});

test('beforeNext chạy hook một lần, trước request khớp', async () => {
  const { fake, id } = await setup();
  const att = id('HR_Attendance_Records');
  const order: string[] = [];
  fake.beforeNext({ method: 'POST' }, async () => {
    order.push('hook');
    // Request do chính hook gửi không kích hoạt lại hook.
    await call(fake, 'POST', items(att), { fields: { Title: 'ATT-H' } });
  });
  await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1' } });
  order.push('done');
  await call(fake, 'POST', items(att), { fields: { Title: 'ATT-2' } });
  expect(order).toEqual(['hook', 'done']);
  expect(fake.itemsOf('HR_Attendance_Records').map((i) => i.Title)).toEqual(['ATT-H', 'ATT-1', 'ATT-2']);
});

test('upload với conflictBehavior=fail trả 409 khi trùng tên', async () => {
  const { fake, id } = await setup();
  const drive = (await call(fake, 'GET', `sites/s/lists/${id('HR_Exports')}/drive`)).body.id as string;
  const path = `drives/${drive}/root:/${encodeURIComponent('Bảng công.xlsx')}:/content?@microsoft.graph.conflictBehavior=fail`;
  const first = await call(fake, 'PUT', path, new Uint8Array([1, 2]));
  expect(first.status).toBe(201);
  expect(first.body.webUrl).toEqual(expect.any(String));
  expect((await call(fake, 'PUT', path, new Uint8Array([3]))).status).toBe(409);
  expect([...fake.filesOf('HR_Exports').get('Bảng công.xlsx')!]).toEqual([1, 2]);
});

test('ghi mảng vào cột multi-choice cần chú thích kiểu; cột Graph tạo khi không hỗ trợ chỉ giữ giá trị đầu', async () => {
  const { fake, id } = await setup();
  const att = id('HR_Attendance_Records');
  const noType = await call(fake, 'POST', items(att), { fields: { Title: 'ATT-1', SourceAudit: ['Tự điền'] } });
  expect(noType.status).toBe(400);
  const typed = await call(fake, 'POST', items(att), {
    fields: { Title: 'ATT-1', 'SourceAudit@odata.type': 'Collection(Edm.String)', SourceAudit: ['Tự điền', 'ADMIN_PROXY'] },
  });
  expect((typed.body.fields as Record<string, unknown>).SourceAudit).toEqual(['Tự điền', 'ADMIN_PROXY']);

  const single = new FakeGraph({ supportsMultiChoice: false });
  single.installSchema([SCHEMA.HR_Attendance_Records]);
  const listId = ((await call(single, 'GET', 'sites/s/lists')).body.value as { id: string }[])[0]!.id;
  await call(single, 'POST', `sites/s/lists/${listId}/columns`, {
    name: 'Extra',
    choice: { choices: ['a', 'b'], displayAs: 'checkBoxes' },
  });
  const res = await call(single, 'POST', items(listId), {
    fields: { Title: 'ATT-1', 'Extra@odata.type': 'Collection(Edm.String)', Extra: ['a', 'b'] },
  });
  expect((res.body.fields as Record<string, unknown>).Extra).toBe('a');
});
