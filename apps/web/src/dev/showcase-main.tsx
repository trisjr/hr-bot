import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppShell } from '@/components/ui/app-shell';
import { SessionProvider } from '@/session';
import '@/styles/index.css';
import { UiShowcase } from './UiShowcase';

/**
 * Điểm vào chỉ dùng ở dev (`/ui-showcase.html?role=Admin|Head|CEO|Member|owner`): giả `/api/me`, dựng khung thật
 * quanh trang xem thử. Không nằm trong bản build vì Vite build chỉ lấy `index.html`.
 */
const role = new URLSearchParams(window.location.search).get('role') ?? 'Admin';
const me =
  role === 'owner'
    ? { upn: 'owner@tenomad.vn', isOwner: true, employee: null }
    : { upn: 'anh@tenomad.vn', isOwner: false, employee: { personnelId: 'E001', fullName: 'Nguyễn Văn Ánh', role, unit: 'Kỹ thuật' } };
window.fetch = () => Promise.resolve(new Response(JSON.stringify(me), { status: 200 }));

const router = createMemoryRouter([{ element: <AppShell />, children: [{ path: '*', element: <UiShowcase /> }] }]);

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  </StrictMode>,
);
