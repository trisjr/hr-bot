import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

interface StateProps {
  title: string
  /** Nói rõ chuyện gì xảy ra và người dùng nên làm gì tiếp. */
  children?: ReactNode
  action?: ReactNode
  className?: string
}

function State({ title, children, action, className }: StateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-2 rounded-lg px-4 py-8 text-center", className)}>
      <p className="font-display text-lg font-bold">{title}</p>
      {children !== undefined && <p className="max-w-md text-muted-foreground">{children}</p>}
      {action !== undefined && <div className="mt-3 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  )
}

/** Trống: mời làm việc tiếp theo thay vì chỉ báo "không có gì". */
export function EmptyState(props: StateProps) {
  return <State {...props} className={cn("border-[1.5px] border-dashed border-input", props.className)} />
}

export interface ErrorStateProps extends Omit<StateProps, "title"> {
  title?: string
  /** Có thì hiện nút "Thử lại". */
  onRetry?: () => void
}

/** Lỗi tải hoặc 403/404: `role="alert"`, tùy chọn nút "Thử lại" và hành động khác (ví dụ link về trang chủ). */
export function ErrorState({ title = "Không tải được dữ liệu", children, onRetry, action, className }: ErrorStateProps) {
  const actions =
    onRetry !== undefined || action !== undefined ? (
      <>
        {onRetry !== undefined && (
          <Button variant="secondary" onClick={onRetry}>
            Thử lại
          </Button>
        )}
        {action}
      </>
    ) : undefined
  return (
    <div role="alert" className="rounded-lg border-[1.5px] border-destructive bg-destructive-soft">
      <State title={title} action={actions} className={cn("[&>p:first-child]:text-destructive", className)}>
        {children}
      </State>
    </div>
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
