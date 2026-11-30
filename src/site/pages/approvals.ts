import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { canDecide } from '../../bot/handlers/approval.js';
import { weekRequestsOf } from '../../bot/handlers/late.js';
import { REQUEST_TITLE } from '../../bot/labels.js';
import { viewOfIntent } from '../../bot/views.js';
import { formatDate } from '../../shared/format.js';
import { localDateOf } from '../../shared/time.js';
import type { SiteDeps } from '../deps.js';
import { pendingForViewer } from '../pending.js';
import { renderView } from '../render/view.js';
import type { Viewer } from '../viewer.js';

const NO_PENDING = 'Không có đơn chờ bạn duyệt.';

/** Danh sách đơn `Chờ duyệt` của người xem, theo `pendingForViewer`. */
export async function approvalListHtml(deps: SiteDeps, viewer: Viewer): Promise<HtmlEscapedString> {
  if (viewer.employee === null) return html`<p>Chưa nhận ra bạn, liên hệ HR.</p>`;
  const now = deps.clock.now();
  const [pending, employees] = await Promise.all([
    pendingForViewer(deps, viewer.employee, localDateOf(now)),
    deps.employees.list(),
  ]);
  if (pending.length === 0) return html`<p>${NO_PENDING}</p>`;
  const nameOf = (id: string) => employees.find((e) => e.personnelId === id)?.fullName ?? id;
  return html`<table>
    <thead>
      <tr><th>Người nộp</th><th>Loại đơn</th><th>Ngày</th><th>Ca</th><th></th></tr>
    </thead>
    <tbody>
      ${pending.map(
        (r) => html`<tr>
          <td>${nameOf(r.personnelId)}</td>
          <td>${REQUEST_TITLE[r.type]}</td>
          <td>${formatDate(r.workDate)}</td>
          <td>${r.shift ?? '—'}</td>
          <td><a href="${`/duyet/${encodeURIComponent(r.requestId)}`}">Xem</a></td>
        </tr>`,
      )}
    </tbody>
  </table>`;
}

/** Chi tiết một đơn; `null` (404) khi không có đơn hoặc người xem không phải người duyệt lẫn người nộp. */
export async function approvalDetailHtml(
  deps: SiteDeps,
  viewer: Viewer,
  requestId: string,
  returnTo: string,
): Promise<HtmlEscapedString | null> {
  const actor = viewer.employee;
  if (actor === null) return null;
  const [request, employees] = await Promise.all([deps.requests.get(requestId), deps.employees.list()]);
  if (request === null) return null;
  const decider = canDecide(actor, request, employees);
  if (!decider && request.personnelId !== actor.personnelId) return null;

  const view = await viewOfIntent(deps, null, { kind: 'APPROVAL', workDate: request.workDate, requestId }, deps.clock.now());
  if (view.kind !== 'approval') return null;
  if (view.view.state.kind === 'pending') {
    if (!decider) return renderView({ kind: 'approval', view: { ...view.view, state: { kind: 'forbidden' } } }, returnTo);
    // Khớp bước 4 của handler `decide`: ân hạn tuần đã dùng thì khoá nút Duyệt ngay từ lúc xem.
    if (request.type === 'LATE_GRACE') {
      const weekRequests = await weekRequestsOf(deps, request.personnelId, request.workDate);
      const eligible = deps.rules.isGraceEligible({
        workDate: request.workDate,
        lateMinutes: 1,
        hasReason: true,
        weekRequests,
        excludeRequestId: request.requestId,
      });
      if (!eligible) {
        return renderView({ kind: 'approval', view: { ...view.view, state: { kind: 'pending', approveBlocked: 'WEEK_USED' } } }, returnTo);
      }
    }
  }
  return renderView(view, returnTo);
}
