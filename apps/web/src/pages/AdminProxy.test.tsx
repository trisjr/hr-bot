import type { ActionResultDto, AdminEmployeeOptionDto, MeDto } from '@hr-bot/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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

const people: AdminEmployeeOptionDto[] = [
  { personnelId: 'P1', label: 'P1 - Nguyễn Văn A (Dev)' },
  { personnelId: 'P2', label: 'P2 - Lê Thị B' },
];

const setup = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({ 'GET /api/me': () => json(adminMe), 'GET /api/admin/employees': () => json(people), ...extra });

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Chấm hộ' }));
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function pickEmployee(optionLabel: string) {
  const trigger = await screen.findByRole('combobox', { name: 'Nhân viên' });
  fireEvent.click(trigger);
  const listbox = await screen.findByRole('listbox', { name: 'Danh sách nhân viên' });
  fireEvent.click(within(listbox).getByRole('option', { name: optionLabel }));
}

async function fillOne() {
  await pickEmployee('P2 - Lê Thị B');
  const slots = screen.getByRole('radiogroup', { name: 'Mốc chấm công' });
  fireEvent.click(within(slots).getByRole('radio', { name: /Out sáng/ }));
  fill('Ngày', '2026-11-30');
  fill('Giờ ghi nhận', '08:30');
  fill('Lý do (bắt buộc)', 'Quên bấm');
}

test('chấm hộ 1 người gửi đúng body', async () => {
  const mock = setup({
    'POST /api/actions': () =>
      json({ kind: 'view', view: { kind: 'notice', title: 'Chấm công hộ', lines: ['Đã ghi.'] } } satisfies ActionResultDto),
  });
  renderRoute('/admin/cham-ho');
  await fillOne();
  submit();
  expect(await screen.findByText('Đã ghi.')).toBeInTheDocument();
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[0]!)).toEqual({
    verb: 'proxy',
    mode: 'one',
    personnelId: 'P2',
    slot: 'outMorning',
    workDate: '2026-11-30',
    time: '08:30',
    reason: 'Quên bấm',
  });
});

test('chọn phạm vi toàn công ty mở hộp xác nhận và gửi mode=all, không kèm nhân viên', async () => {
  const mock = setup({
    'POST /api/actions': () =>
      json({
        kind: 'view',
        view: { kind: 'notice', title: 'Chấm công hộ toàn công ty', lines: ['Đã ghi: 3 người.'] },
      } satisfies ActionResultDto),
  });
  renderRoute('/admin/cham-ho');
  await pickEmployee('P1 - Nguyễn Văn A (Dev)');
  const scope = screen.getByRole('radiogroup', { name: 'Phạm vi áp dụng' });
  fireEvent.click(within(scope).getByRole('radio', { name: /Toàn bộ công ty/ }));
  expect(screen.getByRole('combobox', { name: 'Nhân viên' })).toBeDisabled();
  const slots = screen.getByRole('radiogroup', { name: 'Mốc chấm công' });
  fireEvent.click(within(slots).getByRole('radio', { name: /In chiều/ }));
  fill('Ngày', '2026-11-30');
  fill('Giờ ghi nhận', '13:30');
  fill('Lý do (bắt buộc)', 'Mất mạng cả công ty');
  submit();

  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('Xác nhận chấm hộ toàn bộ công ty?');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận chấm hộ' }));

  expect(await screen.findByText('Đã ghi: 3 người.')).toBeInTheDocument();
  expect(screen.getByText('Chấm công hộ toàn công ty')).toBeInTheDocument();
  expect(bodyOf(callsTo(mock, 'POST /api/actions')[0]!)).toEqual({
    verb: 'proxy',
    mode: 'all',
    personnelId: '',
    slot: 'inAfternoon',
    workDate: '2026-11-30',
    time: '13:30',
    reason: 'Mất mạng cả công ty',
  });
});

