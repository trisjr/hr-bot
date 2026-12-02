import type { ActionResultDto, CheckInViewDto, CheckOutViewDto, ViewDto } from '@hr-bot/contract';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ViewCard } from './ViewCard';

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** `fetch` giả; trả về mock để kiểm body đã gửi. */
function stubFetch(...responses: Response[]) {
  const mock = vi.fn();
  for (const r of responses) mock.mockResolvedValueOnce(r);
  vi.stubGlobal('fetch', mock);
  return mock;
}

function postedBody(mock: ReturnType<typeof vi.fn>, call = 0): unknown {
  const init = mock.mock.calls[call]![1] as RequestInit;
  return JSON.parse(init.body as string);
}

const onResult = vi.fn<(r: ActionResultDto) => void>();
const onError = vi.fn<() => void>();

function renderCard(view: ViewDto) {
  onResult.mockClear();
  onError.mockClear();
  return render(<ViewCard view={view} returnTo="/" onResult={onResult} onError={onError} />);
}

/** Dòng chữ (thẻ p) có đúng nội dung, kể cả khi giờ nằm trong thẻ con. */
const line = (text: string) =>
  screen.getByText((_, el) => el instanceof HTMLElement && el.tagName === 'P' && el.textContent === text);

const checkIn = (state: CheckInViewDto['state'], over: Partial<CheckInViewDto> = {}): ViewDto => ({
  kind: 'checkIn',
  view: { personnelId: 'P1', workDate: '2026-11-30', shift: 'Sáng', state, ...over },
});

const checkOut = (state: CheckOutViewDto['state'], over: Partial<CheckOutViewDto> = {}): ViewDto => ({
  kind: 'checkOut',
  view: { personnelId: 'P1', workDate: '2026-11-30', shift: 'Chiều', logwork: null, state, ...over },
});

// 01:05Z = 08:05 giờ VN
const IN_AT = '2026-11-30T01:05:00.000Z';
const OUT_AT = '2026-11-30T10:30:00.000Z';

test('bấm Check-in gọi POST /api/actions với workDate của view', async () => {
  const done = checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: false });
  const mock = stubFetch(json({ kind: 'view', view: done } satisfies ActionResultDto));
  renderCard(checkIn({ kind: 'open' }, { workDate: '2026-11-27' }));
  expect(line('Click to record your shift check-in.')).toBeInTheDocument();
  expect(screen.getByText('Date 27/11/2026')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText(/Checked in at/)).toBeInTheDocument();
  expect(mock).toHaveBeenCalledWith('/api/actions', expect.objectContaining({ method: 'POST' }));
  expect(postedBody(mock)).toEqual({
    verb: 'punch',
    personnelId: 'P1',
    workDate: '2026-11-27',
    shift: 'Sáng',
    card: 'CHECK_IN',
    choice: 'confirm',
  });
  expect(onResult).toHaveBeenCalledWith({ kind: 'view', view: done });
  expect(screen.queryByRole('button', { name: 'Check-in' })).not.toBeInTheDocument();
});

test('nút khóa lúc đang gửi', async () => {
  let release: (r: Response) => void = () => undefined;
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((r) => (release = r))));
  renderCard(checkIn({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Check-in' })).toBeDisabled());
  release(json({ kind: 'message', text: 'Done' }));
  await screen.findByText('Done');
  expect(screen.getByRole('button', { name: 'Check-in' })).toBeEnabled();
});

test('kết quả message hiện ngay, thẻ giữ nguyên', async () => {
  stubFetch(json({ kind: 'message', text: 'You have already checked in.' }));
  renderCard(checkIn({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText('You have already checked in.')).toBeInTheDocument();
});

test('inAt null không hiện Invalid Date', () => {
  renderCard(checkIn({ kind: 'done', inAt: null as unknown as string, late: { kind: 'none' }, outAt: null, canLeaveEarly: false }));
  expect(line('Checked in at —')).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('Invalid Date');
});

test('check-in xong: giờ VN, <time> có dateTime', () => {
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: false }));
  expect(line('Checked in at 08:05')).toBeInTheDocument();
  expect(screen.getByText('08:05')).toHaveAttribute('datetime', IN_AT);
});

