import type { ActionResultDto, MeDto } from '@hr-bot/contract';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, mockApi, renderRoute } from '@/test-utils';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const adminMe: MeDto = {
  upn: 'a@x.vn',
  isOwner: false,
  employee: { personnelId: 'A1', fullName: 'Admin', role: 'Admin', unit: null },
};

const ready = (month: string): ActionResultDto => ({
  kind: 'view',
  view: { kind: 'exportReady', month, url: 'https://files.example/bang-cong.xlsx' },
});

const setup = (extra: Parameters<typeof mockApi>[0] = {}) => mockApi({ 'GET /api/me': () => json(adminMe), ...extra });

const monthInput = () => screen.findByLabelText('Tháng (MM/YYYY)');
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Xuất công' }));

test('tháng mặc định là tháng hiện tại theo giờ VN, dạng MM/YYYY', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-31T20:00:00.000Z')); // 03:00 ngày 01/01/2027 giờ VN
  setup();
  renderRoute('/admin/xuat-cong');
  expect(await monthInput()).toHaveValue('01/2027');
});

test('gửi tháng đã nhập thành YYYY-MM tường minh', async () => {
  const mock = setup({ 'POST /api/admin/export': () => json(ready('11/2026')) });
  renderRoute('/admin/xuat-cong');
  fireEvent.change(await monthInput(), { target: { value: '11/2026' } });
  submit();
  await screen.findByRole('link', { name: 'Mở file bảng công tháng 11/2026' });
  expect(bodyOf(callsTo(mock, 'POST /api/admin/export')[0]!)).toEqual({ month: '2026-11' });
});

test('tháng một chữ số được thêm số 0', async () => {
  const mock = setup({ 'POST /api/admin/export': () => json(ready('03/2027')) });
  renderRoute('/admin/xuat-cong');
  fireEvent.change(await monthInput(), { target: { value: ' 3/2027 ' } });
  submit();
  await screen.findByRole('link', { name: /Mở file bảng công tháng/ });
  expect(bodyOf(callsTo(mock, 'POST /api/admin/export')[0]!)).toEqual({ month: '2027-03' });
});

test.each(['', '   ', 'abc', '13/2026', '00/2026', '2026-11', '11/26'])('tháng "%s" không hợp lệ: báo lỗi cạnh ô, không gửi', async (value) => {
  const mock = setup();
  renderRoute('/admin/xuat-cong');
  fireEvent.change(await monthInput(), { target: { value } });
  submit();
  expect(await screen.findByText('Tháng phải có dạng MM/YYYY, ví dụ 11/2026.')).toBeInTheDocument();
  expect(screen.getByLabelText('Tháng (MM/YYYY)')).toBeInvalid();
  expect(callsTo(mock, 'POST /api/admin/export')).toHaveLength(0);
});

test('đang tạo hiện "Đang tạo…" rồi link file khi xong', async () => {
  let finish: (r: Response) => void = () => undefined;
  setup({ 'POST /api/admin/export': () => new Promise<Response>((resolve) => (finish = resolve)) });
  renderRoute('/admin/xuat-cong');
  fireEvent.change(await monthInput(), { target: { value: '11/2026' } });
  submit();
  expect(await screen.findByText('Đang tạo…')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Xuất công' })).toBeDisabled();
  finish(json(ready('11/2026')));
  const link = await screen.findByRole('link', { name: 'Mở file bảng công tháng 11/2026' });
  expect(link).toHaveAttribute('href', 'https://files.example/bang-cong.xlsx');
  expect(screen.queryByText('Đang tạo…')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Xuất công' })).toBeEnabled();
});

test('lỗi hiện message trả về', async () => {
  setup({
    'POST /api/admin/export': () =>
      json({ kind: 'message', text: 'Không tạo được bảng công tháng 11/2026. Lỗi: Error: SharePoint hết hạn' } satisfies ActionResultDto),
  });
  renderRoute('/admin/xuat-cong');
  fireEvent.change(await monthInput(), { target: { value: '11/2026' } });
  submit();
  expect(await screen.findByText('Không tạo được bảng công tháng 11/2026. Lỗi: Error: SharePoint hết hạn')).toBeInTheDocument();
  expect(within(screen.getByRole('main')).queryByRole('link')).not.toBeInTheDocument();
});

test('lỗi HTTP của API hiện câu báo lỗi, kể cả 403 khi gửi', async () => {
  setup({ 'POST /api/admin/export': () => json({ error: 'Chỉ Admin dùng được trang này.' }, 403) });
  renderRoute('/admin/xuat-cong');
  fireEvent.change(await monthInput(), { target: { value: '11/2026' } });
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ Admin dùng được trang này.');
});

test('lượt sau thay kết quả lượt trước', async () => {
  let n = 0;
  setup({ 'POST /api/admin/export': () => json(ready(++n === 1 ? '10/2026' : '11/2026')) });
  renderRoute('/admin/xuat-cong');
  fireEvent.change(await monthInput(), { target: { value: '10/2026' } });
  submit();
  await screen.findByRole('link', { name: 'Mở file bảng công tháng 10/2026' });
  fireEvent.change(screen.getByLabelText('Tháng (MM/YYYY)'), { target: { value: '11/2026' } });
  submit();
  await screen.findByRole('link', { name: 'Mở file bảng công tháng 11/2026' });
  expect(within(screen.getByRole('main')).getAllByRole('link')).toHaveLength(1);
});

test('không phải Admin hiện 403, không có form', async () => {
  const mock = mockApi({
    'GET /api/me': () => json({ upn: 'm@x.vn', isOwner: false, employee: { personnelId: 'P1', fullName: 'A', role: 'Member', unit: null } } satisfies MeDto),
  });
  renderRoute('/admin/xuat-cong');
  expect(await screen.findByText('Chỉ Admin dùng được trang này.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Không có quyền' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Xuất công' })).not.toBeInTheDocument();
  expect(callsTo(mock, 'POST /api/admin/export')).toHaveLength(0);
});

test('owner không có hồ sơ cũng nhận 403', async () => {
  mockApi({ 'GET /api/me': () => json({ upn: 'o@x.vn', isOwner: true, employee: null } satisfies MeDto) });
  renderRoute('/admin/xuat-cong');
  expect(await screen.findByText('Chỉ Admin dùng được trang này.')).toBeInTheDocument();
});

test('nút chọn nhanh Tháng trước điền đúng tháng liền trước', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-15T05:00:00.000Z'));
  setup();
  renderRoute('/admin/xuat-cong');
  expect(await monthInput()).toHaveValue('01/2027');
  fireEvent.click(screen.getByRole('button', { name: 'Tháng trước (12/2026)' }));
  expect(screen.getByLabelText('Tháng (MM/YYYY)')).toHaveValue('12/2026');
});
