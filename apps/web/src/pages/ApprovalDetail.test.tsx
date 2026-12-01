import type { ActionResultDto, ApprovalViewDto, HrRequestDto, MeDto, ViewDto } from '@hr-bot/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, mainButtons, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const headMe: MeDto = {
  upn: 'h@x.vn',
  isOwner: false,
  employee: { personnelId: 'H1', fullName: 'Trần Thị Head', role: 'Head', unit: 'Dev' },
};

const PATH = '/duyet/R1';
const GET = 'GET /api/approvals/R1';

// 02:15Z = 09:15 giờ VN
const request = (over: Partial<HrRequestDto> = {}): HrRequestDto => ({
  requestId: 'R1',
  type: 'LATE_GRACE',
  personnelId: 'P1',
  workDate: '2026-11-30',
  shift: 'Sáng',
  reason: 'Kẹt xe',
  note: null,
  preNotified: false,
  status: 'Chờ duyệt',
  approver: 'H1',
  decidedBy: null,
  decidedAt: null,
  submitDeadline: null,
  otStart: null,
  otEnd: null,
  createdAt: '2026-11-30T01:00:00.000Z',
  ...over,
});

const approval = (
  state: ApprovalViewDto['state'] = { kind: 'pending', approveBlocked: null },
  over: Partial<ApprovalViewDto> = {},
  req: Partial<HrRequestDto> = {},
): ViewDto => ({
  kind: 'approval',
  view: {
    request: request(req),
    requester: { personnelId: 'P1', fullName: 'Nguyễn Văn A', unit: 'Dev' },
    punches: {
      inMorning: '2026-11-30T02:15:00.000Z',
      outMorning: null,
      inAfternoon: null,
      outAfternoon: null,
    },
    state,
    ...over,
  },
});

const setup = (view: ViewDto, extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({ 'GET /api/me': () => json(headMe), [GET]: () => json(view), ...extra });

const result = (view: ViewDto): ActionResultDto => ({ kind: 'view', view });
const decided = (status: 'Đã duyệt' | 'Từ chối', over: Partial<Extract<ApprovalViewDto['state'], { kind: 'decided' }>> = {}) =>
  approval({ kind: 'decided', status, decidedByName: 'Trần Thị Head', decidedAt: '2026-11-30T03:30:00.000Z', ...over });

test('hiện tóm tắt đơn', async () => {
  setup(approval({ kind: 'pending', approveBlocked: null }, {}, { preNotified: true, shift: 'Sáng' }));
  renderRoute(PATH);
  expect(await screen.findByText('Đơn xin ân hạn đi muộn')).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  expect(main.getByText('Người nộp').nextElementSibling).toHaveTextContent('Nguyễn Văn A (P1) · Dev');
  expect(main.getByText('Ngày').nextElementSibling).toHaveTextContent('30/11/2026');
  expect(main.getByText('Ca').nextElementSibling).toHaveTextContent('Sáng');
  expect(main.getByText('Lý do').nextElementSibling).toHaveTextContent('Kẹt xe');
  expect(main.getByText('Báo trước').nextElementSibling).toHaveTextContent('Có');
  expect(main.queryByText('Giờ OT')).not.toBeInTheDocument();
});

test('lý do trống hiện dấu gạch, không báo trước và không ca thì ẩn dòng', async () => {
  setup(approval(undefined, {}, { reason: '', shift: null, preNotified: false }));
  renderRoute(PATH);
  const main = within(await screen.findByRole('main'));
  expect((await main.findByText('Lý do')).nextElementSibling).toHaveTextContent('—');
  expect(main.queryByText('Ca')).not.toBeInTheDocument();
  expect(main.queryByText('Báo trước')).not.toBeInTheDocument();
});

test('hiện các mốc và OT', async () => {
  setup(
    approval(
      undefined,
      {},
      { type: 'OT', note: 'Làm cuối tuần', otStart: '2026-11-30T11:00:00.000Z', otEnd: '2026-11-30T13:30:00.000Z' },
    ),
  );
  renderRoute(PATH);
  const main = within(await screen.findByRole('main'));
  expect(await main.findByText('Đơn đăng ký OT')).toBeInTheDocument();
  expect(main.getByText('Ghi chú').nextElementSibling).toHaveTextContent('Làm cuối tuần');
  expect(main.getByText('In sáng').nextElementSibling).toHaveTextContent('09:15');
  expect(main.getByText('Out sáng').nextElementSibling).toHaveTextContent('—');
  expect(main.getByText('In chiều').nextElementSibling).toHaveTextContent('—');
  expect(main.getByText('Out chiều').nextElementSibling).toHaveTextContent('—');
  expect(main.getByText('Giờ OT').nextElementSibling).toHaveTextContent('18:00–20:30');
  expect(main.getByText('OTStart').nextElementSibling).toHaveTextContent('18:00');
  expect(main.getByText('OTEnd').nextElementSibling).toHaveTextContent('20:30');
});

test('chưa có bản ghi chấm công', async () => {
  setup(approval(undefined, { punches: null }));
  renderRoute(PATH);
  const main = within(await screen.findByRole('main'));
  expect((await main.findByText('Mốc giờ')).nextElementSibling).toHaveTextContent('Chưa có bản ghi chấm công');
  expect(main.queryByText('In sáng')).not.toBeInTheDocument();
  expect(main.getByText('Ghi chú').nextElementSibling).toHaveTextContent('—');
});

test('Duyệt gọi POST /api/actions đúng body và hiện trạng thái đã duyệt, không còn nút', async () => {
  const mock = setup(approval(), { 'POST /api/actions': () => json(result(decided('Đã duyệt'))) });
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  expect(await screen.findByText('Đã duyệt bởi Trần Thị Head lúc 10:30')).toBeInTheDocument();
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[0]!)).toEqual({
    verb: 'decide',
    requestId: 'R1',
    decision: 'approve',
    note: '',
    from: 'approval',
  });
  expect(mainButtons()).toHaveLength(0);
});