test('hỏi lý do muộn gửi verb=lateReason', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Submitted.' }));
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'askReason', lateMinutes: 12 }, outAt: null, canLeaveEarly: false }));
  expect(line('You are 12 minutes late. Enter a reason to request grace from Admin (optional).')).toBeInTheDocument();
  const box = screen.getByLabelText('Reason for being late');
  expect(box).toHaveAttribute('maxlength', '500');
  fireEvent.change(box, { target: { value: 'Kẹt xe' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit reason' }));
  await screen.findByText('Submitted.');
  expect(postedBody(mock)).toEqual({
    verb: 'lateReason',
    personnelId: 'P1',
    workDate: '2026-11-30',
    shift: 'Sáng',
    reason: 'Kẹt xe',
  });
});

test('late ineligible hai lý do', () => {
  const state = (why: 'TOO_LATE' | 'WEEK_USED'): CheckInViewDto['state'] => ({
    kind: 'done',
    inAt: IN_AT,
    late: { kind: 'ineligible', lateMinutes: 40, why },
    outAt: null,
    canLeaveEarly: false,
  });
  const { unmount } = renderCard(checkIn(state('TOO_LATE')));
  expect(line('You are 40 minutes late. Arrivals 30+ minutes late are not eligible for grace.')).toBeInTheDocument();
  unmount();
  renderCard(checkIn(state('WEEK_USED')));
  expect(line('You are 40 minutes late. You have already used your weekly grace allowance.')).toBeInTheDocument();
});

test('late graceRequested và reasonSkipped', () => {
  const state = (late: Extract<CheckInViewDto['state'], { kind: 'done' }>['late']): CheckInViewDto['state'] => ({
    kind: 'done',
    inAt: IN_AT,
    late,
    outAt: null,
    canLeaveEarly: false,
  });
  const a = renderCard(checkIn(state({ kind: 'graceRequested', lateMinutes: 10, preNotified: true })));
  expect(line('You are 10 minutes late. A grace request was sent to Admin using your late notice.')).toBeInTheDocument();
  a.unmount();
  const b = renderCard(checkIn(state({ kind: 'graceRequested', lateMinutes: 10, preNotified: false })));
  expect(line('You are 10 minutes late. Your reason has been sent to Admin for grace approval.')).toBeInTheDocument();
  b.unmount();
  renderCard(checkIn(state({ kind: 'reasonSkipped', lateMinutes: 10 })));
  expect(line('You are 10 minutes late. No reason provided, so no grace request was sent.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Reason for being late')).not.toBeInTheDocument();
});

test('tan ca sớm: nút khi canLeaveEarly, gửi choice=early; xong thì hiện giờ', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Ok' }));
  const { unmount } = renderCard(
    checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: true }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Leave early' }));
  await screen.findByText('Ok');
  expect(postedBody(mock)).toMatchObject({ verb: 'punch', card: 'CHECK_IN', choice: 'early' });
  unmount();
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: OUT_AT, canLeaveEarly: true }));
  expect(line('Left early at 17:30')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Leave early' })).not.toBeInTheDocument();
});

test('không canLeaveEarly thì không có nút Leave early', () => {
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: false }));
  expect(screen.queryByRole('button', { name: 'Leave early' })).not.toBeInTheDocument();
});

