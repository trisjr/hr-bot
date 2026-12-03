import type { MeDto, ReportDto } from '@hr-bot/contract';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { todayVn } from '@/lib/format';
import { callsTo, json, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const adminMe: MeDto = {
  upn: 'ad@x.vn',
  isOwner: false,
  employee: { personnelId: 'A1', fullName: 'Admin', role: 'Admin', unit: null },
};
const headMe: MeDto = {
  upn: 'h@x.vn',
  isOwner: false,
  employee: { personnelId: 'H1', fullName: 'Trần Thị Head', role: 'Head', unit: 'Dev' },
};
const ownerMe: MeDto = { upn: 'o@x.vn', isOwner: true, employee: null };
const memberMe: MeDto = {
  upn: 'm@x.vn',
  isOwner: false,
  employee: { personnelId: 'P1', fullName: 'Nguyễn Văn A', role: 'Member', unit: null },
};

const DAY = '2026-11-30';
const DAY_KEY = `GET /api/reports/ngay/${DAY}`;

const report: ReportDto = {
  title: 'Báo cáo chấm công ngày 30/11/2026 (Admin)',
  sections: [
    {
      kind: 'metrics',
      heading: 'Tổng quan',
      items: [
        { label: 'Attendance', value: '92,5%' },
        { label: 'On-time', value: '88%' },
      ],
    },
    {
      kind: 'list',
      heading: 'Đơn chờ duyệt',
      emptyText: 'Không có đơn chờ.',
      items: [
        { text: 'Nguyễn Văn A xin ân hạn đi muộn', approvalRequestId: 'R1' },
        { text: 'Lê Thị B giải trình thiếu mốc', approvalRequestId: 'R/2' },
        { text: 'Ghi chú không có đơn', approvalRequestId: null },
      ],
    },
    {
      kind: 'table',
      heading: 'Điểm nóng',
      columns: ['Nhân viên', 'Unit', 'Số lần'],
      rows: [
        ['Nguyễn Văn A', 'Dev', '3'],
        ['Lê Thị B', 'QA', '2'],
      ],
    },
  ],
};

function setup(me: MeDto, handlers: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({ 'GET /api/me': () => json(me), [DAY_KEY]: () => json(report), ...handlers });
}

test('dựng đủ ba loại section (KPI cards, danh sách và bảng)', async () => {
  setup(adminMe);
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByRole('heading', { level: 1, name: report.title })).toBeInTheDocument();
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'Tổng quan',
    'Đơn chờ duyệt',
    'Điểm nóng',
  ]);

  // Metrics render as KPI summary cards
  expect(screen.getByText('Attendance')).toBeInTheDocument();
  expect(screen.getByText('92,5%')).toBeInTheDocument();
  expect(screen.getByText('On-time')).toBeInTheDocument();
  expect(screen.getByText('88%')).toBeInTheDocument();

  const list = within(screen.getByRole('main')).getByRole('list');
  expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  expect(within(list).getByText(/Nguyễn Văn A xin ân hạn đi muộn/)).toBeInTheDocument();

  const table = screen.getByRole('table', { name: 'Điểm nóng' });
  expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Nhân viên', 'Unit', 'Số lần']);
  const rows = within(table).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(within(rows[2]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Lê Thị B', 'QA', '2']);
});

test('list rỗng hiện emptyText', async () => {
  setup(adminMe, {
    [DAY_KEY]: () =>
      json({
        title: 'Báo cáo',
        sections: [{ kind: 'list', heading: 'Đơn chờ duyệt', emptyText: 'Không có đơn chờ.', items: [] }],
      } satisfies ReportDto),
  });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByText('Không có đơn chờ.')).toBeInTheDocument();
  expect(within(screen.getByRole('main')).queryByRole('list')).not.toBeInTheDocument();
});

