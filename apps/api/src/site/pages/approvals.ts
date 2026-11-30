import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { canDecide } from '../../bot/handlers/approval.js';
import { REQUEST_TITLE } from '../../bot/labels.js';
import type { View } from '../../bot/view.js';
import { viewOfIntent } from '../../bot/views.js';
import { formatDate } from '../../shared/format.js';
import type { Employee } from '../../shared/model/employee.js';
import type { HrRequest } from '../../shared/model/request.js';
import { localDateOf } from '../../shared/time.js';
import type { SiteDeps } from '../deps.js';
import { pendingForViewer } from '../pending.js';
import { renderView } from '../render/view.js';
import type { Viewer } from '../viewer.js';

const NO_PENDING = 'Không có đơn chờ bạn duyệt.';

/** Đơn `Chờ duyệt` của `employee` kèm tên người nộp (rơi về mã nhân viên nếu không tìm thấy), theo `pendingForViewer`. */
export async function pendingWithNames(
  deps: SiteDeps,
  employee: Employee,
): Promise<{ request: HrRequest; requesterName: string }[]> {
  const [pending, employees] = await Promise.all([
    pendingForViewer(deps, employee, localDateOf(deps.clock.now())),
    deps.employees.list(),
  ]);
  const nameOf = (id: string) => employees.find((e) => e.personnelId === id)?.fullName ?? id;
  return pending.map((request) => ({ request, requesterName: nameOf(request.personnelId) }));
}

/** Danh sách đơn `Chờ duyệt` của người xem, theo `pendingForViewer`. */
export async function approvalListHtml(deps: SiteDeps, viewer: Viewer): Promise<HtmlEscapedString> {
  if (viewer.employee === null) return html`<p>Chưa nhận ra bạn, liên hệ HR.</p>`;
  const pending = await pendingWithNames(deps, viewer.employee);
  if (pending.length === 0) return html`<p>${NO_PENDING}</p>`;
  return html`<table>
    <thead>
      <tr><th>Người nộp</th><th>Loại đơn</th><th>Ngày</th><th>Ca</th><th></th></tr>
    </thead>
    <tbody>
      ${pending.map(
        ({ request: r, requesterName }) => html`<tr>
          <td>${requesterName}</td>
          <td>${REQUEST_TITLE[r.type]}</td>
          <td>${formatDate(r.workDate)}</td>
          <td>${r.shift ?? '—'}</td>
          <td><a href="${`/duyet/${encodeURIComponent(r.requestId)}`}">Xem</a></td>
        </tr>`,
      )}
    </tbody>
  </table>`;
}

/**
 * View chi tiết một đơn; `null` (404) khi không có đơn hoặc người xem không phải người duyệt lẫn người nộp.
 * Người nộp xem đơn còn chờ thì nhận state `forbidden` (không có nút duyệt).
 */
export async function approvalDetailView(deps: SiteDeps, actor: Employee | null, requestId: string): Promise<View | null> {
  if (actor === null) return null;
  const [request, employees] = await Promise.all([deps.requests.get(requestId), deps.employees.list()]);
  if (request === null) return null;
  const decider = canDecide(actor, request, employees);
  if (!decider && request.personnelId !== actor.personnelId) return null;

  const view = await viewOfIntent(deps, null, { kind: 'APPROVAL', workDate: request.workDate, requestId }, deps.clock.now());
  if (view.kind !== 'approval') return null;
  if (view.view.state.kind === 'pending' && !decider) {
    return { kind: 'approval', view: { ...view.view, state: { kind: 'forbidden' } } };
  }
  return view;
}

/** Chi tiết một đơn; `null` (404) theo `approvalDetailView`. */
export async function approvalDetailHtml(
  deps: SiteDeps,
  viewer: Viewer,
  requestId: string,
  returnTo: string,
): Promise<HtmlEscapedString | null> {
  const view = await approvalDetailView(deps, viewer.employee, requestId);
  return view === null ? null : renderView(view, returnTo);
}
