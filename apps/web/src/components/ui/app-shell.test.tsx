import type { MeDto } from '@hr-bot/contract';
import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { SessionProvider } from '@/session';
import { AppShell } from './app-shell';

afterEach(() => vi.unstubAllGlobals());

const employee = (role: 'Member' | 'Head' | 'Admin' | 'CEO', unit: string | null = 'Kỹ thuật'): MeDto => ({
  upn: 'a@x.vn',
  isOwner: false,
  employee: { personnelId: 'P1', fullName: 'Nguyễn Văn A', role, unit },
});

async function renderShell(me: MeDto, path = '/') {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(me), { status: 200 })));
  const router = createMemoryRouter([{ element: <AppShell />, children: [{ path: '*', element: <h1>Trang</h1> }] }], { initialEntries: [path] });
  render(
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>,
  );
  const nav = await screen.findByRole('navigation', { name: 'Điều hướng chính' });
  return within(nav).getAllByRole('link').map((a) => a.textContent);
}

test('Member chỉ thấy Hôm nay', async () => {
  expect(await renderShell(employee('Member'))).toEqual(['Hôm nay']);
});

test('Head có Unit thấy Duyệt đơn và Báo cáo, không thấy trang Admin', async () => {
  expect(await renderShell(employee('Head'))).toEqual(['Hôm nay', 'Duyệt đơn', 'Báo cáo']);
});

test('Head không có Unit không có Báo cáo (khớp quyền của API)', async () => {
  expect(await renderShell(employee('Head', null))).toEqual(['Hôm nay', 'Duyệt đơn']);
});

test('Admin thấy đủ sáu mục', async () => {
  expect(await renderShell(employee('Admin'))).toEqual(['Hôm nay', 'Duyệt đơn', 'Chấm hộ', 'Xuất công', 'Nhân viên', 'Báo cáo']);
});

test('CEO không có Unit thấy Duyệt đơn và Báo cáo, không thấy trang Admin', async () => {
  expect(await renderShell(employee('CEO', null))).toEqual(['Hôm nay', 'Duyệt đơn', 'Báo cáo']);
});

test('owner không có employee vẫn thấy Nhân viên và Báo cáo, hiện UPN thay tên', async () => {
  const names = await renderShell({ upn: 'owner@x.vn', isOwner: true, employee: null });
  expect(names).toEqual(['Hôm nay', 'Nhân viên', 'Báo cáo']);
  expect(screen.getByText('owner@x.vn')).toBeInTheDocument();
});

test('mục của trang đang mở có aria-current, hiển thị breadcrumb và form Đăng xuất POST /auth/logout', async () => {
  await renderShell(employee('Admin'), '/admin/cham-ho');
  const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
  expect(within(nav).getByRole('link', { name: 'Chấm hộ' })).toHaveAttribute('aria-current', 'page');
  expect(within(nav).getByRole('link', { name: 'Hôm nay' })).not.toHaveAttribute('aria-current');
  const breadcrumb = screen.getByRole('navigation', { name: 'breadcrumb' });
  expect(within(breadcrumb).getByText('Quản trị HR')).toBeInTheDocument();
  expect(within(breadcrumb).getByText('Chấm hộ')).toBeInTheDocument();
  const form = screen.getByRole('button', { name: 'Đăng xuất' }).closest('form');
  expect(form).toHaveAttribute('action', '/auth/logout');
  expect(form).toHaveAttribute('method', 'post');
});
