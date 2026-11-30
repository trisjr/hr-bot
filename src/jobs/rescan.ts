// Quét `HR_Leaves`, `HR_Holidays` và tính lại đúng người, đúng ngày (design mục 5, Q7, Q14, p1-decisions B15, J).
import type { Holiday, Leave } from '../shared/model/leave.js';
import { addDays, localDateOf, type LocalDate } from '../shared/time.js';
import { refreshRecords } from './refresh.js';
import { holidayWindow, openRange } from './schedule.js';
import type { JobContext } from './types.js';

interface LeaveSnapshot {
  leaves: Map<string, Leave>;
  holidays: Map<string, Holiday>;
}

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Ngày lễ `H` đổi thì hạn giải trình của các ngày từ `H − 31` tới `H` có thể đổi (G5, Q14). */
const HOLIDAY_REACH_DAYS = 31;

function leaveKey(l: Leave): string {
  return `${l.personnelId}|${l.date}|${l.type}|${l.half}`;
}

/** Cặp người, ngày bị ảnh hưởng và các ngày lễ bị đổi giữa hai lần quét. */
function diff(prev: LeaveSnapshot, next: LeaveSnapshot) {
  const people = new Set<string>();
  const holidayDates = new Set<LocalDate>();
  for (const [id, l] of next.leaves) {
    const old = prev.leaves.get(id);
    if (old === undefined || leaveKey(old) !== leaveKey(l)) {
      people.add(`${l.personnelId}|${l.date}`);
      if (old) people.add(`${old.personnelId}|${old.date}`);
    }
  }
  for (const [id, l] of prev.leaves) if (!next.leaves.has(id)) people.add(`${l.personnelId}|${l.date}`);
  for (const [id, h] of next.holidays) {
    const old = prev.holidays.get(id);
    if (old === undefined || old.date !== h.date) {
      holidayDates.add(h.date);
      if (old) holidayDates.add(old.date);
    }
  }
  for (const [id, h] of prev.holidays) if (!next.holidays.has(id)) holidayDates.add(h.date);
  return { people, holidayDates: [...holidayDates] };
}

/**
 * Snapshot chỉ nằm trong bộ nhớ. Lần quét đầu (hoặc `full`) tính lại toàn bộ khoảng ngày còn mở. Quét hoặc tính
 * lại lỗi thì giữ snapshot cũ và reject, để lần sau so lại từ snapshot cũ và nơi gọi (`/xuatcong`) biết lỗi (Q7).
 */
export class Rescanner {
  private snapshot: LeaveSnapshot | null = null;

  constructor(private readonly ctx: JobContext) {}

  async rescan(opts: { full: boolean }): Promise<void> {
    const ctx = this.ctx;
    await ctx.refreshCache();
    const now = ctx.clock.now();
    const today = localDateOf(now);
    const hw = holidayWindow(now);
    const holidayList = await ctx.holidays.listInRange(hw.from, hw.to);
    const holidayDates = holidayList.map((h) => h.date);
    const range = openRange(now, holidayDates, ctx.config.goLiveDate, ctx.rules);
    const leaves = await ctx.leaves.listInRange(range.from, range.to);
    const next: LeaveSnapshot = {
      leaves: new Map(leaves.map((l) => [l.id, l])),
      // Quét ngày lễ tới hôm nay + 31 (Q14), lọc theo khoảng còn mở ở đầu dưới.
      holidays: new Map(
        holidayList.filter((h) => h.date >= range.from && h.date <= addDays(today, HOLIDAY_REACH_DAYS)).map((h) => [h.id, h]),
      ),
    };

    if (this.snapshot === null || opts.full) {
      await refreshRecords(ctx, range, now);
    } else {
      const { people, holidayDates: changed } = diff(this.snapshot, next);
      const everyoneFrom = changed.length === 0 ? null : changed.map((h) => addDays(h, -HOLIDAY_REACH_DAYS)).sort()[0]!;
      const everyoneTo = changed.length === 0 ? null : [...changed].sort().at(-1)!;
      const touched = (pid: string, date: LocalDate) =>
        people.has(`${pid}|${date}`) || (everyoneFrom !== null && date >= everyoneFrom && date <= everyoneTo!);
      const dates = [...[...people].map((p) => p.split('|')[1] as LocalDate), ...(everyoneFrom ? [everyoneFrom, everyoneTo!] : [])];
      if (dates.length > 0) {
        dates.sort();
        const from = dates[0]! < range.from ? range.from : dates[0]!;
        await refreshRecords(ctx, { from, to: dates.at(-1)!, only: touched }, now);
      }
    }
    this.snapshot = next;
    await this.linkConversations();
  }

  /**
   * Gắn `personnelId` cho conversation theo UPN, cho người cài app trước khi HR nhập hoặc sửa email
   * (p1-decisions J). Chỉ gắn khi tìm được người `Active` khớp UPN; không xóa liên kết cũ.
   */
  private async linkConversations(): Promise<void> {
    const [employees, conversations] = await Promise.all([this.ctx.employees.list(), this.ctx.botState.listConversations()]);
    for (const c of conversations) {
      const match = employees.find((e) => e.active && sameEmail(e.email, c.upn));
      if (match === undefined || match.personnelId === c.personnelId) continue;
      // Đọc lại ngay trước khi ghi: người đó có thể vừa cài lại app (reference mới) sau lượt đọc danh sách.
      const current = await this.ctx.botState.getConversation(c.aadObjectId);
      const fresh = current && employees.find((e) => e.active && sameEmail(e.email, current.upn));
      if (!current || !fresh || current.personnelId === fresh.personnelId) continue;
      await this.ctx.botState.upsertConversation({
        aadObjectId: current.aadObjectId,
        upn: current.upn,
        personnelId: fresh.personnelId,
        conversationId: current.conversationId,
        reference: current.reference,
      });
      this.ctx.logger.info('Đã gắn conversation với nhân viên theo UPN', { aadObjectId: c.aadObjectId, personnelId: match.personnelId });
    }
  }
}
