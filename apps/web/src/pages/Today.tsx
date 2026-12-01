import type { TodayDto, ViewDto } from '@hr-bot/contract';
import { Link } from 'react-router';

import { UnknownViewer } from '@/components/UnknownViewer';
import { punchTitle, ViewCard } from '@/components/ViewCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatDate, formatTime, todayVn } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';

/** Khung chưa mở: chỉ tiêu đề và giờ mở, không có nút (spec mục 6.2). */
function NotOpenCard({ view, opensAt }: { view: Extract<ViewDto, { kind: 'checkIn' | 'checkOut' }>; opensAt: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{punchTitle(view.kind, view.view.shift)}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">Mở lúc</span>{' '}
          <time dateTime={opensAt} className="font-display text-xl font-bold tabular-nums">
            {formatTime(opensAt)}
          </time>
        </p>
      </CardContent>
    </Card>
  );
}

function TodayContent({ data, onChanged }: { data: TodayDto; onChanged: () => void }) {
  return (
    <div className="flex max-w-xl flex-col gap-4">
      {data.pendingCount > 0 && (
        <Button asChild variant="secondary" size="lg" className="w-full">
          <Link to="/duyet">Duyệt đơn ({data.pendingCount})</Link>
        </Button>
      )}
      {data.punches.length === 0 ? (
        <EmptyState title="Hôm nay bạn không có ca chấm công." />
      ) : (
        // Server giữ thứ tự cố định (In sáng, Out sáng, In chiều, Out chiều), nên chỉ số là khóa ổn định.
        data.punches.map(({ view, opensAt }, i) =>
          opensAt !== null && (view.kind === 'checkIn' || view.kind === 'checkOut') ? (
            <NotOpenCard key={i} view={view} opensAt={opensAt} />
          ) : (
            <ViewCard key={i} view={view} returnTo="/" onResult={onChanged} onError={onChanged} />
          ),
        )
      )}
      {data.todo.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Việc cần làm</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-1">
              {data.todo.map((t) => (
                <li key={t.href}>
                  <Link to={t.href} className="flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">
                    {t.text}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PersonalToday() {
  const { state, retry, refresh } = useApi<TodayDto>('/api/today');
  switch (state.status) {
    case 'loading':
      return <LoadingState variant="punch" />;
    case 'error':
      return <ErrorState onRetry={retry}>{state.error.message}</ErrorState>;
    case 'ready':
      // Sau mỗi lượt bấm tải lại cả trang: một lượt có thể làm đổi thẻ khác (Check-in chiều tự điền Out sáng), todo và số đơn chờ.
      return <TodayContent data={state.data} onChanged={refresh} />;
  }
}

export function TodayPage() {
  const me = useMe();
  const header = <PageHeader title="Hôm nay" description={formatDate(todayVn())} />;
  if (me.employee === null) {
    return (
      <section>
        {header}
        {me.isOwner ? (
          <Button asChild variant="secondary" size="lg">
            <Link to={`/bao-cao/ngay/${todayVn()}`}>Báo cáo hôm nay</Link>
          </Button>
        ) : (
          <UnknownViewer />
        )}
      </section>
    );
  }
  return (
    <section>
      {header}
      <PersonalToday />
    </section>
  );
}
