import type { ShiftName } from '../shared/model/attendance.js';
import type { DailyLogwork } from '../shared/ports/logwork.js';
import type { LocalDate } from '../shared/time.js';
import { card, execute, formatDate, formatTime, renderExpired, text, type Card, type CardAction, type CardElement } from './common.js';

export type LatePrompt =
  | { kind: 'none' }
  | { kind: 'askReason'; lateMinutes: number }
  | { kind: 'ineligible'; lateMinutes: number; why: 'TOO_LATE' | 'WEEK_USED' }
  | { kind: 'graceRequested'; lateMinutes: number; preNotified: boolean }
  | { kind: 'reasonSkipped'; lateMinutes: number };

export interface CheckInView {
  personnelId: string;
  workDate: LocalDate;
  shift: ShiftName;
  state:
    | { kind: 'open' }
    /** `outAt`: chỉ Out tan ca sớm (trước khi khung Check-in đóng). */
    | { kind: 'expired'; inAt: Date | null; outAt: Date | null }
    | { kind: 'done'; inAt: Date; late: LatePrompt; outAt: Date | null; canLeaveEarly: boolean };
}

export interface CheckOutView {
  personnelId: string;
  workDate: LocalDate;
  shift: ShiftName;
  logwork: DailyLogwork | null;
  state: { kind: 'open' } | { kind: 'choices' } | { kind: 'expired'; outAt: Date | null } | { kind: 'done'; outAt: Date };
}

export interface OtPunchView {
  personnelId: string;
  requestId: string;
  workDate: LocalDate;
  punch: 'In' | 'Out';
  otStart: Date;
  otEnd: Date;
  state: { kind: 'open' } | { kind: 'expired'; at: Date | null } | { kind: 'done'; at: Date };
}

const shiftLabel = (shift: ShiftName) => (shift === 'Sáng' ? 'sáng' : 'chiều');

function lateLines(late: LatePrompt): CardElement[] {
  switch (late.kind) {
    case 'none':
      return [];
    case 'askReason':
      return [
        text(`Bạn vào muộn ${late.lateMinutes} phút. Nhập lý do để gửi Admin xin ân hạn (có thể để trống).`, {
          color: 'Warning',
        }),
        { type: 'Input.Text', id: 'reason', placeholder: 'Lý do đi muộn', isMultiline: true, maxLength: 500 },
      ];
    case 'ineligible':
      return [
        text(
          late.why === 'TOO_LATE'
            ? `Bạn vào muộn ${late.lateMinutes} phút. Muộn từ 30 phút trở lên nên không xin được ân hạn.`
            : `Bạn vào muộn ${late.lateMinutes} phút. Tuần này bạn đã dùng ân hạn nên không xin thêm được.`,
          { color: 'Attention' },
        ),
      ];
    case 'graceRequested':
      return [
        text(
          late.preNotified
            ? `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi đơn xin ân hạn cho Admin theo lời báo trước.`
            : `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi lý do cho Admin duyệt ân hạn.`,
        ),
      ];
    case 'reasonSkipped':
      return [text(`Bạn vào muộn ${late.lateMinutes} phút. Không có lý do nên không gửi đơn xin ân hạn.`)];
  }
}

export function renderCheckIn(v: CheckInView): Card {
  const title = `Check-in ${shiftLabel(v.shift)}`;
  const date = text(`Ngày ${formatDate(v.workDate)}`, { isSubtle: true });
  const base = { personnelId: v.personnelId, workDate: v.workDate, card: 'CHECK_IN' as const, shift: v.shift };
  switch (v.state.kind) {
    case 'expired': {
      const marks: string[] = [];
      if (v.state.inAt !== null) marks.push(`Đã check-in lúc ${formatTime(v.state.inAt)}`);
      if (v.state.outAt !== null) marks.push(`Đã tan ca sớm lúc ${formatTime(v.state.outAt)}`);
      return renderExpired(title, v.workDate, marks);
    }
    case 'open':
      return card(title, [date, text('Bấm để ghi giờ vào ca.')], [
        execute('Check-in', { verb: 'punch', ...base, choice: 'confirm' }, 'positive'),
      ]);
    case 'done': {
      const s = v.state;
      const body: CardElement[] = [date, text(`Đã check-in lúc ${formatTime(s.inAt)}`, { color: 'Good', weight: 'Bolder' })];
      body.push(...lateLines(s.late));
      const actions: CardAction[] = [];
      if (s.late.kind === 'askReason') {
        actions.push(
          execute('Gửi lý do', { verb: 'lateReason', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift }),
        );
      }
      if (s.outAt !== null) {
        body.push(text(`Đã tan ca sớm lúc ${formatTime(s.outAt)}`));
      } else if (s.canLeaveEarly) {
        actions.push(execute('Tan ca sớm', { verb: 'punch', ...base, choice: 'early' }));
      }
      return card(title, body, actions);
    }
  }
}

