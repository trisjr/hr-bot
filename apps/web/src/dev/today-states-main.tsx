import type {
  ActionResultDto,
  ApprovalListItemDto,
  CheckInViewDto,
  CheckOutViewDto,
  DailyLogworkDto,
  MeDto,
  ShiftName,
  TodayDto,
  TodayPunchDto,
} from '@hr-bot/contract';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/App';
import { todayVn } from '@/lib/format';
import { SessionProvider } from '@/session';
import '@/styles/index.css';

/**
 * Điểm vào chỉ dùng ở dev (`/today-states.html?state=<tên>&theme=light|dark`): dựng trang Hôm nay thật với dữ liệu giả
 * cho từng trạng thái, để xem và chụp đủ trạng thái mà không phải đổi đồng hồ của dev-fake. Bấm mốc thì mốc được ghi
 * ở giờ giả của trạng thái. Không nằm trong bản build vì Vite build chỉ lấy `index.html`.
 */
const params = new URLSearchParams(window.location.search);
const state = params.get('state') ?? 'afternoon';
const theme = params.get('theme');
if (theme === 'light' || theme === 'dark') window.localStorage.setItem('color-scheme', theme);

const DAY = todayVn();
const at = (hhmm: string) => new Date(`${DAY}T${hhmm}:00+07:00`).toISOString();
const NONE = { kind: 'none' } as const;
const LOGWORK: DailyLogworkDto = {
  status: 'Có',
  lines: [
    { time: '09:10', category: 'Dev', content: 'Rebuild the Today page', status: 'In Progress' },
    { time: '14:00', category: 'Review', content: 'Day ring states with HR', status: 'Done' },
  ],
  error: null,
};

const checkIn = (shift: ShiftName, s: CheckInViewDto['state'], opensAt: string | null = null): TodayPunchDto => ({
  view: { kind: 'checkIn', view: { personnelId: 'TNM001', workDate: DAY, shift, state: s } },
  opensAt,
});
const checkOut = (
  shift: ShiftName,
  s: CheckOutViewDto['state'],
  opensAt: string | null = null,
  logwork: DailyLogworkDto | null = null,
): TodayPunchDto => ({
  view: { kind: 'checkOut', view: { personnelId: 'TNM001', workDate: DAY, shift, logwork, state: s } },
  opensAt,
});
const doneIn = (hhmm: string, late: Extract<CheckInViewDto['state'], { kind: 'done' }>['late'] = NONE, canLeaveEarly = false) =>
  ({ kind: 'done', inAt: at(hhmm), late, outAt: null, canLeaveEarly }) as const;
const doneOut = (hhmm: string) => ({ kind: 'done', outAt: at(hhmm) }) as const;
const OPEN = { kind: 'open' } as const;

const morningDone = [checkIn('Sáng', doneIn('08:04')), checkOut('Sáng', doneOut('12:01'))];
const TODO = [
  { text: 'Submit explanation for missing morning shift punch on 04/12, due 10:00 08/12', href: '/giai-trinh/2026-12-04/MISSING_PUNCH/S%C3%A1ng' },
  { text: 'Submit explanation for missing logwork on 03/12, due 10:00 07/12', href: '/giai-trinh/2026-12-03/NO_LOGWORK' },
];

const PENDING: ApprovalListItemDto[] = [
  { requestId: 'R1', requesterName: 'Trần Thị Bích', type: 'LATE_GRACE', date: '2026-12-01', shift: 'Sáng' },
  { requestId: 'R2', requesterName: 'Lê Văn Cường', type: 'MISSING_PUNCH', date: '2026-12-01', shift: 'Chiều' },
  { requestId: 'R3', requesterName: 'Phạm Minh Đức', type: 'NO_LOGWORK', date: '2026-12-02', shift: null },
  { requestId: 'R4', requesterName: 'Võ Thị Hà', type: 'OT', date: '2026-12-02', shift: null },
  { requestId: 'R5', requesterName: 'Đỗ Quang Huy', type: 'LATE_NOTICE', date: '2026-12-03', shift: 'Sáng' },
  { requestId: 'R6', requesterName: 'Bùi Thu Lan', type: 'MISSING_PUNCH', date: '2026-12-03', shift: 'Sáng' },
];

interface Scene {
  now: string;
  punches: TodayPunchDto[];
  todo?: TodayDto['todo'];
  pending?: ApprovalListItemDto[];
  shiftsOnLeave?: TodayDto['shiftsOnLeave'];
  dayOff?: TodayDto['dayOff'];
  sources?: TodayDto['sources'];
  role?: 'Member' | 'Head';
}

