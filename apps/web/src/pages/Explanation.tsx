import type { ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import type { ViewDto } from '@hr-bot/contract';

import { ApiHttpError } from '@/api';
import { UnknownViewer } from '@/components/UnknownViewer';
import { ViewCard } from '@/components/ViewCard';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';
import { NotFoundPage } from './NotFound';

const noop = () => undefined;

function Layout({ children }: { children: ReactNode }) {
  return (
    <section>
      <PageHeader title="Giải trình" />
      <div className="max-w-xl">{children}</div>
    </section>
  );
}

/** `path` đổi thì `key` ở cha đổi theo, nên mỗi đường dẫn bắt đầu lại từ trạng thái đang tải. */
function ExplanationLoader({ path, returnTo }: { path: string; returnTo: string }) {
  const { state, retry } = useApi<ViewDto>(path);
  switch (state.status) {
    case 'loading':
      return (
        <Layout>
          <LoadingState />
        </Layout>
      );
    case 'error':
      // Tham số sai: giống SSR, vào trang 404.
      if (state.error instanceof ApiHttpError && state.error.status === 404) return <NotFoundPage />;
      return (
        <Layout>
          <ErrorState onRetry={retry}>{state.error.message}</ErrorState>
        </Layout>
      );
    case 'ready':
      // Kết quả gửi form (view hoặc message) hiện ngay trong thẻ, không cần tải lại trang.
      return (
        <Layout>
          <ViewCard view={state.data} returnTo={returnTo} onResult={noop} />
        </Layout>
      );
  }
}

/** `/giai-trinh/:date/:type/:shift?`: server tính view cho chính người xem, URL không chọn người khác. */
export function ExplanationPage() {
  const me = useMe();
  const { date = '', type = '', shift } = useParams();
  const { pathname } = useLocation();
  if (me.employee === null) {
    return (
      <Layout>
        <UnknownViewer />
      </Layout>
    );
  }
  const parts = shift === undefined ? [date, type] : [date, type, shift];
  const path = `/api/explanations/${parts.map(encodeURIComponent).join('/')}`;
  return <ExplanationLoader key={path} path={path} returnTo={pathname} />;
}
