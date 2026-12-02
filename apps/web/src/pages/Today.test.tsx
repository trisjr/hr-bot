import type { ActionResultDto, CheckInViewDto, CheckOutViewDto, MeDto, TodayDto, TodayPunchDto } from '@hr-bot/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, mainButtons, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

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

const today = (over: Partial<TodayDto> = {}): TodayDto => ({
  punches: [],
  todo: [],
  pendingCount: 0,
  dayOff: null,
  shiftsOnLeave: [],
  sources: { autoFilledMorningOut: false, hasProxyPunch: false },
  shifts: { morning: { start: '08:00', end: '12:00' }, afternoon: { start: '13:30', end: '17:30' } },
  now: NOON,
  ...over,
});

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
  await screen.findByRole('heading', { name: 'Morning Check-in' });
  const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
  expect(headings).toEqual(['Morning Check-in', 'Morning Check-out', 'Afternoon Check-in', 'Afternoon Check-out']);
});

test('khung đang mở có nút Check-in', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })] }));
  renderRoute('/');
  expect(await screen.findByRole('button', { name: 'Check-in' })).toBeEnabled();
});

test('khung chưa mở hiện "Opens at 12:00" và không có nút', async () => {
  setup(today({ punches: [checkIn('Chiều', { kind: 'open' }, NOON)] }));
  renderRoute('/');
  await screen.findByRole('heading', { name: 'Afternoon Check-in' });
  expect(
    screen.getByText((_, el) => el instanceof HTMLElement && el.tagName === 'P' && el.textContent === 'Opens at 12:00'),
  ).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('không có khối nào thì hiện không có ca', async () => {
  setup(today());
  renderRoute('/');
  expect(await screen.findByText('You have no attendance shifts today.')).toBeInTheDocument();
});

test.each(['P', 'Ô', 'KL'] as const)('ca sáng nghỉ phép %s hiện panel mờ ghi loại nghỉ, không có mốc', async (type) => {
  setup(
    today({
      punches: [checkIn('Chiều', { kind: 'open' }), checkOut('Chiều', { kind: 'open' }, NOON)],
      shiftsOnLeave: [{ shift: 'Sáng', type }],
    }),
  );
  renderRoute('/');
  const morning = await screen.findByRole('region', { name: 'Morning shift' });
  expect(within(morning).getByText(`On leave (${type})`)).toBeInTheDocument();
  expect(within(morning).queryByRole('heading')).not.toBeInTheDocument();
  expect(within(morning).queryByRole('button')).not.toBeInTheDocument();
  const afternoon = screen.getByRole('region', { name: 'Afternoon shift' });
  expect(within(afternoon).getByRole('heading', { name: 'Afternoon Check-in' })).toBeInTheDocument();
  expect(within(afternoon).queryByText(/On leave/)).not.toBeInTheDocument();
});

test('nghỉ cả hai nửa ngày: hai panel nghỉ phép, không hiện không có ca', async () => {
  setup(
    today({
      shiftsOnLeave: [
        { shift: 'Sáng', type: 'P' },
        { shift: 'Chiều', type: 'KL' },
      ],
    }),
  );
  renderRoute('/');
  expect(within(await screen.findByRole('region', { name: 'Morning shift' })).getByText('On leave (P)')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Afternoon shift' })).getByText('On leave (KL)')).toBeInTheDocument();
  expect(screen.queryByText('You have no attendance shifts today.')).not.toBeInTheDocument();
});

test.each([
  [{ kind: 'holiday', name: 'Giỗ Tổ Hùng Vương' }, 'Public holiday: Giỗ Tổ Hùng Vương'],
  [{ kind: 'weekend' }, 'Weekend'],
  [{ kind: 'leave', type: 'P' }, 'On leave (P)'],
  [{ kind: 'leave', type: 'Ô' }, 'On leave (Ô)'],
  [{ kind: 'leave', type: 'KL' }, 'On leave (KL)'],
] as const)('ngày nghỉ %o hiện "%s" thay cho không có ca', async (dayOff, text) => {
  setup(today({ dayOff }));
  renderRoute('/');
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.queryByText('You have no attendance shifts today.')).not.toBeInTheDocument();
});

test('việc cần làm là link tới giải trình', async () => {
  setup(
    today({
      punches: [checkIn('Sáng', { kind: 'open' })],
      todo: [
        { text: 'Submit explanation for missing morning shift punch on 30/11, due 10:00 08/12', href: '/giai-trinh/2026-11-30/MISSING_PUNCH/S%C3%A1ng' },
        { text: 'Submit explanation for missing logwork on 29/11, due 10:00 07/12', href: '/giai-trinh/2026-11-29/NO_LOGWORK' },
      ],
    }),
  );
  renderRoute('/');
  const list = await within(await screen.findByRole('main')).findByRole('list', { name: 'To-do' });
  const links = within(list).getAllByRole('link');
  expect(links.map((a) => a.getAttribute('href'))).toEqual([
    '/giai-trinh/2026-11-30/MISSING_PUNCH/S%C3%A1ng',
    '/giai-trinh/2026-11-29/NO_LOGWORK',
  ]);
  expect(screen.getByRole('heading', { name: 'To-do' })).toBeInTheDocument();
  expect(links[1]).toHaveTextContent('Submit explanation for missing logwork on 29/11, due 10:00 07/12');
});

test('không có việc cần làm thì không hiện mục này', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })] }));
  renderRoute('/');
  await screen.findByRole('button', { name: 'Check-in' });
  expect(screen.queryByRole('heading', { name: 'To-do' })).not.toBeInTheDocument();
});

