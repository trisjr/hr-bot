// Chốt công tháng (design mục 12, Q15, p1-decisions B14, J).
import { ExportNameConflictError } from '../shared/ports/export-store.js';
import { cardKey, type CardIntent, type CardTarget } from '../shared/ports/card-sender.js';
import { monthLabel } from './schedule.js';
import { sendAdminAlert, sendOnce } from './send.js';
import type { JobContext, RunMode, Slot } from './types.js';

/**
 * Xuất bảng công tháng `slot.month` rồi gửi `EXPORT_READY` vào group Admin. `workDate` của thẻ ghim bằng ngày
 * chốt. Tra nhật ký trước khi xuất: `Đã gửi` thì bỏ qua; đã có dòng nhật ký mang link (gửi dở) thì gửi lại link
 * đó, không xuất file mới. Trùng tên file thì báo Admin và không thử lại ngay. Lỗi khác ném ra để slot thử lại.
 * Trả `false` khi thẻ còn `Đang gửi` mới (slot chạy lại sau).
 */
export async function closeMonth(
  ctx: JobContext,
  slot: Slot,
  mode: RunMode,
  rescan: () => Promise<void>,
): Promise<boolean> {
  if (slot.month === null) throw new Error(`Slot ${slot.id} thiếu tháng`);
  const month = slot.month;
  const label = monthLabel(month);
  const target: CardTarget = { kind: 'conversation', conversationId: ctx.config.reports.adminConversationId };
  const keyIntent: CardIntent = { kind: 'EXPORT_READY', workDate: slot.workDate, month: label, url: '' };
  const existing = await ctx.botState.getCard(cardKey(target, keyIntent));
  if (existing?.status === 'Đã gửi') return true;

  let url = existing?.intent.kind === 'EXPORT_READY' && existing.intent.url !== '' ? existing.intent.url : null;
  if (url === null) {
    // Quét lại nghỉ phép, ngày lễ trước khi chốt (design mục 5).
    await rescan();
    try {
      url = (await ctx.exporter.export(month, ctx.clock.now())).url;
    } catch (e) {
      if (!(e instanceof ExportNameConflictError)) throw e;
      ctx.logger.error('Chốt công tháng trùng tên file', { month: label, fileName: e.fileName });
      await sendAdminAlert(
        ctx,
        { workDate: slot.workDate, mode, now: ctx.clock.now() },
        `MONTH-CLOSE-CONFLICT-${month.year}-${month.month}`,
        `Chốt công tháng ${label} lỗi: ${e.message}. Bot không thử lại; dùng /xuatcong ${label} để xuất lại.`,
      );
      return true;
    }
  }
  const result = await sendOnce(ctx, { label: slot.id, workDate: slot.workDate, mode, now: ctx.clock.now() }, [
    { target, intent: { ...keyIntent, url } },
  ]);
  return result.deferred.length === 0;
}
