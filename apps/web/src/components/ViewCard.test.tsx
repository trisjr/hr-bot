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
  expect(line('Bấm để ghi giờ vào ca.')).toBeInTheDocument();
  expect(screen.getByText('Ngày 27/11/2026')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText(/Đã check-in lúc/)).toBeInTheDocument();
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
  release(json({ kind: 'message', text: 'Xong' }));
  await screen.findByText('Xong');
  expect(screen.getByRole('button', { name: 'Check-in' })).toBeEnabled();
});

test('kết quả message hiện ngay, thẻ giữ nguyên', async () => {
  stubFetch(json({ kind: 'message', text: 'Bạn đã check-in rồi.' }));
  renderCard(checkIn({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText('Bạn đã check-in rồi.')).toBeInTheDocument();
});

test('inAt null không hiện Invalid Date', () => {
  renderCard(checkIn({ kind: 'done', inAt: null as unknown as string, late: { kind: 'none' }, outAt: null, canLeaveEarly: false }));
  expect(line('Đã check-in lúc —')).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('Invalid Date');
});

test('check-in xong: giờ VN, <time> có dateTime', () => {
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: false }));
  expect(line('Đã check-in lúc 08:05')).toBeInTheDocument();
  expect(screen.getByText('08:05')).toHaveAttribute('datetime', IN_AT);
});

test('hỏi lý do muộn gửi verb=lateReason', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Đã gửi.' }));
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'askReason', lateMinutes: 12 }, outAt: null, canLeaveEarly: false }));
  expect(line('Bạn vào muộn 12 phút. Nhập lý do để gửi Admin xin ân hạn (có thể để trống).')).toBeInTheDocument();
  const box = screen.getByLabelText('Lý do đi muộn');
  expect(box).toHaveAttribute('maxlength', '500');
  fireEvent.change(box, { target: { value: 'Kẹt xe' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi lý do' }));
  await screen.findByText('Đã gửi.');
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
  expect(line('Bạn vào muộn 40 phút. Muộn từ 30 phút trở lên nên không xin được ân hạn.')).toBeInTheDocument();
  unmount();
  renderCard(checkIn(state('WEEK_USED')));
  expect(line('Bạn vào muộn 40 phút. Tuần này bạn đã dùng ân hạn nên không xin thêm được.')).toBeInTheDocument();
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
  expect(line('Bạn vào muộn 10 phút. Đã gửi đơn xin ân hạn cho Admin theo lời báo trước.')).toBeInTheDocument();
  a.unmount();
  const b = renderCard(checkIn(state({ kind: 'graceRequested', lateMinutes: 10, preNotified: false })));
  expect(line('Bạn vào muộn 10 phút. Đã gửi lý do cho Admin duyệt ân hạn.')).toBeInTheDocument();
  b.unmount();
  renderCard(checkIn(state({ kind: 'reasonSkipped', lateMinutes: 10 })));
  expect(line('Bạn vào muộn 10 phút. Không có lý do nên không gửi đơn xin ân hạn.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Lý do đi muộn')).not.toBeInTheDocument();
});

test('tan ca sớm: nút khi canLeaveEarly, gửi choice=early; xong thì hiện giờ', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Ok' }));
  const { unmount } = renderCard(
    checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: true }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Tan ca sớm' }));
  await screen.findByText('Ok');
  expect(postedBody(mock)).toMatchObject({ verb: 'punch', card: 'CHECK_IN', choice: 'early' });
  unmount();
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: OUT_AT, canLeaveEarly: true }));
  expect(line('Đã tan ca sớm lúc 17:30')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tan ca sớm' })).not.toBeInTheDocument();
});

test('không canLeaveEarly thì không có nút Tan ca sớm', () => {
  renderCard(checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: false }));
  expect(screen.queryByRole('button', { name: 'Tan ca sớm' })).not.toBeInTheDocument();
});

test('xác nhận check-out gửi choice=confirm', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Ok' }));
  renderCard(checkOut({ kind: 'open' }, { shift: 'Sáng' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận check-out' }));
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
  expect(line('Đã qua 18:00. Chọn một trong hai lựa chọn:')).toBeInTheDocument();
  expect(screen.queryByText('Logwork hôm nay:')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Xác nhận check-out' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ghi giờ ra thực tế' }));
  await screen.findByText('A');
  expect(postedBody(mock, 0)).toMatchObject({ card: 'CHECK_OUT', choice: 'actual' });
  fireEvent.click(screen.getByRole('button', { name: 'Quên bấm' }));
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
  expect(screen.getByText('Logwork hôm nay:')).toBeInTheDocument();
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
  expect(screen.queryByText('Logwork hôm nay:')).not.toBeInTheDocument();
});

