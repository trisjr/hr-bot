// Công cụ chung của test UAT: giả lập phía người dùng (thẻ người nhận thấy, bấm nút, gõ lệnh) trên `createHarness`.
// Mọi lượt bấm đi qua `routeAction`, mọi lệnh gõ qua `routeMessage`: handler, domain, báo cáo, exporter thật.
import ExcelJS from 'exceljs';
import type { CardResult } from '../../src/bot/deps.js';
import { routeAction, routeMessage } from '../../src/bot/router.js';
import { recordReplies, vn } from '../../src/bot/testing/fixtures.js';
import { renderIntent } from '../../src/bot/views.js';
import type { Card } from '../../src/cards/common.js';
import { findAction } from '../../src/cards/testing.js';
import { detailColumns, SUMMARY_COLUMNS } from '../../src/export/columns.js';
import type { Harness } from '../../src/jobs/testing/harness.js';
import { recordIdOf, type ShiftName } from '../../src/shared/model/attendance.js';
import type { Employee } from '../../src/shared/model/employee.js';
import type { CardIntent } from '../../src/shared/ports/card-sender.js';
import type { DailyLogwork } from '../../src/shared/ports/logwork.js';
import type { ReportDocument } from '../../src/shared/ports/reports.js';
import { localDateOf, parseLocalDate, type LocalDate } from '../../src/shared/time.js';

/** Giờ bot gửi từng thẻ chấm công (design mục 8, theo `SHIFTS` của fixture). */
const SENT_AT: Record<'CHECK_IN' | 'CHECK_OUT', Record<ShiftName, string>> = {
  CHECK_IN: { Sáng: '08:00', Chiều: '13:30' },
  CHECK_OUT: { Sáng: '12:00', Chiều: '17:30' },
};

export class TeamsSim {
  constructor(readonly h: Harness) {}

  /** Đặt `FakeClock` về `date time` giờ VN. */
  at(date: string, time: string): void {
    this.h.clock.set(vn(date, time));
  }

  /** Thẻ người nhận thấy khi bot gửi `intent` vào giờ hiện tại của clock (`renderIntent`). */
  cardFor(personnelId: string | null, intent: CardIntent): Promise<Card> {
    return renderIntent(this.h.botDeps, personnelId, intent, this.h.clock.now());
  }

  /**
   * Thẻ chấm công bot gửi lúc đầu khung (08:00, 12:00, 13:30, 17:30). `logwork` là kết quả jobs đọc ClickUp lúc 17:30.
   * Clock được đặt về giờ gửi.
   */
  async punchCard(
    personnelId: string,
    date: string,
    card: 'CHECK_IN' | 'CHECK_OUT',
    shift: ShiftName,
    logwork: DailyLogwork | null = null,
  ): Promise<Card> {
    this.at(date, SENT_AT[card][shift]);
    const workDate = parseLocalDate(date);
    const intent: CardIntent =
      card === 'CHECK_IN' ? { kind: 'CHECK_IN', workDate, shift } : { kind: 'CHECK_OUT', workDate, shift, logwork };
    return this.cardFor(personnelId, intent);
  }

  /**
   * Bấm nút `Action.Execute` có `verb` (và các trường khớp `match`) trên `card`; `inputs` là giá trị các ô nhập,
   * Teams ghép vào `data` theo `id` của ô.
   */
  async press(
    personnelId: string,
    card: Card,
    verb: string,
    match: Record<string, unknown> = {},
    inputs: Record<string, string> = {},
  ): Promise<CardResult> {
    const action = findAction(card, verb, match);
    if (!action) throw new Error(`Thẻ không có nút ${verb} ${JSON.stringify(match)}`);
    const data: Record<string, unknown> = { ...(action.data as Record<string, unknown>), ...inputs };
    return routeAction(this.h.botDeps, { actor: await this.actor(personnelId), verb, data });
  }

  /** Người bấm, đọc từ `HR_Employees` hiện tại (qua cache của harness). */
  private async actor(personnelId: string): Promise<Employee> {
    const employees = await this.h.botDeps.employees.list();
    const actor = employees.find((e) => e.personnelId === personnelId);
    if (actor === undefined) throw new Error(`Không có nhân viên ${personnelId}`);
    return actor;
  }

  /** Bấm rồi lấy thẻ mới; ném lỗi nếu bot chỉ trả message. */
  async pressCard(
    personnelId: string,
    card: Card,
    verb: string,
    match: Record<string, unknown> = {},
    inputs: Record<string, string> = {},
  ): Promise<Card> {
    return cardIn(await this.press(personnelId, card, verb, match, inputs));
  }