test('xác nhận check-out gửi choice=confirm', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Ok' }));
  renderCard(checkOut({ kind: 'open' }, { shift: 'Sáng' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm check-out' }));
  await screen.findByText('Ok');
  expect(postedBody(mock)).toEqual({
    verb: 'punch',
    personnelId: 'P1',
    workDate: '2026-11-30',
    shift: 'Sáng',
    card: 'CHECK_OUT',
    choice: 'confirm',
  });
});

test('sau 18:00 hai lựa chọn, không logwork', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'A' }), json({ kind: 'message', text: 'B' }));
  renderCard(
    checkOut(
      { kind: 'choices' },
      { logwork: { status: 'Có', lines: [{ time: '09:00', category: 'Dev', content: 'Việc', status: 'Done' }], error: null } },
    ),
  );
  expect(line('It is past 18:00. Choose one of the two options:')).toBeInTheDocument();
  expect(screen.queryByText("Today's logwork:")).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirm check-out' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Record actual check-out' }));
  await screen.findByText('A');
  expect(postedBody(mock, 0)).toMatchObject({ card: 'CHECK_OUT', choice: 'actual' });
  fireEvent.click(screen.getByRole('button', { name: 'Forgot to punch' }));
  await screen.findByText('B');
  expect(postedBody(mock, 1)).toMatchObject({ card: 'CHECK_OUT', choice: 'forgot' });
});

test('check-out chiều hiện logwork', () => {
  renderCard(
    checkOut(
      { kind: 'open' },
      {
        logwork: {
          status: 'Có',
          lines: [
            { time: '09:00', category: 'Dev', content: 'Sửa lỗi', status: 'Done' },
            { time: '14:30', category: 'Họp', content: 'Planning', status: '' },
          ],
          error: null,
        },
      },
    ),
  );
  expect(screen.getByText("Today's logwork:")).toBeInTheDocument();
  expect(screen.getByText('[09:00] Dev — Sửa lỗi (Done)')).toBeInTheDocument();
  expect(screen.getByText('[14:30] Họp — Planning')).toBeInTheDocument();
});

test('logwork ca sáng không hiện', () => {
  renderCard(
    checkOut(
      { kind: 'open' },
      { shift: 'Sáng', logwork: { status: 'Có', lines: [{ time: '09:00', category: 'Dev', content: 'x', status: '' }], error: null } },
    ),
  );
  expect(screen.queryByText("Today's logwork:")).not.toBeInTheDocument();
});

test('logwork null hiện Check logwork, gửi verb=recheckLogwork', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Ok' }));
  renderCard(checkOut({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check logwork' }));
  await screen.findByText('Ok');
  expect(postedBody(mock)).toEqual({ verb: 'recheckLogwork', personnelId: 'P1', workDate: '2026-11-30' });
});

test('logwork không có hiện cảnh báo và Recheck', () => {
  renderCard(checkOut({ kind: 'open' }, { logwork: { status: 'Không', lines: [], error: null } }));
  expect(
    screen.getByText(
      '[WARNING] No ClickUp logwork found for you today. Please update your task and click Recheck.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Recheck' })).toBeInTheDocument();
});

test('logwork lỗi đọc', () => {
  renderCard(checkOut({ kind: 'open' }, { logwork: { status: 'Lỗi đọc', lines: [], error: 'x' } }));
  expect(
    screen.getByText('Bot could not read your ClickUp logwork. This will not count as a violation.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Recheck' })).toBeInTheDocument();
});

