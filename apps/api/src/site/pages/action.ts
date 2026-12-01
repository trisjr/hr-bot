import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { routeAction } from '../../bot/router.js';
import type { SiteDeps } from '../deps.js';
import { safeReturnTo } from '../return-to.js';
import { renderView } from '../render/view.js';
import type { Viewer } from '../viewer.js';

export const UNKNOWN_VIEWER = 'Chưa nhận ra bạn, liên hệ HR.';
export const ACTION_FAILED = 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.';

export const UNKNOWN_ACTION = 'Thẻ không hợp lệ hoặc không còn dùng được.';

/** Các verb mà trang giai đoạn 1 thật sự gửi lên; handler bot của verb khác (`lateNotice`, `otRequest`, `otPunch`) vẫn còn nhưng site không nhận. */
export const PHASE1_VERBS = new Set(['punch', 'lateReason', 'recheckLogwork', 'explain', 'decide', 'proxy']);

const VERB_TITLES: Record<string, string> = { proxy: 'Chấm hộ', decide: 'Duyệt đơn', explain: 'Giải trình' };

/** Tiêu đề trang kết quả theo `verb`; các lượt chấm công và còn lại là "Hôm nay". */
export function actionTitle(body: Record<string, unknown>): string {
  return (typeof body.verb === 'string' ? VERB_TITLES[body.verb] : undefined) ?? 'Hôm nay';
}

/** Nội dung trang kết quả của `POST /action`: message hoặc màn mới, kèm link quay lại. */
export async function actionPage(
  deps: SiteDeps,
  viewer: Viewer,
  body: Record<string, unknown>,
): Promise<HtmlEscapedString> {
  const returnTo = safeReturnTo(typeof body.returnTo === 'string' ? body.returnTo : undefined);
  const back = html`<p><a href="${returnTo}">← Quay lại</a></p>`;
  if (viewer.employee === null) return html`<p>${UNKNOWN_VIEWER}</p>${back}`;
  if (typeof body.verb !== 'string' || !PHASE1_VERBS.has(body.verb)) return html`<p>${UNKNOWN_ACTION}</p>${back}`;
  const data: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) if (typeof value === 'string') data[key] = value;
  try {
    const result = await routeAction(deps, { actor: viewer.employee, verb: data.verb ?? '', data });
    const content = result.kind === 'message' ? html`<p>${result.text}</p>` : await renderView(result.view, returnTo);
    return html`${content}${back}`;
  } catch (e) {
    deps.logger.error('Lỗi xử lý lượt bấm', {
      actor: viewer.employee.personnelId,
      verb: data.verb,
      message: e instanceof Error ? e.message : String(e),
    });
    return html`<p>${ACTION_FAILED}</p>${back}`;
  }
}
