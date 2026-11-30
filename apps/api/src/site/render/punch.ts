import { html } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { EXPIRED_TEXT } from '../../bot/labels.js';
import type { CheckInView, CheckOutView, LatePrompt } from '../../bot/view.js';
import { formatDate, formatTime } from '../../shared/format.js';
import type { ShiftName } from '../../shared/model/attendance.js';

type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

const shiftLabel = (shift: ShiftName) => (shift === 'Sáng' ? 'sáng' : 'chiều');

/** Một form gửi `POST /action`; mọi giá trị đi qua input ẩn, nên được escape. */
function actionForm(fields: Record<string, string>, returnTo: string, content: Html) {
  return html`<form method="post" action="/action">
    ${Object.entries(fields).map(([name, value]) => html`<input type="hidden" name="${name}" value="${value}" />`)}
    <input type="hidden" name="returnTo" value="${returnTo}" />
    ${content}
  </form>`;
}

const choiceButton = (label: string, value: string) => html`<button type="submit" name="choice" value="${value}">${label}</button>`;

function lateBlock(late: LatePrompt): Html | '' {
  switch (late.kind) {
    case 'none':
      return '';
    case 'askReason':
      return html`<p class="warn">Bạn vào muộn ${late.lateMinutes} phút. Nhập lý do để gửi Admin xin ân hạn (có thể để trống).</p>`;
    case 'ineligible':
      return html`<p class="warn">${
        late.why === 'TOO_LATE'
          ? `Bạn vào muộn ${late.lateMinutes} phút. Muộn từ 30 phút trở lên nên không xin được ân hạn.`
          : `Bạn vào muộn ${late.lateMinutes} phút. Tuần này bạn đã dùng ân hạn nên không xin thêm được.`
      }</p>`;
    case 'graceRequested':
      return html`<p>${
        late.preNotified
          ? `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi đơn xin ân hạn cho Admin theo lời báo trước.`
          : `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi lý do cho Admin duyệt ân hạn.`
      }</p>`;
    case 'reasonSkipped':
      return html`<p>Bạn vào muộn ${late.lateMinutes} phút. Không có lý do nên không gửi đơn xin ân hạn.</p>`;
  }
}

function expired(title: string, workDate: CheckInView['workDate'], marks: string[]) {
  return html`<section class="block">
    <h2>${title}</h2>
    <p class="subtle">Ngày ${formatDate(workDate)}</p>
    <p class="warn">${EXPIRED_TEXT}</p>
    ${marks.map((m) => html`<p>${m}</p>`)}
  </section>`;
}

export function renderCheckIn(v: CheckInView, returnTo: string): Html {
  const title = `Check-in ${shiftLabel(v.shift)}`;
  const date = html`<p class="subtle">Ngày ${formatDate(v.workDate)}</p>`;
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_IN' };
  switch (v.state.kind) {
    case 'expired': {
      const marks: string[] = [];
      if (v.state.inAt !== null) marks.push(`Đã check-in lúc ${formatTime(v.state.inAt)}`);
      if (v.state.outAt !== null) marks.push(`Đã tan ca sớm lúc ${formatTime(v.state.outAt)}`);
      return expired(title, v.workDate, marks);
    }
    case 'open':
      return html`<section class="block">
        <h2>${title}</h2>
        ${date}
        <p>Bấm để ghi giờ vào ca.</p>
        ${actionForm(base, returnTo, choiceButton('Check-in', 'confirm'))}
      </section>`;
    case 'done': {
      const s = v.state;
      const reasonForm =
        s.late.kind === 'askReason'
          ? actionForm(
              { verb: 'lateReason', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift },
              returnTo,
              html`<textarea name="reason" maxlength="500" rows="3" placeholder="Lý do đi muộn"></textarea>
                <button type="submit">Gửi lý do</button>`,
            )
          : '';
      const leave =
        s.outAt !== null
          ? html`<p>Đã tan ca sớm lúc ${formatTime(s.outAt)}</p>`
          : s.canLeaveEarly
            ? actionForm(base, returnTo, choiceButton('Tan ca sớm', 'early'))
            : '';
      return html`<section class="block">
        <h2>${title}</h2>
        ${date}
        <p class="good">Đã check-in lúc ${formatTime(s.inAt)}</p>
        ${lateBlock(s.late)} ${reasonForm} ${leave}
      </section>`;
    }
  }
}

/** Chỉ Check-out chiều; màn 2 lựa chọn sau 18:00 không hiện logwork (design mục 8). */
function logworkBlock(v: CheckOutView, returnTo: string): Html | '' {
  if (v.shift !== 'Chiều' || v.logwork === null || v.state.kind === 'choices') return '';
  const recheck = (label: string) =>
    actionForm(
      { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate },
      returnTo,
      html`<button type="submit">${label}</button>`,
    );
  switch (v.logwork.status) {
    case 'Có':
      return html`<p><strong>Logwork hôm nay:</strong></p>
        <ul>
          ${v.logwork.lines.map((l) => html`<li>[${l.time}] ${l.category} — ${l.content}${l.status ? ` (${l.status})` : ''}</li>`)}
        </ul>`;
    case 'Không':
      return html`<p class="warn">[CẢNH BÁO] Hôm nay hệ thống chưa ghi nhận logwork của bạn trên ClickUp. Vui lòng cập nhật task rồi bấm Kiểm tra lại.</p>
        ${recheck('Kiểm tra lại')}`;
    case 'Lỗi đọc':
      return html`<p class="subtle">Bot chưa đọc được logwork trên ClickUp. Việc này không tính là vi phạm của bạn.</p>
        ${recheck('Kiểm tra lại')}`;
  }
}

export function renderCheckOut(v: CheckOutView, returnTo: string): Html {
  const title = `Check-out ${shiftLabel(v.shift)}`;
  if (v.state.kind === 'expired') {
    const out = v.state.outAt;
    return expired(title, v.workDate, out === null ? [] : [`Đã check-out lúc ${formatTime(out)}`]);
  }
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_OUT' };
  const date = html`<p class="subtle">Ngày ${formatDate(v.workDate)}</p>`;
  switch (v.state.kind) {
    case 'open': {
      // Chiều chưa có logwork (jobs chưa đọc): cho người dùng tự kiểm tra.
      const logwork =
        v.shift === 'Chiều' && v.logwork === null
          ? actionForm(
              { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate },
              returnTo,
              html`<button type="submit">Kiểm tra logwork</button>`,
            )
          : logworkBlock(v, returnTo);
      return html`<section class="block">
        <h2>${title}</h2>
        ${date} ${logwork} ${actionForm(base, returnTo, choiceButton('Xác nhận check-out', 'confirm'))}
      </section>`;
    }
    case 'choices':
      return html`<section class="block">
        <h2>${title}</h2>
        ${date}
        <p>Đã qua 18:00. Chọn một trong hai lựa chọn:</p>
        ${actionForm(base, returnTo, html`${choiceButton('Quên bấm', 'forgot')} ${choiceButton('Ghi giờ ra thực tế', 'actual')}`)}
      </section>`;
    case 'done':
      return html`<section class="block">
        <h2>${title}</h2>
        ${date}
        <p class="good">Đã check-out lúc ${formatTime(v.state.outAt)}</p>
        ${logworkBlock(v, returnTo)}
      </section>`;
  }
}
