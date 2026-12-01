import type { TodayDto, TodayPunchDto, ViewDto } from '@hr-bot/contract';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BarChart3Icon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  Clock3Icon,
  LockIcon,
  SunriseIcon,
  SunsetIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { UnknownViewer } from '@/components/UnknownViewer';
import { punchTitle, ViewCard } from '@/components/ViewCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Progress } from '@/components/ui/progress';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatLongDate, formatTime, formatTimeSeconds, todayVn } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useMe } from '@/session';

/** Đồng hồ giờ Việt Nam cập nhật từng giây cho Dashboard Hôm nay. */
function LiveVnClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/80 bg-muted/40 px-4 py-2.5">
      <Clock3Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
      <div className="leading-tight">
        <p className="font-mono text-xl font-bold tracking-tight text-foreground tabular-nums">
          {formatTimeSeconds(now)}
        </p>
        <p className="text-[11px] font-medium text-muted-foreground">Giờ Việt Nam (GMT+7)</p>
      </div>
    </div>
  );
}

/** Khung chưa mở: chỉ hiện tiêu đề và giờ mở, tuyệt đối không có nút (spec mục 6.2). */
function NotOpenCard({
  view,
  opensAt,
}: {
  view: Extract<ViewDto, { kind: 'checkIn' | 'checkOut' }>;
  opensAt: string;
}) {
  const ShiftIcon = view.view.shift === 'Sáng' ? SunriseIcon : SunsetIcon;
  return (
    <Card className="gap-4 border-dashed bg-card/70 py-5 shadow-none">
      <CardHeader className="flex flex-row items-start justify-between gap-2 px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"
          >
            <ShiftIcon className="size-4" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-[15px]">
              <h2 className="whitespace-nowrap">{punchTitle(view.kind, view.view.shift)}</h2>
            </CardTitle>
            <CardDescription className="text-xs whitespace-nowrap">Khung sắp tới</CardDescription>
          </div>
        </div>
        <Badge variant="secondary">
          <LockIcon aria-hidden="true" />
          Chưa mở
        </Badge>
      </CardHeader>
      <CardContent className="px-5">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
          <span className="font-medium">Mở lúc</span>{' '}
          <time dateTime={opensAt} className="text-xl font-bold tracking-tight text-foreground tabular-nums">
            {formatTime(opensAt)}
          </time>
        </p>
      </CardContent>
    </Card>
  );
}

interface TimelineSlot {
  label: string;
  status: 'done' | 'open' | 'upcoming' | 'expired';
  detail: string;
}

function summarizePunches(punches: TodayPunchDto[]): { slots: TimelineSlot[]; doneCount: number } {
  const slots: TimelineSlot[] = [];
  let doneCount = 0;

  for (const { view, opensAt } of punches) {
    if (view.kind !== 'checkIn' && view.kind !== 'checkOut') continue;
    const label = punchTitle(view.kind, view.view.shift);
    if (opensAt !== null) {
      slots.push({ label, status: 'upcoming', detail: `Mở ${formatTime(opensAt)}` });
      continue;
    }
    if (view.kind === 'checkIn') {
      if (view.view.state.kind === 'done') {
        doneCount += 1;
        slots.push({ label, status: 'done', detail: formatTime(view.view.state.inAt) });
      } else if (view.view.state.kind === 'expired') {
        slots.push({ label, status: 'expired', detail: 'Hết hạn' });
      } else {
        slots.push({ label, status: 'open', detail: 'Đang mở' });
      }
    } else if (view.view.state.kind === 'done') {
      doneCount += 1;
      slots.push({ label, status: 'done', detail: formatTime(view.view.state.outAt) });
    } else if (view.view.state.kind === 'expired') {
      slots.push({ label, status: 'expired', detail: 'Hết hạn' });
    } else {
      slots.push({ label, status: 'open', detail: 'Đang mở' });
    }
  }

  return { slots, doneCount };
}

