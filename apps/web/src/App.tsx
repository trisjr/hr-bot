import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router';
import {
  ApprovalPage,
  ApprovalsPage,
  DayReportPage,
  ExplanationPage,
  ExportPage,
  NotFoundPage,
  ProxyPunchPage,
  ReportRedirect,
  TodayPage,
  WeekReportPage,
} from './pages';
import { SessionProvider, useMe } from './session';

/** Khung chung: tên người xem, nút Đăng xuất (form POST `/auth/logout`, server redirect về login), nội dung route. */
export function AppShell() {
  const me = useMe();
  return (
    <>
      <header>
        <span>{me.employee?.fullName ?? me.upn}</span>
        <form method="post" action="/auth/logout">
          <button type="submit">Đăng xuất</button>
        </form>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <TodayPage /> },
      { path: '/giai-trinh/:date/:type/:shift?', element: <ExplanationPage /> },
      { path: '/duyet', element: <ApprovalsPage /> },
      { path: '/duyet/:id', element: <ApprovalPage /> },
      { path: '/admin/cham-ho', element: <ProxyPunchPage /> },
      { path: '/admin/xuat-cong', element: <ExportPage /> },
      { path: '/bao-cao/ngay/:date', element: <DayReportPage /> },
      { path: '/bao-cao/tuan/:date', element: <WeekReportPage /> },
      { path: '/bao-cao', element: <ReportRedirect /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

const router = createBrowserRouter(routes);

export function App() {
  return (
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  );
}