  /**
   * Nhân viên bấm thẻ chấm công nhận lúc đầu khung, vào lúc `time`. Thẻ Check-out chiều bấm từ 18:00 trở đi
   * đi qua thẻ 2 lựa chọn rồi chọn "Ghi giờ ra thực tế" (design mục 8).
   */
  async punch(
    personnelId: string,
    date: string,
    card: 'CHECK_IN' | 'CHECK_OUT',
    shift: ShiftName,
    time: string,
    logwork: DailyLogwork | null = null,
  ): Promise<Card> {
    const sent = await this.punchCard(personnelId, date, card, shift, logwork);
    this.at(date, time);
    const result = await this.pressCard(personnelId, sent, 'punch', { choice: 'confirm' });
    if (card === 'CHECK_OUT' && shift === 'Chiều' && time >= '18:00') {
      return this.pressCard(personnelId, result, 'punch', { choice: 'actual' });
    }
    return result;
  }

  /** Cả 4 mốc của một ngày, nhân viên tự bấm. */
  async fullDay(
    personnelId: string,
    date: string,
    times: { inMorning: string; outMorning: string; inAfternoon: string; outAfternoon: string },
  ): Promise<void> {
    await this.punch(personnelId, date, 'CHECK_IN', 'Sáng', times.inMorning);
    await this.punch(personnelId, date, 'CHECK_OUT', 'Sáng', times.outMorning);
    await this.punch(personnelId, date, 'CHECK_IN', 'Chiều', times.inAfternoon);
    await this.punch(personnelId, date, 'CHECK_OUT', 'Chiều', times.outAfternoon);
  }

  /** Người gõ lệnh trong chat 1-1; trả mọi câu bot trả lời theo thứ tự. */
  async type(personnelId: string, text: string) {
    const { replies, reply } = recordReplies();
    await routeMessage(this.h.botDeps, { actor: await this.actor(personnelId), text }, reply);
    return replies;
  }

  record(personnelId: string, date: string) {
    return this.h.repos.attendance.get(recordIdOf(parseLocalDate(date), personnelId));
  }

  /**
   * Thẻ jobs đã thật sự gửi cho `personnelId` (`recorder.sent`) mà intent khớp `match`, dựng lại ở giờ hiện tại như
   * người nhận đang thấy. Không đổi clock.
   */
  async sentCard(personnelId: string, match: (i: CardIntent) => boolean): Promise<Card> {
    const sent = this.h.recorder.sent.filter(
      (s) => s.target.kind === 'person' && s.target.personnelId === personnelId && match(s.intent),
    );
    if (sent.length !== 1) throw new Error(`${personnelId} có ${sent.length} thẻ khớp điều kiện, cần đúng 1`);
    return this.cardFor(personnelId, sent[0]!.intent);
  }

  /**
   * Nhân viên bấm thẻ chấm công jobs đã gửi hôm nay, vào giờ hiện tại của clock. Check-out chiều từ 18:00 đi qua thẻ
   * 2 lựa chọn rồi chọn "Ghi giờ ra thực tế".
   */
  async pressSent(personnelId: string, card: 'CHECK_IN' | 'CHECK_OUT', shift: ShiftName): Promise<Card> {
    const today = localDateOf(this.h.clock.now());
    const sent = await this.sentCard(
      personnelId,
      (i) => (i.kind === 'CHECK_IN' || i.kind === 'CHECK_OUT') && i.kind === card && i.shift === shift && i.workDate === today,
    );
    const result = await this.pressCard(personnelId, sent, 'punch', { choice: 'confirm' });
    if (findAction(result, 'punch', { choice: 'actual' })) return this.pressCard(personnelId, result, 'punch', { choice: 'actual' });
    return result;
  }

  /** Thẻ duyệt (`APPROVAL`) bot đã gửi cho `approver`, dựng lại như người duyệt đang thấy. */
  async approvalCardFor(approver: string, requestId: string): Promise<Card> {
    const sent = this.h.recorder.sent.find(
      (s) =>
        s.target.kind === 'person' &&
        s.target.personnelId === approver &&
        s.intent.kind === 'APPROVAL' &&
        s.intent.requestId === requestId,
    );
    if (!sent) throw new Error(`Chưa gửi thẻ duyệt ${requestId} cho ${approver}`);
    return this.cardFor(approver, sent.intent);
  }
}

export function cardIn(res: CardResult): Card {
  if (res.kind !== 'card') throw new Error(`Bot trả message: ${res.text}`);
  return res.card;
}

export function messageIn(res: CardResult): string {
  if (res.kind !== 'message') throw new Error('Bot trả thẻ, không phải message');
  return res.text;
}

/** Các TextBlock có `color` (để kiểm thẻ "chuyển xanh" = `Good`). */
export function coloredTexts(card: Card, color: string): string[] {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node !== 'object' || node === null) return;
    const n = node as Record<string, unknown>;
    if (n.type === 'TextBlock' && n.color === color && typeof n.text === 'string') out.push(n.text);
    for (const key of ['body', 'items', 'columns']) if (key in n) walk(n[key]);
  };
  walk(card);
  return out;
}

