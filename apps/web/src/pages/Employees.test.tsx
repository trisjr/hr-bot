import type { EmployeeDto, MeDto } from '@hr-bot/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const adminMe: MeDto = { upn: 'a@x.vn', isOwner: false, employee: { personnelId: 'A1', fullName: 'Admin', role: 'Admin', unit: null } };
const ownerMe: MeDto = { upn: 'o@x.vn', isOwner: true, employee: null };

const person = (personnelId: string, patch: Partial<EmployeeDto> = {}): EmployeeDto => ({
  personnelId,
  fullName: `Người ${personnelId}`,
  email: `${personnelId.toLowerCase()}@x.vn`,
  unit: 'Ocean',
  role: 'Member',
  attendanceRequired: true,
  logworkRequired: true,
  active: true,
  startDate: '2026-01-01',
  endDate: null,
  ...patch,
});

const setup = (people: EmployeeDto[], extra: Parameters<typeof mockApi>[0] = {}, me: MeDto = adminMe) =>
  mockApi({ 'GET /api/me': () => json(me), 'GET /api/employees': () => json(people), ...extra });

const table = () => screen.findByRole('region', { name: 'Danh sách nhân viên' });

test('hiện danh sách: mã, tên, email, đơn vị, vai trò, ngày, trạng thái', async () => {
  setup([person('P1'), person('P2', { active: false, unit: null, role: 'Head', startDate: '2026-03-05' })]);
  renderRoute('/admin/nhan-vien');
  const rows = within(await table()).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(within(rows[2]!).getAllByRole('cell').map((c) => c.textContent)).toEqual([
    'Người P2',
    'p2@x.vn',
    '—',
    'Trưởng bộ phận',
    '05/03/2026',
    'Đã nghỉ',
  ]);
  expect(screen.getByText('2 người')).toBeInTheDocument();
});

test('owner không có hồ sơ vào được', async () => {
  setup([person('P1')], {}, ownerMe);
  renderRoute('/admin/nhan-vien');
  expect(await table()).toBeInTheDocument();
});

test('Member nhận 403, không gọi API danh sách', async () => {
  const mock = setup([], {}, memberMe);
  renderRoute('/admin/nhan-vien');
  expect(await screen.findByText('Chỉ owner và Admin dùng được trang này.')).toBeInTheDocument();
  expect(callsTo(mock, 'GET /api/employees')).toHaveLength(0);
});

test('danh sách rỗng hiện hướng dẫn', async () => {
  setup([]);
  renderRoute('/admin/nhan-vien');
  expect(await screen.findByText('Chưa có nhân viên nào')).toBeInTheDocument();
});

test('thêm nhân viên: thiếu trường bắt buộc thì báo cạnh ô, không gửi', async () => {
  const mock = setup([]);
  renderRoute('/admin/nhan-vien');
  fireEvent.click(await screen.findByRole('button', { name: 'Thêm nhân viên' }));
  const dialog = await screen.findByRole('dialog', { name: 'Thêm nhân viên' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu nhân viên' }));
  expect(within(dialog).getByText('Nhập mã nhân viên.')).toBeInTheDocument();
  expect(within(dialog).getByText('Nhập họ tên.')).toBeInTheDocument();
  expect(within(dialog).getByText('Nhập email đăng nhập hợp lệ.')).toBeInTheDocument();
  expect(callsTo(mock, 'POST /api/employees')).toHaveLength(0);
});

async function fillAdd() {
  fireEvent.click(await screen.findByRole('button', { name: 'Thêm nhân viên' }));
  const dialog = await screen.findByRole('dialog', { name: 'Thêm nhân viên' });
  const fill = (label: string, value: string) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
  fill('Mã nhân viên', 'P9');
  fill('Họ tên', 'Người Mới');
  fill('Email', 'moi@x.vn');
  fill('Ngày bắt đầu', '2026-12-01');
  fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Cần logwork' }));
  return dialog;
}

test('thêm nhân viên: gửi đủ body, đóng dialog và tải lại danh sách', async () => {
  let list = [person('P1')];
  const mock = setup([], {
    'GET /api/employees': () => json(list),
    'POST /api/employees': () => {
      list = [...list, person('P9', { fullName: 'Người Mới' })];
      return json(list[1]);
    },
  });
  renderRoute('/admin/nhan-vien');
  const dialog = await fillAdd();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu nhân viên' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(bodyOf(callsTo(mock, 'POST /api/employees')[0]!)).toEqual({
    personnelId: 'P9',
    fullName: 'Người Mới',
    email: 'moi@x.vn',
    unit: '',
    role: 'Member',
    clickUpUserId: '',
    attendanceRequired: true,
    logworkRequired: false,
    active: true,
    startDate: '2026-12-01',
    endDate: '',
  });
  expect(await within(await table()).findByText('Người Mới')).toBeInTheDocument();
});