test('form có phạm vi, tìm kiếm nhân viên, bốn mốc, ngày và giờ mặc định là bây giờ', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T03:05:00.000Z')); // 10:05 giờ VN
  setup();
  renderRoute('/admin/cham-ho');
  const combobox = await screen.findByRole('combobox', { name: 'Nhân viên' });
  fireEvent.click(combobox);
  const listbox = await screen.findByRole('listbox', { name: 'Danh sách nhân viên' });
  expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual([
    'P1 - Nguyễn Văn A (Dev)',
    'P2 - Lê Thị B',
  ]);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm kiếm nhân viên' }), { target: { value: 'P2' } });
  expect(within(listbox).getAllByRole('option').map((o) => o.textContent)).toEqual(['P2 - Lê Thị B']);

  const scope = screen.getByRole('radiogroup', { name: 'Phạm vi áp dụng' });
  expect(within(scope).getByRole('radio', { name: /1 nhân viên/ })).toBeChecked();
  const slots = screen.getByRole('radiogroup', { name: 'Mốc chấm công' });
  expect(within(slots).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual([
    'inMorning',
    'outMorning',
    'inAfternoon',
    'outAfternoon',
  ]);
  expect(screen.getByLabelText('Ngày')).toHaveValue('2026-12-01');
  expect(screen.getByLabelText('Giờ ghi nhận')).toHaveValue('10:05');
  expect(screen.getByLabelText('Lý do (bắt buộc)')).toHaveAttribute('maxlength', '500');
});

test('lý do bắt buộc: để trống hoặc toàn dấu cách thì báo lỗi cạnh ô và không gửi', async () => {
  const mock = setup();
  renderRoute('/admin/cham-ho');
  await fillOne();
  fill('Lý do (bắt buộc)', '   ');
  submit();
  expect(await screen.findByText('Lý do là bắt buộc.')).toBeInTheDocument();
  expect(screen.getByLabelText('Lý do (bắt buộc)')).toBeInvalid();
  expect(callsTo(mock, 'POST /api/actions')).toHaveLength(0);
});

test('chấm hộ 1 người mà chưa chọn nhân viên thì báo lỗi và không gửi', async () => {
  const mock = setup();
  renderRoute('/admin/cham-ho');
  await screen.findByRole('combobox', { name: 'Nhân viên' });
  fill('Lý do (bắt buộc)', 'Quên bấm');
  submit();
  expect(await screen.findByText('Chọn một nhân viên.')).toBeInTheDocument();
  expect(callsTo(mock, 'POST /api/actions')).toHaveLength(0);
});

test('hiện message trả về, form giữ nguyên để chấm tiếp', async () => {
  setup({
    'POST /api/actions': () =>
      json({ kind: 'message', text: 'Không chấm hộ cho ngày tương lai.' } satisfies ActionResultDto),
  });
  renderRoute('/admin/cham-ho');
  await fillOne();
  submit();
  expect(await within(screen.getByRole('main')).findByText('Không chấm hộ cho ngày tương lai.')).toBeInTheDocument();
  expect(screen.getByLabelText('Lý do (bắt buộc)')).toHaveValue('Quên bấm');
  expect(screen.getByRole('button', { name: 'Chấm hộ' })).toBeEnabled();
});

test('lỗi gửi hiện câu báo lỗi của API', async () => {
  setup({
    'POST /api/actions': () =>
      json({ error: 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.' }, 500),
  });
  renderRoute('/admin/cham-ho');
  await fillOne();
  submit();
  expect(
    await within(screen.getByRole('main')).findByText('Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.'),
  ).toBeInTheDocument();
});

test('không phải Admin hiện 403', async () => {
  mockApi({
    'GET /api/me': () =>
      json({
        upn: 'm@x.vn',
        isOwner: false,
        employee: { personnelId: 'P1', fullName: 'A', role: 'Member', unit: null },
      } satisfies MeDto),
    'GET /api/admin/employees': () => json({ error: 'Chỉ Admin dùng được trang này.' }, 403),
  });
  renderRoute('/admin/cham-ho');
  expect(await screen.findByText('Chỉ Admin dùng được trang này.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, name: 'Không có quyền' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Chấm hộ' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
});

test('đang tải, rồi lỗi tải có Thử lại', async () => {
  let n = 0;
  mockApi({
    'GET /api/me': () => json(adminMe),
    'GET /api/admin/employees': () => (++n === 1 ? json({ error: 'Bot gặp lỗi.' }, 500) : json(people)),
  });
  renderRoute('/admin/cham-ho');
  expect(await screen.findByRole('alert')).toHaveTextContent('Bot gặp lỗi.');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Nhân viên' })).toBeInTheDocument());
});

test('đang tải hiện trạng thái đang tải', async () => {
  mockApi({
    'GET /api/me': () => json(adminMe),
    'GET /api/admin/employees': () => new Promise<Response>(() => undefined),
  });
  renderRoute('/admin/cham-ho');
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Đang tải');
});
