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
    issue: 'Missing Morning Check-out',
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
  expect(await screen.findByText('Attendance Explanation Request')).toBeInTheDocument();
  const facts = within(screen.getByRole('main'));
  expect(facts.getByText('Date').nextElementSibling).toHaveTextContent('30/11/2026');
  expect(facts.getByText('Issue').nextElementSibling).toHaveTextContent('Missing Morning Check-out');
  expect(facts.getByText('Deadline').nextElementSibling).toHaveTextContent('08/12/2026 10:00');
});

test('form có danh sách lý do theo loại dạng radio và ghi chú tối đa 1000', async () => {
  setup(explanation({ kind: 'open', hint: 'You have 7 days left to submit.' }));
  renderRoute(SANG_PATH);
  const group = await screen.findByRole('radiogroup', { name: 'Reason' });
  const radios = within(group).getAllByRole('radio');
  expect(radios.map((r) => r.getAttribute('value'))).toEqual([
    'Forgot to punch',
    'Network or device issue',
    'Working offsite',
    'Other',
  ]);
  expect(screen.getByLabelText('Detailed note')).toHaveAttribute('maxlength', '1000');
  expect(screen.getByText('You have 7 days left to submit.')).toBeInTheDocument();
});

test('gửi form gọi POST /api/actions đúng body và hiện view trả về', async () => {
  const mock = setup(explanation({ kind: 'open' }), {
    'POST /api/actions': () =>
      json({ kind: 'view', view: explanation({ kind: 'submitted', status: 'Chờ duyệt' }) } satisfies ActionResultDto),
  });
  renderRoute(SANG_PATH);
  fireEvent.click(await screen.findByRole('radio', { name: 'Forgot to punch' }));
  fireEvent.change(screen.getByLabelText('Detailed note'), { target: { value: 'Mải họp' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit explanation' }));
  expect(await screen.findByText('Explanation submitted. Status: Pending.')).toBeInTheDocument();
  const posts = callsTo(mock, 'POST /api/actions');
  expect(posts).toHaveLength(1);
  expect(bodyOf(posts[0] as never)).toEqual({
    verb: 'explain',
    personnelId: 'P1',
    workDate: '2026-11-30',
    requestType: 'MISSING_PUNCH',
    shift: 'Sáng',
    reasonChoice: 'Forgot to punch',
    note: 'Mải họp',
  });
  expect(mainButtons()).toHaveLength(0);
});

test('NO_LOGWORK gửi shift rỗng', async () => {
  const mock = setup(
    explanation({ kind: 'open' }, { requestType: 'NO_LOGWORK', shift: null, issue: 'Missing ClickUp logwork' }),
    { 'POST /api/actions': () => json({ kind: 'message', text: 'Received.' } satisfies ActionResultDto) },
    'GET /api/explanations/2026-11-30/NO_LOGWORK',
  );
  renderRoute('/giai-trinh/2026-11-30/NO_LOGWORK');
  const group = await screen.findByRole('radiogroup', { name: 'Reason' });
  expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual([
    'Forgot to update ClickUp',
    'Work has no task',
    'Other',
  ]);
  fireEvent.click(within(group).getByRole('radio', { name: 'Other' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit explanation' }));
  expect(await within(screen.getByRole('main')).findByText('Received.')).toBeInTheDocument();
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[0] as never)).toMatchObject({
    requestType: 'NO_LOGWORK',
    shift: '',
    reasonChoice: 'Other',
    note: '',
  });
});

test('chưa chọn lý do thì báo lỗi và không gửi', async () => {
  const mock = setup(explanation({ kind: 'open' }));
  renderRoute(SANG_PATH);
  fireEvent.click(await screen.findByRole('button', { name: 'Submit explanation' }));
  expect(await screen.findByText('Select a reason before submitting.')).toBeInTheDocument();
  expect(screen.getByRole('radiogroup', { name: 'Reason' })).toHaveAttribute('aria-invalid', 'true');
  expect(callsTo(mock, 'POST /api/actions')).toHaveLength(0);
});

test('thẻ không hợp lệ hiện đúng câu của API', async () => {
  setup(explanation({ kind: 'open' }), {
    'POST /api/actions': () => json({ error: 'This card is invalid or no longer usable.' }, 400),
  });
  renderRoute(SANG_PATH);
  fireEvent.click(await screen.findByRole('radio', { name: 'Other' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit explanation' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This card is invalid or no longer usable.');
  expect(screen.getByRole('button', { name: 'Submit explanation' })).toBeEnabled();
});

test('đơn đã nộp hiện trạng thái, không còn nút', async () => {
  setup(explanation({ kind: 'submitted', status: 'Đã duyệt' }));
  renderRoute(SANG_PATH);
  expect(await screen.findByText('Explanation submitted. Status: Approved.')).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('chưa mở hiện text của API', async () => {
  setup({ kind: 'notice', title: 'Explanation', lines: ['Explanations open at 18:00 on 30/11/2026.'] });
  renderRoute(SANG_PATH);
  expect(await screen.findByText('Explanations open at 18:00 on 30/11/2026.')).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('tham số sai vào 404', async () => {
  setup(() => json({ error: 'Not found.' }, 404), {}, 'GET /api/explanations/2026-13-40/NO_LOGWORK');
  renderRoute('/giai-trinh/2026-13-40/NO_LOGWORK');
  expect(await screen.findByRole('heading', { name: 'Not found' })).toBeInTheDocument();
  expect(screen.getByText('Page not found.')).toBeInTheDocument();
});

test('chưa nhận ra hiện lời nhắn liên hệ HR, không gọi API', async () => {
  const mock = mockApi({ 'GET /api/me': () => json({ upn: 'la@x.vn', isOwner: false, employee: null }) });
  renderRoute(SANG_PATH);
  expect(await screen.findByText('Account not recognized. Please contact HR.')).toBeInTheDocument();
  expect(mock).toHaveBeenCalledTimes(1);
});

test('đang tải hiện trạng thái đang tải', async () => {
  mockApi({
    'GET /api/me': () => json(memberMe),
    [SANG_API]: () => new Promise<Response>(() => undefined),
  });
  renderRoute(SANG_PATH);
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Loading');
});

test('lỗi tải hiện Retry', async () => {
  let n = 0;
  const mock = setup(() => (n++ === 0 ? json({ error: 'Server error.' }, 500) : json(explanation({ kind: 'open' }))));
  renderRoute(SANG_PATH);
  expect(await screen.findByRole('alert')).toHaveTextContent('Server error.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('button', { name: 'Submit explanation' })).toBeInTheDocument();
  expect(callsTo(mock, SANG_API)).toHaveLength(2);
});