test('hiện báo cáo API trả, hỗ trợ chuyển nhanh ngày và tuần', async () => {
  const weekly: ReportDto = {
    title: 'Báo cáo tuần 2026-W49 Unit Dev',
    sections: [{ kind: 'metrics', heading: 'Chỉ số tuần', items: [{ label: 'Absence', value: '4%' }] }],
  };
  const mock = setup(headMe, { 'GET /api/reports/tuan/2026-11-30': () => json(weekly) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  await screen.findByRole('heading', { level: 1, name: report.title });

  const weekSwitch = screen.getByRole('link', { name: 'Weekly' });
  expect(weekSwitch).toHaveAttribute('href', `/bao-cao/tuan/${DAY}`);
  fireEvent.click(weekSwitch);

  expect(await screen.findByRole('heading', { level: 1, name: 'Báo cáo tuần 2026-W49 Unit Dev' })).toBeInTheDocument();
  expect(screen.getByText('4%')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/reports/tuan/2026-11-30')).toHaveLength(1);
});

test('đang tải hiện trạng thái đang tải và tiêu đề tạm theo loại báo cáo', async () => {
  setup(adminMe, { [DAY_KEY]: () => new Promise<Response>(() => undefined) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Loading');
  expect(screen.getByRole('heading', { level: 1, name: 'Daily report' })).toBeInTheDocument();
});

test('đang tải báo cáo tuần có tiêu đề tạm Weekly report', async () => {
  setup(adminMe, { 'GET /api/reports/tuan/2026-11-30': () => new Promise<Response>(() => undefined) });
  renderRoute('/bao-cao/tuan/2026-11-30');
  expect(await screen.findByRole('heading', { level: 1, name: 'Weekly report' })).toBeInTheDocument();
});

test('403 hiện không có quyền, không có điều hướng ngày', async () => {
  setup(memberMe, { [DAY_KEY]: () => json({ error: 'You do not have permission to view this report.' }, 403) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByText('You do not have permission to view this report.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Access denied' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Previous day/ })).not.toBeInTheDocument();
});

test('người xem không có hồ sơ và không phải owner nhận 403 của API', async () => {
  const stranger: MeDto = { upn: 's@x.vn', isOwner: false, employee: null };
  setup(stranger, { [DAY_KEY]: () => json({ error: 'You do not have permission to view this report.' }, 403) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByText('You do not have permission to view this report.')).toBeInTheDocument();
});

test('điều hướng ngày trước và sau đổi đường dẫn, qua ranh giới tháng', async () => {
  setup(adminMe, { 'GET /api/reports/ngay/2026-12-01': () => json({ ...report, title: 'Báo cáo ngày 01/12/2026' }) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  await screen.findByRole('heading', { level: 1, name: report.title });
  expect(screen.getByRole('link', { name: 'Previous day' })).toHaveAttribute('href', '/bao-cao/ngay/2026-11-29');
  const next = screen.getByRole('link', { name: 'Next day' });
  expect(next).toHaveAttribute('href', '/bao-cao/ngay/2026-12-01');
  fireEvent.click(next);
  expect(await screen.findByRole('heading', { level: 1, name: 'Báo cáo ngày 01/12/2026' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Previous day' })).toHaveAttribute('href', '/bao-cao/ngay/2026-11-30');
});

test('điều hướng tuần bước 7 ngày, qua ranh giới năm', async () => {
  setup(adminMe, { 'GET /api/reports/tuan/2026-01-03': () => json(report) });
  renderRoute('/bao-cao/tuan/2026-01-03');
  await screen.findByRole('heading', { level: 1, name: report.title });
  expect(screen.getByRole('link', { name: 'Previous week' })).toHaveAttribute('href', '/bao-cao/tuan/2025-12-27');
  expect(screen.getByRole('link', { name: 'Next week' })).toHaveAttribute('href', '/bao-cao/tuan/2026-01-10');
});

test('/bao-cao chuyển về báo cáo ngày hôm nay theo giờ VN', async () => {
  const today = todayVn();
  const mock = setup(adminMe, { [`GET /api/reports/ngay/${today}`]: () => json(report) });
  renderRoute('/bao-cao');
  expect(await screen.findByRole('heading', { level: 1, name: report.title })).toBeInTheDocument();
  expect(callsTo(mock, `GET /api/reports/ngay/${today}`)).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Next day' })).toBeInTheDocument();
});

test('View request: link tới đơn khi người xem có hồ sơ, mã đơn được encode, mục không có đơn không có link', async () => {
  setup(headMe);
  renderRoute(`/bao-cao/ngay/${DAY}`);
  await screen.findByText(/Nguyễn Văn A xin ân hạn đi muộn/);
  const links = screen.getAllByRole('link', { name: /View request/ });
  expect(links.map((l) => l.getAttribute('href'))).toEqual(['/duyet/R1', '/duyet/R%2F2']);
});

test('View request ẩn với owner không có hồ sơ', async () => {
  setup(ownerMe);
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByText(/Nguyễn Văn A xin ân hạn đi muộn/)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /View request/ })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Next day' })).toBeInTheDocument();
});

test('API trả 404 vào trang không tìm thấy', async () => {
  setup(adminMe, { [DAY_KEY]: () => json({ error: 'Not found.' }, 404) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByText('Page not found.')).toBeInTheDocument();
});

test.each(['2026-13-40', 'abc', '2026-02-30', '2026-1-5'])(
  'ngày "%s" sai: vào 404, không gọi API, không có Invalid Date',
  async (date) => {
    const mock = setup(adminMe);
    renderRoute(`/bao-cao/ngay/${date}`);
    expect(await screen.findByText('Page not found.')).toBeInTheDocument();
    expect(callsTo(mock, `GET /api/reports/ngay/${date}`)).toHaveLength(0);
    expect(document.body).not.toHaveTextContent('Invalid Date');
  },
);

test('tuần sai trong URL cũng vào 404', async () => {
  const mock = setup(adminMe);
  renderRoute('/bao-cao/tuan/2026-W49');
  expect(await screen.findByText('Page not found.')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/reports/tuan/2026-W49')).toHaveLength(0);
});

test('lỗi tải hiện Retry và tải lại được', async () => {
  let n = 0;
  const mock = setup(adminMe, { [DAY_KEY]: () => (++n === 1 ? json({ error: 'Bot error.' }, 500) : json(report)) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByRole('alert')).toHaveTextContent('Bot error.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { level: 1, name: report.title })).toBeInTheDocument();
  expect(callsTo(mock, DAY_KEY)).toHaveLength(2);
});

test('lỗi tải vẫn cho đi sang ngày khác', async () => {
  setup(adminMe, { [DAY_KEY]: () => json({ error: 'Bot error.' }, 500) });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  await screen.findByRole('alert');
  expect(screen.getByRole('link', { name: 'Previous day' })).toHaveAttribute('href', '/bao-cao/ngay/2026-11-29');
});

test('ô rỗng của bảng và giá trị lạ không làm hỏng trang', async () => {
  setup(adminMe, {
    [DAY_KEY]: () =>
      json({
        title: 'Báo cáo',
        sections: [
          { kind: 'metrics', heading: 'Chỉ số', items: [{ label: 'Trống', value: '' }] },
          { kind: 'table', heading: 'Bảng', columns: ['A', 'B'], rows: [['x', '']] },
        ],
      } satisfies ReportDto),
  });
  renderRoute(`/bao-cao/ngay/${DAY}`);
  expect(await screen.findByRole('table', { name: 'Bảng' })).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent('Invalid Date');
});
