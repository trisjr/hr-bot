import type { IFact } from '@microsoft/teams.cards';
import type { AttendanceRecord, ShiftName } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { HrRequest, RequestStatus, RequestType } from '../shared/model/request.js';
import type { LocalDate } from '../shared/time.js';
import {
  card,
  execute,
  formatDate,
  formatDateTime,
  formatTime,
  text,
  type Card,
  type CardAction,
  type CardElement,
} from './common.js';

export const EXPLANATION_REASONS: Record<'MISSING_PUNCH' | 'NO_LOGWORK', string[]> = {
  MISSING_PUNCH: ['Quên bấm', 'Lỗi mạng hoặc thiết bị', 'Làm việc bên ngoài', 'Khác'],
  NO_LOGWORK: ['Quên cập nhật ClickUp', 'Việc không có task', 'Khác'],
};

export interface ExplanationView {
  personnelId: string;
  workDate: LocalDate;
  requestType: 'MISSING_PUNCH' | 'NO_LOGWORK';
  shift: ShiftName | null;
  deadline: Date;
  issue: string;
  state:
    | { kind: 'open'; hint?: string }
    | { kind: 'expired' }
    | { kind: 'resolved' }
    | { kind: 'submitted'; status: RequestStatus };
}

export type ApprovalPunches = Pick<AttendanceRecord, 'inMorning' | 'outMorning' | 'inAfternoon' | 'outAfternoon'>;

export interface ApprovalView {
  request: HrRequest;
  requester: Pick<Employee, 'personnelId' | 'fullName' | 'unit'>;
  punches: ApprovalPunches | null;
  state:
    | { kind: 'pending'; approveBlocked: 'WEEK_USED' | null }
    /** `retry`: đơn đã duyệt nhưng chưa cập nhật được bản ghi; bấm lại để thử. */
    | { kind: 'decided'; status: RequestStatus; decidedByName: string; decidedAt: Date; retry?: boolean }
    | { kind: 'forbidden' };
}

const facts = (items: [string, string][]): CardElement => ({
  type: 'FactSet',
  facts: items.map(([title, value]): IFact => ({ title, value })),
});

export function renderExplanation(v: ExplanationView): Card {
  const body: CardElement[] = [
    facts([
      ['Ngày', formatDate(v.workDate)],
      ['Vấn đề', v.issue],
      ['Hạn chót', formatDateTime(v.deadline)],
    ]),
  ];
  const title = 'Yêu cầu giải trình chấm công';
  switch (v.state.kind) {
    case 'expired':
      return card(title, [...body, text('Đã quá hạn nộp giải trình.', { color: 'Attention' })]);
    case 'resolved':
      return card(title, [...body, text('Mốc giờ đã được bổ sung, không cần giải trình nữa.', { color: 'Good' })]);
    case 'submitted':
      return card(title, [...body, text(`Đã gửi giải trình. Trạng thái: ${v.state.status}.`, { color: 'Good' })]);
    case 'open':
      if (v.state.hint) body.push(text(v.state.hint, { color: 'Attention' }));
      body.push(
        {
          type: 'Input.ChoiceSet',
          id: 'reasonChoice',
          label: 'Lý do',
          isRequired: true,
          errorMessage: 'Chọn một lý do',
          choices: EXPLANATION_REASONS[v.requestType].map((r) => ({ title: r, value: r })),
        },
        { type: 'Input.Text', id: 'note', label: 'Ghi chú chi tiết', isMultiline: true, maxLength: 1000 },
      );
      return card(title, body, [
        execute(
          'Gửi giải trình',
          {
            verb: 'explain',
            personnelId: v.personnelId,
            workDate: v.workDate,
            requestType: v.requestType,
            shift: v.shift,
          },
          'positive',
        ),
      ]);
  }
}

export const REQUEST_TITLE: Record<RequestType, string> = {
  LATE_GRACE: 'Đơn xin ân hạn đi muộn',
  MISSING_PUNCH: 'Giải trình thiếu mốc chấm công',
  NO_LOGWORK: 'Giải trình thiếu logwork',
  OT: 'Đơn đăng ký OT',
  LATE_NOTICE: 'Báo trước đi muộn',
};

const timeOrDash = (d: Date | null) => (d === null ? '—' : formatTime(d));

function detailCard(v: ApprovalView): Card {
  const r = v.request;
  const items: [string, string][] = [
    ['Lý do', r.reason || '—'],
    ['Ghi chú', r.note ?? '—'],
  ];
  if (v.punches) {
    items.push(
      ['In sáng', timeOrDash(v.punches.inMorning)],
      ['Out sáng', timeOrDash(v.punches.outMorning)],
      ['In chiều', timeOrDash(v.punches.inAfternoon)],
      ['Out chiều', timeOrDash(v.punches.outAfternoon)],
    );
  } else {
    items.push(['Mốc giờ', 'Chưa có bản ghi chấm công']);
  }
  if (r.otStart && r.otEnd) items.push(['OTStart', formatTime(r.otStart)], ['OTEnd', formatTime(r.otEnd)]);
  return { type: 'AdaptiveCard', body: [facts(items)] };
}

export function renderApproval(v: ApprovalView): Card {
  const r = v.request;
  const summary: [string, string][] = [
    ['Người nộp', `${v.requester.fullName} (${v.requester.personnelId})${v.requester.unit ? ` · ${v.requester.unit}` : ''}`],
    ['Ngày', formatDate(r.workDate)],
  ];
  if (r.shift) summary.push(['Ca', r.shift]);
  if (r.otStart && r.otEnd) summary.push(['Giờ OT', `${formatTime(r.otStart)}–${formatTime(r.otEnd)}`]);
  summary.push(['Lý do', r.reason || '—']);
  if (r.preNotified) summary.push(['Báo trước', 'Có']);
  const body: CardElement[] = [facts(summary)];
  const title = REQUEST_TITLE[r.type];

  switch (v.state.kind) {
    case 'forbidden':
      return card(title, [...body, text('Bạn không có quyền quyết đơn này.', { color: 'Attention' })]);
    case 'decided': {
      const s = v.state;
      const verb = s.status === 'Đã duyệt' ? 'Đã duyệt' : s.status === 'Từ chối' ? 'Đã từ chối' : s.status;
      body.push(text(`${verb} bởi ${s.decidedByName} lúc ${formatTime(s.decidedAt)}`, { weight: 'Bolder' }));
      if (!s.retry) return card(title, body);
      body.push(text('Chưa cập nhật được bản ghi, bấm lại để thử.', { color: 'Attention' }));
      return card(title, body, [
        execute('Thử cập nhật lại', { verb: 'decide', requestId: r.requestId, decision: 'approve', from: 'approval' }),
      ]);
    }
    case 'pending': {
      const actions: CardAction[] = [];
      if (v.state.approveBlocked === 'WEEK_USED') {
        body.push(
          text('Tuần này người nộp đã dùng ân hạn, không duyệt thêm được. Bạn vẫn có thể từ chối.', {
            color: 'Attention',
          }),
        );
      } else {
        actions.push(
          execute('Duyệt', { verb: 'decide', requestId: r.requestId, decision: 'approve', from: 'approval' }, 'positive'),
        );
      }
      body.push({ type: 'Input.Text', id: 'note', placeholder: 'Ghi chú khi từ chối (không bắt buộc)', maxLength: 500 });
      actions.push(
        execute('Từ chối', { verb: 'decide', requestId: r.requestId, decision: 'reject', from: 'approval' }, 'destructive'),
        { type: 'Action.ShowCard', title: 'Xem chi tiết', card: detailCard(v) },
      );
      return card(title, body, actions);
    }
  }
}
