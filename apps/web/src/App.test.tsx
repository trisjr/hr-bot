import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { routes } from './App';
import { SessionProvider } from './session';

const me = { upn: 'a@x.vn', isOwner: false, employee: { personnelId: 'P1', fullName: 'Nguyễn Văn A', role: 'Member', unit: null } };

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(me), { status: 200 })));
  render(
    <SessionProvider>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </SessionProvider>,
  );
}

test('khung hiển thị tên người xem và form Đăng xuất POST /auth/logout', async () => {
  renderAt('/duyet');
  expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Duyệt đơn' })).toBeInTheDocument();
  const button = screen.getByRole('button', { name: 'Đăng xuất' });
  expect(button.closest('form')).toHaveAttribute('action', '/auth/logout');
  expect(button.closest('form')).toHaveAttribute('method', 'post');
});

test('route lạ vào NotFound', async () => {
  renderAt('/khong-co');
  expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
});

test('/bao-cao redirect sang /bao-cao/ngay/<hôm nay>', async () => {
  renderAt('/bao-cao');
  expect(await screen.findByRole('heading', { name: 'Báo cáo ngày' })).toBeInTheDocument();
});
