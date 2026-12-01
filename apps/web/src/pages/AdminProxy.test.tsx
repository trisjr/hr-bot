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

async function fillOne() {
  await screen.findByLabelText('Nhân viên');
  fill('Nhân viên', 'P2');
  fill('Mốc', 'outMorning');
  fill('Ngày', '2026-11-30');
  fill('Giờ ghi nhận', '08:30');
  fill('Lý do (bắt buộc)', 'Quên bấm');
}

test('chấm hộ 1 người gửi đúng body', async () => {
  const mock = setup({
    'POST /api/actions': () => json({ kind: 'view', view: { kind: 'notice', title: 'Chấm công hộ', lines: ['Đã ghi.'] } } satisfies ActionResultDto),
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

test('chọn phạm vi toàn công ty gửi mode=all, không kèm nhân viên', async () => {
  const mock = setup({
    'POST /api/actions': () => json({ kind: 'view', view: { kind: 'notice', title: 'Chấm công hộ toàn công ty', lines: ['Đã ghi: 3 người.'] } } satisfies ActionResultDto),
  });
  renderRoute('/admin/cham-ho');
  await screen.findByLabelText('Nhân viên');
  // chọn người trước rồi đổi sang toàn công ty: người đã chọn không được gửi đi
  fill('Nhân viên', 'P1');
  fireEvent.click(screen.getByRole('radio', { name: 'Toàn bộ công ty (chỉ điền mốc còn trống)' }));
  expect(screen.getByLabelText('Nhân viên')).toBeDisabled();
  fill('Mốc', 'inAfternoon');
  fill('Ngày', '2026-11-30');
  fill('Giờ ghi nhận', '13:30');
  fill('Lý do (bắt buộc)', 'Mất mạng cả công ty');
  submit();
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

test('form có phạm vi, danh sách nhân viên, bốn mốc, ngày và giờ mặc định là bây giờ', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T03:05:00.000Z')); // 10:05 giờ VN
  setup();
  renderRoute('/admin/cham-ho');
  const select = await screen.findByLabelText('Nhân viên');
  expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
    'Bỏ trống khi chọn toàn bộ công ty',
    'P1 - Nguyễn Văn A (Dev)',
    'P2 - Lê Thị B',
  ]);
  expect(screen.getByRole('radio', { name: '1 nhân viên (ghi đè mốc đã có)' })).toBeChecked();
  expect(within(screen.getByLabelText('Mốc')).getAllByRole('option').map((o) => o.textContent)).toEqual([
    'In sáng',
    'Out sáng',
    'In chiều',
    'Out chiều',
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
  await screen.findByLabelText('Nhân viên');
  fill('Lý do (bắt buộc)', 'Quên bấm');
  submit();
  expect(await screen.findByText('Chọn một nhân viên.')).toBeInTheDocument();
  expect(callsTo(mock, 'POST /api/actions')).toHaveLength(0);
});

test('hiện message trả về, form giữ nguyên để chấm tiếp', async () => {
  setup({ 'POST /api/actions': () => json({ kind: 'message', text: 'Không chấm hộ cho ngày tương lai.' } satisfies ActionResultDto) });
  renderRoute('/admin/cham-ho');
  await fillOne();
  submit();
  expect(await screen.findByText('Không chấm hộ cho ngày tương lai.')).toBeInTheDocument();
  expect(screen.getByLabelText('Lý do (bắt buộc)')).toHaveValue('Quên bấm');
  expect(screen.getByRole('button', { name: 'Chấm hộ' })).toBeEnabled();
});

test('lỗi gửi hiện câu báo lỗi của API', async () => {
  setup({ 'POST /api/actions': () => json({ error: 'Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.' }, 500) });
  renderRoute('/admin/cham-ho');
  await fillOne();
  submit();
  expect(await screen.findByText('Bot gặp lỗi khi xử lý lượt bấm, vui lòng thử lại sau ít phút.')).toBeInTheDocument();
});

test('không phải Admin hiện 403', async () => {
  mockApi({
    'GET /api/me': () => json({ upn: 'm@x.vn', isOwner: false, employee: { personnelId: 'P1', fullName: 'A', role: 'Member', unit: null } } satisfies MeDto),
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
  await waitFor(() => expect(screen.getByLabelText('Nhân viên')).toBeInTheDocument());
});

test('đang tải hiện trạng thái đang tải', async () => {
  mockApi({ 'GET /api/me': () => json(adminMe), 'GET /api/admin/employees': () => new Promise<Response>(() => undefined) });
  renderRoute('/admin/cham-ho');
  expect(within(await screen.findByRole('main')).getByRole('status')).toHaveTextContent('Đang tải');
});
