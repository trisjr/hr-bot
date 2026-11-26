// Tạo list, cột và thư viện HR_Exports trên site SharePoint. Chạy lại bao nhiêu lần cũng được.
// Cách chạy: node --env-file=.env --import tsx scripts/provision/provision.ts [--check]
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { createGraphClient } from '../../src/data/index.js';
import { GraphError, type GraphClient } from '../../src/data/graph/graph-client.js';
import { SCHEMA, type ColumnSpec, type ListName } from '../../src/data/schema.js';
import { systemClock } from '../../src/shared/clock.js';
import {
  columnBody,
  describeAction,
  planSchema,
  readActualSchema,
  type ActualColumn,
  type ActualSchema,
  type ProvisionAction,
} from './plan-schema.js';

export const PROBE_TITLE = 'PROVISION-PROBE';

export interface ProvisionOptions {
  graph: GraphClient;
  siteId: string;
  /** Chỉ đọc và báo lệch, không ghi gì. */
  check: boolean;
  out: (line: string) => void;
}

function multiChoiceInstruction(list: ListName, col: ColumnSpec): string {
  return [
    `Graph không tạo được cột chọn nhiều giá trị. Chủ site làm một lần:`,
    `(1) vào List settings của ${list}, xóa cột ${col.name} mà script vừa tạo;`,
    `(2) tạo lại cột kiểu Choice tên đúng "${col.name}", các lựa chọn: ${(col.choices ?? []).join(', ')}, bật "Allow multiple selections";`,
    `(3) chạy lại script.`,
  ].join(' ');
}

function titleInstruction(list: ListName, patch: object): string {
  return `Graph không sửa được cột Title. Chủ site vào List settings của ${list} > Title, đặt ${JSON.stringify(patch)} (Indexed / Enforce unique values / Require), rồi chạy lại script.`;
}

/**
 * 0 = khớp schema; 1 = `--check` thấy lệch, có cột sai kiểu, hoặc đọc lại vẫn còn thay đổi chưa áp dụng;
 * 2 = còn bước phải làm tay.
 */
export async function runProvision(o: ProvisionOptions): Promise<0 | 1 | 2> {
  const { graph, siteId, out } = o;
  let actual = await readActualSchema(graph, siteId, SCHEMA);
  const initial = planSchema(SCHEMA, actual);

  if (o.check) {
    for (const line of summarize(actual)) out(line);
    for (const a of initial) out(`LỆCH: ${describeAction(a)}`);
    // Cột multi-choice còn facet `choice` có thể chỉ là single-choice; chỉ probe (có ghi) mới biết.
    const unverified = unverifiedMultiChoice(actual);
    for (const c of unverified) out(`CHƯA KIỂM: ${c} còn facet choice, chạy không có --check để probe.`);
    const problems = initial.length + unverified.length;
    out(problems === 0 ? 'Schema khớp.' : `${problems} điểm lệch hoặc chưa kiểm.`);
    return problems === 0 ? 0 : 1;
  }

  // 1. Tạo list còn thiếu rồi đọc lại để có ID list và ID cột.
  const createdColumns = new Set<string>();
  const createLists = initial.filter((a) => a.kind === 'createList');
  for (const a of createLists) {
    out(describeAction(a));
    await graph.send({
      method: 'POST',
      path: `sites/${siteId}/lists`,
      body: { displayName: a.list, list: { template: SCHEMA[a.list].template } },
    });
  }
  if (createLists.length > 0) actual = await readActualSchema(graph, siteId, SCHEMA);

  // 2. Tạo và sửa cột.
  const manual: ProvisionAction[] = [];
  for (const a of planSchema(SCHEMA, actual)) {
    const list = actual[a.list]!;
    if (a.kind === 'createColumn') {
      out(describeAction(a));
      await graph.send({ method: 'POST', path: `sites/${siteId}/lists/${list.id}/columns`, body: columnBody(a.column) });
      createdColumns.add(`${a.list}.${a.column.name}`);
    } else if (a.kind === 'patchColumn') {
      out(describeAction(a));
      const col = list.columns.find((c) => c.name === a.column)!;
      const { choices, ...flags } = a.patch;
      const body: Record<string, unknown> = { ...flags };
      if (choices) body.choice = { choices };
      try {
        await graph.send({ method: 'PATCH', path: `sites/${siteId}/lists/${list.id}/columns/${col.id}`, body });
      } catch (e) {
        if (a.column !== 'Title' || !(e instanceof GraphError) || e.status >= 500) throw e;
        manual.push({ kind: 'manual', list: a.list, column: 'Title', instruction: titleInstruction(a.list, a.patch) });
      }
    }
  }

  // 3. Đọc lại. Ngoài lỗi kiểu và cột Title đã thành bước làm tay, thay đổi nào còn lại là chưa áp dụng.
  actual = await readActualSchema(graph, siteId, SCHEMA);
  const remaining = planSchema(SCHEMA, actual);
  const mismatches = remaining.filter((a) => a.kind === 'typeMismatch');
  const handled = new Set(manual.flatMap((m) => (m.kind === 'manual' ? [`${m.list}.${m.column}`] : [])));
  const unapplied = remaining.filter(
    (a) => a.kind !== 'typeMismatch' && !(a.kind === 'patchColumn' && handled.has(`${a.list}.${a.column}`)),
  );

  // 4. Kiểm cột multi-choice bằng hành vi.
  manual.push(...(await probeMultiChoice(o, actual, createdColumns)));

  for (const a of [...mismatches, ...manual]) out(describeAction(a));
  for (const a of unapplied) out(`CHƯA ÁP DỤNG: ${describeAction(a)}`);
  if (mismatches.length > 0 || unapplied.length > 0) return 1;
  if (manual.length > 0) return 2;
  out('Schema khớp.');
  return 0;
}

