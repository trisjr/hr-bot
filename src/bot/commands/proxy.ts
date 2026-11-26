import type { ActionData } from '../../cards/action-data.js';
import { formatDate, formatTime, renderNotice } from '../../cards/common.js';
import { renderProxyForm, SLOT_LABELS } from '../../cards/forms.js';
import type { Employee } from '../../shared/model/employee.js';
import { addDays, instantAt, localDateOf, parseLocalTime, type LocalDate } from '../../shared/time.js';
import { writeDay } from '../day-write.js';
import { cardResult, type BotDeps, type CardResult, type Reply } from '../deps.js';
import { applyPunch, shiftOf } from '../punches.js';

type Proxy = Extract<ActionData, { verb: 'proxy' }>;

const ADMIN_ONLY = 'Chỉ Admin dùng được /chamcongho.';
const refuse = (text: string): CardResult => ({ kind: 'message', text });

const inScope = (e: Employee, date: LocalDate) =>
  e.active && e.attendanceRequired && e.startDate <= date && (e.endDate === null || e.endDate >= date);

export async function showProxyForm(deps: BotDeps, actor: Employee, reply: Reply): Promise<void> {
  if (actor.role !== 'Admin') return reply({ text: ADMIN_ONLY });
  const now = deps.clock.now();
  const employees = (await deps.employees.list())
    .filter((e) => e.active && e.attendanceRequired)
    .sort((a, b) => a.personnelId.localeCompare(b.personnelId));
  return reply({
    card: renderProxyForm({ employees, workDate: localDateOf(now), time: parseLocalTime(formatTime(now)) }),
  });
}

function proxyWrite(deps: BotDeps, actor: Employee, a: Proxy, employee: Employee, now: Date, overwrite: boolean) {
  const at = instantAt(a.workDate, a.time);
  return writeDay(deps, {
    employee,
    workDate: a.workDate,
    now,
    actor: actor.personnelId,
    reason: a.reason.trim(),
    apply: (current) =>
      applyPunch({
        current,
        employee,
        workDate: a.workDate,
        slot: a.slot,
        at,
        trigger: 'proxy',
        overwrite,
        shifts: deps.config.shifts,
      }),
  });
}

/** `/chamcongho` (design mục 9, C13). */
export async function submitProxy(deps: BotDeps, actor: Employee, a: Proxy): Promise<CardResult> {
  const now = deps.clock.now();
  if (actor.role !== 'Admin') return refuse(ADMIN_ONLY);
  if (a.reason.trim() === '') return refuse('Lý do là bắt buộc.');
  if (a.workDate > localDateOf(now)) return refuse('Không chấm hộ cho ngày tương lai.');
  const what = `${SLOT_LABELS[a.slot]} ${a.time} ngày ${formatDate(a.workDate)}`;

  const employees = await deps.employees.list();
  if (a.mode === 'one') {
    const employee = employees.find((e) => e.personnelId === a.personnelId);
    if (!employee) return refuse('Chọn một nhân viên.');
    const { changes } = await proxyWrite(deps, actor, a, employee, now, true);
    return cardResult(
      renderNotice('Chấm công hộ', [
        changes.length > 0
          ? `Đã ghi ${what} cho ${employee.fullName} (${employee.personnelId}).`
          : `${employee.fullName} đã có đúng mốc ${what}, không đổi gì.`,
      ]),
    );
  }

  const holidays = (await deps.holidays.listInRange(a.workDate, addDays(a.workDate, 31))).map((h) => h.date);
  if (!deps.rules.isWorkingDay(a.workDate, holidays)) {
    return refuse('Chế độ toàn bộ công ty không áp cho ngày lễ và cuối tuần.');
  }
  const shift = shiftOf(a.slot);
  const leaves = await deps.leaves.listInRange(a.workDate, a.workDate);
  const onLeave = new Set(
    leaves.filter((l) => l.half === 'Cả ngày' || l.half === shift).map((l) => l.personnelId),
  );
  const targets = employees.filter((e) => inScope(e, a.workDate));
  const toWrite = targets.filter((e) => !onLeave.has(e.personnelId));
  // Mỗi người ghi độc lập: một người lỗi không làm hỏng lượt ghi của người khác.
  const results = await Promise.allSettled(toWrite.map((e) => proxyWrite(deps, actor, a, e, now, false)));
  let written = 0;
  let unchanged = 0;
  const failed: Employee[] = [];
  results.forEach((r, i) => {
    const employee = toWrite[i]!;
    if (r.status === 'rejected') {
      deps.logger.error('Chấm công hộ lỗi', { personnelId: employee.personnelId, workDate: a.workDate, error: String(r.reason) });
      failed.push(employee);
    } else if (r.value.changes.length > 0) written++;
    else unchanged++;
  });
  const lines = [
    `${what}.`,
    `Đã ghi: ${written} người.`,
    `Bỏ qua vì đã có mốc: ${unchanged} người.`,
    `Bỏ qua vì nghỉ: ${targets.length - toWrite.length} người.`,
  ];
  if (failed.length > 0) {
    const names = failed.map((e) => `${e.fullName} (${e.personnelId})`).join(', ');
    lines.push(`Lỗi, chưa ghi được: ${failed.length} người: ${names}. Chạy lại lệnh để ghi bù cho những người này.`);
  }
  return cardResult(renderNotice('Chấm công hộ toàn công ty', lines));
}
