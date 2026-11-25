import type { Employee } from '../../shared/model/employee.js';
import type { DailyLogwork, LogworkLine } from '../../shared/ports/logwork.js';
import type { LocalDate } from '../../shared/time.js';
import type { BotDeps } from '../deps.js';

/**
 * Đọc logwork trong ngày. `null`: người đó không phải logwork hoặc chưa có ClickUp user.
 * Source lỗi thì trả `Lỗi đọc`; Admin được báo gộp lúc 18:00 bởi jobs (G4), handler không báo.
 */
export async function readLogwork(deps: BotDeps, employee: Employee, workDate: LocalDate): Promise<DailyLogwork | null> {
  if (!employee.logworkRequired || employee.clickUpUserId === null) return null;
  try {
    return await deps.logwork.getDailyLogwork(employee.clickUpUserId, workDate);
  } catch (e) {
    deps.logger.error('Không đọc được logwork', { personnelId: employee.personnelId, workDate, error: String(e) });
    return { status: 'Lỗi đọc', lines: [], error: String(e) };
  }
}

/** Nội dung cột `ClickUpTasks`. */
export function formatLogworkLines(lines: LogworkLine[]): string {
  return lines.map((l) => `[${l.time}] ${l.category} — ${l.content} (Status: ${l.status})`).join('\n');
}