test('từ chối gửi decision=reject kèm note', async () => {
  const mock = setup(approval(), { 'POST /api/actions': () => json(result(decided('Từ chối'))) });
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }));
  const dialog = await screen.findByRole('dialog');
  const note = within(dialog).getByLabelText('Ghi chú khi từ chối (không bắt buộc)');
  expect(note).toHaveAttribute('maxlength', '500');
  fireEvent.change(note, { target: { value: 'Thiếu minh chứng' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận từ chối' }));
  expect(await screen.findByText('Đã từ chối bởi Trần Thị Head lúc 10:30')).toBeInTheDocument();
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[0]!)).toEqual({
    verb: 'decide',
    requestId: 'R1',
    decision: 'reject',
    note: 'Thiếu minh chứng',
    from: 'approval',
  });
  expect(mainButtons()).toHaveLength(0);
});

test('từ chối không ghi chú vẫn gửi được (ghi chú không bắt buộc)', async () => {
  const mock = setup(approval(), { 'POST /api/actions': () => json(result(decided('Từ chối'))) });
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Xác nhận từ chối' }));
  await screen.findByText('Đã từ chối bởi Trần Thị Head lúc 10:30');
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[0]!)).toMatchObject({ decision: 'reject', note: '' });
});

test('hủy hộp từ chối thì không gửi gì', async () => {
  const mock = setup(approval());
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Từ chối' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hủy' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(callsTo(mock, 'POST /api/actions')).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Duyệt' })).toBeEnabled();
});

test('WEEK_USED khóa nút Duyệt, hiện cảnh báo, Từ chối vẫn bấm được', async () => {
  setup(approval({ kind: 'pending', approveBlocked: 'WEEK_USED' }));
  renderRoute(PATH);
  expect(await screen.findByRole('button', { name: 'Duyệt' })).toBeDisabled();
  expect(screen.getByText('Tuần này người nộp đã dùng ân hạn, không duyệt thêm được. Bạn vẫn có thể từ chối.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Từ chối' })).toBeEnabled();
});

