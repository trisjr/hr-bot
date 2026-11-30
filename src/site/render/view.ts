import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import type { View } from '../../bot/view.js';
import { renderCheckIn, renderCheckOut } from './punch.js';
import { renderApproval, renderExplanation } from './request.js';

/** Dựng HTML cho một `View`; `returnTo` là trang form gửi tiếp sẽ quay về. `otPunch` chưa có giao diện ở giai đoạn 1. */
export function renderView(view: View, returnTo: string): HtmlEscapedString | Promise<HtmlEscapedString> {
  switch (view.kind) {
    case 'checkIn':
      return renderCheckIn(view.view, returnTo);
    case 'checkOut':
      return renderCheckOut(view.view, returnTo);
    case 'notice':
      return html`<section class="block">
        <h2>${view.title}</h2>
        ${view.lines.map((line) => html`<p>${line}</p>`)}
      </section>`;
    case 'explanation':
      return renderExplanation(view.view, returnTo);
    case 'approval':
      return renderApproval(view.view, returnTo);
    case 'exportReady':
      return html`<section class="block">
        <p><a href="${view.url}">Mở file bảng công tháng ${view.month}</a></p>
      </section>`;
    case 'otPunch':
      return html`<p>Màn này chưa có trên site.</p>`;
  }
}
