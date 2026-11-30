import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { explanationNotOpenText } from '../../bot/handlers/explanation.js';
import { viewOfIntent } from '../../bot/views.js';
import { explanationOpensAt } from '../../bot/windows.js';
import type { ShiftName } from '../../shared/model/attendance.js';
import { addDays, parseLocalDate, type LocalDate } from '../../shared/time.js';
import type { SiteDeps } from '../deps.js';
import { renderView } from '../render/view.js';
import type { Viewer } from '../viewer.js';

const HOLIDAY_LOOKAHEAD_DAYS = 31;

function parseParams(date: string, type: string, shift: string | undefined): { workDate: LocalDate; requestType: 'MISSING_PUNCH' | 'NO_LOGWORK'; shift: ShiftName | null } | null {
  let workDate: LocalDate;
  try {
    workDate = parseLocalDate(date);
  } catch {
    return null;
  }
  if (type === 'NO_LOGWORK' && shift === undefined) return { workDate, requestType: type, shift: null };
  if (type === 'MISSING_PUNCH' && (shift === 'Sáng' || shift === 'Chiều')) return { workDate, requestType: type, shift };
  return null;
}

/** Trang giải trình; `null` khi tham số sai (404). View luôn tính cho chính người xem, URL không chọn người khác. */
export async function explanationHtml(
  deps: SiteDeps,
  viewer: Viewer,
  params: { date: string; type: string; shift: string | undefined },
  returnTo: string,
): Promise<HtmlEscapedString | null> {
  const parsed = parseParams(params.date, params.type, params.shift);
  if (parsed === null) return null;
  if (viewer.employee === null) return html`<p>Chưa nhận ra bạn, liên hệ HR.</p>`;
  if (deps.clock.now() < explanationOpensAt(parsed.workDate)) {
    return html`<section class="block"><p>${explanationNotOpenText(parsed.workDate)}</p></section>`;
  }
  const holidays = await deps.holidays.listInRange(parsed.workDate, addDays(parsed.workDate, HOLIDAY_LOOKAHEAD_DAYS));
  const deadline = deps.rules.explanationDeadline(
    parsed.workDate,
    holidays.map((h) => h.date),
  );
  const view = await viewOfIntent(
    deps,
    viewer.employee.personnelId,
    { kind: 'EXPLANATION', workDate: parsed.workDate, requestType: parsed.requestType, shift: parsed.shift, deadline },
    deps.clock.now(),
  );
  return renderView(view, returnTo);
}
