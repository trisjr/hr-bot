import type { ApprovalListDto, RequestType } from '@hr-bot/contract';
import { ArrowRightIcon, CheckCircle2Icon, SearchIcon, XIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { UnknownViewer } from '@/components/UnknownViewer';
import { requestTypeBadgeVariant } from '@/components/view-cards/shared';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatDate, initialsOf } from '@/lib/format';
import { REQUEST_TITLE } from '@/lib/labels';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';

const NO_PENDING = 'Không có đơn chờ bạn duyệt.';

function ApprovalList() {
  const { state, retry } = useApi<ApprovalListDto>('/api/approvals');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | RequestType>('ALL');

  const items = useMemo(() => (state.status === 'ready' ? state.data.items : []), [state]);

  const availableTypes = useMemo(() => {
    const counts = new Map<RequestType, number>();
    for (const item of items) counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
    return Array.from(counts.entries());
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      if (q === '') return true;
      return (
        item.requesterName.toLowerCase().includes(q) ||
        REQUEST_TITLE[item.type].toLowerCase().includes(q) ||
        formatDate(item.date).includes(q)
      );
    });
  }, [items, query, typeFilter]);

  switch (state.status) {
    case 'loading':
      return <LoadingState variant="table" />;
    case 'error':
      return <ErrorState onRetry={retry}>{state.error.message}</ErrorState>;
    case 'ready': {
      if (items.length === 0) {
        return (
          <EmptyState
            title={NO_PENDING}
            icon={<CheckCircle2Icon className="size-5 text-success" aria-hidden="true" />}
            action={
              <Button asChild variant="outline" size="sm">
                <Link to="/">Về trang Hôm nay</Link>
              </Button>
            }
          >
            Tất cả yêu cầu thuộc phạm vi phê duyệt của bạn đã được xử lý xong.
          </EmptyState>
        );
      }

      const hasFilter = query.trim() !== '' || typeFilter !== 'ALL';

      return (
        <div className="flex flex-col gap-4">
          <div role="search" aria-label="Lọc đơn chờ duyệt" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Tìm theo tên nhân viên hoặc loại đơn"
                placeholder="Tìm nhân viên, loại đơn..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="bg-card pr-8 pl-9"
              />
              {query !== '' && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {availableTypes.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc theo loại đơn">
                <Button
                  size="sm"
                  variant={typeFilter === 'ALL' ? 'default' : 'outline'}
                  onClick={() => setTypeFilter('ALL')}
                >
                  Tất cả ({items.length})
                </Button>
                {availableTypes.map(([type, count]) => (
                  <Button
                    key={type}
                    size="sm"
                    variant={typeFilter === type ? 'default' : 'outline'}
                    onClick={() => setTypeFilter(type)}
                  >
                    {REQUEST_TITLE[type]} ({count})
                  </Button>
                ))}
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="Không có đơn nào khớp bộ lọc."
              action={
                hasFilter ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuery('');
                      setTypeFilter('ALL');
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                ) : undefined
              }
            >
              Thử thay đổi từ khóa tìm kiếm hoặc chọn lại loại đơn.
            </EmptyState>
          ) : (
            <DataTable
              stack
              caption="Đơn chờ duyệt"
              columns={['Người nộp', 'Loại đơn', 'Ngày', 'Ca', '']}
              rows={filtered.map((r) => [
                <div key={`person-${r.requestId}`} className="flex items-center gap-2.5">
                  <Avatar className="hidden size-7 border border-border sm:inline-flex">
                    <AvatarFallback className="bg-primary-soft text-[11px] font-semibold text-primary-soft-foreground">
                      {initialsOf(r.requesterName)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="font-medium text-foreground">{r.requesterName}</span>
                </div>,
                <Badge key={`type-${r.requestId}`} variant={requestTypeBadgeVariant(r.type)}>
                  {REQUEST_TITLE[r.type]}
                </Badge>,
                <span key={`date-${r.requestId}`} className="tabular-nums text-foreground">
                  {formatDate(r.date)}
                </span>,
                r.shift !== null ? (
                  <Badge key={`shift-${r.requestId}`} variant="outline">
                    {r.shift}
                  </Badge>
                ) : (
                  <span key={`shift-${r.requestId}`} className="text-muted-foreground">
                    —
                  </span>
                ),
                <Button key={r.requestId} asChild variant="outline" size="sm">
                  <Link to={`/duyet/${encodeURIComponent(r.requestId)}`}>
                    Xem<span className="sr-only"> đơn của {r.requesterName}</span>
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>,
              ])}
            />
          )}
        </div>
      );
    }
  }
}

/** `/duyet`: đơn `Chờ duyệt` của người xem; server đã lọc theo thẩm quyền, FE hiện đúng danh sách nhận được. */
export function ApprovalsPage() {
  const me = useMe();
  return (
    <section>
      <PageHeader
        title="Duyệt đơn"
        description="Xem xét và phê duyệt các yêu cầu đi muộn, giải trình và OT của nhân sự"
      />
      {me.employee === null ? <UnknownViewer /> : <ApprovalList />}
    </section>
  );
}