/**
 * Graph v1.0 không có cờ cho biết cột chọn được nhiều giá trị. Cột không có facet kiểu (làm tay)
 * coi là đạt. Cột vừa tạo trong lần chạy này, hoặc còn facet `choice`, thì ghi thử 2 giá trị vào
 * một item probe, đọc lại, rồi xóa item probe.
 */
async function probeMultiChoice(o: ProvisionOptions, actual: ActualSchema, created: Set<string>): Promise<ProvisionAction[]> {
  const manual: ProvisionAction[] = [];
  for (const spec of Object.values(SCHEMA)) {
    const list = actual[spec.name];
    if (!list) continue;
    const targets = spec.columns.filter((c) => {
      if (c.type !== 'multiChoice') return false;
      const a = list.columns.find((x) => x.name === c.name);
      return a !== undefined && (a.kind === 'choice' || created.has(`${spec.name}.${c.name}`));
    });
    if (targets.length === 0) continue;

    const items = `sites/${o.siteId}/lists/${list.id}/items`;
    const probeId = await createProbe(o.graph, items);
    try {
      for (const col of targets) {
        const values = (col.choices ?? []).slice(0, 2);
        let ok = false;
        try {
          await o.graph.send({
            method: 'PATCH',
            path: `${items}/${probeId}/fields`,
            body: { [`${col.name}@odata.type`]: 'Collection(Edm.String)', [col.name]: values },
          });
          const read = await o.graph.send({ method: 'GET', path: `${items}/${probeId}?$expand=fields` });
          const got = (read.body as { fields?: Record<string, unknown> }).fields?.[col.name];
          ok = Array.isArray(got) && values.every((v) => got.includes(v));
        } catch (e) {
          if (!(e instanceof GraphError) || e.status >= 500) throw e;
        }
        o.out(`Probe ${spec.name}.${col.name}: ${ok ? 'chọn được nhiều giá trị' : 'KHÔNG chọn được nhiều giá trị'}`);
        if (!ok) manual.push({ kind: 'manual', list: spec.name, column: col.name, instruction: multiChoiceInstruction(spec.name, col) });
      }
    } finally {
      await o.graph.send({ method: 'DELETE', path: `${items}/${probeId}` });
    }
  }
  return manual;
}

/** Mỗi list một dòng: số cột có mặt, cột đã index, cột unique. */
function summarize(actual: ActualSchema): string[] {
  return Object.values(SCHEMA).map((spec) => {
    const list = actual[spec.name];
    if (!list) return `${spec.name}: CHƯA CÓ`;
    const present = spec.columns.filter((c) => list.columns.some((a) => a.name === c.name)).length;
    const ours = list.columns.filter((a) => a.name === 'Title' || spec.columns.some((c) => c.name === a.name));
    const names = (pick: (a: ActualColumn) => boolean) =>
      ours
        .filter(pick)
        .map((a) => a.name)
        .join(', ') || '-';
    return `${spec.name}: ${present}/${spec.columns.length} cột; index: ${names((a) => a.indexed)}; unique: ${names((a) => a.enforceUniqueValues)}`;
  });
}

function unverifiedMultiChoice(actual: ActualSchema): string[] {
  const out: string[] = [];
  for (const spec of Object.values(SCHEMA)) {
    for (const col of spec.columns) {
      if (col.type !== 'multiChoice') continue;
      const a = actual[spec.name]?.columns.find((x) => x.name === col.name);
      if (a?.kind === 'choice') out.push(`${spec.name}.${col.name}`);
    }
  }
  return out;
}

/** Lần chạy trước chết giữa chừng có thể để lại item probe (`Title` unique): dùng lại item đó. */
async function createProbe(graph: GraphClient, items: string): Promise<string> {
  try {
    const res = await graph.send({ method: 'POST', path: items, body: { fields: { Title: PROBE_TITLE } } });
    return String((res.body as { id: string }).id);
  } catch (e) {
    if (!(e instanceof GraphError) || e.status >= 500) throw e;
    const filter = encodeURIComponent(`fields/Title eq '${PROBE_TITLE}'`);
    const found = (await graph.listAll(`${items}?$filter=${filter}`)) as { id: string }[];
    if (found.length === 0) throw e;
    return found[0]!.id;
  }
}

const envSchema = z.object({
  ENTRA_TENANT_ID: z.string().min(1),
  ENTRA_CLIENT_ID: z.string().min(1),
  ENTRA_CLIENT_SECRET: z.string().min(1),
  SHAREPOINT_SITE_ID: z.string().min(1),
});

async function main(): Promise<void> {
  const env = envSchema.parse(process.env);
  const graph = createGraphClient(
    { entra: { tenantId: env.ENTRA_TENANT_ID, clientId: env.ENTRA_CLIENT_ID, clientSecret: env.ENTRA_CLIENT_SECRET } },
    systemClock,
  );
  process.exitCode = await runProvision({
    graph,
    siteId: env.SHAREPOINT_SITE_ID,
    check: process.argv.includes('--check'),
    out: (line) => console.log(line),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  });
}
