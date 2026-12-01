import type { ActionResultDto, CheckInViewDto, CheckOutViewDto, MeDto, TodayDto, TodayPunchDto } from '@hr-bot/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, mainButtons, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const DAY = '2026-12-01';
// 05:00Z = 12:00 giờ VN
const NOON = '2026-12-01T05:00:00.000Z';

const checkIn = (shift: 'Sáng' | 'Chiều', state: CheckInViewDto['state'], opensAt: string | null = null): TodayPunchDto => ({
  view: { kind: 'checkIn', view: { personnelId: 'P1', workDate: DAY, shift, state } },
  opensAt,
});

const checkOut = (shift: 'Sáng' | 'Chiều', state: CheckOutViewDto['state'], opensAt: string | null = null): TodayPunchDto => ({
  view: { kind: 'checkOut', view: { personnelId: 'P1', workDate: DAY, shift, logwork: null, state } },
  opensAt,
});

const today = (over: Partial<TodayDto> = {}): TodayDto => ({ punches: [], todo: [], pendingCount: 0, ...over });

const doneIn = (shift: 'Sáng' | 'Chiều'): CheckInViewDto['state'] => ({
  kind: 'done',
  inAt: shift === 'Sáng' ? '2026-12-01T01:05:00.000Z' : '2026-12-01T06:05:00.000Z',
  late: { kind: 'none' },
  outAt: null,
  canLeaveEarly: false,
});

function setup(todayBody: TodayDto | (() => Response), me: MeDto = memberMe, extra: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    'GET /api/me': () => json(me),
    'GET /api/today': () => (typeof todayBody === 'function' ? todayBody() : json(todayBody)),
    ...extra,
  });
}

test('hiển thị khối chấm công theo thứ tự', async () => {
  setup(
    today({
      punches: [
        checkIn('Sáng', { kind: 'expired', inAt: null, outAt: null }),
        checkOut('Sáng', { kind: 'expired', outAt: null }),
        checkIn('Chiều', { kind: 'open' }),
        checkOut('Chiều', { kind: 'open' }, NOON),
      ],
    }),
  );
  renderRoute('/');
  await screen.findByRole('heading', { name: 'Check-in sáng' });
  const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(headings).toEqual(['Check-in sáng', 'Check-out sáng', 'Check-in chiều', 'Check-out chiều']);
});

test('khung đang mở có nút Check-in', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })] }));
  renderRoute('/');
  expect(await screen.findByRole('button', { name: 'Check-in' })).toBeEnabled();
});

test('khung chưa mở hiện "Mở lúc 12:00" và không có nút', async () => {
  setup(today({ punches: [checkIn('Chiều', { kind: 'open' }, NOON)] }));
  renderRoute('/');
  await screen.findByRole('heading', { name: 'Check-in chiều' });
  expect(
    screen.getByText((_, el) => el instanceof HTMLElement && el.tagName === 'P' && el.textContent === 'Mở lúc 12:00'),
  ).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('không có khối nào thì hiện không có ca', async () => {
  setup(today());
  renderRoute('/');
  expect(await screen.findByText('Hôm nay bạn không có ca chấm công.')).toBeInTheDocument();
});

test('việc cần làm là link tới giải trình', async () => {
  setup(
    today({
      punches: [checkIn('Sáng', { kind: 'open' })],
      todo: [
        { text: 'Giải trình thiếu mốc ca sáng 30/11, hạn 10:00 08/12', href: '/giai-trinh/2026-11-30/MISSING_PUNCH/S%C3%A1ng' },
        { text: 'Giải trình thiếu logwork ngày 29/11, hạn 10:00 07/12', href: '/giai-trinh/2026-11-29/NO_LOGWORK' },
      ],
    }),
  );
  renderRoute('/');
  const list = await within(await screen.findByRole('main')).findByRole('list', { name: 'Việc cần làm' });
  const links = within(list).getAllByRole('link');
  expect(links.map((a) => a.getAttribute('href'))).toEqual([
    '/giai-trinh/2026-11-30/MISSING_PUNCH/S%C3%A1ng',
    '/giai-trinh/2026-11-29/NO_LOGWORK',
  ]);
  expect(screen.getByRole('heading', { name: 'Việc cần làm' })).toBeInTheDocument();
  expect(links[1]).toHaveTextContent('Giải trình thiếu logwork ngày 29/11, hạn 10:00 07/12');
});

test('không có việc cần làm thì không hiện mục này', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })] }));
  renderRoute('/');
  await screen.findByRole('button', { name: 'Check-in' });
  expect(screen.queryByRole('heading', { name: 'Việc cần làm' })).not.toBeInTheDocument();
});

