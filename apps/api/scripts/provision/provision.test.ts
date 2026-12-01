import { expect, test } from 'vitest';
import { FakeGraph, type FakeGraphOptions, type RecordedRequest } from '../../src/data/graph/fake-graph.js';
import { LIST_NAMES, SCHEMA } from '../../src/data/schema.js';
import { graphOver, SITE_ID } from '../../src/data/testing/fake-site.js';
import { planSchema } from './plan-schema.js';
import { runProvision } from './provision.js';

function setup(o: FakeGraphOptions = {}) {
  const fake = new FakeGraph(o);
  const { graph } = graphOver(fake.fetch);
  const run = async (check = false) => {
    const lines: string[] = [];
    const from = fake.requests.length;
    const code = await runProvision({ graph, siteId: SITE_ID, check, out: (l) => lines.push(l) });
    return { code, lines, text: lines.join('\n'), requests: fake.requests.slice(from) };
  };
  return { fake, run };
}

const writes = (requests: RecordedRequest[]) => requests.filter((r) => r.method !== 'GET');

test('planSchema trên site trống tạo mọi list và mọi cột', () => {
  const actions = planSchema(SCHEMA, {});
  expect(actions.filter((a) => a.kind === 'createList').map((a) => a.list)).toEqual(LIST_NAMES);
  const columns = LIST_NAMES.reduce((n, name) => n + SCHEMA[name].columns.length, 0);
  expect(actions.filter((a) => a.kind === 'createColumn')).toHaveLength(columns);
  expect(actions.every((a) => a.kind === 'createList' || a.kind === 'createColumn')).toBe(true);
});

test('chạy lần hai không ghi gì; schema đủ list, index và unique', async () => {
  const { fake, run } = setup();
  const first = await run();
  expect(first.code).toBe(0);
  expect(first.text).toContain('Probe HR_Attendance_Records.SourceAudit: chọn được nhiều giá trị');

  const second = await run();
  expect(second.code).toBe(0);
  expect(writes(second.requests)).toEqual([]);

  const check = await run(true);
  expect(check.code).toBe(0);
  expect(check.lines).toContain('HR_Attendance_Records: 22/22 cột; index: Title, WorkDate, PersonnelID; unique: Title');
  expect(check.lines).toContain('HR_Requests: 16/16 cột; index: Title, PersonnelID, WorkDate; unique: Title');
  expect(check.lines).toContain('HR_Exports: 0/0 cột; index: -; unique: -');

  for (const name of LIST_NAMES) expect(fake.hasList(name), name).toBe(true);
  for (const name of ['HR_Attendance_Records', 'HR_Requests', 'HR_Bot_State']) {
    expect(fake.column(name, 'Title'), name).toMatchObject({ indexed: true, enforceUniqueValues: true });
  }
  for (const name of ['HR_Attendance_Records', 'HR_Requests']) {
    expect(fake.column(name, 'WorkDate').indexed, name).toBe(true);
    expect(fake.column(name, 'PersonnelID').indexed, name).toBe(true);
  }
  expect(fake.column('HR_Employees', 'Title').required).toBe(false);
  expect(fake.column('HR_Employees', 'Email')).toMatchObject({ indexed: true, enforceUniqueValues: true });
  // Item probe đã bị xóa.
  expect(fake.itemsOf('HR_Attendance_Records')).toEqual([]);
});

test('cột Yes/No của HR_Employees tạo với mặc định Có, cột Yes/No khác không có mặc định', async () => {
  const { run } = setup();
  const first = await run();
  const posted = (column: string) =>
    first.requests.find((r) => r.method === 'POST' && (r.body as { name?: string } | undefined)?.name === column)!
      .body as Record<string, unknown>;
  for (const column of ['AttendanceRequired', 'LogworkRequired', 'Active']) {
    expect(posted(column), column).toMatchObject({ boolean: {}, defaultValue: { value: '1' } });
  }
  for (const column of ['IsCompensated', 'PreNotified']) {
    expect(posted(column), column).toMatchObject({ boolean: {} });
    expect(posted(column), column).not.toHaveProperty('defaultValue');
  }
});

test('sửa lệch bằng cách bật lại index và unique', async () => {
  const { fake, run } = setup();
  await run();
  fake.column('HR_Attendance_Records', 'WorkDate').indexed = false;
  const res = await run();
  expect(res.code).toBe(0);
  expect(writes(res.requests).map((r) => [r.method, r.body])).toEqual([['PATCH', { indexed: true }]]);
  expect(fake.column('HR_Attendance_Records', 'WorkDate').indexed).toBe(true);

  fake.column('HR_Requests', 'Title').enforceUniqueValues = false;
  fake.column('HR_Requests', 'Title').indexed = false;
  const again = await run();
  expect(writes(again.requests).map((r) => r.body)).toEqual([{ indexed: true, enforceUniqueValues: true }]);
});