test('pendingCount > 0 hiện link Review requests', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })], pendingCount: 3 }), {
    ...memberMe,
    employee: { personnelId: 'P1', fullName: 'Nguyễn Văn A', role: 'Head', unit: 'Kỹ thuật' },
  });
  renderRoute('/');
  const link = await screen.findByRole('link', { name: 'Review requests (3)' });
  expect(link).toHaveAttribute('href', '/duyet');
});

test('pendingCount = 0 không hiện link Review requests trong trang', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })] }));
  renderRoute('/');
  await screen.findByRole('button', { name: 'Check-in' });
  expect(screen.queryByRole('link', { name: /Review requests/ })).not.toBeInTheDocument();
});

test('employee null hiện lời nhắn liên hệ HR', async () => {
  const mock = setup(today(), { upn: 'la@x.vn', isOwner: false, employee: null });
  renderRoute('/');
  expect(await screen.findByText('Account not recognized. Please contact HR.')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/today')).toHaveLength(0);
});

test('owner không có hồ sơ vào / thì tới báo cáo ngày hôm nay, không còn màn hai nút', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T05:00:00.000Z'));
  const mock = setup(today(), { upn: 'o@x.vn', isOwner: true, employee: null }, {
    'GET /api/reports/ngay/2026-12-01': () => json({ title: 'Báo cáo hôm nay', sections: [] }),
  });
  renderRoute('/');
  expect(await screen.findByRole('heading', { name: 'Báo cáo hôm nay' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: "Today's report" })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: "This week's report" })).not.toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/today')).toHaveLength(0);
});

test('owner có hồ sơ vẫn thấy khối chấm công ở /', async () => {
  setup(today({ punches: [checkIn('Sáng', { kind: 'open' })] }), {
    upn: 'o@x.vn',
    isOwner: true,
    employee: { personnelId: 'P9', fullName: 'Chủ A', role: 'Member', unit: null },
  });
  renderRoute('/');
  expect(await screen.findByRole('button', { name: 'Check-in' })).toBeInTheDocument();
});

test('đang tải hiện trạng thái đang tải', async () => {
  mockApi({
    'GET /api/me': () => json(memberMe),
    'GET /api/today': () => new Promise<Response>(() => undefined),
  });
  renderRoute('/');
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Loading');
});