test('pendingCount > 0 hiện link Duyệt đơn', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })], pendingCount: 3 }), {
    ...memberMe,
    employee: { personnelId: 'P1', fullName: 'Nguyễn Văn A', role: 'Head', unit: 'Kỹ thuật' },
  });
  renderRoute('/');
  const link = await screen.findByRole('link', { name: 'Duyệt đơn (3)' });
  expect(link).toHaveAttribute('href', '/duyet');
});

test('pendingCount = 0 không hiện link Duyệt đơn trong trang', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })] }));
  renderRoute('/');
  await screen.findByRole('button', { name: 'Check-in' });
  expect(screen.queryByRole('link', { name: /Duyệt đơn/ })).not.toBeInTheDocument();
});

test('employee null hiện lời nhắn liên hệ HR', async () => {
  const mock = setup(today(), { upn: 'la@x.vn', isOwner: false, employee: null });
  renderRoute('/');
  expect(await screen.findByText('Chưa nhận ra bạn, liên hệ HR.')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/today')).toHaveLength(0);
});

test('owner thấy link báo cáo', async () => {
  setup(today(), { upn: 'o@x.vn', isOwner: true, employee: null });
  renderRoute('/');
  const link = await screen.findByRole('link', { name: 'Báo cáo hôm nay' });
  expect(link.getAttribute('href')).toMatch(/^\/bao-cao\/ngay\/\d{4}-\d{2}-\d{2}$/);
  expect(screen.queryByText('Chưa nhận ra bạn, liên hệ HR.')).not.toBeInTheDocument();
});

test('đang tải hiện trạng thái đang tải', async () => {
  mockApi({
    'GET /api/me': () => json(memberMe),
    'GET /api/today': () => new Promise<Response>(() => undefined),
  });
  renderRoute('/');
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Đang tải');
});

test('lỗi tải hiện Thử lại', async () => {
  let n = 0;
  const mock = setup(() => (n++ === 0 ? json({ error: 'Máy chủ lỗi.' }, 500) : json(today({ punches: [checkIn('Sáng', { kind: 'open' })] }))));
  renderRoute('/');
  expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ lỗi.');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByRole('button', { name: 'Check-in' })).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/today')).toHaveLength(2);
});

