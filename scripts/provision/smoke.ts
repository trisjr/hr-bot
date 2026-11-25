// Smoke test trên site SharePoint thật: tạo, đọc, cập nhật kèm ETag, rồi xóa sạch dữ liệu thử.
// Cách chạy: node --env-file=.env --import tsx scripts/provision/smoke.ts
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { ExportNameConflictError } from '../../src/data/export-store.js';
import { GraphError, type GraphClient } from '../../src/data/graph/graph-client.js';
import { createGraphClient, createSharePointRepos } from '../../src/data/index.js';
import { ListStore, resolveListIds } from '../../src/data/list-store.js';
import { SCHEMA } from '../../src/data/schema.js';
import { systemClock } from '../../src/shared/clock.js';
import type { AttendanceRecord } from '../../src/shared/model/attendance.js';
import type { CardLogEntry } from '../../src/shared/model/bot-state.js';
import type { Clock } from '../../src/shared/ports/clock.js';
import { instantAt, parseLocalDate, parseLocalTime } from '../../src/shared/time.js';

// Năm 2000, không phải 1900: múi giờ lịch sử của năm 1900 là +07:06:30.
const DATE = parseLocalDate('2000-01-01');
const RECORD_ID = 'ATT-20000101-SMOKE';
const CARD_KEY = 'CARD-2000-01-01-CHECK_IN-Chiều-SMOKE';
const FILE_NAME = 'SMOKE-20000101.xlsx';

export interface SmokeReport {
  ok: boolean;
  steps: { name: string; ok: boolean; detail: string }[];
}

export interface SmokeOptions {
  graph: GraphClient;
  siteId: string;
  clock: Clock;
  out: (line: string) => void;
}

const at = (time: string) => instantAt(DATE, parseLocalTime(time));

