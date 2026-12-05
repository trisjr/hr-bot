import type { MeDto, UnitDto } from '@hr-portal/contract';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { bodyOf, callsTo, json, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const PATH = '/admin/don-vi';
const API = '/api/units';
const adminMe: MeDto = { upn: 'a@x.vn', isOwner: false, employee: { personnelId: 'A1', fullName: 'Admin', role: 'Admin', unit: null } };
const ownerMe: MeDto = { upn: 'o@x.vn', isOwner: true, employee: null };

const unit = (id: string, name: string, active = true): UnitDto => ({ id, name, active });

/** Danh sách sống trong mock: mỗi lần ghi thì GET sau trả bản mới. */
function setup(initial: UnitDto[], me: MeDto = adminMe, extra: Parameters<typeof mockApi>[0] = {}) {
  let list = initial;
  const set = (next: UnitDto[]) => (list = next);
  const mock = mockApi({ 'GET /api/me': () => json(me), [`GET ${API}`]: () => json(list), ...extra });
  return { mock, set, current: () => list };
}

const table = () => screen.findByRole('region', { name: 'Unit list' });

test('hiện Unit theo tên với trạng thái', async () => {
  setup([unit('1', 'Ocean'), unit('2', 'Old', false)]);
  renderRoute(PATH);
  const rows = within(await table()).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(within(rows[1]!).getByText('Ocean')).toBeInTheDocument();
  expect(within(rows[1]!).getByText('Active')).toBeInTheDocument();
  expect(within(rows[2]!).getByText('Old')).toBeInTheDocument();
  expect(within(rows[2]!).getByText('Inactive')).toBeInTheDocument();
});

test('owner không có hồ sơ vào được', async () => {
  setup([unit('1', 'Ocean')], ownerMe);
  renderRoute(PATH);
  expect(await table()).toBeInTheDocument();
});

test('Member nhận 403, không gọi API danh sách', async () => {
  const { mock } = setup([], memberMe);
  renderRoute(PATH);
  expect(await screen.findByText('Only owner and Admin can access this page.')).toBeInTheDocument();
  expect(callsTo(mock, `GET ${API}`)).toHaveLength(0);
});

test('danh sách rỗng hiện hướng dẫn', async () => {
  setup([]);
  renderRoute(PATH);
  expect(await screen.findByText('No Units yet')).toBeInTheDocument();
});

test('thêm Unit: gửi tên, xóa ô nhập, danh sách tải lại', async () => {
  const s = setup([unit('1', 'Ocean')], adminMe, {
    [`POST ${API}`]: () => {
      s.set([...s.current(), unit('2', 'Pixel')]);
      return json(unit('2', 'Pixel'));
    },
  });
  renderRoute(PATH);
  const input = await screen.findByLabelText('Unit name');
  fireEvent.change(input, { target: { value: 'Pixel' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Unit' }));
  expect(await within(await table()).findByText('Pixel')).toBeInTheDocument();
  expect(bodyOf(callsTo(s.mock, `POST ${API}`)[0]!)).toEqual({ name: 'Pixel' });
  await waitFor(() => expect(input).toHaveValue(''));
});

test('thêm Unit lỗi: hiện lỗi server ngay trên form', async () => {
  setup([unit('1', 'Ocean')], adminMe, {
    [`POST ${API}`]: () => json({ error: 'Unit "ocean" already exists.' }, 400),
  });
  renderRoute(PATH);
  fireEvent.change(await screen.findByLabelText('Unit name'), { target: { value: 'ocean' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Unit' }));
  expect(await screen.findByText('Unit "ocean" already exists.')).toBeInTheDocument();
});

const rowOf = async (name: string) => within(await table()).getByRole('row', { name: new RegExp(`^${name}\\b`) });

test('đổi tên Unit: dialog điền sẵn tên cũ, gửi PUT, danh sách tải lại', async () => {
  const s = setup([unit('1', 'Ocean'), unit('2', 'Pixel')], adminMe, {
    [`PUT ${API}/1`]: () => {
      s.set([unit('1', 'Biển'), unit('2', 'Pixel')]);
      return json(unit('1', 'Biển'));
    },
  });
  renderRoute(PATH);
  fireEvent.click(within(await rowOf('Ocean')).getByRole('button', { name: 'Rename Ocean' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rename Unit' });
  const input = within(dialog).getByLabelText('Name');
  expect(input).toHaveValue('Ocean');
  fireEvent.change(input, { target: { value: 'Biển' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(bodyOf(callsTo(s.mock, `PUT ${API}/1`)[0]!)).toEqual({ name: 'Biển' });
  expect(await within(await table()).findByText('Biển')).toBeInTheDocument();
});

test('đổi tên trùng Unit khác: hiện lỗi server trong dialog, không đóng', async () => {
  setup([unit('1', 'Ocean'), unit('2', 'Pixel')], adminMe, {
    [`PUT ${API}/2`]: () => json({ error: 'Unit "ocean" already exists.' }, 400),
  });
  renderRoute(PATH);
  fireEvent.click(within(await rowOf('Pixel')).getByRole('button', { name: 'Rename Pixel' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rename Unit' });
  fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'ocean' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
  expect(await within(dialog).findByText('Unit "ocean" already exists.')).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Rename Unit' })).toBeInTheDocument();
});
