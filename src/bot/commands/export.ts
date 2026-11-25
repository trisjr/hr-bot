import { renderExportReady } from '../../cards/report-card.js';
import { KeyedQueue } from '../../shared/keyed-queue.js';
import type { Employee } from '../../shared/model/employee.js';
import { localDateOf } from '../../shared/time.js';
import type { BotDeps, Reply } from '../deps.js';

/** Hai lượt `/xuatcong` cùng tháng chạy lần lượt (design mục 9). */
const exportQueue = new KeyedQueue();

const pad = (n: number) => String(n).padStart(2, '0');

/** `''` là tháng hiện tại theo giờ VN; nhận `MM/YYYY` hoặc `M/YYYY`. */
export function parseMonthArg(args: string, now: Date): { year: number; month: number } | null {
  const trimmed = args.trim();
  if (trimmed === '') {
    const [y, m] = localDateOf(now).split('-').map(Number);
    return { year: y!, month: m! };
  }
  const match = /^(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (!match) return null;
  const month = Number(match[1]);
  const year = Number(match[2]);
  return month >= 1 && month <= 12 ? { year, month } : null;
}

export async function runExport(deps: BotDeps, actor: Employee, args: string, reply: Reply): Promise<void> {
  if (actor.role !== 'Admin') return reply({ text: 'Chỉ Admin dùng được /xuatcong.' });
  const month = parseMonthArg(args, deps.clock.now());
  if (month === null) return reply({ text: 'Cách dùng: /xuatcong hoặc /xuatcong MM/YYYY, ví dụ /xuatcong 11/2026.' });
  const label = `${pad(month.month)}/${month.year}`;

  await reply({ text: `Đang tạo bảng công tháng ${label}…` });
  try {
    const file = await exportQueue.run(label, async () => {
      // Quét lại nghỉ phép, ngày lễ trước khi xuất (B15).
      await deps.rescanLeaves();
      // Đọc giờ trong hàng đợi: lượt sau có tên file khác lượt trước.
      return deps.exporter.export(month, deps.clock.now());
    });
    await reply({ card: renderExportReady(label, file.url) });
  } catch (e) {
    deps.logger.error('Xuất bảng công lỗi', { month: label, error: String(e) });
    await reply({ text: `Không tạo được bảng công tháng ${label}. Lỗi: ${String(e)}` });
  }
}
