import type { ApprovalListDto, MeDto } from '@hr-bot/contract';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { callsTo, json, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const headMe: MeDto = {
  upn: 'h@x.vn',
  isOwner: false,
  employee: { personnelId: 'H1', fullName: 'Trần Thị Head', role: 'Head', unit: 'Dev' },
};

const list: ApprovalListDto = {
  items: [
    { requestId: 'R1', requesterName: 'Nguyễn Văn A', type: 'LATE_GRACE', date: '2026-11-30', shift: 'Sáng' },
    { requestId: 'R/2', requesterName: 'Lê Thị B', type: 'OT', date: '2026-12-01', shift: null },
  ],
};

test('liệt kê đơn chờ kèm link Xem', async () => {
  mockApi({ 'GET /api/me': () => json(headMe), 'GET /api/approvals': () => json(list) });
  renderRoute('/duyet');
  const table = await screen.findByRole('table', { name: /đơn chờ/i });
  const rows = within(table).getAllByRole('row');
  // dòng tiêu đề + 2 đơn
  expect(rows).toHaveLength(3);
  expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Người nộp', 'Loại đơn', 'Ngày', 'Ca', 'Thao tác']);
  const first = within(rows[1]!);
  expect(first.getByText('Nguyễn Văn A')).toBeInTheDocument();
  expect(first.getByText('Đơn xin ân hạn đi muộn')).toBeInTheDocument();
  expect(first.getByText('30/11/2026')).toBeInTheDocument();
  expect(first.getByText('Sáng')).toBeInTheDocument();
  expect(first.getByRole('link', { name: /Xem/ })).toHaveAttribute('href', '/duyet/R1');
  const second = within(rows[2]!);
  expect(second.getByText('Đơn đăng ký OT')).toBeInTheDocument();
  // Ca trống hiện dấu gạch
  expect(second.getByText('—')).toBeInTheDocument();
  expect(second.getByRole('link', { name: /Xem/ })).toHaveAttribute('href', '/duyet/R%2F2');
});

test('không có đơn hiện lời nhắn', async () => {
  mockApi({ 'GET /api/me': () => json(headMe), 'GET /api/approvals': () => json({ items: [] }) });
  renderRoute('/duyet');
  expect(await screen.findByText('Không có đơn chờ bạn duyệt.')).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

test('hiện đúng các đơn API trả', async () => {
  const adminMe: MeDto = { ...headMe, employee: { personnelId: 'A1', fullName: 'Admin', role: 'Admin', unit: null } };
  const many: ApprovalListDto = {
    items: Array.from({ length: 5 }, (_, i) => ({
      requestId: `R${i}`,
      requesterName: `Người ${i}`,
      type: 'MISSING_PUNCH' as const,
      date: '2026-11-30',
      shift: 'Chiều' as const,
    })),
  };
  mockApi({ 'GET /api/me': () => json(adminMe), 'GET /api/approvals': () => json(many) });
  renderRoute('/duyet');
  const table = await screen.findByRole('table');
  expect(within(table).getAllByRole('link', { name: /Xem/ })).toHaveLength(5);
  expect(within(table).getByText('Người 4')).toBeInTheDocument();
});

test('lỗi tải hiện Thử lại và tải lại được', async () => {
  let n = 0;
  const mock = mockApi({
    'GET /api/me': () => json(headMe),
    'GET /api/approvals': () => (++n === 1 ? json({ error: 'Bot gặp lỗi.' }, 500) : json(list)),
  });
  renderRoute('/duyet');
  expect(await screen.findByRole('alert')).toHaveTextContent('Bot gặp lỗi.');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByRole('table')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/approvals')).toHaveLength(2);
});

test('đang tải hiện trạng thái đang tải', async () => {
  mockApi({ 'GET /api/me': () => json(headMe), 'GET /api/approvals': () => new Promise<Response>(() => undefined) });
  renderRoute('/duyet');
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Đang tải');
});

test('người xem không có hồ sơ nhân viên hiện lời nhắn liên hệ HR, không gọi API', async () => {
  const owner: MeDto = { upn: 'o@x.vn', isOwner: true, employee: null };
  const mock = mockApi({ 'GET /api/me': () => json(owner) });
  renderRoute('/duyet');
  expect(await screen.findByText('Chưa nhận ra bạn, liên hệ HR.')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/approvals')).toHaveLength(0);
});

test('Member không có đơn: vẫn gọi API và hiện lời nhắn', async () => {
  mockApi({ 'GET /api/me': () => json(memberMe), 'GET /api/approvals': () => json({ items: [] }) });
  renderRoute('/duyet');
  expect(await screen.findByText('Không có đơn chờ bạn duyệt.')).toBeInTheDocument();
});

test('tìm kiếm theo tên và lọc theo loại đơn ngay trên danh sách', async () => {
  mockApi({ 'GET /api/me': () => json(headMe), 'GET /api/approvals': () => json(list) });
  renderRoute('/duyet');
  await screen.findByRole('table', { name: /đơn chờ/i });

  fireEvent.change(screen.getByRole('searchbox', { name: /Tìm theo tên/i }), { target: { value: 'Lê Thị B' } });
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2);
  expect(within(screen.getByRole('table')).getByText('Lê Thị B')).toBeInTheDocument();

  fireEvent.change(screen.getByRole('searchbox', { name: /Tìm theo tên/i }), { target: { value: 'Không tồn tại' } });
  expect(screen.getByText('Không có đơn nào khớp bộ lọc.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);
});