test('thêm lựa chọn còn thiếu, giữ lựa chọn thừa', async () => {
  const { fake, run } = setup();
  await run();
  fake.column('HR_Attendance_Records', 'Shift1Status').facet!.choice!.choices = ['Đúng giờ', 'Nghỉ WFH'];
  expect((await run()).code).toBe(0);
  const choices = fake.column('HR_Attendance_Records', 'Shift1Status').facet!.choice!.choices as string[];
  expect(choices.slice(0, 2)).toEqual(['Đúng giờ', 'Nghỉ WFH']);
  expect(choices).toEqual(expect.arrayContaining(['Muộn', 'Vắng (Ro)', 'Chờ giải trình']));
});

test('Graph nhận PATCH cột mà không áp dụng thì báo chưa áp dụng và trả 1', async () => {
  const { fake, run } = setup({ appliesColumnPatch: false });
  fake.installSchema(Object.values(SCHEMA));
  fake.column('HR_Attendance_Records', 'WorkDate').indexed = false;
  fake.column('HR_Requests', 'Title').enforceUniqueValues = false;
  const res = await run();
  expect(res.code).toBe(1);
  expect(res.text).toContain('CHƯA ÁP DỤNG: Sửa cột HR_Attendance_Records.WorkDate');
  expect(res.text).toContain('CHƯA ÁP DỤNG: Sửa cột HR_Requests.Title');
  expect(res.text).not.toContain('Schema khớp');
  expect(fake.column('HR_Attendance_Records', 'WorkDate').indexed).toBe(false);
});

test('--check báo lệch, trả 1 và không ghi gì', async () => {
  const { fake, run } = setup();
  const empty = await run(true);
  expect(empty.code).toBe(1);
  expect(writes(empty.requests)).toEqual([]);
  expect(fake.hasList('HR_Employees')).toBe(false);

  await run();
  fake.column('HR_Requests', 'PersonnelID').indexed = false;
  const drift = await run(true);
  expect(drift.code).toBe(1);
  expect(drift.text).toContain('HR_Requests.PersonnelID');
  expect(writes(drift.requests)).toEqual([]);
});

test('cột sai kiểu được báo, không bị sửa', async () => {
  const { fake, run } = setup();
  await run();
  fake.column('HR_Requests', 'Reason').facet = { number: {} };
  const res = await run();
  expect(res.code).toBe(1);
  expect(res.text).toContain('SAI KIỂU HR_Requests.Reason: cần note, trên site là number');
  expect(writes(res.requests)).toEqual([]);
  expect(fake.column('HR_Requests', 'Reason').facet).toEqual({ number: {} });
});

test('Graph không tạo được multi-choice: dừng với hướng dẫn làm tay và trả 2', async () => {
  const { fake, run } = setup({ supportsMultiChoice: false });
  const res = await run();
  expect(res.code).toBe(2);
  for (const col of ['SourceAudit', 'Flags']) {
    expect(res.text).toContain(`LÀM TAY HR_Attendance_Records.${col}`);
  }
  expect(res.text).toContain('xóa cột SourceAudit');
  expect(res.text).toContain('Allow multiple selections');
  expect(fake.itemsOf('HR_Attendance_Records')).toEqual([]);

  // Chưa sửa tay thì lần sau vẫn báo, và --check không được nói "khớp".
  expect((await run()).code).toBe(2);
  const check = await run(true);
  expect(check.code).toBe(1);
  expect(check.text).toContain('CHƯA KIỂM: HR_Attendance_Records.SourceAudit');
  expect(writes(check.requests)).toEqual([]);
});

test('cột multi-choice làm tay, không có facet kiểu, thì đạt', async () => {
  const { fake, run } = setup({ supportsMultiChoice: false });
  await run();
  fake.addHandMadeMultiChoice('HR_Attendance_Records', 'SourceAudit');
  fake.addHandMadeMultiChoice('HR_Attendance_Records', 'Flags');
  const res = await run();
  expect(res.code).toBe(0);
  expect(res.text).not.toContain('SAI KIỂU');
  expect(writes(res.requests)).toEqual([]);
  expect(fake.itemsOf('HR_Attendance_Records')).toEqual([]);
});

test('Graph không sửa được cột Title thì ra bước làm tay', async () => {
  const { run } = setup({ supportsTitlePatch: false });
  const res = await run();
  expect(res.code).toBe(2);
  for (const name of ['HR_Attendance_Records', 'HR_Requests', 'HR_Bot_State', 'HR_Employees']) {
    expect(res.text).toContain(`LÀM TAY ${name}.Title`);
  }
});
