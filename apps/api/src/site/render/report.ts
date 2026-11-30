import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import type { ReportDocument, ReportSection } from '../../shared/ports/reports.js';

/** `approvalLinks` false: bỏ link "Xem đơn" (người xem không phải nhân viên thì không mở được trang đơn). */
export interface ReportRenderOptions {
  approvalLinks: boolean;
}

function renderSection(s: ReportSection, opts: ReportRenderOptions): HtmlEscapedString | Promise<HtmlEscapedString> {
  switch (s.kind) {
    case 'metrics':
      return html`<section class="block">
        <h2>${s.heading}</h2>
        <table>
          <tbody>
            ${s.items.map((i) => html`<tr><th scope="row">${i.label}</th><td>${i.value}</td></tr>`)}
          </tbody>
        </table>
      </section>`;
    case 'list':
      return html`<section class="block">
        <h2>${s.heading}</h2>
        ${s.items.length === 0
          ? html`<p class="subtle">${s.emptyText}</p>`
          : html`<ul>
              ${s.items.map(
                (i) =>
                  html`<li>${i.text}${i.approvalRequestId === null || !opts.approvalLinks
                    ? ''
                    : html` <a href="${`/duyet/${encodeURIComponent(i.approvalRequestId)}`}">Xem đơn</a>`}</li>`,
              )}
            </ul>`}
      </section>`;
    case 'table':
      return html`<section class="block">
        <h2>${s.heading}</h2>
        <table>
          <thead><tr>${s.columns.map((c) => html`<th>${c}</th>`)}</tr></thead>
          <tbody>
            ${s.rows.map((row) => html`<tr>${row.map((cell) => html`<td>${cell}</td>`)}</tr>`)}
          </tbody>
        </table>
      </section>`;
  }
}

/** Các section của báo cáo; tiêu đề trang do `layout` in. */
export function renderReport(
  doc: ReportDocument,
  opts: ReportRenderOptions,
): HtmlEscapedString | Promise<HtmlEscapedString> {
  return html`${doc.sections.map((s) => renderSection(s, opts))}`;
}
