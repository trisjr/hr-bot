import type { ReactNode } from "react"

export interface PageHeaderProps {
  title: string
  /** Dòng mô tả hoặc ngày dưới tiêu đề. */
  description?: ReactNode
  /** Nút hoặc điều hướng bên phải (ví dụ ngày trước/sau của báo cáo). */
  actions?: ReactNode
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
      <div>
        <h1 className="text-2xl lg:text-3xl">{title}</h1>
        {description !== undefined && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {actions !== undefined && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