function DailyTimelineCard({ punches }: { punches: TodayPunchDto[] }) {
  const { slots, doneCount } = summarizePunches(punches);
  if (slots.length === 0) return null;
  const pct = Math.round((doneCount / slots.length) * 100);

  return (
    <Card className="gap-4 py-5 shadow-2xs">
      <CardHeader className="gap-2 px-5">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-semibold">Tiến độ chấm công</CardTitle>
          <Badge variant={doneCount === slots.length ? 'success' : 'outline'} className="tabular-nums">
            {doneCount}/{slots.length} mốc
          </Badge>
        </div>
        <Progress value={pct} aria-label="Tiến độ chấm công trong ngày" className="h-2" />
      </CardHeader>
      <CardContent className="px-5">
        <ol aria-label="Tiến độ các mốc chấm công" className="flex flex-col gap-2.5">
          {slots.map((slot, index) => (
            <li
              key={`${slot.label}-${index}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-sm"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    slot.status === 'done' && 'bg-success',
                    slot.status === 'open' && 'bg-primary',
                    slot.status === 'upcoming' && 'bg-muted-foreground/40',
                    slot.status === 'expired' && 'bg-destructive',
                  )}
                />
                <span className="truncate font-medium text-foreground">{slot.label}</span>
              </div>
              <span
                className={cn(
                  'shrink-0 text-xs font-semibold tabular-nums',
                  slot.status === 'done' && 'text-success-soft-foreground',
                  slot.status === 'open' && 'text-primary',
                  slot.status === 'upcoming' && 'text-muted-foreground',
                  slot.status === 'expired' && 'text-destructive',
                )}
              >
                {slot.detail}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function TodayContent({ data, onChanged }: { data: TodayDto; onChanged: () => void }) {
  return (
    <div className="flex flex-col gap-6">
      {data.pendingCount > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-primary-border bg-primary-soft/55 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <ClipboardCheckIcon className="size-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-primary-soft-foreground">
                Bạn có <span className="tabular-nums">{data.pendingCount}</span> đơn đang chờ phê duyệt
              </p>
              <p className="text-xs text-primary-soft-foreground/80">
                Xử lý sớm để bảng công nhân viên luôn cập nhật chính xác.
              </p>
            </div>
          </div>
          <Button asChild size="sm" className="w-full shrink-0 sm:w-auto">
            <Link to="/duyet">
              Duyệt đơn ({data.pendingCount})
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          {data.punches.length === 0 ? (
            <EmptyState
              title="Hôm nay bạn không có ca chấm công."
              icon={<CheckCircle2Icon className="size-5 text-success" aria-hidden="true" />}
            >
              Chúc bạn một ngày làm việc hoặc nghỉ ngơi hiệu quả. Các yêu cầu giải trình (nếu có) vẫn hiển thị ở mục
              Việc cần làm.
            </EmptyState>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {data.punches.map(({ view, opensAt }, i) =>
                opensAt !== null && (view.kind === 'checkIn' || view.kind === 'checkOut') ? (
                  <NotOpenCard key={i} view={view} opensAt={opensAt} />
                ) : (
                  <ViewCard key={i} view={view} returnTo="/" onResult={onChanged} onError={onChanged} />
                ),
              )}
            </div>
          )}
        </div>

        <aside className="flex flex-col gap-4 lg:col-span-4">
          <DailyTimelineCard punches={data.punches} />

          {data.todo.length > 0 && (
            <Card className="gap-3 border-warning-border bg-card py-5 shadow-2xs">
              <CardHeader className="flex flex-row items-center justify-between gap-2 px-5">
                <div className="flex items-center gap-2">
                  <AlertTriangleIcon className="size-4 text-warning" aria-hidden="true" />
                  <CardTitle className="text-sm font-semibold">
                    <h2>Việc cần làm</h2>
                  </CardTitle>
                </div>
                <Badge variant="warning" className="tabular-nums">
                  {data.todo.length}
                </Badge>
              </CardHeader>
              <CardContent className="px-5">
                <ul aria-label="Việc cần làm" className="flex flex-col gap-2">
                  {data.todo.map((t) => (
                    <li key={t.href}>
                      <Link
                        to={t.href}
                        className="group flex min-h-11 items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/30 px-3 py-2.5 text-sm font-medium text-foreground no-underline transition-colors hover:border-primary/40 hover:bg-primary-soft/40 hover:text-primary-soft-foreground"
                      >
                        <span className="leading-snug">{t.text}</span>
                        <ChevronRightIcon
                          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function PersonalToday() {
  const { state, retry, refresh } = useApi<TodayDto>('/api/today');
  switch (state.status) {
    case 'loading':
      return <LoadingState variant="today" />;
    case 'error':
      return <ErrorState onRetry={retry}>{state.error.message}</ErrorState>;
    case 'ready':
      return <TodayContent data={state.data} onChanged={refresh} />;
  }
}

export function TodayPage() {
  const me = useMe();
  const today = todayVn();
  const longDate = formatLongDate(today);

  if (me.employee === null) {
    return (
      <section>
        <PageHeader title="Hôm nay" description={longDate} />
        {me.isOwner ? (
          <Card className="max-w-2xl gap-4 py-6 shadow-2xs">
            <CardHeader className="px-6">
              <div className="flex items-center gap-2">
                <Badge variant="primary">Chủ sở hữu hệ thống</Badge>
              </div>
              <CardTitle className="pt-1 text-lg">Tổng quan điều hành chấm công</CardTitle>
              <CardDescription>
                Tài khoản Owner không thuộc diện chấm công cá nhân. Bạn có thể xem trực tiếp báo cáo vận hành theo ngày
                hoặc theo tuần.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3 px-6">
              <Button asChild size="lg">
                <Link to={`/bao-cao/ngay/${today}`}>
                  <BarChart3Icon aria-hidden="true" />
                  Báo cáo hôm nay
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link to={`/bao-cao/tuan/${today}`}>
                  <CalendarDaysIcon aria-hidden="true" />
                  Báo cáo tuần này
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <UnknownViewer />
        )}
      </section>
    );
  }

  return (
    <section>
      <PageHeader
        title="Hôm nay"
        description={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Xin chào, {me.employee.fullName}</span>
            <span aria-hidden="true">·</span>
            <span>{longDate}</span>
          </span>
        }
        actions={<LiveVnClock />}
      />
      <PersonalToday />
    </section>
  );
}