function smokeRecord(patch: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    recordId: RECORD_ID,
    workDate: DATE,
    personnelId: 'SMOKE',
    fullName: 'Smoke Test',
    unit: 'Smoke',
    inMorning: at('08:01'),
    outMorning: null,
    inAfternoon: null,
    outAfternoon: null,
    shift1Status: 'Đúng giờ',
    shift2Status: null,
    dailyCode: '0.5X',
    lateMinutes: 0,
    earlyMinutes: 0,
    shortfallMinutes: 0,
    otMinutes: 0,
    isCompensated: false,
    logworkStatus: null,
    clickUpTasks: null,
    sourceAudit: ['Tự bấm Teams'],
    flags: [],
    ...patch,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** So từng trường, không phụ thuộc thứ tự khóa. */
const sameRecord = (a: AttendanceRecord | null, b: AttendanceRecord) =>
  a !== null && (Object.keys(b) as (keyof AttendanceRecord)[]).every((k) => same(a[k], b[k]));

export async function runSmoke(o: SmokeOptions): Promise<SmokeReport> {
  const { graph, siteId, clock, out } = o;
  const report: SmokeReport = { ok: true, steps: [] };
  const step = async (name: string, fn: () => Promise<string>) => {
    let ok = true;
    let detail: string;
    try {
      detail = await fn();
    } catch (e) {
      ok = false;
      detail = e instanceof GraphError ? `${e.status} ${JSON.stringify(e.body)}` : String(e);
    }
    report.steps.push({ name, ok, detail });
    report.ok &&= ok;
    out(`${ok ? 'OK  ' : 'LỖI'} ${name}: ${detail}`);
  };
  const check = (cond: boolean, message: string) => {
    if (!cond) throw new Error(message);
  };

  const repos = await createSharePointRepos({ graph, siteId, clock, warn: (m) => out(`CẢNH BÁO ${m}`) });
  const ids = await resolveListIds(graph, siteId);
  const att = new ListStore(graph, siteId, ids.HR_Attendance_Records, SCHEMA.HR_Attendance_Records);
  const state = new ListStore(graph, siteId, ids.HR_Bot_State, SCHEMA.HR_Bot_State);
  const attItems = `sites/${siteId}/lists/${ids.HR_Attendance_Records}/items`;
  const driveRes = await graph.send({ method: 'GET', path: `sites/${siteId}/lists/${ids.HR_Exports}/drive?$select=id` });
  const driveId = (driveRes.body as { id: string }).id;

  const cleanup = async () => {
    for (const [store, title] of [
      [att, RECORD_ID],
      [state, CARD_KEY],
    ] as const) {
      const found = await store.findByTitle(title);
      if (found) await store.delete(found.itemId);
    }
    try {
      await graph.send({ method: 'DELETE', path: `drives/${driveId}/root:/${encodeURIComponent(FILE_NAME)}` });
    } catch (e) {
      if (!(e instanceof GraphError) || e.status !== 404) throw e;
    }
  };

  // Dọn dữ liệu thử còn sót từ lần chạy trước.
  await cleanup();
  try {
    await step('1. mutate tạo bản ghi, get đọc lại khớp từng trường', async () => {
      const created = await repos.attendance.mutate(RECORD_ID, () => smokeRecord());
      const read = await repos.attendance.get(RECORD_ID);
      check(sameRecord(created, smokeRecord()) && sameRecord(read, smokeRecord()), `đọc lại khác: ${JSON.stringify(read)}`);
      return 'khớp';
    });

    let staleEtag = '';
    await step('2. mutate cập nhật kèm If-Match', async () => {
      staleEtag = (await att.findByTitle(RECORD_ID))!.etag;
      await repos.attendance.mutate(RECORD_ID, (cur) => ({ ...cur!, outMorning: at('12:00') }));
      const after = await att.findByTitle(RECORD_ID);
      check(after!.etag !== staleEtag, 'ETag không đổi sau khi cập nhật');
      check(same(after!.fields.OutMorning, at('12:00')), 'OutMorning chưa được ghi');
      return `ETag ${staleEtag} → ${after!.etag}`;
    });

    await step('3. PATCH bằng ETag cũ bị từ chối 412', async () => {
      const item = (await att.findByTitle(RECORD_ID))!;
      try {
        await graph.send({
          method: 'PATCH',
          path: `${attItems}/${item.itemId}/fields`,
          body: { DailyCode: 'Ro' },
          headers: { 'If-Match': staleEtag },
        });
      } catch (e) {
        if (e instanceof GraphError && e.status === 412) return `412 ${JSON.stringify(e.body)}`;
        throw e;
      }
      throw new Error('PATCH bằng ETag cũ lại thành công');
    });

    await step('4. POST trùng Title bị từ chối', async () => {
      try {
        const dup = await graph.send({ method: 'POST', path: attItems, body: { fields: { Title: RECORD_ID } } });
        await att.delete((dup.body as { id: string }).id);
      } catch (e) {
        if (e instanceof GraphError && e.status >= 400 && e.status < 500) {
          return `status ${e.status}, code ${e.code ?? '-'}, body ${JSON.stringify(e.body)}`;
        }
        throw e;
      }
      throw new Error('POST trùng Title lại thành công: Title chưa bật unique');
    });

    await step('5. giá trị thô của cột Date-only WorkDate', async () => {
      const item = (await att.findByTitle(RECORD_ID))!;
      const raw = await graph.send({ method: 'GET', path: `${attItems}/${item.itemId}?$expand=fields` });
      const workDate = (raw.body as { fields: Record<string, unknown> }).fields.WorkDate;
      check(item.fields.WorkDate === DATE, `đọc ra ${String(item.fields.WorkDate)}`);
      return `thô ${JSON.stringify(workDate)}, đọc ra ${DATE}`;
    });

    await step('6. listInRange lọc theo khoảng ngày trên site', async () => {
      const found = await repos.attendance.listInRange(DATE, DATE);
      check(found.some((r) => r.recordId === RECORD_ID), 'không thấy bản ghi smoke');
      return `${found.length} bản ghi`;
    });

    await step('7. SourceAudit ghi và đọc 2 giá trị; xóa giá trị bằng null và []', async () => {
      const sourceAudit = ['Tự bấm Teams', 'ADMIN_PROXY'] as AttendanceRecord['sourceAudit'];
      await repos.attendance.mutate(RECORD_ID, (cur) => ({ ...cur!, sourceAudit }));
      const read = await repos.attendance.get(RECORD_ID);
      check(same(read!.sourceAudit, sourceAudit), `đọc ra ${JSON.stringify(read!.sourceAudit)}`);

      // Xóa giá trị: null cho DateTime, [] cho multi-choice.
      await repos.attendance.mutate(RECORD_ID, (cur) => ({ ...cur!, outMorning: null, sourceAudit: [] }));
      const cleared = await repos.attendance.get(RECORD_ID);
      check(cleared!.outMorning === null, `OutMorning chưa bị xóa: ${String(cleared!.outMorning)}`);
      check(cleared!.sourceAudit.length === 0, `SourceAudit chưa bị xóa: ${JSON.stringify(cleared!.sourceAudit)}`);
      return 'đủ 2 giá trị; xóa bằng null và [] được';
    });

    await step('8. nhật ký thẻ: putCard, getCard, listCards, listConversations', async () => {
      const deadline = at('18:00');
      const card: Omit<CardLogEntry, 'updatedAt'> = {
        key: CARD_KEY,
        workDate: DATE,
        cardKind: 'EXPLANATION',
        status: 'Đang gửi',
        target: { kind: 'person', personnelId: 'SMOKE' },
        intent: { kind: 'EXPLANATION', workDate: DATE, requestType: 'MISSING_PUNCH', shift: 'Chiều', deadline },
        conversationId: null,
        activityId: null,
        error: null,
      };
      await repos.botState.putCard(card);
      const read = await repos.botState.getCard(CARD_KEY);
      const readDeadline = (read?.intent as { deadline?: unknown } | undefined)?.deadline;
      check(readDeadline instanceof Date && readDeadline.getTime() === deadline.getTime(), 'deadline không phải Date đúng giá trị');
      const cards = await repos.botState.listCards(DATE);
      check(cards.some((c) => c.key === CARD_KEY), 'listCards không có thẻ smoke');
      const convs = await state.queryEq('Kind', 'CONVERSATION');
      check(!convs.some((c) => c.fields.Title === CARD_KEY), 'listConversations trả cả thẻ');
      return `${cards.length} thẻ ngày ${DATE}, ${convs.length} conversation`;
    });

    await step('9. HR_Exports: lưu file, trùng tên thì ném lỗi', async () => {
      const { url } = await repos.exportStore.save(FILE_NAME, new Uint8Array([1, 2, 3]));
      try {
        await repos.exportStore.save(FILE_NAME, new Uint8Array([4]));
      } catch (e) {
        if (e instanceof ExportNameConflictError) return `webUrl ${url}`;
        throw e;
      }
      throw new Error('Lưu trùng tên lại thành công');
    });

    await step('10. item HR_Holidays do người nhập tay', async () => {
      const res = await graph.send({
        method: 'GET',
        path: `sites/${siteId}/lists/${ids.HR_Holidays}/items?$expand=fields&$top=1`,
      });
      const item = (res.body as { value: { fields: Record<string, unknown> }[] }).value[0];
      if (!item) return 'chưa có item nào (nhờ HR nhập 1 ngày lễ thử rồi chạy lại)';
      const holidays = await repos.holidays.listInRange(DATE, parseLocalDate('2100-12-31'));
      const name = item.fields.Name;
      const read = holidays.find((h) => h.name === name);
      return `thô ${JSON.stringify(item.fields.Date)}, tên ${JSON.stringify(name)}, đọc ra ${read?.date ?? '(bị bỏ qua)'}`;
    });

    await step('11. định nghĩa cột SourceAudit mà Graph trả về', async () => {
      const cols = (await graph.listAll(`sites/${siteId}/lists/${ids.HR_Attendance_Records}/columns`)) as {
        name: string;
      }[];
      return JSON.stringify(cols.find((c) => c.name === 'SourceAudit') ?? null);
    });
  } finally {
    await step('12. xóa item và file smoke', async () => {
      await cleanup();
      return 'đã xóa';
    });
  }
  return report;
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
  const report = await runSmoke({ graph, siteId: env.SHAREPOINT_SITE_ID, clock: systemClock, out: (l) => console.log(l) });
  process.exitCode = report.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  });
}