test('logwork null hiện Kiểm tra logwork, gửi verb=recheckLogwork', async () => {
  const mock = stubFetch(json({ kind: 'message', text: 'Ok' }));
  renderCard(checkOut({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra logwork' }));
  await screen.findByText('Ok');
  expect(postedBody(mock)).toEqual({ verb: 'recheckLogwork', personnelId: 'P1', workDate: '2026-11-30' });
});

test('logwork không có hiện cảnh báo và Kiểm tra lại', () => {
  renderCard(checkOut({ kind: 'open' }, { logwork: { status: 'Không', lines: [], error: null } }));
  expect(
    screen.getByText(
      '[CẢNH BÁO] Hôm nay hệ thống chưa ghi nhận logwork của bạn trên ClickUp. Vui lòng cập nhật task rồi bấm Kiểm tra lại.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Kiểm tra lại' })).toBeInTheDocument();
});

test('logwork lỗi đọc', () => {
  renderCard(checkOut({ kind: 'open' }, { logwork: { status: 'Lỗi đọc', lines: [], error: 'x' } }));
  expect(
    screen.getByText('Bot chưa đọc được logwork trên ClickUp. Việc này không tính là vi phạm của bạn.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Kiểm tra lại' })).toBeInTheDocument();
});

test('check-out xong: giờ ra, logwork chiều vẫn hiện', () => {
  renderCard(
    checkOut(
      { kind: 'done', outAt: OUT_AT },
      { logwork: { status: 'Có', lines: [{ time: '09:00', category: 'Dev', content: 'Việc', status: '' }], error: null } },
    ),
  );
  expect(line('Đã check-out lúc 17:30')).toBeInTheDocument();
  expect(screen.getByText('[09:00] Dev — Việc')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('hết hạn giữ mốc đã ghi, không nút', () => {
  const { unmount } = renderCard(checkIn({ kind: 'expired', inAt: IN_AT, outAt: OUT_AT }));
  expect(screen.getByText('Đã hết hạn, vui lòng giải trình')).toBeInTheDocument();
  expect(line('Đã check-in lúc 08:05')).toBeInTheDocument();
  expect(line('Đã tan ca sớm lúc 17:30')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  unmount();
  renderCard(checkOut({ kind: 'expired', outAt: OUT_AT }));
  expect(screen.getByText('Đã hết hạn, vui lòng giải trình')).toBeInTheDocument();
  expect(line('Đã check-out lúc 17:30')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('hết hạn không có mốc thì chỉ có câu hết hạn', () => {
  renderCard(checkIn({ kind: 'expired', inAt: null, outAt: null }));
  expect(screen.getByText('Đã hết hạn, vui lòng giải trình')).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('Đã check-in lúc');
});

test('lỗi gửi hiện alert', async () => {
  stubFetch(json({ error: 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.' }, 500));
  renderCard(checkIn({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.');
  expect(onResult).not.toHaveBeenCalled();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Check-in' })).toBeEnabled();
});

test('verb lạ hiện thẻ không hợp lệ', async () => {
  stubFetch(json({ error: 'Thẻ không hợp lệ hoặc không còn dùng được.' }, 400));
  renderCard(checkIn({ kind: 'open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Thẻ không hợp lệ hoặc không còn dùng được.');
});

test('đổi view từ ngoài (tải lại) thay cho kết quả đã giữ', async () => {
  const done = checkIn({ kind: 'done', inAt: IN_AT, late: { kind: 'none' }, outAt: null, canLeaveEarly: false });
  stubFetch(json({ kind: 'view', view: done } satisfies ActionResultDto));
  const open = checkIn({ kind: 'open' });
  const { rerender } = renderCard(open);
  fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
  await screen.findByText(/Đã check-in lúc/);
  const expired = checkIn({ kind: 'expired', inAt: IN_AT, outAt: null });
  rerender(<ViewCard view={expired} returnTo="/" onResult={onResult} />);
  expect(screen.getByText('Đã hết hạn, vui lòng giải trình')).toBeInTheDocument();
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
      issue: 'Thiếu Out sáng',
      state: { kind: 'expired' },
    },
  });
  expect(screen.getByText('Yêu cầu giải trình chấm công')).toBeInTheDocument();
  expect(screen.getByText('Đã quá hạn nộp giải trình.')).toBeInTheDocument();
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
      issue: 'Thiếu Out sáng',
      state: { kind: 'resolved' },
    },
  });
  expect(screen.getByText('Mốc giờ đã được bổ sung, không cần giải trình nữa.')).toBeInTheDocument();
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
      issue: 'Chưa có logwork',
      state: { kind: 'open', hint: 'Bạn vừa bổ sung logwork, hãy kiểm tra lại.' },
    },
  });
  expect(screen.getByText('Bạn vừa bổ sung logwork, hãy kiểm tra lại.')).toBeInTheDocument();
});

test('notice', () => {
  renderCard({ kind: 'notice', title: 'Giải trình', lines: ['Giải trình mở lúc 18:00 ngày 07/12/2026.', 'Dòng hai'] });
  expect(screen.getByText('Giải trình')).toBeInTheDocument();
  expect(screen.getByText('Giải trình mở lúc 18:00 ngày 07/12/2026.')).toBeInTheDocument();
  expect(screen.getByText('Dòng hai')).toBeInTheDocument();
});

test('exportReady hiện link file', () => {
  renderCard({ kind: 'exportReady', month: '11/2026', url: 'https://x.vn/f.xlsx' });
  expect(screen.getByRole('link', { name: 'Mở file bảng công tháng 11/2026' })).toHaveAttribute('href', 'https://x.vn/f.xlsx');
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
  expect(screen.getByText('Màn này chưa có trên site.')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