test('check-out xong: giờ ra, logwork chiều vẫn hiện', () => {
  renderCard(
    checkOut(
      { kind: 'done', outAt: OUT_AT },
      { logwork: { status: 'Có', lines: [{ time: '09:00', category: 'Dev', content: 'Việc', status: '' }], error: null } },
    ),
  );
  expect(line('Checked out at 17:30')).toBeInTheDocument();
  expect(screen.getByText('[09:00] Dev — Việc')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('hết hạn giữ mốc đã ghi, không nút', () => {
  const { unmount } = renderCard(checkIn({ kind: 'expired', inAt: IN_AT, outAt: OUT_AT }));
  expect(screen.getByText('Expired — please submit an explanation')).toBeInTheDocument();
  expect(line('Checked in at 08:05')).toBeInTheDocument();
  expect(line('Left early at 17:30')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  unmount();
  renderCard(checkOut({ kind: 'expired', outAt: OUT_AT }));
  expect(screen.getByText('Expired — please submit an explanation')).toBeInTheDocument();
  expect(line('Checked out at 17:30')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('hết hạn không có mốc thì chỉ có câu hết hạn', () => {
  renderCard(checkIn({ kind: 'expired', inAt: null, outAt: null }));
  expect(screen.getByText('Expired — please submit an explanation')).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('Checked in at');
});

test('lỗi gửi hiện alert', async () => {
  stubFetch(json({ error: 'Bot encountered an error processing your action. Please try again in a few minutes.' }, 500));
  renderCard(checkIn({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Bot encountered an error processing your action. Please try again in a few minutes.');
  expect(onResult).not.toHaveBeenCalled();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Check-in' })).toBeEnabled();
});

test('verb lạ hiện thẻ không hợp lệ', async () => {
  stubFetch(json({ error: 'This card is invalid or no longer usable.' }, 400));
  renderCard(checkIn({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This card is invalid or no longer usable.');
});

test('đổi view từ ngoài (tải lại) thay cho kết quả đã giữ', async () => {
  const done = checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: false });
  stubFetch(json({ kind: 'view', view: done } satisfies ActionResultDto));
  const open = checkIn({ kind: 'open' });
  const { rerender } = renderCard(open);
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  await screen.findByText(/Checked in at/);
  const expired = checkIn({ kind: 'expired', inAt: IN_AT, outAt: null });
  rerender(<ViewCard view={expired} returnTo="/" onResult={onResult} />);
  expect(screen.getByText('Expired — please submit an explanation')).toBeInTheDocument();
});

test('giải trình quá hạn', () => {
  renderCard({
    kind: 'explanation',
    view: {
      personnelId: 'P1',
      workDate: '2026-11-30',
      requestType: 'MISSING_PUNCH',
      shift: 'Sáng',
      deadline: '2026-12-02T03:00:00.000Z',
      issue: 'Missing Morning Check-out',
      state: { kind: 'expired' },
    },
  });
  expect(screen.getByText('Attendance Explanation Request')).toBeInTheDocument();
  expect(screen.getByText('The submission deadline has passed.')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('giải trình đã bổ sung', () => {
  renderCard({
    kind: 'explanation',
    view: {
      personnelId: 'P1',
      workDate: '2026-11-30',
      requestType: 'MISSING_PUNCH',
      shift: 'Sáng',
      deadline: '2026-12-02T03:00:00.000Z',
      issue: 'Missing Morning Check-out',
      state: { kind: 'resolved' },
    },
  });
  expect(screen.getByText('The punch has been recorded; no explanation is needed.')).toBeInTheDocument();
});

test('hint hiện cảnh báo', () => {
  renderCard({
    kind: 'explanation',
    view: {
      personnelId: 'P1',
      workDate: '2026-11-30',
      requestType: 'NO_LOGWORK',
      shift: null,
      deadline: '2026-12-02T03:00:00.000Z',
      issue: 'Missing ClickUp logwork',
      state: { kind: 'open', hint: 'You just updated logwork, please check again.' },
    },
  });
  expect(screen.getByText('You just updated logwork, please check again.')).toBeInTheDocument();
});

test('notice', () => {
  renderCard({ kind: 'notice', title: 'Explanation', lines: ['Explanations open at 18:00 on 07/12/2026.', 'Line two'] });
  expect(screen.getByText('Explanation')).toBeInTheDocument();
  expect(screen.getByText('Explanations open at 18:00 on 07/12/2026.')).toBeInTheDocument();
  expect(screen.getByText('Line two')).toBeInTheDocument();
});

test('exportReady hiện link file', () => {
  renderCard({ kind: 'exportReady', month: '11/2026', url: 'https://x.vn/f.xlsx' });
  expect(screen.getByRole('link', { name: 'Open timesheet for 11/2026' })).toHaveAttribute('href', 'https://x.vn/f.xlsx');
});

test('otPunch chưa có giao diện', () => {
  renderCard({
    kind: 'otPunch',
    view: {
      personnelId: 'P1',
      requestId: 'R1',
      workDate: '2026-11-30',
      punch: 'In',
      otStart: IN_AT,
      otEnd: OUT_AT,
      state: { kind: 'open' },
    },
  });
  expect(screen.getByText('This view is not available on the web portal yet.')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
