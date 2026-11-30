// `tick`, `bootstrap`, thử lại, hạn mỗi slot, hàng đợi riêng cho `rescan` (Q2, Q5–Q7, Q9, Q13, quyết định 4A).
import { KeyedQueue } from '../shared/keyed-queue.js';
import { cardKey } from '../shared/ports/card-sender.js';
import { addDays, localDateOf, type LocalDate } from '../shared/time.js';
import { alertLogworkErrors, explanationItems, otCardItems, punchCardItems } from './cards.js';
import { closeMonth } from './month-close.js';
import { refreshLogwork, refreshRecords } from './refresh.js';
import { reportItems, type ReportPlan } from './reports.js';
import { Rescanner } from './rescan.js';
import { candidateSlots, daysDueAt, holidayWindow, isDue, isLastWorkingDayOfWeek, LOOKBACK_DAYS } from './schedule.js';
import { clip, loadCardLog, recipientOf, sendAdminAlert, sendOnce, shortHash, type SendItem } from './send.js';
import type { JobContext, JobDeps, Jobs, RunMode, Slot, SlotKind } from './types.js';

export interface SchedulerOptions {
  /** Nhịp `tick` của `start()`; ≤ 30 giây là cơ sở của "đúng giờ" (Q2). */
  tickIntervalMs: number;
  /** Hạn mỗi lần chạy slot; quá hạn tính là lỗi và không chặn slot sau (Q6). */
  slotTimeoutMs: number;
  /** Số lần chạy lỗi tối đa của một slot rồi dừng và báo Admin (Q6). */
  maxAttempts: number;
  /** Vòng quét nghỉ phép, ngày lễ (design mục 5). */
  roundIntervalMs: number;
}

export const DEFAULT_SCHEDULER_OPTIONS: SchedulerOptions = {
  tickIntervalMs: 30_000,
  slotTimeoutMs: 5 * 60_000,
  maxAttempts: 5,
  roundIntervalMs: 5 * 60_000,
};

const QUEUE_KEY = 'jobs';
const RESCAN_QUEUE_KEY = 'rescan';

const SLOT_NAMES: Record<SlotKind, string> = {
  DEADLINE_1000: 'qua hạn giải trình 10:00',
  CHECK_IN_AM: 'thẻ Check-in sáng',
  CHECK_OUT_AM: 'thẻ Check-out sáng',
  CHECK_IN_PM: 'thẻ Check-in chiều',
  CHECK_OUT_PM: 'thẻ Check-out chiều',
  CHAIN_1800: 'báo cáo 18:00',
  CHAIN_1815: 'báo cáo 18:15',
  END_OF_DAY: 'việc 23:59',
  OT_IN: 'thẻ OT In',
  OT_OUT: 'thẻ OT Out',
  MONTH_CLOSE: 'chốt công tháng',
};

function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  // Việc quá hạn vẫn chạy tiếp ở nền (idempotent nhờ nhật ký thẻ); chặn lỗi muộn của nó thành unhandled.
  void work.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} quá hạn ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** `createJobs` với tham số chỉnh được cho test. */