test('bấm Check-in gọi POST /api/actions đúng body và hiện view trả về, rồi tải lại /api/today', async () => {
  const done = { kind: 'checkIn', view: { personnelId: 'P1', workDate: DAY, shift: 'Sáng', state: doneIn('Sáng') } } as const;
  let n = 0;
  const mock = setup(() => json(n++ === 0 ? today({ punches: [checkIn('Sáng', { kind: 'open' })] }) : today({ punches: [checkIn('Sáng', doneIn('Sáng'))] })), memberMe, {
    'POST /api/actions': () => json({ kind: 'view', view: done } satisfies ActionResultDto),
  });
  renderRoute('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText(/Đã check-in lúc/)).toBeInTheDocument();
  const posts = callsTo(mock, 'POST /api/actions');
  expect(posts).toHaveLength(1);
  expect(bodyOf(posts[0] as never)).toEqual({
    verb: 'punch',
    personnelId: 'P1',
    workDate: DAY,
    shift: 'Sáng',
    card: 'CHECK_IN',
    choice: 'confirm',
  });
  await waitFor(() => expect(callsTo(mock, 'GET /api/today')).toHaveLength(2));
});

test('check-in chiều xong thì tải lại /api/today và thẻ Check-out sáng hiện 12:00', async () => {
  const afterNoon = (): TodayDto =>
    today({
      punches: [
        checkIn('Sáng', doneIn('Sáng')),
        checkOut('Sáng', { kind: 'done', outAt: NOON }),
        checkIn('Chiều', doneIn('Chiều')),
        checkOut('Chiều', { kind: 'open' }),
      ],
      todo: [{ text: 'Giải trình mới', href: '/giai-trinh/2026-12-01/NO_LOGWORK' }],
      pendingCount: 1,
    });
  let n = 0;
  const mock = setup(
    () =>
      json(
        n++ === 0
          ? today({
              punches: [
                checkIn('Sáng', doneIn('Sáng')),
                checkOut('Sáng', { kind: 'expired', outAt: null }),
                checkIn('Chiều', { kind: 'open' }),
                checkOut('Chiều', { kind: 'open' }),
              ],
            })
          : afterNoon(),
      ),
    memberMe,
    {
      'POST /api/actions': () =>
        json({
          kind: 'view',
          view: { kind: 'checkIn', view: { personnelId: 'P1', workDate: DAY, shift: 'Chiều', state: doneIn('Chiều') } },
        } satisfies ActionResultDto),
    },
  );
  renderRoute('/');
  await screen.findByText('Đã hết hạn, vui lòng giải trình');
  const buttons = screen.getAllByRole('button', { name: 'Check-in' });
  fireEvent.click(buttons[0]!);
  expect(
    await screen.findByText((_, el) => el instanceof HTMLElement && el.tagName === 'P' && el.textContent === 'Đã check-out lúc 12:00'),
  ).toBeInTheDocument();
  expect(screen.queryByText('Đã hết hạn, vui lòng giải trình')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Giải trình mới' })).toBeInTheDocument();
  expect(screen.getByText('Duyệt đơn (1)')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/today')).toHaveLength(2);
});

test('bấm khi khung vừa đóng hiện hết hạn kèm các mốc đã ghi', async () => {
  const expiredState: CheckInViewDto['state'] = { kind: 'expired', inAt: '2026-12-01T01:05:00.000Z', outAt: null };
  const expired: ActionResultDto = {
    kind: 'view',
    view: { kind: 'checkIn', view: { personnelId: 'P1', workDate: DAY, shift: 'Sáng', state: expiredState } },
  };
  let n = 0;
  setup(() => json(today({ punches: [checkIn('Sáng', n++ === 0 ? { kind: 'open' } : expiredState)] })), memberMe, {
    'POST /api/actions': () => json(expired),
  });
  renderRoute('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText('Đã hết hạn, vui lòng giải trình')).toBeInTheDocument();
  expect(screen.getByText(/Đã check-in lúc/)).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('inAt null không hiện Invalid Date', async () => {
  // JSON có thể mang null dù kiểu khai báo là chuỗi.
  const state = { kind: 'done', inAt: null, late: { kind: 'none' }, outAt: null, canLeaveEarly: false } as unknown as CheckInViewDto['state'];
  setup(today({ punches: [checkIn('Sáng', state)] }));
  renderRoute('/');
  await screen.findByText(/Đã check-in lúc/);
  expect(document.body).not.toHaveTextContent('Invalid Date');
});

test('lỗi khi gửi vẫn tải lại /api/today (server có thể đã ghi một phần) và giữ alert lỗi', async () => {
  const ERROR = 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.';
  // Server ghi mốc check-in rồi bước sau ném lỗi: POST trả 500 nhưng lần tải lại thấy đã check-in.
  let n = 0;
  const mock = setup(
    () => json(today({ punches: [checkIn('Sáng', n++ === 0 ? { kind: 'open' } : doneIn('Sáng'))] })),
    memberMe,
    { 'POST /api/actions': () => json({ error: ERROR }, 500) },
  );
  renderRoute('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText(/Đã check-in lúc/)).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
  expect(screen.queryByRole('button', { name: 'Check-in' })).not.toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/today')).toHaveLength(2);
});
