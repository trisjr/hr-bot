import type { ActionData } from '../../cards/action-data.js';
import { renderCheckOut } from '../../cards/punch-cards.js';
import { recordIdOf } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import type { DailyLogwork, LogworkLine } from '../../shared/ports/logwork.js';
import { instantAt, type LocalDate } from '../../shared/time.js';
import { cardResult, type BotDeps, type CardResult } from '../deps.js';
import { CHECKOUT_CHOICE_TIME, isOpen, punchWindow } from '../windows.js';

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

/** `[Kiểm tra lại]` trên thẻ Check-out chiều: đọc lại ClickUp, dựng lại thẻ, không ghi bản ghi. */
export async function handleRecheckLogwork(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'recheckLogwork' }>,
): Promise<CardResult> {
  const now = deps.clock.now();
  const view = { personnelId: actor.personnelId, workDate: a.workDate, shift: 'Chiều' as const };
  if (!isOpen(punchWindow(a.workDate, 'CHECK_OUT', 'Chiều', deps.config.shifts), now)) {
    return cardResult(renderCheckOut({ ...view, logwork: null, state: { kind: 'expired' } }));
  }
  const [daily, record] = await Promise.all([
    readLogwork(deps, actor, a.workDate),
    deps.attendance.get(recordIdOf(a.workDate, actor.personnelId)),
  ]);
  const outAt = record?.outAfternoon ?? null;
  const state =
    outAt !== null
      ? { kind: 'done' as const, outAt }
      : now >= instantAt(a.workDate, CHECKOUT_CHOICE_TIME)
        ? { kind: 'choices' as const }
        : { kind: 'open' as const };
  return cardResult(renderCheckOut({ ...view, logwork: daily, state }));
}
