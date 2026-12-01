import { useEffect, type ReactNode } from "react"

export interface PageHeaderProps {
  title: string
  /** Tiêu đề tab nếu khác `title` (SSR cũ dùng "Duyệt đơn" cho cả chi tiết đơn). */
  documentTitle?: string
  /** Dòng mô tả hoặc ngày dưới tiêu đề. */
  description?: ReactNode
  /** Nút hoặc điều hướng bên phải (ví dụ ngày trước/sau của báo cáo). */
  actions?: ReactNode
}

/** Mọi trang (kể cả 403, 404) đi qua đây, nên đây là nơi đặt tiêu đề tab: `<tiêu đề> - HR`, như SSR cũ. */
export function PageHeader({ title, documentTitle, description, actions }: PageHeaderProps) {
  const tabTitle = documentTitle ?? title
  useEffect(() => {
    document.title = `${tabTitle} - HR`
  }, [tabTitle])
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