/** Chỉ thẻ Check-out chiều; thẻ 2 lựa chọn sau 18:00 không hiện logwork (design mục 8). */
function logworkSection(v: CheckOutView): { body: CardElement[]; actions: CardAction[] } {
  if (v.shift !== 'Chiều' || v.logwork === null || v.state.kind === 'choices') return { body: [], actions: [] };
  const recheck = execute('Kiểm tra lại', { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate });
  switch (v.logwork.status) {
    case 'Có':
      return {
        body: [
          text('Logwork hôm nay:', { weight: 'Bolder' }),
          ...v.logwork.lines.map((l) =>
            text(`[${l.time}] ${l.category} — ${l.content}${l.status ? ` (${l.status})` : ''}`, { spacing: 'None' }),
          ),
        ],
        actions: [],
      };
    case 'Không':
      return {
        body: [
          text(
            '[CẢNH BÁO] Hôm nay hệ thống chưa ghi nhận logwork của bạn trên ClickUp. Vui lòng cập nhật task rồi bấm Kiểm tra lại.',
            { color: 'Attention' },
          ),
        ],
        actions: [recheck],
      };
    case 'Lỗi đọc':
      return {
        body: [text('Bot chưa đọc được logwork trên ClickUp. Việc này không tính là vi phạm của bạn.', { isSubtle: true })],
        actions: [recheck],
      };
  }
}

export function renderCheckOut(v: CheckOutView): Card {
  const title = `Check-out ${shiftLabel(v.shift)}`;
  if (v.state.kind === 'expired') {
    const out = v.state.outAt;
    return renderExpired(title, v.workDate, out === null ? [] : [`Đã check-out lúc ${formatTime(out)}`]);
  }
  const base = { personnelId: v.personnelId, workDate: v.workDate, card: 'CHECK_OUT' as const, shift: v.shift };
  const lw = logworkSection(v);
  const body: CardElement[] = [text(`Ngày ${formatDate(v.workDate)}`, { isSubtle: true }), ...lw.body];
  const actions: CardAction[] = [];
  switch (v.state.kind) {
    case 'open':
      actions.push(execute('Xác nhận check-out', { verb: 'punch', ...base, choice: 'confirm' }, 'positive'));
      break;
    case 'choices':
      body.push(text('Đã qua 18:00. Chọn một trong hai lựa chọn:'));
      actions.push(
        execute('Quên bấm (ghi giờ ra chuẩn)', { verb: 'punch', ...base, choice: 'forgot' }),
        execute('Ghi giờ ra thực tế', { verb: 'punch', ...base, choice: 'actual' }),
      );
      break;
    case 'done':
      body.splice(1, 0, text(`Đã check-out lúc ${formatTime(v.state.outAt)}`, { color: 'Good', weight: 'Bolder' }));
      break;
  }
  return card(title, body, [...actions, ...lw.actions]);
}

export function renderOtPunch(v: OtPunchView): Card {
  const title = `OT: ghi giờ ${v.punch === 'In' ? 'vào' : 'ra'}`;
  if (v.state.kind === 'expired') {
    const at = v.state.at;
    return renderExpired(title, v.workDate, at === null ? [] : [`Đã ghi lúc ${formatTime(at)}`]);
  }
  const body: CardElement[] = [
    text(`Ngày ${formatDate(v.workDate)}`, { isSubtle: true }),
    text(`Khung OT đã duyệt: ${formatTime(v.otStart)}–${formatTime(v.otEnd)}`),
  ];
  if (v.state.kind === 'done') {
    body.push(text(`Đã ghi lúc ${formatTime(v.state.at)}`, { color: 'Good', weight: 'Bolder' }));
    return card(title, body);
  }
  return card(title, body, [
    execute(v.punch === 'In' ? 'Bắt đầu OT' : 'Kết thúc OT', {
      verb: 'otPunch',
      personnelId: v.personnelId,
      requestId: v.requestId,
      punch: v.punch,
    }, 'positive'),
  ]);
}