export const d = (s: string): LocalDate => parseLocalDate(s);

/**
 * Thông báo báo cáo jobs đã gửi: kỳ, vai, người nhận (`personnelId` hoặc email) và giờ gửi. Jobs chỉ gửi link
 * (vai Admin, tới Admin và owner); nội dung báo cáo dựng bằng `buildReport` như trang trên site.
 */
export function reportsSent(h: Harness, period: 'Ngày' | 'Tuần', role: 'Admin' | 'Head' | 'CEO') {
  return h.recorder.sent.flatMap((s) =>
    s.intent.kind === 'REPORT' && s.intent.period === period && s.intent.audience.role === role
      ? [
          {
            at: s.at,
            workDate: s.intent.workDate,
            to: s.target.kind === 'person' ? s.target.personnelId : s.target.email,
            audience: s.intent.audience,
          },
        ]
      : [],
  );
}

export function sectionOf(doc: ReportDocument, heading: string) {
  const s = doc.sections.find((x) => x.heading === heading);
  if (!s) throw new Error(`Báo cáo "${doc.title}" không có mục ${heading}; có: ${doc.sections.map((x) => x.heading).join(', ')}`);
  return s;
}

/** Dòng của mục dạng danh sách. */
export function listOf(doc: ReportDocument, heading: string): string[] {
  const s = sectionOf(doc, heading);
  if (s.kind !== 'list') throw new Error(`Mục ${heading} không phải danh sách`);
  return s.items.map((i) => i.text);
}

/** Giá trị của mục dạng chỉ số, theo nhãn. */
export function metricsOf(doc: ReportDocument, heading: string): Record<string, string> {
  const s = sectionOf(doc, heading);
  if (s.kind !== 'metrics') throw new Error(`Mục ${heading} không phải chỉ số`);
  return Object.fromEntries(s.items.map((i) => [i.label, i.value]));
}

/** Toàn bộ chữ của báo cáo (tiêu đề, mục, dòng, ô bảng). */
export function textOf(doc: ReportDocument): string {
  return [
    doc.title,
    ...doc.sections.flatMap((s) => [
      s.heading,
      ...(s.kind === 'metrics'
        ? s.items.flatMap((i) => [i.label, i.value])
        : s.kind === 'list'
          ? s.items.map((i) => i.text)
          : [...s.columns, ...s.rows.flat()]),
    ]),
  ].join('\n');
}

/** Tên 3 sheet theo design mục 12. */
export const SHEETS = ['Tong_Hop_Cong', 'Chi_Tiet_Thang', 'Nhat_Ky_Dieu_Chinh'] as const;

export async function readWorkbook(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
  return workbook;
}

function sheet(workbook: ExcelJS.Workbook, name: (typeof SHEETS)[number]): ExcelJS.Worksheet {
  const s = workbook.getWorksheet(name);
  if (!s) throw new Error(`File thiếu sheet ${name}`);
  return s;
}

/** Hàng có cột 1 bằng `personnelId` (hàng 1 là tiêu đề). */
function rowOf(s: ExcelJS.Worksheet, personnelId: string): ExcelJS.Row {
  for (let r = 2; r <= s.rowCount; r++) {
    if (s.getRow(r).getCell(1).value === personnelId) return s.getRow(r);
  }
  throw new Error(`Sheet ${s.name} không có dòng của ${personnelId}`);
}

/**
 * Dòng `Tong_Hop_Cong` của một người, khóa theo `key` của cột. Vị trí và tên cột lấy từ `columns.ts`
 * (chờ E5 chốt), còn giá trị mong đợi do test tự tính theo design.
 */
export function summaryOf(workbook: ExcelJS.Workbook, personnelId: string): Record<string, unknown> {
  const row = rowOf(sheet(workbook, 'Tong_Hop_Cong'), personnelId);
  return Object.fromEntries(SUMMARY_COLUMNS.map((c, i) => [c.key, row.getCell(i + 1).value]));
}

/** Ô `Chi_Tiet_Thang` của một người theo khóa `DD-S`/`DD-C`; ô trống là `null`. */
export function detailOf(workbook: ExcelJS.Workbook, personnelId: string, daysInMonth: number): Record<string, string | null> {
  const row = rowOf(sheet(workbook, 'Chi_Tiet_Thang'), personnelId);
  const text = (v: ExcelJS.CellValue): string | null => (v === null || v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v));
  return Object.fromEntries(
    detailColumns(daysInMonth)
      .slice(3)
      .map((c, i) => [c.key, text(row.getCell(i + 4).value)]),
  );
}
