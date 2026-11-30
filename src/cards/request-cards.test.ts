import { describe, expect, test } from 'vitest';
import type { ApprovalView, ExplanationView } from '../bot/view.js';
import type { HrRequest } from '../shared/model/request.js';
import { instantAt, parseLocalDate, parseLocalTime } from '../shared/time.js';
import type { Card } from './common.js';
import { renderApproval, renderExplanation } from './request-cards.js';
import { allActions, allText, findAction, inputIds } from './testing.js';

const D = parseLocalDate('2026-12-07');
const at = (date: string, t: string) => instantAt(parseLocalDate(date), parseLocalTime(t));

const explanation = (state: ExplanationView['state']): ExplanationView => ({
  personnelId: 'TNM001',
  workDate: D,
  requestType: 'MISSING_PUNCH',
  shift: 'Chiều',
  deadline: at('2026-12-08', '10:00'),
  issue: 'Thiếu Check-out chiều',
  state,
});

const REQUEST: HrRequest = {
  requestId: 'REQ-20261207-TNM001-MISSING_PUNCH-Chiều',
  type: 'MISSING_PUNCH',
  personnelId: 'TNM001',
  workDate: D,
  shift: 'Chiều',
  reason: 'Quên bấm',
  note: 'về muộn quên bấm',
  preNotified: false,
  status: 'Chờ duyệt',
  approver: 'TNM010',
  decidedBy: null,
  decidedAt: null,
  submitDeadline: at('2026-12-08', '10:00'),
  otStart: null,
  otEnd: null,
  createdAt: at('2026-12-07', '18:30'),
};

const approval = (state: ApprovalView['state'], request: HrRequest = REQUEST): ApprovalView => ({
  request,
  requester: { personnelId: 'TNM001', fullName: 'Nguyễn Văn A', unit: 'Ocean' },
  punches: { inMorning: at('2026-12-07', '08:00'), outMorning: at('2026-12-07', '12:00'), inAfternoon: at('2026-12-07', '13:30'), outAfternoon: null },
  state,
});

describe('thẻ giải trình', () => {
  test('thẻ giải trình mở: có ô reasonChoice, note, nút explain, hiện hạn chót DD/MM/YYYY HH:MM', () => {
    const c = renderExplanation(explanation({ kind: 'open' }));
    expect(inputIds(c)).toEqual(['reasonChoice', 'note']);
    expect(findAction(c, 'explain', { personnelId: 'TNM001', workDate: D, requestType: 'MISSING_PUNCH', shift: 'Chiều' })).toBeDefined();
    expect(allText(c)).toContain('08/12/2026 10:00');
    expect(allText(c)).toContain('Thiếu Check-out chiều');
    expect(allText(c)).toContain('Quên bấm');
  });

  test('thẻ giải trình quá hạn: khóa, không có action', () => {
    const c = renderExplanation(explanation({ kind: 'expired' }));
    expect(allActions(c)).toHaveLength(0);
    expect(inputIds(c)).toEqual([]);
    expect(allText(c)).toContain('quá hạn');
  });

  test('đã gửi: hiện trạng thái đơn', () => {
    expect(allText(renderExplanation(explanation({ kind: 'submitted', status: 'Chờ duyệt' })))).toContain('Chờ duyệt');
  });

  test('NO_LOGWORK dùng danh sách lý do riêng', () => {
    const c = renderExplanation({ ...explanation({ kind: 'open' }), requestType: 'NO_LOGWORK', shift: null });
    expect(allText(c)).toContain('Quên cập nhật ClickUp');
    expect(findAction(c, 'explain', { shift: null })).toBeDefined();
  });
});

describe('thẻ duyệt', () => {
  test('thẻ duyệt chờ: có Duyệt, Từ chối, Xem chi tiết', () => {
    const c = renderApproval(approval({ kind: 'pending', approveBlocked: null }));
    expect(findAction(c, 'decide', { decision: 'approve', from: 'approval', requestId: REQUEST.requestId })).toBeDefined();
    expect(findAction(c, 'decide', { decision: 'reject', from: 'approval' })).toBeDefined();
    const detail = allActions(c).find((a) => a.type === 'Action.ShowCard');
    expect(detail?.title).toBe('Xem chi tiết');
    const detailText = allText(detail!.card as Card);
    expect(detailText).toContain('Quên bấm');
    expect(detailText).toContain('về muộn quên bấm');
    expect(detailText).toContain('13:30');
    expect(detailText).toContain('—');
    expect(inputIds(c)).toContain('note');
  });

  test('approveBlocked WEEK_USED: không có nút Duyệt, vẫn có Từ chối, có chữ đã dùng ân hạn', () => {
    const c = renderApproval(approval({ kind: 'pending', approveBlocked: 'WEEK_USED' }, { ...REQUEST, type: 'LATE_GRACE', shift: 'Sáng' }));
    expect(findAction(c, 'decide', { decision: 'approve' })).toBeUndefined();
    expect(findAction(c, 'decide', { decision: 'reject' })).toBeDefined();
    expect(allText(c)).toContain('đã dùng ân hạn');
  });

  test('đã quyết: hiện Đã duyệt bởi <tên> lúc HH:MM, không có action', () => {
    const c = renderApproval(
      approval({ kind: 'decided', status: 'Đã duyệt', decidedByName: 'Phạm Head Ocean', decidedAt: at('2026-12-08', '09:15') }),
    );
    expect(allText(c)).toContain('Đã duyệt bởi Phạm Head Ocean lúc 09:15');
    expect(allActions(c)).toHaveLength(0);
  });

  test('đã duyệt nhưng chưa cập nhật bản ghi: có nút thử lại', () => {
    const c = renderApproval(
      approval({ kind: 'decided', status: 'Đã duyệt', decidedByName: 'X', decidedAt: at('2026-12-08', '09:15'), retry: true }),
    );
    expect(allText(c)).toContain('bấm lại để thử');
    expect(findAction(c, 'decide', { decision: 'approve' })).toBeDefined();
  });

  test('forbidden: không có action', () => {
    const c = renderApproval(approval({ kind: 'forbidden' }));
    expect(allActions(c)).toHaveLength(0);
    expect(allText(c)).toContain('không có quyền');
  });

  test('thẻ OT hiện OTStart và OTEnd', () => {
    const ot = { ...REQUEST, type: 'OT' as const, shift: null, otStart: at('2026-12-12', '09:00'), otEnd: at('2026-12-12', '12:00') };
    const c = renderApproval(approval({ kind: 'pending', approveBlocked: null }, ot));
    expect(allText(c)).toContain('09:00–12:00');
    expect(allText(c)).toContain('OTStart');
    expect(allText(c)).toContain('Đơn đăng ký OT');
  });
});
