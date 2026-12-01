import type { MeDto } from '@hr-bot/contract';
import { screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { json, memberMe, mockApi, renderRoute } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

const adminMe: MeDto = {
  upn: 'ad@x.vn',
  isOwner: false,
  employee: { personnelId: 'A1', fullName: 'Admin', role: 'Admin', unit: null },
};

function expectNotFound() {
  expect(screen.getByRole('heading', { level: 1, name: 'Không tìm thấy' })).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  expect(main.getByText('Không tìm thấy trang.')).toBeInTheDocument();
  expect(main.getByRole('link', { name: 'Về trang Hôm nay' })).toHaveAttribute('href', '/');
}

function expectForbidden(message: string) {
  expect(screen.getByRole('heading', { level: 1, name: 'Không có quyền' })).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  expect(main.getByText(message)).toBeInTheDocument();
  expect(main.getByRole('link', { name: 'Về trang Hôm nay' })).toHaveAttribute('href', '/');
  // 403 không có Thử lại: thử lại không đổi quyền
  expect(main.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
}

test.each(['/khong-co', '/duyet/a/b', '/bao-cao/thang/2026-11-30', '/admin/khong-co'])('đường dẫn lạ %s vào NotFound dùng chung', async (path) => {
  mockApi({ 'GET /api/me': () => json(memberMe) });
  renderRoute(path);
  await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy' });
  expectNotFound();
});

test('NotFound vẫn nằm trong khung: có điều hướng và tên người xem', async () => {
  mockApi({ 'GET /api/me': () => json(memberMe) });
  renderRoute('/khong-co');
  await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy' });
  expect(screen.getByRole('navigation', { name: 'Điều hướng chính' })).toBeInTheDocument();
  expect(screen.getByText('Nguyễn Văn A')).toBeInTheDocument();
});

test('404 của API ở Duyệt, Giải trình, Báo cáo dùng cùng một NotFound', async () => {
  mockApi({
    'GET /api/me': () => json(adminMe),
    'GET /api/approvals/R9': () => json({ error: 'Không tìm thấy.' }, 404),
  });
  renderRoute('/duyet/R9');
  await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy' });
  expectNotFound();
});

test('403 của trang admin và của báo cáo dùng cùng một Forbidden', async () => {
  mockApi({ 'GET /api/me': () => json(memberMe) });
  const first = renderRoute('/admin/xuat-cong');
  await screen.findByRole('heading', { level: 1, name: 'Không có quyền' });
  expectForbidden('Chỉ Admin dùng được trang này.');
  first.unmount();

  mockApi({
    'GET /api/me': () => json(memberMe),
    'GET /api/admin/employees': () => json({ error: 'Chỉ Admin dùng được trang này.' }, 403),
  });
  const second = renderRoute('/admin/cham-ho');
  await screen.findByRole('heading', { level: 1, name: 'Không có quyền' });
  expectForbidden('Chỉ Admin dùng được trang này.');
  second.unmount();

  mockApi({
    'GET /api/me': () => json(memberMe),
    'GET /api/reports/ngay/2026-11-30': () => json({ error: 'Bạn không có quyền xem báo cáo.' }, 403),
  });
  renderRoute('/bao-cao/ngay/2026-11-30');
  await screen.findByRole('heading', { level: 1, name: 'Không có quyền' });
  expectForbidden('Bạn không có quyền xem báo cáo.');
});
