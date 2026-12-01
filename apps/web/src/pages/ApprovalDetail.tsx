import type { ActionResultDto, ViewDto } from '@hr-bot/contract';
import type { ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { ApiHttpError } from '@/api';
import { UnknownViewer } from '@/components/UnknownViewer';
import { ViewCard } from '@/components/ViewCard';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';
import { NotFoundPage } from './NotFound';

function Layout({ children }: { children: ReactNode }) {
  return (
    <section>
      <PageHeader
        title="Chi tiết đơn"
        documentTitle="Duyệt đơn"
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link to="/duyet">Đơn chờ duyệt</Link>
          </Button>
        }
      />
      <div className="max-w-xl">{children}</div>
    </section>
  );
}

/** `path` đổi thì `key` ở cha đổi theo, nên mỗi đơn bắt đầu lại từ trạng thái đang tải. */
function ApprovalLoader({ path, returnTo }: { path: string; returnTo: string }) {
  const { state, retry, refresh } = useApi<ViewDto>(path);
  switch (state.status) {
    case 'loading':
      return (
        <Layout>
          <LoadingState />
        </Layout>
      );
    case 'error':
      // Không có đơn hoặc không phải người duyệt lẫn người nộp: giống SSR, vào trang 404.
      if (state.error instanceof ApiHttpError && state.error.status === 404) return <NotFoundPage />;
      return (
        <Layout>
          <ErrorState onRetry={retry}>{state.error.message}</ErrorState>
        </Layout>
      );
    case 'ready': {
      // Kết quả có `view` là trạng thái mới nhất của đơn (kể cả đơn người khác vừa quyết, hay `retry`), nên thẻ
      // giữ nguyên nó: tải lại đơn bằng GET sẽ làm mất cờ `retry`. Kết quả `message` (không có view) và lỗi
      // thì đơn có thể đã đổi hoặc đã ghi một phần ở server, nên tải lại đơn; câu báo vẫn giữ trên thẻ.
      const onResult = (r: ActionResultDto) => {
        if (r.kind === 'message') refresh();
      };
      return (
        <Layout>
          <ViewCard view={state.data} returnTo={returnTo} onResult={onResult} onError={refresh} />
        </Layout>
      );
    }
  }
}

/** `/duyet/:id`: chi tiết một đơn; server quyết định người xem được duyệt, chỉ xem hay không thấy đơn. */
export function ApprovalPage() {
  const me = useMe();
  const { id = '' } = useParams();
  const { pathname } = useLocation();
  if (me.employee === null) {
    return (
      <Layout>
        <UnknownViewer />
      </Layout>
    );
  }
  const path = `/api/approvals/${encodeURIComponent(id)}`;
  return <ApprovalLoader key={path} path={path} returnTo={pathname} />;
}
