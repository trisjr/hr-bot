import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { CHECKOUT_CHOICE_TIME, punchWindow } from '../../bot/windows.js';
import type { View } from '../../bot/view.js';
import { viewOfIntent } from '../../bot/views.js';
import { pendingExplanations } from '../../jobs/cards.js';
import { isOnLeave, isScheduled } from '../../jobs/recipients.js';
import { linkFor } from '../../notify/notification-card.js';
import { formatDate, formatTime } from '../../shared/format.js';
import { recordIdOf, type ShiftName } from '../../shared/model/attendance.js';
import type { Employee } from '../../shared/model/employee.js';
import { addDays, instantAt, localDateOf } from '../../shared/time.js';
import type { SiteDeps } from '../deps.js';
import { pendingForViewer } from '../pending.js';
import { renderView } from '../render/view.js';
import type { Viewer } from '../viewer.js';

export interface TodoItem {
  text: string;
  href: string;
}

const SHIFTS: ShiftName[] = ['Sáng', 'Chiều'];
const EXPLANATION_LOOKBACK_DAYS = 14;
const NO_SHIFT = 'Hôm nay bạn không có ca chấm công.';

const shortDate = (date: Parameters<typeof formatDate>[0]) => formatDate(date).slice(0, 5);

/** Các khối chấm công hôm nay, việc giải trình còn nợ và số đơn chờ duyệt của `employee` tại `now`. */
export async function todayPage(
  deps: SiteDeps,
  employee: Employee,
  now: Date,
): Promise<{ punches: View[]; todo: TodoItem[]; pendingCount: number }> {
  const today = localDateOf(now);
  const { goLiveDate } = deps.config;
  const from = addDays(today, -EXPLANATION_LOOKBACK_DAYS) < goLiveDate ? goLiveDate : addDays(today, -EXPLANATION_LOOKBACK_DAYS);
  const [holidays, leaves, records, pending] = await Promise.all([
    deps.holidays.listInRange(from, addDays(today, 31)),
    deps.leaves.listInRange(today, today),
    deps.attendance.listInRange(from, today),
    pendingForViewer(deps, employee, today),
  ]);
  const holidayDates = holidays.map((h) => h.date).sort();
  const pid = employee.personnelId;

  const punches: View[] = [];
  if (isScheduled(employee, today, goLiveDate) && deps.rules.isWorkingDay(today, holidayDates)) {
    for (const shift of SHIFTS) {
      if (isOnLeave(leaves, pid, today, shift)) continue;
      punches.push(await viewOfIntent(deps, pid, { kind: 'CHECK_IN', workDate: today, shift }, now));
      punches.push(await viewOfIntent(deps, pid, { kind: 'CHECK_OUT', workDate: today, shift, logwork: null }, now));
    }
  }

  const byId = new Map(records.map((r) => [r.recordId, r]));
  const todo: TodoItem[] = [];
  for (let date = from; date <= today; date = addDays(date, 1)) {
    const record = byId.get(recordIdOf(date, pid));
    if (record === undefined || !isScheduled(employee, date, goLiveDate)) continue;
    // NO_LOGWORK chỉ chốt sau 18:00; trước đó người dùng còn thời gian ghi logwork.
    const noLogwork = date < today || now >= instantAt(date, CHECKOUT_CHOICE_TIME);
    const deadline = deps.rules.explanationDeadline(date, holidayDates);
    for (const { requestType, shift } of pendingExplanations(record, { noLogwork })) {
      const intent = { kind: 'EXPLANATION' as const, workDate: date, requestType, shift, deadline };
      const view = await viewOfIntent(deps, pid, intent, now);
      if (view.kind !== 'explanation' || view.view.state.kind !== 'open') continue;
      const what =
        shift === null ? `logwork ngày ${shortDate(date)}` : `mốc ca ${shift.toLowerCase()} ${shortDate(date)}`;
      const due = `${formatTime(deadline)} ${shortDate(localDateOf(deadline))}`;
      todo.push({ text: `Giải trình thiếu ${what}, hạn ${due}`, href: linkFor(intent, '') });
    }
  }
  return { punches, todo, pendingCount: pending.length };
}

/** Khung chưa mở thì chỉ hiện tiêu đề và giờ mở, không có nút (spec mục 6.2); `viewOfIntent` coi mọi lúc trước `end` là `open`. */
function renderPunch(deps: SiteDeps, v: View, now: Date): HtmlEscapedString | Promise<HtmlEscapedString> {
  if ((v.kind === 'checkIn' || v.kind === 'checkOut') && v.view.state.kind === 'open') {
    const card = v.kind === 'checkIn' ? 'CHECK_IN' : 'CHECK_OUT';
    const { start } = punchWindow(v.view.workDate, card, v.view.shift, deps.config.shifts);
    if (now < start) {
      const title = `${card === 'CHECK_IN' ? 'Check-in' : 'Check-out'} ${v.view.shift.toLowerCase()}`;
      return html`<section class="block">
        <h2>${title}</h2>
        <p class="subtle">Mở lúc ${formatTime(start)}</p>
      </section>`;
    }
  }
  return renderView(v, '/');
}

/** Nội dung trang Hôm nay của người xem; người không nhận ra thấy lời nhắn liên hệ HR (owner thấy link báo cáo). */
export async function todayHtml(deps: SiteDeps, viewer: Viewer): Promise<HtmlEscapedString> {
  const now = deps.clock.now();
  if (viewer.employee === null) {
    if (viewer.isOwner) {
      const href = `/bao-cao/ngay/${localDateOf(now)}`;
      return html`<p><a href="${href}">Báo cáo hôm nay</a></p>`;
    }
    return html`<p>Chưa nhận ra bạn, liên hệ HR.</p>`;
  }
  const page = await todayPage(deps, viewer.employee, now);
  return html`${page.pendingCount > 0 ? html`<p><a href="/duyet">Duyệt đơn (${page.pendingCount})</a></p>` : ''}
    ${page.punches.length === 0 ? html`<p>${NO_SHIFT}</p>` : page.punches.map((v) => renderPunch(deps, v, now))}
    ${page.todo.length > 0
      ? html`<section class="block">
          <h2>Việc cần làm</h2>
          <ul>
            ${page.todo.map((t) => html`<li><a href="${t.href}">${t.text}</a></li>`)}
          </ul>
        </section>`
      : ''}`;
}
