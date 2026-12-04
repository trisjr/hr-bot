import { isScheduled } from '../../jobs/recipients.js';
import { monthClosesAt, monthOf } from '../../jobs/schedule.js';
import { KeyedQueue } from '../../shared/keyed-queue.js';
import { recordIdOf } from '../../shared/model/attendance.js';
import { logworkApplies, type Employee } from '../../shared/model/employee.js';
import { activeCategoryNames, logworkEnteredOnSite } from '../../shared/model/logwork.js';
import { isOpenRequest, requestIdOf, type RequestStatus } from '../../shared/model/request.js';
import type { AttendanceRules } from '../../shared/ports/attendance-rules.js';
import type { DailyLogwork, LogworkLine } from '../../shared/ports/logwork.js';
import { instantAt, localDateOf, type LocalDate } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import { alertAdmin, writeDay } from '../day-write.js';
import { notice, type BotDeps } from '../deps.js';
import { emptyRecord } from '../punches.js';
import { viewResult, type ActionResult, type CheckOutView } from '../view.js';
import { logworkEditorOf, viewOfIntent } from '../views.js';
import { isOpen, LOGWORK_SHOWN_UNTIL, punchWindow } from '../windows.js';
import { appendStatusLog, groupCardIntent, updateGroupCard } from './approval.js';

/**
 * Đọc logwork trong ngày. `null`: logwork không áp dụng cho người đó (`logworkApplies`).
 * Source lỗi thì trả `Lỗi đọc`; Admin được báo gộp lúc 18:00 bởi jobs (G4), handler không báo.
 */
export async function readLogwork(deps: BotDeps, employee: Employee, workDate: LocalDate): Promise<DailyLogwork | null> {
  if (!logworkApplies(employee)) return null;
  try {
    return await deps.logwork.getDailyLogwork(employee, workDate);
  } catch (e) {
    deps.logger.error('Không đọc được logwork', { personnelId: employee.personnelId, workDate, error: String(e) });
    return { status: 'Lỗi đọc', lines: [], error: String(e) };
  }
}

/** Nội dung cột `ClickUpTasks`. */
export function formatLogworkLines(lines: LogworkLine[]): string {
  return lines
    .map((l) => `${l.time === null ? '' : `[${l.time}] `}${l.category} — ${l.content} (Status: ${l.status})`)
    .join('\n');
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
  const editor = await logworkEditorOf(deps, actor, a.workDate, 'Chiều');
  const checkOut = (view: Pick<CheckOutView, 'logwork' | 'state'>) =>
    viewResult({ kind: 'checkOut', view: { ...base, ...view, logworkEditor: editor } });
  const record = await deps.attendance.get(recordIdOf(a.workDate, actor.personnelId));
  const outAt = record?.outAfternoon ?? null;
  if (!isOpen(punchWindow(a.workDate, 'CHECK_OUT', 'Chiều', deps.config.shifts), now)) {
    return checkOut({ logwork: null, state: { kind: 'expired', outAt } });
  }
  const state = outAt !== null ? { kind: 'done' as const, outAt } : { kind: 'open' as const };
  // Có khối nhập logwork thì màn không hiện kết quả ClickUp nên không đọc lại.
  if (editor !== null || now >= instantAt(a.workDate, LOGWORK_SHOWN_UNTIL)) return checkOut({ logwork: null, state });
  const daily = await readLogwork(deps, actor, a.workDate);
  return checkOut({ logwork: daily, state });
}

type LogworkWrite = Extract<ActionData, { verb: 'addLogwork' | 'editLogwork' | 'deleteLogwork' }>;

/** Vì sao một ngày không phải ngày nhập logwork của người đó (`logworkDayBlock`). */
export type LogworkDayBlock = 'clickUp' | 'future' | 'notWorkingDay';

const DAY_BLOCKED: Record<LogworkDayBlock, string> = {
  clickUp: 'Logwork for this day is read from ClickUp.',
  future: 'You cannot log work for a future day.',
  notWorkingDay: 'This is not a working day for you.',
};