test('lỗi tải hiện Retry', async () => {
  let n = 0;
  const mock = setup(() => (n++ === 0 ? json({ error: 'Server error.' }, 500) : json(today({ punches: [checkIn('Sáng', { kind: 'open' })] }))));
  renderRoute('/');
  expect(await screen.findByRole('alert')).toHaveTextContent('Server error.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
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
  expect(await screen.findByText(/Checked in at/)).toBeInTheDocument();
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
      todo: [{ text: 'New explanation', href: '/giai-trinh/2026-12-01/NO_LOGWORK' }],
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
  await screen.findByText('Expired — please submit an explanation');
  const buttons = screen.getAllByRole('button', { name: 'Check-in' });
  fireEvent.click(buttons[0]!);
  expect(
    await screen.findByText((_, el) => el instanceof HTMLElement && el.tagName === 'P' && el.textContent === 'Checked out at 12:00'),
  ).toBeInTheDocument();
  expect(screen.queryByText('Expired — please submit an explanation')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'New explanation' })).toBeInTheDocument();
  expect(screen.getByText('Review requests (1)')).toBeInTheDocument();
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
  expect(await screen.findByText('Expired — please submit an explanation')).toBeInTheDocument();
  expect(screen.getByText(/Checked in at/)).toBeInTheDocument();
  expect(mainButtons()).toHaveLength(0);
});

test('inAt null không hiện Invalid Date', async () => {
  // JSON có thể mang null dù kiểu khai báo là chuỗi.
  const state = { kind: 'done', inAt: null, late: { kind: 'none' }, outAt: null, canLeaveEarly: false } as unknown as CheckInViewDto['state'];
  setup(today({ punches: [checkIn('Sáng', state)] }));
  renderRoute('/');
  await screen.findByText(/Checked in at/);
  expect(document.body).not.toHaveTextContent('Invalid Date');
});

test('lỗi khi gửi vẫn tải lại /api/today (server có thể đã ghi một phần) và giữ alert lỗi', async () => {
  const ERROR = 'Bot encountered an error processing your action. Please try again in a few minutes.';
  // Server ghi mốc check-in rồi bước sau ném lỗi: POST trả 500 nhưng lần tải lại thấy đã check-in.
  let n = 0;
  const mock = setup(
    () => json(today({ punches: [checkIn('Sáng', n++ === 0 ? { kind: 'open' } : doneIn('Sáng'))] })),
    memberMe,
    { 'POST /api/actions': () => json({ error: ERROR }, 500) },
  );
  renderRoute('/');
  fireEvent.click(await screen.findByRole('button', { name: 'Check-in' }));
  expect(await screen.findByText(/Checked in at/)).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(ERROR);
  expect(screen.queryByRole('button', { name: 'Check-in' })).not.toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/today')).toHaveLength(2);
});

const morningAutoOut = [
  checkIn('Sáng', doneIn('Sáng')),
  checkOut('Sáng', { kind: 'done', outAt: NOON }),
  checkIn('Chiều', doneIn('Chiều')),
  checkOut('Chiều', { kind: 'done', outAt: '2026-12-01T10:30:00.000Z' }),
];

test('Out sáng do bot tự điền: nhãn Auto-filled cạnh giờ Out sáng, không ở ca chiều', async () => {
  setup(today({ punches: morningAutoOut, sources: { autoFilledMorningOut: true, hasProxyPunch: false } }));
  renderRoute('/');
  const morning = await screen.findByRole('region', { name: 'Morning shift' });
  expect(within(morning).getByText('Auto-filled')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Afternoon shift' })).queryByText('Auto-filled')).not.toBeInTheDocument();
});

test('không cờ tự điền: không có nhãn Auto-filled', async () => {
  setup(today({ punches: morningAutoOut }));
  renderRoute('/');
  await screen.findByRole('region', { name: 'Morning shift' });
  expect(screen.queryByText('Auto-filled')).not.toBeInTheDocument();
});

test('ngày có mốc Admin chấm hộ: hiện ghi chú, không cờ thì không', async () => {
  const NOTE = 'Some punches were recorded by Admin';
  setup(today({ punches: morningAutoOut, sources: { autoFilledMorningOut: false, hasProxyPunch: true } }));
  const { unmount } = renderRoute('/');
  expect(await screen.findByText(NOTE)).toBeInTheDocument();
  unmount();
  setup(today({ punches: morningAutoOut }));
  renderRoute('/');
  await screen.findByRole('region', { name: 'Morning shift' });
  expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
});
