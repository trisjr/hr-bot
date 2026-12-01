import type { MeDto } from '@hr-bot/contract';
import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { routes } from './App';
import { todayVn } from './lib/format';
import { SessionProvider } from './session';
import { json, mockApi } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

const headMe: MeDto = {
  upn: 'h@x.vn',
  isOwner: false,
  employee: { personnelId: 'H1', fullName: 'Trần Thị Head', role: 'Head', unit: 'Dev' },
};

/** SSR cũ đặt `<title>${title} - HR</title>` cho mỗi trang; SPA không tải lại trang nên phải tự đặt khi đổi route. */
test('document.title đổi theo trang khi điều hướng, đúng định dạng "<tiêu đề> - HR"', async () => {
  const today = todayVn();
  mockApi({
    'GET /api/me': () => json(headMe),
    'GET /api/approvals': () => json({ items: [] }),
    'GET /api/admin/employees': () => json({ error: 'Chỉ Admin dùng được trang này.' }, 403),
    [`GET /api/reports/ngay/${today}`]: () => json({ title: 'Báo cáo chấm công ngày hôm nay (Head)', sections: [] }),
    'GET /api/approvals/X1': () => json({ error: 'Không tìm thấy.' }, 404),
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/duyet'] });
  render(
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>,
  );

  await screen.findByRole('heading', { level: 1, name: 'Duyệt đơn' });
  expect(document.title).toBe('Duyệt đơn - HR');

  await act(() => router.navigate('/khong-co'));
  await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy' });
  expect(document.title).toBe('Không tìm thấy - HR');

  await act(() => router.navigate('/admin/cham-ho'));
  await screen.findByRole('heading', { level: 1, name: 'Không có quyền' });
  expect(document.title).toBe('Không có quyền - HR');

  await act(() => router.navigate(`/bao-cao/ngay/${today}`));
  await screen.findByRole('heading', { level: 1, name: 'Báo cáo chấm công ngày hôm nay (Head)' });
  expect(document.title).toBe('Báo cáo chấm công ngày hôm nay (Head) - HR');

  await act(() => router.navigate('/duyet/X1'));
  await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy' });
  expect(document.title).toBe('Không tìm thấy - HR');
});

/** SSR dùng "Duyệt đơn" cho cả danh sách lẫn chi tiết đơn, dù h1 của FE là "Chi tiết đơn". */
test('trang chi tiết đơn giữ tiêu đề tab "Duyệt đơn - HR" như SSR', async () => {
  mockApi({
    'GET /api/me': () => json(headMe),
    'GET /api/approvals/X1': () => new Promise<Response>(() => {}),
  });
  render(
    <SessionProvider>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/duyet/X1'] })} />
    </SessionProvider>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Chi tiết đơn' });
  expect(document.title).toBe('Duyệt đơn - HR');
});
