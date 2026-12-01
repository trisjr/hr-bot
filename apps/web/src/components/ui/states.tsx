import type { ReactNode } from 'react';
import { AlertCircleIcon, Clock3Icon, InboxIcon, RefreshCwIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface StateProps {
  title: string;
  /** Giải thích ngắn gọn tình huống và bước tiếp theo cho người dùng. */
  children?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Trạng thái trống chuẩn Enterprise: có biểu tượng, tiêu đề, hướng dẫn và nút điều hướng tiếp. */
export function EmptyState({ title, children, icon, action, className }: StateProps) {
  return (
    <Empty className={cn('rounded-xl border border-dashed border-border bg-card/60 px-6 py-10 text-center', className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-11 rounded-full border border-border bg-muted text-muted-foreground">
          {icon ?? <InboxIcon className="size-5" aria-hidden="true" />}
        </EmptyMedia>
        <EmptyTitle className="text-base font-semibold text-foreground">{title}</EmptyTitle>
        {children !== undefined && <EmptyDescription className="max-w-md text-sm text-muted-foreground">{children}</EmptyDescription>}
      </EmptyHeader>
      {action !== undefined && <EmptyContent className="mt-2 flex-row flex-wrap justify-center">{action}</EmptyContent>}
    </Empty>
  );
}

export interface ErrorStateProps extends Omit<StateProps, 'title'> {
  title?: string;
  /** Có thì hiện nút "Thử lại". */
  onRetry?: () => void;
}

/** Trạng thái lỗi chuẩn (`role="alert"`), tùy chọn nút Thử lại hoặc điều hướng về trang chính. */
export function ErrorState({ title = 'Không tải được dữ liệu', children, icon, onRetry, action, className }: ErrorStateProps) {
  const hasActions = onRetry !== undefined || action !== undefined;
  return (
    <Empty
      role="alert"
      className={cn(
        'rounded-xl border border-destructive-border bg-destructive-soft/50 px-6 py-10 text-center',
        className,
      )}
    >
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="size-11 rounded-full border border-destructive-border bg-destructive-soft text-destructive"
        >
          {icon ?? <AlertCircleIcon className="size-5" aria-hidden="true" />}
        </EmptyMedia>
        <EmptyTitle className="text-base font-semibold text-destructive-soft-foreground">{title}</EmptyTitle>
        {children !== undefined && (
          <EmptyDescription className="max-w-md text-sm text-destructive-soft-foreground/85">{children}</EmptyDescription>
        )}
      </EmptyHeader>
      {hasActions && (
        <EmptyContent className="mt-2 flex-row flex-wrap justify-center gap-2">
          {onRetry !== undefined && (
            <Button variant="outline" onClick={onRetry}>
              <RefreshCwIcon className="size-4" aria-hidden="true" />
              Thử lại
            </Button>
          )}
          {action}
        </EmptyContent>
      )}
    </Empty>
  );
}

export type LoadingVariant = 'text' | 'block' | 'today' | 'table' | 'detail' | 'form' | 'report' | 'session';

/** Skeleton đồng bộ bố cục từng màn hình; luôn công bố `role="status"` ("Đang tải") cho trình đọc màn hình. */
export function LoadingState({ variant = 'block', lines = 3 }: { variant?: LoadingVariant; lines?: number }) {
  return (
    <div role="status" className="w-full">
      <span className="sr-only">Đang tải</span>

      {variant === 'text' && (
        <div className="flex flex-col gap-2.5">
          {Array.from({ length: lines }, (_, i) => (
            <Skeleton key={i} className={cn('h-4', i === lines - 1 && 'w-3/5')} />
          ))}
        </div>
      )}

      {variant === 'block' && (
        <Card>
          <CardHeader className="gap-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-10 w-36" />
          </CardContent>
        </Card>
      )}

      {variant === 'session' && (
        <div className="flex min-h-dvh items-center justify-center bg-background p-6">
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-xl border bg-card p-8 shadow-xs">
            <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
              <Clock3Icon className="size-6" aria-hidden="true" />
            </div>
            <div className="w-full space-y-2 text-center">
              <Skeleton className="mx-auto h-5 w-40" />
              <Skeleton className="mx-auto h-3.5 w-56" />
            </div>
            <Skeleton className="mt-1 h-2 w-full rounded-full" />
          </div>
        </div>
      )}

      {variant === 'today' && (
        <div className="flex flex-col gap-6">
          <Skeleton className="h-24 w-full rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
              {Array.from({ length: 4 }, (_, i) => (
                <Card key={i}>
                  <CardHeader className="gap-2">
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-5 w-32" />
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </div>
                    <Skeleton className="h-3.5 w-24" />
                  </CardHeader>
                  <CardContent className="gap-3">
                    <Skeleton className="h-9 w-28" />
                    <Skeleton className="h-11 w-full rounded-lg" />
                  </CardContent>
                </Card>
              ))}
            </div>
            <div className="flex flex-col gap-4 lg:col-span-4">
              <Card>
                <CardHeader>
                  <Skeleton className="h-5 w-36" />
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {Array.from({ length: 4 }, (_, i) => (
                    <Skeleton key={i} className="h-10 w-full rounded-md" />
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {variant === 'table' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Skeleton className="h-9 w-64 max-w-full" />
            <div className="flex gap-2">
              <Skeleton className="h-8 w-16 rounded-md" />
              <Skeleton className="h-8 w-24 rounded-md" />
              <Skeleton className="h-8 w-24 rounded-md" />
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="border-b bg-muted/50 px-4 py-3">
              <Skeleton className="h-4 w-full" />
            </div>
            <div className="divide-y">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-8 rounded-full" />
                    <Skeleton className="h-4 w-36" />
                  </div>
                  <Skeleton className="h-5 w-28 rounded-full" />
                  <Skeleton className="hidden h-4 w-24 sm:block" />
                  <Skeleton className="h-8 w-20 rounded-md" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {variant === 'detail' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="gap-2">
              <Skeleton className="h-6 w-52" />
              <Skeleton className="h-4 w-40" />
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-14 rounded-lg" />
                <Skeleton className="h-14 rounded-lg" />
              </div>
              <Skeleton className="h-24 w-full rounded-lg" />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-16 rounded-lg" />
                ))}
              </div>
            </CardContent>
          </Card>
          <Card className="lg:col-span-5">
            <CardHeader className="gap-2">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Skeleton className="h-11 w-full rounded-md" />
              <Skeleton className="h-11 w-full rounded-md" />
            </CardContent>
          </Card>
        </div>
      )}

      {variant === 'form' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="gap-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-20 rounded-lg" />
                <Skeleton className="h-20 rounded-lg" />
              </div>
              <Skeleton className="h-10 w-full rounded-md" />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-12 rounded-md" />
                ))}
              </div>
              <Skeleton className="h-24 w-full rounded-md" />
              <Skeleton className="h-11 w-40 rounded-md" />
            </CardContent>
          </Card>
          <Card className="lg:col-span-5">
            <CardHeader>
              <Skeleton className="h-5 w-40" />
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-8 w-full rounded-md" />
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {variant === 'report' && (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Card key={i}>
                <CardContent className="flex flex-col gap-2 pt-6">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-8 w-20" />
                </CardContent>
              </Card>
            ))}
          </div>
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-48" />
            </CardHeader>
            <CardContent className="flex flex-col gap-2.5">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-md" />
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