/**
 * Ngày người phải logwork nhập logwork trên site (ADR 0003, #59): từ ngày cutover, không sau hôm nay, và là ngày làm việc
 * trong phạm vi chấm công của người đó (`isScheduled`). Trang Logwork liệt kê đúng các ngày này; lượt ghi còn cần tháng
 * chưa chốt. `null`: ngày nhập được.
 */
export function logworkDayBlock(
  employee: Employee,
  workDate: LocalDate,
  c: {
    today: LocalDate;
    /** Ngày lễ phủ `workDate`. */
    holidays: LocalDate[];
    config: Pick<BotDeps['config'], 'goLiveDate' | 'logwork'>;
    rules: Pick<AttendanceRules, 'isWorkingDay'>;
  },
): LogworkDayBlock | null {
  if (!logworkEnteredOnSite(c.config.logwork.cutoverDate, workDate)) return 'clickUp';
  if (workDate > c.today) return 'future';
  if (!isScheduled(employee, workDate, c.config.goLiveDate) || !c.rules.isWorkingDay(workDate, c.holidays)) {
    return 'notWorkingDay';
  }
  return null;
}

/**
 * Lượt đọc dòng logwork rồi ghi `LogworkStatus` của một bản ghi, lần lượt theo RecordID. Ghi dòng xong mới xếp lượt
 * tính lại, nên lượt sau cùng thấy mọi dòng đã ghi trước nó. Check-out chiều đọc và ghi trong cùng hàng đợi này.
 */
export const logworkTurns = new KeyedQueue();

/** Ghi một dòng; `false` khi sửa, xóa dòng mà người đó không có vào ngày đó. */
async function writeEntry(deps: BotDeps, actor: Employee, a: LogworkWrite): Promise<boolean> {
  const key = { personnelId: actor.personnelId, workDate: a.workDate };
  switch (a.verb) {
    case 'addLogwork':
      await deps.logworkEntries.add({ ...key, category: a.category, content: a.content, status: a.status });
      return true;
    case 'editLogwork':
      return (
        (await deps.logworkEntries.update(
          { ...key, lineId: a.lineId },
          { category: a.category, content: a.content, status: a.status },
        )) !== null
      );
    case 'deleteLogwork':
      return deps.logworkEntries.remove({ ...key, lineId: a.lineId });
  }
}

/**
 * Hạng mục ghi được: hạng mục đang dùng (`LogworkCategoryRepo`), hoặc khi sửa thì hạng mục hiện tại của dòng đó dù đã
 * ngừng dùng hay đổi tên (#67). Xóa thì không kiểm tra.
 */
async function categoryAllowed(deps: BotDeps, actor: Employee, a: LogworkWrite): Promise<boolean> {
  if (a.verb === 'deleteLogwork') return true;
  const active = activeCategoryNames(await deps.logworkCategories.list());
  if (active.includes(a.category)) return true;
  if (a.verb !== 'editLogwork') return false;
  const current = (await deps.logworkEntries.listDay(actor.personnelId, a.workDate)).find((e) => e.lineId === a.lineId);
  // Dòng không còn thì để `writeEntry` báo dòng không còn, không báo sai hạng mục.
  return current === undefined || current.category === a.category;
}

/**
 * Giữ ngày thiếu logwork của người đó ngày `workDate` khớp với dòng logwork khi Admin chưa quyết (#61): việc còn mở xong
 * là "has logwork" khi ngày đó có dòng; xóa hết dòng thì việc đó mở lại để Admin quyết. Mỗi lần đổi có một dòng log và
 * thẻ trong Nhóm Admin cập nhật. Việc đã Accept, Reject thì giữ nguyên. Lỗi thì báo Admin, dòng logwork vẫn giữ.
 */
