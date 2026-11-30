import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { exportMonth } from '../../bot/commands/export.js';
import { SLOT_LABELS } from '../../bot/labels.js';
import { formatTime } from '../../shared/format.js';
import type { Employee } from '../../shared/model/employee.js';
import { localDateOf } from '../../shared/time.js';
import type { SiteDeps } from '../deps.js';
import { renderView } from '../render/view.js';

export const ADMIN_ONLY = 'Chỉ Admin dùng được trang này.';
const PROXY_PATH = '/admin/cham-ho';
const EXPORT_PATH = '/admin/xuat-cong';

const proxyLabel = (e: Employee) => `${e.personnelId} - ${e.fullName}${e.unit ? ` (${e.unit})` : ''}`;

/** Người chọn được trong form chấm hộ: đang `Active`, có chấm công, sắp theo mã nhân viên. */
export async function proxyOptions(deps: SiteDeps): Promise<{ personnelId: string; label: string }[]> {
  return (await deps.employees.list())
    .filter((e) => e.active && e.attendanceRequired)
    .sort((a, b) => (a.personnelId < b.personnelId ? -1 : a.personnelId > b.personnelId ? 1 : 0))
    .map((e) => ({ personnelId: e.personnelId, label: proxyLabel(e) }));
}

/** Form chấm hộ: gửi về `POST /action` với `verb=proxy`. */
export async function proxyFormHtml(deps: SiteDeps): Promise<HtmlEscapedString> {
  const now = deps.clock.now();
  const people = await proxyOptions(deps);
  return html`<form method="post" action="/action" class="block">
    <input type="hidden" name="verb" value="proxy" />
    <input type="hidden" name="returnTo" value="${PROXY_PATH}" />
    <fieldset>
      <legend>Phạm vi áp dụng</legend>
      <label><input type="radio" name="mode" value="one" checked /> 1 nhân viên (ghi đè mốc đã có)</label>
      <label><input type="radio" name="mode" value="all" /> Toàn bộ công ty (chỉ điền mốc còn trống)</label>
    </fieldset>
    <p>
      <label>Nhân viên
        <select name="personnelId">
          <option value="">Bỏ trống khi chọn toàn bộ công ty</option>
          ${people.map((e) => html`<option value="${e.personnelId}">${e.label}</option>`)}
        </select>
      </label>
    </p>
    <p>
      <label>Mốc
        <select name="slot">
          ${Object.entries(SLOT_LABELS).map(([value, title]) => html`<option value="${value}">${title}</option>`)}
        </select>
      </label>
    </p>
    <p><label>Ngày <input type="date" name="workDate" value="${localDateOf(now)}" required /></label></p>
    <p><label>Giờ ghi nhận <input type="time" name="time" value="${formatTime(now)}" required /></label></p>
    <p>
      <label>Lý do (bắt buộc)
        <textarea name="reason" required maxlength="500"></textarea>
      </label>
    </p>
    <button type="submit">Chấm hộ</button>
  </form>`;
}

/** Tháng hiện tại theo giờ VN, dạng `MM/YYYY`. */
function currentMonthLabel(deps: SiteDeps): string {
  const [year, month] = localDateOf(deps.clock.now()).split('-');
  return `${month}/${year}`;
}

export function exportFormHtml(deps: SiteDeps): HtmlEscapedString | Promise<HtmlEscapedString> {
  return html`<form method="post" action="${EXPORT_PATH}" class="block">
    <p>
      <label>Tháng (MM/YYYY)
        <input type="text" name="month" value="${currentMonthLabel(deps)}" required />
      </label>
    </p>
    <button type="submit">Xuất công</button>
  </form>`;
}

/** Trang kết quả của `POST /admin/xuat-cong`: link file hoặc message lỗi. */
export async function exportResultHtml(deps: SiteDeps, actor: Employee, month: string): Promise<HtmlEscapedString> {
  const back = html`<p><a href="${EXPORT_PATH}">← Quay lại</a></p>`;
  const result = await exportMonth(deps, actor, month);
  const content = result.kind === 'message' ? html`<p>${result.text}</p>` : await renderView(result.view, EXPORT_PATH);
  return html`${content}${back}`;
}
