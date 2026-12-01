import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

interface StateProps {
  title: string
  /** Nói rõ chuyện gì xảy ra và người dùng nên làm gì tiếp. */
  children?: ReactNode
  action?: ReactNode
  className?: string
}

/** Trống: mời làm việc tiếp theo thay vì chỉ báo "không có gì". Ghép từ `empty` của shadcn. */
export function EmptyState({ title, children, action, className }: StateProps) {
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        {children !== undefined && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {action !== undefined && <EmptyContent className="flex-row flex-wrap justify-center">{action}</EmptyContent>}
    </Empty>
  )
}

export interface ErrorStateProps extends Omit<StateProps, "title"> {
  title?: string
  /** Có thì hiện nút "Thử lại". */
  onRetry?: () => void
}

/** Lỗi tải hoặc 403/404: `role="alert"`, tùy chọn nút "Thử lại" và hành động khác (ví dụ link về trang chủ). */
export function ErrorState({ title = "Không tải được dữ liệu", children, onRetry, action, className }: ErrorStateProps) {
  const hasActions = onRetry !== undefined || action !== undefined
  return (
    <Empty role="alert" className={cn("border-solid border-destructive bg-destructive-soft", className)}>
      <EmptyHeader>
        <EmptyTitle className="text-destructive">{title}</EmptyTitle>
        {children !== undefined && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {hasActions && (
        <EmptyContent className="flex-row flex-wrap justify-center">
          {onRetry !== undefined && (
            <Button variant="secondary" onClick={onRetry}>
              Thử lại
            </Button>
          )}
          {action}
        </EmptyContent>
      )}
    </Empty>
  )
}

/** Chỗ giữ khi đang tải: đọc "Đang tải" cho trình đọc màn hình, các khối bên trong ẩn khỏi cây truy cập. */
export function LoadingState({ variant = "block", lines = 3 }: { variant?: "text" | "block" | "punch"; lines?: number }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Đang tải</span>
      {variant === "text" ? (
        Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={cn("h-4", i === lines - 1 && "w-3/5")} />)
      ) : (
        <Skeleton className={variant === "punch" ? "h-16 rounded-xl" : "h-32 rounded-lg"} />
      )}
    </div>
  )
}
