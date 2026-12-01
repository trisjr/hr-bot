import type { ActionResultDto, ExplanationViewDto, ViewDto } from '@hr-bot/contract';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, mainButtons, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const SANG_PATH = '/giai-trinh/2026-11-30/MISSING_PUNCH/S%C3%A1ng';
const SANG_API = 'GET /api/explanations/2026-11-30/MISSING_PUNCH/S%C3%A1ng';

// 03:00Z = 10:00 giờ VN
const explanation = (state: ExplanationViewDto['state'], over: Partial<ExplanationViewDto> = {}): ViewDto => ({
  kind: 'explanation',
  view: {
    personnelId: 'P1',
    workDate: '2026-11-30',
    requestType: 'MISSING_PUNCH',
    shift: 'Sáng',
    deadline: '2026-12-08T03:00:00.000Z',
    issue: 'Thiếu Out sáng',
    state,
    ...over,
  },
});

const setup = (view: ViewDto | (() => Response), extra: Parameters<typeof mockApi>[0] = {}, key = SANG_API) =>
  mockApi({
    'GET /api/me': () => json(memberMe),
    [key]: () => (typeof view === 'function' ? view() : json(view)),
    ...extra,
  });

test('hiện ngày, vấn đề, hạn chót', async () => {
  setup(explanation({ kind: 'open' }));
  renderRoute(SANG_PATH);
  expect(await screen.findByText('Yêu cầu giải trình chấm công')).toBeInTheDocument();
  const facts = within(screen.getByRole('main'));
  expect(facts.getByText('Ngày').nextElementSibling).toHaveTextContent('30/11/2026');
  expect(facts.getByText('Vấn đề').nextElementSibling).toHaveTextContent('Thiếu Out sáng');
  expect(facts.getByText('Hạn chót').nextElementSibling).toHaveTextContent('08/12/2026 10:00');
});

test('form có danh sách lý do theo loại dạng radio và ghi chú tối đa 1000', async () => {
  setup(explanation({ kind: 'open', hint: 'Bạn còn 7 ngày để nộp.' }));
  renderRoute(SANG_PATH);
  const group = await screen.findByRole('radiogroup', { name: 'Lý do giải trình' });
  const radios = within(group).getAllByRole('radio');
  expect(radios.map((r) => r.getAttribute('value'))).toEqual([
    'Quên bấm',
    'Lỗi mạng hoặc thiết bị',
    'Làm việc bên ngoài',
    'Khác',
  ]);
  expect(screen.getByLabelText('Ghi chú chi tiết')).toHaveAttribute('maxlength', '1000');
  expect(screen.getByText('Bạn còn 7 ngày để nộp.')).toBeInTheDocument();
});

