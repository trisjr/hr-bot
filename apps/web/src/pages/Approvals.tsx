import type { ApprovalListDto } from '@hr-bot/contract';
import { Link } from 'react-router';

import { UnknownViewer } from '@/components/UnknownViewer';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatDate } from '@/lib/format';
import { REQUEST_TITLE } from '@/lib/labels';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';

const NO_PENDING = 'Không có đơn chờ bạn duyệt.';

function ApprovalList() {
  const { state, retry } = useApi<ApprovalListDto>('/api/approvals');
  switch (state.status) {
    case 'loading':
      return <LoadingState />;
    case 'error':
      return <ErrorState onRetry={retry}>{state.error.message}</ErrorState>;
    case 'ready': {
      const { items } = state.data;
      if (items.length === 0) return <EmptyState title={NO_PENDING} />;
      return (
        <DataTable
          stack
          caption="Đơn chờ duyệt"
          columns={['Người nộp', 'Loại đơn', 'Ngày', 'Ca', '']}
          rows={items.map((r) => [
            r.requesterName,
            REQUEST_TITLE[r.type],
            formatDate(r.date),
            r.shift ?? '—',
            <Link
              key={r.requestId}
              to={`/duyet/${encodeURIComponent(r.requestId)}`}
              className="font-semibold text-primary underline underline-offset-4"
            >
              Xem<span className="sr-only"> đơn của {r.requesterName}</span>
            </Link>,
          ])}
        />
      );
    }
  }
}

/** `/duyet`: đơn `Chờ duyệt` của người xem; server đã lọc (Admin thấy thêm mọi đơn chờ), FE hiện đúng danh sách nhận được. */
export function ApprovalsPage() {
  const me = useMe();
  return (
    <section>
      <PageHeader title="Duyệt đơn" />
      {me.employee === null ? <UnknownViewer /> : <ApprovalList />}
    </section>
  );
}
