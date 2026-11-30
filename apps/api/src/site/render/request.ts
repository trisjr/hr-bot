import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { EXPLANATION_REASONS, REQUEST_TITLE } from '../../bot/labels.js';
import type { ApprovalView, ExplanationView } from '../../bot/view.js';
import { formatDate, formatDateTime, formatTime } from '../../shared/format.js';

type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

function form(fields: Record<string, string>, returnTo: string, content: Html) {
  return html`<form method="post" action="/action">
    ${Object.entries(fields).map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}" />`)}
    <input type="hidden" name="returnTo" value="${returnTo}" />
    ${content}
  </form>`;
}

export function renderExplanation(v: ExplanationView, returnTo: string): Html {
  const title = 'Yêu cầu giải trình chấm công';
  const facts = html`<p>Ngày: ${formatDate(v.workDate)}</p>
    <p>Vấn đề: ${v.issue}</p>
    <p>Hạn chót: ${formatDateTime(v.deadline)}</p>`;
  switch (v.state.kind) {
    case 'expired':
      return html`<section class="block"><h2>${title}</h2>${facts}<p class="warn">Đã quá hạn nộp giải trình.</p></section>`;
    case 'resolved':
      return html`<section class="block">
        <h2>${title}</h2>${facts}
        <p class="good">Mốc giờ đã được bổ sung, không cần giải trình nữa.</p>
      </section>`;
    case 'submitted':
      return html`<section class="block">
        <h2>${title}</h2>${facts}
        <p class="good">Đã gửi giải trình. Trạng thái: ${v.state.status}.</p>
      </section>`;
    case 'open': {
      const fields = {
        verb: 'explain',
        personnelId: v.personnelId,
        workDate: v.workDate,
        requestType: v.requestType,
        shift: v.shift ?? '',
      };
      return html`<section class="block">
        <h2>${title}</h2>${facts}
        ${v.state.hint ? html`<p class="warn">${v.state.hint}</p>` : ''}
        ${form(
          fields,
          returnTo,
          html`<label>Lý do
              <select name="reasonChoice" required>
                <option value="">Chọn một lý do</option>
                ${EXPLANATION_REASONS[v.requestType].map((r) => html`<option value="${r}">${r}</option>`)}
              </select>
            </label>
            <label>Ghi chú chi tiết
              <textarea name="note" maxlength="1000" rows="4"></textarea>
            </label>
            <button type="submit">Gửi giải trình</button>`,
        )}
      </section>`;
    }
  }
}

const timeOrDash = (d: Date | null) => (d === null ? '—' : formatTime(d));

function detail(v: ApprovalView): Html {
  const r = v.request;
  return html`<p>Ghi chú: ${r.note ?? '—'}</p>
    ${v.punches
      ? html`<p>In sáng: ${timeOrDash(v.punches.inMorning)}</p>
          <p>Out sáng: ${timeOrDash(v.punches.outMorning)}</p>
          <p>In chiều: ${timeOrDash(v.punches.inAfternoon)}</p>
          <p>Out chiều: ${timeOrDash(v.punches.outAfternoon)}</p>`
      : html`<p>Mốc giờ: Chưa có bản ghi chấm công</p>`}
    ${r.otStart && r.otEnd ? html`<p>OTStart: ${formatTime(r.otStart)}</p><p>OTEnd: ${formatTime(r.otEnd)}</p>` : ''}`;
}

export function renderApproval(v: ApprovalView, returnTo: string): Html {
  const r = v.request;
  const who = `${v.requester.fullName} (${v.requester.personnelId})${v.requester.unit ? ` · ${v.requester.unit}` : ''}`;
  const summary = html`<p>Người nộp: ${who}</p>
    <p>Ngày: ${formatDate(r.workDate)}</p>
    ${r.shift ? html`<p>Ca: ${r.shift}</p>` : ''}
    ${r.otStart && r.otEnd ? html`<p>Giờ OT: ${formatTime(r.otStart)}–${formatTime(r.otEnd)}</p>` : ''}
    <p>Lý do: ${r.reason || '—'}</p>
    ${r.preNotified ? html`<p>Báo trước: Có</p>` : ''}`;
  const title = REQUEST_TITLE[r.type];
  const decideFields = (decision: string) => ({ verb: 'decide', requestId: r.requestId, decision, from: 'approval' });

  switch (v.state.kind) {
    case 'forbidden':
      return html`<section class="block">
        <h2>${title}</h2>${summary}${detail(v)}
        <p class="warn">Bạn không có quyền quyết đơn này.</p>
      </section>`;
    case 'decided': {
      const s = v.state;
      const verb = s.status === 'Đã duyệt' ? 'Đã duyệt' : s.status === 'Từ chối' ? 'Đã từ chối' : s.status;
      const retry = s.retry
        ? html`<p class="warn">Chưa cập nhật được bản ghi, bấm lại để thử.</p>
            ${form(decideFields('approve'), returnTo, html`<button type="submit">Thử cập nhật lại</button>`)}`
        : '';
      return html`<section class="block">
        <h2>${title}</h2>${summary}${detail(v)}
        <p><strong>${verb} bởi ${s.decidedByName} lúc ${formatTime(s.decidedAt)}</strong></p>
        ${retry}
      </section>`;
    }
    case 'pending': {
      const blocked = v.state.approveBlocked === 'WEEK_USED';
      return html`<section class="block">
        <h2>${title}</h2>${summary}${detail(v)}
        ${blocked
          ? html`<p class="warn">Tuần này người nộp đã dùng ân hạn, không duyệt thêm được. Bạn vẫn có thể từ chối.</p>`
          : ''}
        ${form(
          { verb: 'decide', requestId: r.requestId, from: 'approval' },
          returnTo,
          html`<textarea name="note" maxlength="500" rows="3" placeholder="Ghi chú khi từ chối (không bắt buộc)"></textarea>
            ${blocked
              ? html`<button type="submit" name="decision" value="approve" disabled>Duyệt</button>`
              : html`<button type="submit" name="decision" value="approve">Duyệt</button>`}
            <button type="submit" name="decision" value="reject">Từ chối</button>`,
        )}
      </section>`;
    }
  }
}
