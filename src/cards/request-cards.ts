import type { IFact } from '@microsoft/teams.cards';
import { EXPLANATION_REASONS, REQUEST_TITLE } from '../bot/labels.js';
import type { ApprovalView, ExplanationView } from '../bot/view.js';
import { formatDate, formatDateTime, formatTime } from '../shared/format.js';
import { card, execute, text, type Card, type CardAction, type CardElement } from './common.js';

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