test('đơn decided hiện trạng thái, không còn nút', async () => {
  setup(decided('Đã duyệt'));
  renderRoute(PATH);
  expect(await screen.findByText('Đã duyệt bởi Trần Thị Head lúc 10:30')).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('đơn do người khác duyệt lúc mở trang: kết quả POST hiện trạng thái trả về, không giả định còn chờ', async () => {
  setup(approval(), {
    'POST /api/actions': () => json(result(decided('Từ chối', { decidedByName: 'Phạm Văn Khác' }))),
  });
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  // Chính người bấm Duyệt, nhưng đơn đã bị người khác từ chối trước đó.
  expect(await screen.findByText('Đã từ chối bởi Phạm Văn Khác lúc 10:30')).toBeInTheDocument();
  expect(screen.queryByText(/Đã duyệt bởi/)).not.toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('retry hiện nút thử lại và gửi lại decision=approve', async () => {
  const mock = setup(approval(), {
    'POST /api/actions': (() => {
      let n = 0;
      return () => json(result(n++ === 0 ? decided('Đã duyệt', { retry: true }) : decided('Đã duyệt')));
    })(),
  });
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  expect(await screen.findByText('Chưa cập nhật được bản ghi, bấm lại để thử.')).toBeInTheDocument();
  expect(screen.getByText('Đã duyệt bởi Trần Thị Head lúc 10:30')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Thử cập nhật lại' }));
  await waitFor(() => expect(screen.queryByText('Chưa cập nhật được bản ghi, bấm lại để thử.')).not.toBeInTheDocument());
  expect(callsTo(mock, 'POST /api/actions')).toHaveLength(2);
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[1]!)).toEqual({
    verb: 'decide',
    requestId: 'R1',
    decision: 'approve',
    note: '',
    from: 'approval',
  });
  expect(mainButtons()).toHaveLength(0);
});

test('forbidden không có nút', async () => {
  setup(approval({ kind: 'forbidden' }));
  renderRoute(PATH);
  expect(await screen.findByText('Bạn không có quyền quyết đơn này.')).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('404 vào trang không tìm thấy', async () => {
  mockApi({ 'GET /api/me': () => json(headMe), [GET]: () => json({ error: 'Không tìm thấy.' }, 404) });
  renderRoute(PATH);
  expect(await screen.findByText('Không tìm thấy trang.')).toBeInTheDocument();
});

test('lỗi tải khác hiện Thử lại', async () => {
  let n = 0;
  mockApi({
    'GET /api/me': () => json(headMe),
    [GET]: () => (++n === 1 ? json({ error: 'Bot gặp lỗi.' }, 500) : json(approval())),
  });
  renderRoute(PATH);
  expect(await screen.findByRole('alert')).toHaveTextContent('Bot gặp lỗi.');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByRole('button', { name: 'Duyệt' })).toBeInTheDocument();
});

test('mã đơn được encode trong đường dẫn API', async () => {
  const mock = mockApi({
    'GET /api/me': () => json(headMe),
    'GET /api/approvals/R%2F2': () => json(approval(undefined, {}, { requestId: 'R/2' })),
  });
  renderRoute('/duyet/R%2F2');
  await screen.findByRole('button', { name: 'Duyệt' });
  expect(callsTo(mock, 'GET /api/approvals/R%2F2')).toHaveLength(1);
});

test('người xem không có hồ sơ nhân viên hiện lời nhắn liên hệ HR, không gọi API', async () => {
  const mock = mockApi({ 'GET /api/me': () => json({ upn: 'o@x.vn', isOwner: true, employee: null } satisfies MeDto) });
  renderRoute(PATH);
  expect(await screen.findByText('Chưa nhận ra bạn, liên hệ HR.')).toBeInTheDocument();
  expect(callsTo(mock, GET)).toHaveLength(0);
});

test('kết quả message hiện ngay và tải lại đơn (đơn có thể đã đổi)', async () => {
  let n = 0;
  const mock = setup(approval(), {
    [GET]: () => json(++n === 1 ? approval() : decided('Đã duyệt', { decidedByName: 'Phạm Văn Khác' })),
    'POST /api/actions': () => json({ kind: 'message', text: 'Bạn không có quyền quyết đơn này.' } satisfies ActionResultDto),
  });
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  expect(await screen.findByText('Đã duyệt bởi Phạm Văn Khác lúc 10:30')).toBeInTheDocument();
  expect(within(screen.getByRole('main')).getByText('Bạn không có quyền quyết đơn này.')).toBeInTheDocument();
  expect(callsTo(mock, GET)).toHaveLength(2);
});

test('lỗi khi gửi vẫn tải lại đơn (server có thể đã ghi) và giữ alert lỗi', async () => {
  let n = 0;
  const mock = setup(approval(), {
    [GET]: () => json(++n === 1 ? approval() : decided('Đã duyệt')),
    'POST /api/actions': () => json({ error: 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.' }, 500),
  });
  renderRoute(PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Duyệt' }));
  expect(await screen.findByText('Đã duyệt bởi Trần Thị Head lúc 10:30')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Bot gặp lỗi khi xử lý lượt bấm');
  expect(callsTo(mock, GET)).toHaveLength(2);
  expect(mainButtons()).toHaveLength(0);
});

test('mốc hoặc giờ quyết null/sai không hiện Invalid Date', async () => {
  setup(
    approval(
      { kind: 'decided', status: 'Đã duyệt', decidedByName: 'Trần Thị Head', decidedAt: 'không phải ngày' },
      { punches: { inMorning: null, outMorning: 'hỏng', inAfternoon: null, outAfternoon: null } },
      { otStart: null, otEnd: null },
    ),
  );
  renderRoute(PATH);
  expect(await screen.findByText('Đã duyệt bởi Trần Thị Head lúc —')).toBeInTheDocument();
  expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
});
