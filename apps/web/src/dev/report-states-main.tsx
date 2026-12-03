import type { MeDto, ReportDto, ReportSectionDto } from '@hr-bot/contract';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '@/App';
import { formatDate, todayVn } from '@/lib/format';
import { SessionProvider } from '@/session';
import '@/styles/index.css';

/**
 * Điểm vào chỉ dùng ở dev (`/report-states.html?state=<tên>&theme=light|dark&date=YYYY-MM-DD`): dựng trang Báo cáo thật với `ReportDto`
 * giả cho từng vai và kỳ (chữ theo `apps/api/src/reports/labels.ts`), cùng các trạng thái đang tải, lỗi, list rỗng, ô rỗng và
 * bảng nhiều cột, để xem và chụp đủ trạng thái ở hai theme. Không nằm trong bản build vì Vite build chỉ lấy `index.html`.
 */
const params = new URLSearchParams(window.location.search);
const state = params.get('state') ?? 'admin-day';
const theme = params.get('theme');
if (theme === 'light' || theme === 'dark') window.localStorage.setItem('color-scheme', theme);

const DAY = todayVn();
const daysAgo = (n: number) => new Date(Date.parse(`${DAY}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const D = formatDate(DAY);

/** Tuần ISO dạng `W49/2026` như `formatWeek` của API. */
function isoWeek(ymd: string): string {
  const thursday = (d: Date) => new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 86_400_000);
  const t = thursday(new Date(`${ymd}T00:00:00Z`));
  const first = thursday(new Date(Date.UTC(t.getUTCFullYear(), 0, 4)));
  const week = 1 + Math.round((t.getTime() - first.getTime()) / (7 * 86_400_000));
  return `W${String(week).padStart(2, '0')}/${t.getUTCFullYear()}`;
}
const W = isoWeek(DAY);

const item = (text: string) => ({ text, approvalRequestId: null });
const req = (id: string, text: string) => ({ text, approvalRequestId: id });
const metrics = (heading: string, items: [string, string][]): ReportSectionDto => ({
  kind: 'metrics',
  heading,
  items: items.map(([label, value]) => ({ label, value })),
});

const ADMIN_DAY: ReportDto = {
  title: `Daily Attendance Report — ${D} (Admin)`,
  sections: [
    metrics('Total Active Personnel', [['Active', '25'], ['Open shifts', '3']]),
    {
      kind: 'list',
      heading: 'Check-in',
      emptyText: '—',
      items: [item('Checked in: 22/25'), item('Not checked in: Võ Thị Hà'), item('Not checked in: Đỗ Quang Huy'), item('Not checked in: Bùi Thu Lan')],
    },
    {
      kind: 'list',
      heading: 'Check-out',
      emptyText: '—',
      items: [item('Checked out: 20/22'), item('Not checked out: Lê Văn Cường'), item('Not checked out: Phạm Minh Đức')],
    },
    metrics('On-time', [['On-time', '18/22 (81.8%)']]),
    {
      kind: 'list',
      heading: 'Late',
      emptyText: 'No late arrivals',
      items: [
        item('Trần Thị Bích Ngọc: 12 min late for morning shift (graced)'),
        item('Lê Văn Cường: 34 min late for afternoon shift'),
        item('Nguyễn Hoàng Bảo Khánh Uyên: 7 min late for morning shift (graced)'),
      ],
    },
    {
      kind: 'list',
      heading: 'Leave',
      emptyText: 'No one on leave',
      items: [item('Võ Thị Hà: Annual leave (P) (full day)'), item('Bùi Thu Lan: Sick leave (Ô) (morning shift)')],
    },
    {
      kind: 'list',
      heading: 'Missing Data',
      emptyText: 'No missing data',
      items: [item('Đỗ Quang Huy: missing morning Check-in, morning Check-out')],
    },
    metrics('Explanations', [['Sent', '3'], ['Pending', '2'], ['Approved', '1'], ['Rejected', '0']]),
    metrics('Exceptions', [['Proxy punch (ADMIN_PROXY)', '1'], ['Data errors', '1']]),
    {
      kind: 'list',
      heading: 'Immediate Actions',
      emptyText: 'No immediate actions needed',
      items: [
        item('Đỗ Quang Huy: missing morning Check-in, morning Check-out, add by proxy punch if there is a valid reason'),
        item('Trần Thị Bích Ngọc: Late grace request pending Admin approval'),
      ],
    },
    {
      kind: 'list',
      heading: 'Pending Approvals',
      emptyText: 'No pending requests',
      items: [
        req('R101', `Trần Thị Bích Ngọc: Late grace request on ${D} (Kẹt xe trên cầu Sài Gòn, đã nhắn trưởng nhóm lúc 08:20.)`),
        req('R102', `Lê Văn Cường: Missing punch explanation on ${formatDate(daysAgo(1))} (Quên bấm Check-out chiều.)`),
        req('R103', `Phạm Minh Đức: Missing logwork explanation on ${formatDate(daysAgo(2))}`),
      ],
    },
    { kind: 'list', heading: 'Data Errors', emptyText: 'No data errors', items: [item('Unit Pixel has 0 active Head(s) (requires exactly 1)')] },
    { kind: 'list', heading: 'Failed Notifications', emptyText: 'All notifications sent', items: [] },
  ],
};

const HEAD_DAY: ReportDto = {
  title: `Daily Report — Unit Ocean — ${D}`,
  sections: [
    metrics('Headcount', [['Members', '7'], ['Present', '6']]),
    {
      kind: 'list',
      heading: 'Attendance',
      emptyText: '—',
      items: [
        item('Checked in: 6/7'),
        item('Not checked in: Võ Thị Hà'),
        item('Checked out: 5/6'),
        item('Not checked out: Lê Văn Cường'),
      ],
    },
    { kind: 'list', heading: 'Late', emptyText: 'No late arrivals', items: [item('Trần Thị Bích Ngọc: 12 min late for morning shift (graced)')] },
    { kind: 'list', heading: 'Absent', emptyText: 'No absences', items: [item('Võ Thị Hà: Annual leave (P), full day')] },
    {
      kind: 'list',
      heading: 'Pending Your Approval',
      emptyText: 'No requests pending your approval',
      items: [req('R101', `Trần Thị Bích Ngọc: Late grace request on ${D} (Kẹt xe trên cầu Sài Gòn)`)],
    },
    { kind: 'list', heading: 'Exceptions', emptyText: 'No exceptions', items: [] },
  ],
};

const CEO_DAY: ReportDto = {
  title: `Executive Daily Report — ${D}`,
  sections: [
    metrics('Operational Metrics', [
      ['Total Active Personnel', '25'],
      ['Attendance Rate', '92.0% (46/50 shifts, 2 open)'],
      ['On-time Rate', '81.8% (18/22)'],
      ['Absence', '4 shifts (2 people)'],
      ['Exceptions', '3'],
    ]),
    metrics('Approval Bottlenecks', [['Pending Head', '5 (Mountain: 2, Ocean: 3)'], ['Pending Admin', '2']]),
  ],
};

const ADMIN_WEEK: ReportDto = {
  title: `Weekly Attendance Report — ${W} (Admin)`,
  sections: [
    metrics('Personnel Overview', [['Active', '25'], ['Joined', '1'], ['Left', '0'], ['Transferred Unit', '1']]),
    metrics('Attendance Summary', [['Check-ins', '104'], ['Check-outs', '101'], ['Full days', '47'], ['Missing-data shifts', '3']]),
    metrics('Punctuality Compliance', [['Late arrivals', '9'], ['Early departures', '2'], ['Shortfall minutes', '146']]),
    metrics('Leave', [['Annual leave (P)', '2.5'], ['Unpaid leave (KL)', '0'], ['Sick leave (Ô)', '1']]),
    {
      kind: 'list',
      heading: 'Data Anomalies',
      emptyText: 'No shifts with missing data',
      items: [
        item(`Đỗ Quang Huy: missing data for morning shift on ${formatDate(daysAgo(2))}`),
        item(`Lê Văn Cường: missing data for afternoon shift on ${formatDate(daysAgo(1))}`),
        item(`Phạm Minh Đức: missing data for afternoon shift on ${D}`),
      ],
    },
    metrics('Explanations', [['Approved', '4'], ['Rejected', '1'], ['Pending', '2']]),
    metrics('Attendance Adjustments', [['Cases', '3'], ['Trần Thị Admin', '2'], ['Nguyễn Văn Ánh', '1']]),
    {
      kind: 'list',
      heading: 'Backlog',
      emptyText: 'No pending backlog',
      items: [
        req('R102', `Lê Văn Cường: Missing punch explanation on ${formatDate(daysAgo(1))} pending approval`),
        req('R103', `Phạm Minh Đức: Missing logwork explanation on ${formatDate(daysAgo(2))} pending approval`),
      ],
    },
    { kind: 'list', heading: 'Follow-up Next Week', emptyText: 'No repeat violators', items: [item('Lê Văn Cường: 3 violations this week')] },
  ],
};

const HEAD_WEEK: ReportDto = {
  title: `Weekly Report — ${W} — Unit Ocean`,
  sections: [
    metrics('Headcount', [['Members', '7']]),
    metrics('Attendance', [['Attendance Rate', '94.3%'], ['On-time Rate', '88.6%']]),
    {
      kind: 'table',
      heading: 'Member Compliance',
      columns: ['Member', 'Late', 'Early Leave'],
      rows: [
        ['Trần Thị Bích Ngọc', '2', '0'],
        ['Lê Văn Cường', '3', '1'],
        ['Nguyễn Hoàng Bảo Khánh Uyên', '1', '0'],
        ['Võ Thị Hà', '0', '0'],
        ['Phạm Minh Đức', '0', '1'],
        ['Đặng Thu Trang', '0', '0'],
        ['Hoàng Minh Tâm', '1', '0'],
      ],
    },
    metrics('Leave', [['Annual leave (P)', '1'], ['Unpaid leave (KL)', '0'], ['Sick leave (Ô)', '0.5']]),
    {
      kind: 'list',
      heading: 'Anomalies',
      emptyText: 'No anomalies',
      items: [item(`Lê Văn Cường: missing data for afternoon shift on ${formatDate(daysAgo(1))}`)],
    },
    metrics('Explanations', [['Approved', '2'], ['Rejected', '0'], ['Pending', '1']]),
    { kind: 'list', heading: 'Repeat Violations', emptyText: 'No repeat violators', items: [item('Lê Văn Cường: 3 violations this week')] },
    metrics('ClickUp Output', [['Tasks Completed', '18'], ['Tasks In Progress', '7']]),
    {
      kind: 'list',
      heading: 'Pending Actions',
      emptyText: 'No pending actions',
      items: [
        req('R101', 'Trần Thị Bích Ngọc: Late grace request pending your approval'),
        item('Lê Văn Cường: repeat violator, needs follow-up'),
      ],
    },
  ],
};

const CEO_WEEK: ReportDto = {
  title: `Executive Weekly Report — ${W}`,
  sections: [
    metrics('Workforce Overview', [['Total Active Personnel', '25'], ['Joined', '1'], ['Left', '0'], ['Transferred Unit', '1']]),
    metrics('Weekly Metrics', [
      ['Attendance Rate', '94.0% (94/100)'],
      ['On-time Rate', '88.5% (85/96)'],
      ['Absence Rate', '4.0% (4/100)'],
      ['Exceptions', '5'],
      ['Compliance Trend', 'Declining'],
    ]),
    metrics('Unresolved Explanations', [['Pending Head', '3'], ['Pending Admin', '2']]),
    {
      kind: 'table',
      heading: 'Unit Ranking',
      columns: ['Rank', 'Unit', 'Attendance', 'On-time', 'Tasks Done'],
      rows: [
        ['1', 'Ocean', '96.0%', '92.0%', '18'],
        ['2', 'Mountain', '94.5%', '90.0%', '15'],
        ['3', 'Moon Nomad', '93.0%', '86.5%', '12'],
        ['4', 'Pixel', '91.0%', '84.0%', 'ClickUp unavailable'],
      ],
    },
    {
      kind: 'list',
      heading: 'Outstanding Issues',
      emptyText: 'No outstanding issues',
      items: [item('1 Repeat Violator(s) this week'), item('3 unresolved missing-data shift(s)'), item('2 request(s) pending Head over 24 hours')],
    },
    {
      kind: 'list',
      heading: 'Hotspots Requiring Attention',
      emptyText: 'No hotspots',
      items: [
        item('Unit Pixel: On-time Rate declined for 2 consecutive weeks. Suggestion: Ask Head of Unit Pixel to reinforce punctuality starting next week'),
        item('Head of Unit Mountain has 2 request(s) pending over 24 hours. Suggestion: Remind Head of Unit Mountain to review the backlog'),
      ],
    },
  ],
};

/** Đủ ba loại section như `Report.test.tsx`, thêm list rỗng, ô rỗng, giá trị chữ và một bảng nhiều cột. */
const STRESS: ReportDto = {
  title: 'Báo cáo chấm công ngày 30/11/2026 (Admin)',
  sections: [
    metrics('Tổng quan', [
      ['Attendance', '92,5%'],
      ['On-time', '88%'],
      ['Trống', ''],
      ['Compliance Trend', 'no comparison data yet'],
      ['Tasks Completed', 'ClickUp unavailable'],
    ]),
    {
      kind: 'list',
      heading: 'Đơn chờ duyệt',
      emptyText: 'Không có đơn chờ.',
      items: [
        req('R1', 'Nguyễn Văn A xin ân hạn đi muộn'),
        req('R/2', 'Lê Thị B giải trình thiếu mốc'),
        item('Ghi chú không có đơn'),
      ],
    },
    { kind: 'list', heading: 'Danh sách rỗng', emptyText: 'Không có dữ liệu.', items: [] },
    {
      kind: 'table',
      heading: 'Điểm nóng',
      columns: ['Nhân viên', 'Unit', 'Số lần'],
      rows: [
        ['Nguyễn Văn A', 'Dev', '3'],
        ['Lê Thị B', 'QA', '2'],
      ],
    },
    {
      kind: 'table',
      heading: 'Bảng nhiều cột',
      columns: ['Nhân viên', 'Unit', 'Ngày công', 'Đi muộn', 'Về sớm', 'Thiếu mốc', 'Nghỉ (P)', 'Nghỉ (KL)', 'Ghi chú'],
      rows: [
        ['Nguyễn Hoàng Bảo Khánh Uyên', 'Moon Nomad', '21.5', '2', '0', '1', '0.5', '0', 'Đã chấm hộ ngày 02/12'],
        ['Trần Thị Bích Ngọc', 'Ocean', '22', '1', '', '0', '0', '0', ''],
        ['Lê Văn Cường', 'Mountain', '20', '3', '1', '2', '1', '0.5', 'Theo dõi tuần sau'],
      ],
    },
  ],
};

const ROLE: Record<string, MeDto> = {
  admin: { upn: 'admin@tenomad.vn', isOwner: false, employee: { personnelId: 'TNM002', fullName: 'Trần Thị Admin', role: 'Admin', unit: null } },
  head: { upn: 'head@tenomad.vn', isOwner: false, employee: { personnelId: 'TNM010', fullName: 'Nguyễn Văn Ánh', role: 'Head', unit: 'Ocean' } },
  ceo: { upn: 'ceo@tenomad.vn', isOwner: false, employee: { personnelId: 'TNM001', fullName: 'Phạm Quốc Bảo', role: 'CEO', unit: null } },
  owner: { upn: 'owner@tenomad.vn', isOwner: true, employee: null },
};

const SCENES: Record<string, { period: 'ngay' | 'tuan'; report: ReportDto; me: MeDto }> = {
  'admin-day': { period: 'ngay', report: ADMIN_DAY, me: ROLE.admin! },
  'head-day': { period: 'ngay', report: HEAD_DAY, me: ROLE.head! },
  'ceo-day': { period: 'ngay', report: CEO_DAY, me: ROLE.ceo! },
  'admin-week': { period: 'tuan', report: ADMIN_WEEK, me: ROLE.admin! },
  'head-week': { period: 'tuan', report: HEAD_WEEK, me: ROLE.head! },
  'ceo-week': { period: 'tuan', report: CEO_WEEK, me: ROLE.ceo! },
  owner: { period: 'ngay', report: ADMIN_DAY, me: ROLE.owner! },
  stress: { period: 'ngay', report: STRESS, me: ROLE.admin! },
  loading: { period: 'ngay', report: ADMIN_DAY, me: ROLE.admin! },
  'loading-week': { period: 'tuan', report: ADMIN_WEEK, me: ROLE.admin! },
  error: { period: 'ngay', report: ADMIN_DAY, me: ROLE.admin! },
};
const scene = SCENES[state] ?? SCENES['admin-day']!;

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const never = () => new Promise<Response>(() => undefined);
let failures = 0;
// StrictMode ở dev gọi effect hai lần, nên hai lượt tải đầu cùng lỗi; Retry thì thành công.
const failTwice = () => failures++ < 2;

window.fetch = (input: RequestInfo | URL) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.origin);
  const p = url.pathname;
  if (p === '/api/me') return json(scene.me);
  if (p.startsWith('/api/reports/')) {
    if (state.startsWith('loading')) return never();
    if (state === 'error' && failTwice()) return json({ error: 'Server did not respond. Check your network and try again.' }, 500);
    return json(scene.report);
  }
  return json({ error: 'Not found.' }, 404);
};

const router = createMemoryRouter(routes, { initialEntries: [`/bao-cao/${scene.period}/${params.get('date') ?? DAY}`] });

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  </StrictMode>,
);
