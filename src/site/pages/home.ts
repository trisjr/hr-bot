import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { localDateOf } from '../../shared/time.js';
import type { SiteDeps } from '../deps.js';
import type { Viewer } from '../viewer.js';

/** Trang chủ tạm: Task 7 thay bằng trang Hôm nay. */
export function homePage(deps: SiteDeps, viewer: Viewer): HtmlEscapedString | Promise<HtmlEscapedString> {
  if (viewer.employee) return html`<p>Xin chào ${viewer.employee.fullName}</p>`;
  if (viewer.isOwner) {
    const href = `/bao-cao/ngay/${localDateOf(deps.clock.now())}`;
    return html`<p><a href="${href}">Báo cáo hôm nay</a></p>`;
  }
  return html`<p>Chưa nhận ra bạn, liên hệ HR.</p>`;
}