test('thêm nhân viên: lỗi server hiện trong dialog, dialog vẫn mở', async () => {
  setup([], { 'POST /api/employees': () => json({ error: 'Mã nhân viên "P9" đã có.', errors: ['Mã nhân viên "P9" đã có.'] }, 400) });
  renderRoute('/admin/nhan-vien');
  const dialog = await fillAdd();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu nhân viên' }));
  expect(await within(dialog).findByText('Mã nhân viên "P9" đã có.')).toBeInTheDocument();
});

async function openImport() {
  fireEvent.click(await screen.findByRole('button', { name: 'Import CSV/Excel' }));
  return screen.findByRole('dialog', { name: 'Import nhân viên' });
}

test('import: chưa chọn file thì báo, không gửi', async () => {
  const mock = setup([]);
  renderRoute('/admin/nhan-vien');
  const dialog = await openImport();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Import file' }));
  expect(within(dialog).getByText('Chọn file .csv hoặc .xlsx.')).toBeInTheDocument();
  expect(callsTo(mock, 'POST /api/employees/import')).toHaveLength(0);
});

test('import: gửi multipart với trường file, xong thì đóng và tải lại', async () => {
  const mock = setup([], { 'POST /api/employees/import': () => json({ created: 2, updated: 1 }) });
  renderRoute('/admin/nhan-vien');
  const dialog = await openImport();
  const file = new File(['a'], 'nv.xlsx');
  fireEvent.change(within(dialog).getByLabelText('File nhân viên'), { target: { files: [file] } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Import file' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const body = callsTo(mock, 'POST /api/employees/import')[0]![1]!.body as FormData;
  expect(body.get('file')).toBe(file);
  expect(callsTo(mock, 'GET /api/employees').length).toBeGreaterThanOrEqual(2);
});

test('import: file có nhiều lỗi thì liệt kê từng dòng', async () => {
  setup([], {
    'POST /api/employees/import': () =>
      json({ error: 'Có 2 lỗi, chưa ghi gì.', errors: ['3: FullName bị trống', '4: Email "x" không hợp lệ'] }, 400),
  });
  renderRoute('/admin/nhan-vien');
  const dialog = await openImport();
  fireEvent.change(within(dialog).getByLabelText('File nhân viên'), { target: { files: [new File(['a'], 'nv.csv')] } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Import file' }));
  expect(await within(dialog).findByText('Có 2 lỗi, chưa ghi gì.')).toBeInTheDocument();
  expect(within(dialog).getByText('3: FullName bị trống')).toBeInTheDocument();
  expect(within(dialog).getByText('4: Email "x" không hợp lệ')).toBeInTheDocument();
});

test('import: có link tải file mẫu CSV', async () => {
  setup([]);
  renderRoute('/admin/nhan-vien');
  const dialog = await openImport();
  const link = within(dialog).getByRole('link', { name: 'Tải file mẫu' });
  expect(link).toHaveAttribute('download', 'nhan-vien-mau.csv');
  expect(decodeURIComponent(link.getAttribute('href')!)).toContain('PersonnelID,FullName,Email');
});
