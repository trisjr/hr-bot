import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { addDays, type LocalDate } from '../../shared/time.js';
import type { SiteDeps } from '../deps.js';
import { renderReport } from '../render/report.js';
import { audienceFor, loadReport } from '../reports.js';
import type { Viewer } from '../viewer.js';

export const REPORT_FORBIDDEN = 'Bạn không có quyền xem báo cáo.';

/** `ngay` bước 1 ngày, `tuan` bước 7 ngày. */
export type ReportPeriodPath = 'ngay' | 'tuan';

/** Trang báo cáo; `null` khi người xem không có vai báo cáo (403). */
export async function reportPage(
  deps: SiteDeps,
  viewer: Viewer,
  path: ReportPeriodPath,
  date: LocalDate,
): Promise<{ title: string; body: HtmlEscapedString | Promise<HtmlEscapedString> } | null> {
  const audience = audienceFor(viewer);
  if (audience === null) return null;
  const doc = await loadReport(deps, { period: path === 'ngay' ? 'Ngày' : 'Tuần', audience, date });
  const step = path === 'ngay' ? 1 : 7;
  const word = path === 'ngay' ? 'ngày' : 'tuần';
  const link = (n: number) => `/bao-cao/${path}/${addDays(date, n)}`;
  return {
    title: doc.title,
    body: html`<p>
        <a href="${link(-step)}">← ${word} trước</a> ·
        <a href="${link(step)}">${word} sau →</a>
      </p>
      ${renderReport(doc, { approvalLinks: viewer.employee !== null })}`,
  };
}