export function createScheduler(deps: JobDeps, options: SchedulerOptions = DEFAULT_SCHEDULER_OPTIONS): Jobs {
  const queue = new KeyedQueue();
  /** Slot process này đã chạy xong hoặc đã bỏ sau `maxAttempts` lần lỗi. */
  const ran = new Set<string>();
  const attempts = new Map<string, number>();
  let lastRoundAt: Date | null = null;
  let pendingTick: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const ctx: JobContext = { ...deps, rescanLeaves: () => jobs.rescanLeaves() };
  const rescanner = new Rescanner(ctx);
  const runRescan = (full: boolean) => queue.run(RESCAN_QUEUE_KEY, () => rescanner.rescan({ full }));
  const { goLiveDate } = deps.config;

  /** Cache lỗi thì vẫn chạy tiếp trên cache cũ: thẻ đúng giờ quan trọng hơn dữ liệu mới vài phút. */
  async function refreshCacheSafe(): Promise<void> {
    try {
      await deps.refreshCache();
    } catch (e) {
      deps.logger.error('Làm mới cache lỗi, dùng dữ liệu cũ', { error: String(e) });
    }
  }

  async function holidaysAround(now: Date): Promise<LocalDate[]> {
    const w = holidayWindow(now);
    return (await deps.holidays.listInRange(w.from, w.to)).map((h) => h.date);
  }

  async function loadSchedule(now: Date): Promise<Slot[]> {
    const holidays = await holidaysAround(now);
    const today = localDateOf(now);
    // Đơn OT chỉ sinh slot ở ngày không làm việc; ngày làm việc không cần đọc `HR_Requests`.
    const requestsToday = deps.rules.isWorkingDay(today, holidays) ? [] : await deps.requests.listInRange(today, today);
    return candidateSlots({ now, holidays, shifts: deps.config.shifts, goLiveDate, requestsToday, rules: deps.rules });
  }

  async function reportPlans(slot: Slot): Promise<ReportPlan[]> {
    const holidays = (await deps.holidays.listInRange(slot.workDate, addDays(slot.workDate, 7))).map((h) => h.date);
    const weekEnd = isLastWorkingDayOfWeek(slot.workDate, holidays, deps.rules);
    if (slot.kind === 'CHAIN_1800') {
      return [{ period: 'Ngày', role: 'Admin' }, { period: 'Ngày', role: 'Head' }, ...(weekEnd ? [{ period: 'Tuần', role: 'Head' } as const] : [])];
    }
    return [
      { period: 'Ngày', role: 'CEO' },
      ...(weekEnd ? ([{ period: 'Tuần', role: 'Admin' }, { period: 'Tuần', role: 'CEO' }] as const) : []),
    ];
  }

  /** Thẻ của slot, tính được mà không đọc ClickUp hay dựng báo cáo; dùng cho cả gửi lẫn phát hiện lỡ khung. */
  async function plannedItems(slot: Slot): Promise<SendItem[]> {
    const d = slot.workDate;
    switch (slot.kind) {
      case 'CHECK_IN_AM':
        return punchCardItems(ctx, d, 'CHECK_IN', 'Sáng');
      case 'CHECK_OUT_AM':
        return punchCardItems(ctx, d, 'CHECK_OUT', 'Sáng');
      case 'CHECK_IN_PM':
        return punchCardItems(ctx, d, 'CHECK_IN', 'Chiều');
      case 'CHECK_OUT_PM':
        return punchCardItems(ctx, d, 'CHECK_OUT', 'Chiều');
      case 'CHAIN_1800':
      case 'CHAIN_1815':
        return reportItems(ctx, d, await reportPlans(slot));
      case 'OT_IN':
      case 'OT_OUT':
        return otCardItems(ctx, slot);
      default:
        return [];
    }
  }

  /** Thẻ giải trình đọc từ bản ghi đã làm mới, nên không nằm trong `plannedItems`. */
  const explains = (slot: Slot) => slot.kind === 'CHAIN_1800' || slot.kind === 'END_OF_DAY';

  /**
   * Chạy một slot. Trả `false` khi còn thẻ `Đang gửi` mới bị hoãn (Q5): slot chưa xong, `tick` sau chạy lại,
   * và sau 2 phút thẻ đó được gửi lại. Nhờ vậy một lượt gửi bị treo không làm mất thẻ.
   */
  async function runSlot(slot: Slot, mode: RunMode): Promise<boolean> {
    const now = deps.clock.now();
    const d = slot.workDate;
    const run = { label: slot.id, workDate: d, mode, now };
    let deferred = 0;
    const send = async (items: SendItem[]) => {
      deferred += (await sendOnce(ctx, run, items)).deferred.length;
    };
    const refreshDay = () => refreshRecords(ctx, { from: d, to: d }, now);
    switch (slot.kind) {
      case 'CHECK_IN_AM':
      case 'OT_IN':
      case 'OT_OUT':
        await refreshCacheSafe();
        await send(await plannedItems(slot));
        break;
      case 'CHECK_OUT_AM':
      case 'CHECK_IN_PM':
      case 'CHECK_OUT_PM':
        // Mốc vừa đóng: tạo, làm mới bản ghi trước khi gửi thẻ (p1-decisions J).
        await refreshCacheSafe();
        await refreshDay();
        await send(await plannedItems(slot));
        break;
      case 'CHAIN_1800':
        await runRescan(false);
        await refreshDay();
        await refreshLogwork(ctx, d, now);
        await alertLogworkErrors(ctx, run, d);
        // Thẻ giải trình rồi báo cáo, trong một lượt gửi: nhật ký thẻ đọc một lần cho cả slot.
        await send([...(await explanationItems(ctx, d, { noLogwork: true })), ...(await plannedItems(slot))]);
        break;
      case 'CHAIN_1815':
        await runRescan(false);
        await send(await plannedItems(slot));
        break;
      case 'END_OF_DAY':
        await refreshCacheSafe();
        await refreshDay();
        await refreshLogwork(ctx, d, now);
        await send(await explanationItems(ctx, d, { noLogwork: true }));
        break;
      case 'DEADLINE_1000': {
        const holidays = (await deps.holidays.listInRange(addDays(d, -31), addDays(d, 31))).map((h) => h.date);
        const days = daysDueAt(d, holidays, goLiveDate, deps.rules);
        if (days.length > 0) await refreshRecords(ctx, { from: days[0]!, to: days.at(-1)! }, now);
        break;
      }
      case 'MONTH_CLOSE':
        return closeMonth(ctx, slot, mode, () => runRescan(false));
    }
    return deferred === 0;
  }

  async function loadScheduleSafe(now: Date): Promise<Slot[]> {
    try {
      return await loadSchedule(now);
    } catch (e) {
      deps.logger.error('Không đọc được lịch slot', { error: String(e) });
      return [];
    }
  }

  async function runDueSlots(slots: Slot[], now: Date, mode: RunMode): Promise<void> {
    for (const slot of slots) {
      if (ran.has(slot.id) || !isDue(slot, now)) continue;
      try {
        if (await withTimeout(runSlot(slot, mode), options.slotTimeoutMs, slot.id)) ran.add(slot.id);
        attempts.delete(slot.id);
      } catch (e) {
        const n = (attempts.get(slot.id) ?? 0) + 1;
        attempts.set(slot.id, n);
        deps.logger.error('Slot lỗi', { slot: slot.id, attempt: n, error: String(e) });
        if (n >= options.maxAttempts) {
          ran.add(slot.id);
          await sendAdminAlert(
            ctx,
            { workDate: slot.workDate, mode, now: deps.clock.now() },
            `SLOT-FAILED-${slot.id}`,
            `Bot đã thử ${n} lần mà không chạy được ${SLOT_NAMES[slot.kind]} (${slot.id}). Lỗi cuối: ${clip(String(e), 1000)}`,
          );
        }
      }
    }
  }

  /** Mốc `updatedAt` mới nhất của conversation đã xét ở `resendAfterInstall`. */
  let conversationWatermark = 0;

  /**
   * Q22: thẻ `Lỗi` được gửi lại khi conversation của người nhận được lưu sau lần lỗi (người cài app trễ), chỉ
   * trong slot còn mở. Slot đã chạy xong nên phải xét riêng; chỉ xét khi có conversation mới được lưu.
   */
  async function resendAfterInstall(slots: Slot[], now: Date): Promise<void> {
    const conversations = await deps.botState.listConversations();
    const newest = Math.max(0, ...conversations.map((c) => c.updatedAt.getTime()));
    if (newest <= conversationWatermark) return;
    for (const slot of slots) {
      if (!ran.has(slot.id) || !isDue(slot, now)) continue;
      const items = [...(await plannedItems(slot)), ...(explains(slot) ? await explanationItems(ctx, slot.workDate, { noLogwork: true }) : [])];
      const log = await loadCardLog(ctx, items.map((i) => i.intent.workDate));
      const failed = items.filter((i) => log.get(cardKey(i.target, i.intent))?.status === 'Lỗi');
      if (failed.length > 0) await sendOnce(ctx, { label: slot.id, workDate: slot.workDate, mode: 'tick', now }, failed);
    }
    // Chỉ dời mốc khi xét xong: lỗi giữa chừng thì tick sau xét lại.
    conversationWatermark = newest;
  }

  /** Ngày làm việc gần nhất trước `date`, trong `LOOKBACK_DAYS` ngày. */
  function previousWorkingDay(date: LocalDate, holidays: LocalDate[]): LocalDate | null {
    for (let back = 1; back <= LOOKBACK_DAYS; back++) {
      const d = addDays(date, -back);
      if (deps.rules.isWorkingDay(d, holidays)) return d;
    }
    return null;
  }

  /**
   * Q9: slot thẻ, báo cáo của hôm nay và của ngày làm việc liền trước (bot chết từ chiều tới sáng hôm sau) đã quá
   * `until` mà nhật ký thiếu thẻ của người phải nhận thì báo Admin một lần, không gửi bù. Thẻ `Lỗi` không tính:
   * đã được báo lúc gửi lỗi (Q8). Thẻ giải trình không tính: 23:59 gửi lại mọi ca còn `Chờ giải trình` và mở
   * tới hạn giải trình.
   */
  async function alertMissedWindows(now: Date): Promise<void> {
    const today = localDateOf(now);
    const previous = previousWorkingDay(today, await holidaysAround(now));
    const days = new Set<LocalDate>(previous === null ? [today] : [today, previous]);
    const past = (await loadSchedule(now)).filter((s) => days.has(s.workDate) && s.until.getTime() <= now.getTime());
    const planned = (await Promise.all(past.map(async (slot) => (await plannedItems(slot)).map((item) => ({ slot, item }))))).flat();
    if (planned.length === 0) return;
    const log = await loadCardLog(ctx, planned.map((p) => p.item.intent.workDate));
    const missed = planned.filter(({ item }) => {
      const status = log.get(cardKey(item.target, item.intent))?.status;
      return status === undefined || status === 'Đang gửi';
    });
    if (missed.length === 0) return;
    const bySlot = new Map<Slot, string[]>();
    for (const { slot, item } of missed) bySlot.set(slot, [...(bySlot.get(slot) ?? []), recipientOf(item.target)]);
    const lines = [...bySlot].map(([slot, who]) => `- ${SLOT_NAMES[slot.kind]} (${slot.id}): ${who.join(', ')}`);
    await sendAdminAlert(
      ctx,
      { workDate: today, mode: 'bootstrap', now },
      `MISSED-${shortHash(missed.map(({ item }) => cardKey(item.target, item.intent)))}`,
      ['Bot không chạy trong các khung sau, đã lỡ, không gửi bù được:', ...lines].join('\n'),
    );
  }

  /** Vòng 5 phút: làm mới cache, quét nghỉ phép, ngày lễ, tính lại, gắn conversation theo UPN. */
  async function maybeRound(): Promise<void> {
    const now = deps.clock.now();
    if (lastRoundAt !== null && now.getTime() - lastRoundAt.getTime() < options.roundIntervalMs) return;
    lastRoundAt = now;
    try {
      await runRescan(false);
    } catch (e) {
      deps.logger.error('Vòng quét nghỉ phép lỗi, giữ snapshot cũ', { error: String(e) });
    }
  }

  const jobs: Jobs = {
    tick() {
      if (pendingTick) return pendingTick;
      pendingTick = queue
        .run(QUEUE_KEY, async () => {
          const now = deps.clock.now();
          const slots = await loadScheduleSafe(now);
          await runDueSlots(slots, now, 'tick');
          try {
            await resendAfterInstall(slots, now);
          } catch (e) {
            deps.logger.error('Gửi lại thẻ lỗi sau khi cài app lỗi', { error: String(e) });
          }
          await maybeRound();
        })
        .finally(() => {
          pendingTick = null;
        });
      return pendingTick;
    },
    bootstrap() {
      return queue.run(QUEUE_KEY, async () => {
        await refreshCacheSafe();
        try {
          await alertMissedWindows(deps.clock.now());
        } catch (e) {
          deps.logger.error('Không kiểm được khung đã lỡ', { error: String(e) });
        }
        // Gửi bù thẻ trước, tính lại sau: thẻ không phụ thuộc bản ghi (Q13).
        const now = deps.clock.now();
        await runDueSlots(await loadScheduleSafe(now), now, 'bootstrap');
        lastRoundAt = deps.clock.now();
        try {
          await runRescan(true);
        } catch (e) {
          lastRoundAt = null;
          deps.logger.error('Tính lại khoảng ngày còn mở lỗi', { error: String(e) });
        }
      });
    },
    rescanLeaves: () => runRescan(false),
    start() {
      if (timer !== null) return;
      timer = setInterval(() => {
        jobs.tick().catch((e: unknown) => deps.logger.error('tick lỗi', { error: String(e) }));
      }, options.tickIntervalMs);
    },
    async stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      await Promise.all([
        queue.run(QUEUE_KEY, () => Promise.resolve()),
        queue.run(RESCAN_QUEUE_KEY, () => Promise.resolve()),
      ]);
    },
  };
  return jobs;
}