const SCENES: Record<string, Scene> = {
  morning: {
    now: '08:05',
    punches: [
      checkIn('Sáng', OPEN),
      checkOut('Sáng', OPEN, at('12:00')),
      checkIn('Chiều', OPEN, at('13:30')),
      checkOut('Chiều', OPEN, at('17:30')),
    ],
  },
  'checked-in': {
    now: '09:10',
    punches: [
      checkIn('Sáng', doneIn('08:04', NONE, true)),
      checkOut('Sáng', OPEN, at('12:00')),
      checkIn('Chiều', OPEN, at('13:30')),
      checkOut('Chiều', OPEN, at('17:30')),
    ],
  },
  late: {
    now: '08:42',
    punches: [
      checkIn('Sáng', doneIn('08:41', { kind: 'askReason', lateMinutes: 26 }, true)),
      checkOut('Sáng', OPEN, at('12:00')),
      checkIn('Chiều', OPEN, at('13:30')),
      checkOut('Chiều', OPEN, at('17:30')),
    ],
  },
  afternoon: {
    now: '13:42',
    punches: [
      checkIn('Sáng', doneIn('08:04')),
      checkOut('Sáng', { kind: 'expired', outAt: null }),
      checkIn('Chiều', OPEN),
      checkOut('Chiều', OPEN, at('17:30')),
    ],
    todo: TODO.slice(0, 1),
  },
  'in-shift': {
    now: '15:20',
    punches: [...morningDone, checkIn('Chiều', doneIn('13:52', { kind: 'graceRequested', lateMinutes: 7, preNotified: false })), checkOut('Chiều', OPEN, at('17:30'))],
  },
  checkout: {
    now: '17:40',
    punches: [...morningDone, checkIn('Chiều', doneIn('13:28')), checkOut('Chiều', OPEN)],
  },
  logwork: {
    now: '17:45',
    punches: [...morningDone, checkIn('Chiều', doneIn('13:28')), checkOut('Chiều', OPEN, null, LOGWORK)],
  },
  choices: {
    now: '18:30',
    punches: [...morningDone, checkIn('Chiều', doneIn('13:28')), checkOut('Chiều', { kind: 'choices' })],
  },
  done: {
    now: '18:05',
    punches: [...morningDone, checkIn('Chiều', doneIn('13:28')), checkOut('Chiều', doneOut('17:36'), null, LOGWORK)],
  },
  expired: {
    now: '23:30',
    punches: [
      checkIn('Sáng', { kind: 'expired', inAt: null, outAt: null }),
      checkOut('Sáng', { kind: 'expired', outAt: null }),
      checkIn('Chiều', { kind: 'expired', inAt: null, outAt: null }),
      checkOut('Chiều', { kind: 'expired', outAt: null }),
    ],
    todo: TODO,
  },
  halfday: {
    now: '13:42',
    punches: [checkIn('Chiều', OPEN), checkOut('Chiều', OPEN, at('17:30'))],
    shiftsOnLeave: [{ shift: 'Sáng', type: 'P' }],
  },
  'auto-filled': {
    now: '13:42',
    punches: [
      checkIn('Sáng', doneIn('08:04')),
      checkOut('Sáng', doneOut('12:00')),
      checkIn('Chiều', doneIn('13:35')),
      checkOut('Chiều', OPEN, at('17:30')),
    ],
    sources: { autoFilledMorningOut: true, hasProxyPunch: true },
  },
  empty: { now: '09:00', punches: [], todo: TODO.slice(1) },
  holiday: { now: '09:00', punches: [], dayOff: { kind: 'holiday', name: 'Giỗ Tổ Hùng Vương' } },
  weekend: { now: '09:00', punches: [], dayOff: { kind: 'weekend' } },
  leave: { now: '09:00', punches: [], dayOff: { kind: 'leave', type: 'P' } },
  head: {
    now: '13:42',
    role: 'Head',
    punches: [
      checkIn('Sáng', doneIn('08:04')),
      checkOut('Sáng', doneOut('12:01')),
      checkIn('Chiều', OPEN),
      checkOut('Chiều', OPEN, at('17:30')),
    ],
    todo: TODO,
    pending: PENDING,
  },
};

const scene = SCENES[state] ?? SCENES.afternoon!;
const employee = { personnelId: 'TNM001', fullName: 'Nguyễn Văn Ánh', role: scene.role ?? 'Member', unit: 'Kỹ thuật' } as const;
const me: MeDto =
  state === 'unknown'
    ? { upn: 'la@tenomad.vn', isOwner: false, employee: null }
    : { upn: 'anh@tenomad.vn', isOwner: false, employee };

const today = (): TodayDto => ({
  punches: scene.punches,
  todo: scene.todo ?? [],
  pending: scene.pending ?? [],
  dayOff: scene.dayOff ?? null,
  shiftsOnLeave: scene.shiftsOnLeave ?? [],
  sources: scene.sources ?? { autoFilledMorningOut: false, hasProxyPunch: false },
  shifts: { morning: { start: '08:00', end: '12:00' }, afternoon: { start: '13:30', end: '17:30' } },
  now: at(scene.now),
});

/** Bấm mốc: ghi mốc đó ở giờ giả của trạng thái rồi trả view mới, như server. */
function punch(fields: Record<string, string>): ActionResultDto {
  const i = scene.punches.findIndex(
    ({ view }) =>
      (view.kind === 'checkIn' || view.kind === 'checkOut') &&
      view.view.shift === fields.shift &&
      (fields.card === 'CHECK_IN') === (view.kind === 'checkIn'),
  );
  const old = scene.punches[i]!;
  const next =
    old.view.kind === 'checkIn'
      ? checkIn(old.view.view.shift, doneIn(scene.now, NONE, true))
      : old.view.kind === 'checkOut'
        ? checkOut(old.view.view.shift, doneOut(scene.now), null, old.view.view.logwork)
        : old;
  scene.punches = scene.punches.map((p, j) => (j === i ? next : p));
  return { kind: 'view', view: next.view };
}

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
let failures = 0;

window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.origin);
  if (url.pathname === '/api/me') return json(me);
  if (url.pathname === '/api/today') {
    if (state === 'loading') return new Promise<Response>(() => undefined);
    // StrictMode ở dev gọi effect hai lần, nên hai lượt tải đầu cùng lỗi; Retry thì thành công.
    if (state === 'error' && failures++ < 2) return json({ error: 'Server did not respond. Check your network and try again.' }, 500);
    return json(today());
  }
  if (url.pathname === '/api/actions' && init?.method === 'POST') {
    const fields = JSON.parse(init.body as string) as Record<string, string>;
    if (fields.verb === 'punch') return json(punch(fields));
    return json({ kind: 'message', text: 'Recorded.' } satisfies ActionResultDto);
  }
  return json({ error: 'Not found.' }, 404);
};

const router = createMemoryRouter(routes, { initialEntries: ['/'] });

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  </StrictMode>,
);