test('gửi form gọi POST /api/actions đúng body và hiện view trả về', async () => {
  const mock = setup(explanation({ kind: 'open' }), {
    'POST /api/actions': () =>
      json({ kind: 'view', view: explanation({ kind: 'submitted', status: 'Chờ duyệt' }) } satisfies ActionResultDto),
  });
  renderRoute(SANG_PATH);
  fireEvent.click(await screen.findByRole('radio', { name: 'Quên bấm' }));
  fireEvent.change(screen.getByLabelText('Ghi chú chi tiết'), { target: { value: 'Mải họp' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi giải trình' }));
  expect(await screen.findByText('Đã gửi giải trình. Trạng thái: Chờ duyệt.')).toBeInTheDocument();
  const posts = callsTo(mock, 'POST /api/actions');
  expect(posts).toHaveLength(1);
  expect(bodyOf(posts[0] as never)).toEqual({
    verb: 'explain',
    personnelId: 'P1',
    workDate: '2026-11-30',
    requestType: 'MISSING_PUNCH',
    shift: 'Sáng',
    reasonChoice: 'Quên bấm',
    note: 'Mải họp',
  });
  expect(mainButtons()).toHaveLength(0);
});

test('NO_LOGWORK gửi shift rỗng', async () => {
  const mock = setup(
    explanation({ kind: 'open' }, { requestType: 'NO_LOGWORK', shift: null, issue: 'Chưa có logwork' }),
    { 'POST /api/actions': () => json({ kind: 'message', text: 'Đã nhận.' } satisfies ActionResultDto) },
    'GET /api/explanations/2026-11-30/NO_LOGWORK',
  );
  renderRoute('/giai-trinh/2026-11-30/NO_LOGWORK');
  const group = await screen.findByRole('radiogroup', { name: 'Lý do giải trình' });
  expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual([
    'Quên cập nhật ClickUp',
    'Việc không có task',
    'Khác',
  ]);
  fireEvent.click(within(group).getByRole('radio', { name: 'Khác' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gửi giải trình' }));
  expect(await within(screen.getByRole('main')).findByText('Đã nhận.')).toBeInTheDocument();
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[0] as never)).toMatchObject({
    requestType: 'NO_LOGWORK',
    shift: '',
    reasonChoice: 'Khác',
    note: '',
  });
});

test('chưa chọn lý do thì báo lỗi và không gửi', async () => {
  const mock = setup(explanation({ kind: 'open' }));
  renderRoute(SANG_PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Gửi giải trình' }));
  expect(await screen.findByText('Chọn lý do trước khi gửi.')).toBeInTheDocument();
  expect(screen.getByRole('radiogroup', { name: 'Lý do giải trình' })).toHaveAttribute('aria-invalid', 'true');
  expect(callsTo(mock, 'POST /api/actions')).toHaveLength(0);
});

test('thẻ không hợp lệ hiện đúng câu của API', async () => {
  setup(explanation({ kind: 'open' }), {
    'POST /api/actions': () => json({ error: 'Thẻ không hợp lệ hoặc không còn dùng được.' }, 400),
  });
  renderRoute(SANG_PATH);
  fireEvent.click(await screen.findByRole('radio', { name: 'Khác' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gửi giải trình' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Thẻ không hợp lệ hoặc không còn dùng được.');
  expect(screen.getByRole('button', { name: 'Gửi giải trình' })).toBeEnabled();
});

test('đơn đã nộp hiện trạng thái, không còn nút', async () => {
  setup(explanation({ kind: 'submitted', status: 'Đã duyệt' }));
  renderRoute(SANG_PATH);
  expect(await screen.findByText('Đã gửi giải trình. Trạng thái: Đã duyệt.')).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('chưa mở hiện text của API', async () => {
  setup({ kind: 'notice', title: 'Giải trình', lines: ['Giải trình mở lúc 18:00 ngày 30/11/2026.'] });
  renderRoute(SANG_PATH);
  expect(await screen.findByText('Giải trình mở lúc 18:00 ngày 30/11/2026.')).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('tham số sai vào 404', async () => {
  setup(() => json({ error: 'Không tìm thấy.' }, 404), {}, 'GET /api/explanations/2026-13-40/NO_LOGWORK');
  renderRoute('/giai-trinh/2026-13-40/NO_LOGWORK');
  expect(await screen.findByRole('heading', { name: 'Không tìm thấy' })).toBeInTheDocument();
  expect(screen.getByText('Không tìm thấy trang.')).toBeInTheDocument();
});

test('chưa nhận ra hiện lời nhắn liên hệ HR, không gọi API', async () => {
  const mock = mockApi({ 'GET /api/me': () => json({ upn: 'la@x.vn', isOwner: false, employee: null }) });
  renderRoute(SANG_PATH);
  expect(await screen.findByText('Chưa nhận ra bạn, liên hệ HR.')).toBeInTheDocument();
  expect(mock).toHaveBeenCalledTimes(1);
});

test('đang tải hiện trạng thái đang tải', async () => {
  mockApi({
    'GET /api/me': () => json(memberMe),
    [SANG_API]: () => new Promise<Response>(() => undefined),
  });
  renderRoute(SANG_PATH);
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Đang tải');
});

test('lỗi tải hiện Thử lại', async () => {
  let n = 0;
  const mock = setup(() => (n++ === 0 ? json({ error: 'Máy chủ lỗi.' }, 500) : json(explanation({ kind: 'open' }))));
  renderRoute(SANG_PATH);
  expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ lỗi.');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByRole('button', { name: 'Gửi giải trình' })).toBeInTheDocument();
  expect(callsTo(mock, SANG_API)).toHaveLength(2);
});
