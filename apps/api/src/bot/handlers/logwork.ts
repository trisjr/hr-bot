import { recordIdOf } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import type { DailyLogwork, LogworkLine } from '../../shared/ports/logwork.js';
import { instantAt, type LocalDate } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import type { BotDeps } from '../deps.js';
import { viewResult, type ActionResult, type CheckOutView } from '../view.js';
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

/**
 * `[Kiểm tra lại]` trên thẻ Check-out chiều: dựng lại thẻ, không ghi bản ghi. Chỉ đọc lại ClickUp
 * trước 18:00; từ 18:00 thẻ không hiện logwork nên không đọc (design mục 8).
 */
export async function handleRecheckLogwork(
  deps: BotDeps,
  actor: Employee,
  a: Extract<ActionData, { verb: 'recheckLogwork' }>,
): Promise<ActionResult> {
  const now = deps.clock.now();
  const base = { personnelId: actor.personnelId, workDate: a.workDate, shift: 'Chiều' as const };
  const checkOut = (view: Pick<CheckOutView, 'logwork' | 'state'>) =>
    viewResult({ kind: 'checkOut', view: { ...base, ...view } });
  const record = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
  const outAt = record?.outAfternoon ?? null;
  if (!isOpen(punchWindow(a.workDate, 'CHECK_OUT', 'Chiều', deps.config.shifts), now)) {
    return checkOut({ logwork: null, state: { kind: 'expired', outAt } });
  }
  const state = outAt !== null ? { kind: 'done' as const, outAt } : null;
  if (now >= instantAt(a.workDate, CHECKOUT_CHOICE_TIME)) {
    return checkOut({ logwork: null, state: state ?? { kind: 'choices' } });
  }
  const daily = await readLogwork(deps, actor, a.workDate);
  return checkOut({ logwork: daily, state: state ?? { kind: 'open' } });
}