async function syncMissingLogwork(deps: BotDeps, person: Employee, workDate: LocalDate, hasLines: boolean, now: Date): Promise<void> {
  const requestId = requestIdOf('NO_LOGWORK', workDate, person.personnelId, null);
  const affected = (s: RequestStatus) => (hasLines ? isOpenRequest(s) : s === 'Đã có logwork');
  try {
    const request = await deps.requests.get(requestId);
    if (request === null || !affected(request.status)) return;
    let previous = request.status;
    let changed = false;
    // Admin quyết cùng lúc thì quyết định thắng: chỉ đổi khi việc vẫn ở trạng thái đã đọc.
    const updated = await deps.requests.mutate(requestId, (current) => {
      if (!affected(current.status)) return current;
      previous = current.status;
      changed = true;
      return hasLines
        ? { ...current, status: 'Đã có logwork', decidedBy: person.personnelId, decidedAt: now, version: current.version + 1 }
        : { ...current, status: 'Chờ duyệt', decidedBy: null, decidedAt: null, version: current.version + 1 };
    });
    if (!changed) return;
    await appendStatusLog(deps, {
      at: now,
      actor: person.personnelId,
      subject: person.personnelId,
      source: 'Có logwork',
      recordId: requestId,
      field: 'Status',
      oldValue: previous,
      newValue: updated.status,
      reason: null,
    });
    const employees = await deps.employees.list();
    const outcome = { status: hasLines ? ('Has logwork' as const) : ('Reopened' as const), by: null, at: now };
    await updateGroupCard(deps, updated, groupCardIntent(updated, employees, outcome), outcome.status, now);
  } catch (e) {
    deps.logger.error('Không cập nhật được ngày thiếu logwork sau dòng logwork', { requestId, error: String(e) });
    await alertAdmin(
      deps,
      `LOGWORK-SYNC-${requestId}-${now.getTime()}`,
      `${person.fullName} changed logwork, but updating missing logwork item ${requestId} failed: ${String(e)}`,
      now,
    );
  }
}

/**
 * Thêm, sửa, xóa dòng logwork của một ngày nhập logwork (`logworkDayBlock`) trong tháng chưa chốt, từ màn Check-out chiều
 * hay trang Logwork (ADR 0003, #59), rồi tính lại `LogworkStatus` và `ClickUpTasks` của ngày đó qua `writeDay`. Trả màn
 * Check-out chiều của ngày đó.
 */
export async function handleLogworkWrite(deps: BotDeps, actor: Employee, a: LogworkWrite): Promise<ActionResult> {
  const now = deps.clock.now();
  if (!logworkApplies(actor)) return notice('You do not need to log work.');
  const holidays = (await deps.holidays.listInRange(a.workDate, a.workDate)).map((h) => h.date);
  const blocked = logworkDayBlock(actor, a.workDate, { today: localDateOf(now), holidays, config: deps.config, rules: deps.rules });
  if (blocked !== null) return notice(DAY_BLOCKED[blocked]);
  if (now >= monthClosesAt(monthOf(a.workDate))) return notice('This month is closed. Logwork can no longer be changed.');
  if (!(await categoryAllowed(deps, actor, a))) return notice('Choose a category from the list.');
  if (!(await writeEntry(deps, actor, a))) return notice('This logwork line no longer exists.');

  await logworkTurns.run(recordIdOf(a.workDate, actor.personnelId), async () => {
    const daily = await deps.logwork.getDailyLogwork(actor, a.workDate);
    await syncMissingLogwork(deps, actor, a.workDate, daily.lines.length > 0, now);
    await writeDay(deps, {
      employee: actor,
      workDate: a.workDate,
      now,
      actor: actor.personnelId,
      reason: null,
      apply: (current, ctx) => ({
        record: {
          ...(current ?? emptyRecord(actor, a.workDate)),
          logworkStatus: deps.rules.logworkStatusOf({ employee: actor, daily, leaves: ctx.leaves, requests: ctx.requests }),
          clickUpTasks: daily.lines.length > 0 ? formatLogworkLines(daily.lines) : null,
        },
        changes: [],
      }),
    });
  });
  const intent = { kind: 'CHECK_OUT', workDate: a.workDate, shift: 'Chiều', logwork: null } as const;
  return viewResult(await viewOfIntent(deps, actor.personnelId, intent, now));
}
