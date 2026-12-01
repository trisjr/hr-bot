import type { ReactNode } from "react"

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"

export interface DataTableProps {
  /** Tên bảng, đọc cho trình đọc màn hình (không hiện ra). */
  caption: string
  columns: string[]
  rows: ReactNode[][]
  /** Ô đầu mỗi dòng là tiêu đề dòng (bảng chỉ số: nhãn rồi giá trị). */
  rowHeader?: boolean
  /** Màn hẹp: mỗi dòng thành một khối, mỗi ô có nhãn cột. Mặc định là cuộn ngang, hợp với bảng nhiều cột. */
  stack?: boolean
}

/** Bảng dữ liệu cho báo cáo và danh sách, dựng từ `Table` của shadcn. */
export function DataTable({ caption, columns, rows, rowHeader = false, stack = false }: DataTableProps) {
  const stacked = "max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-4 max-sm:px-4 max-sm:py-1 max-sm:text-right max-sm:before:shrink-0 max-sm:before:text-left max-sm:before:text-sm max-sm:before:font-normal max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]"
  return (
    <Table label={caption} className={cn(stack ? "max-sm:block max-sm:[&_tbody]:block" : "min-w-max")}>
      <caption className="sr-only">{caption}</caption>
      <TableHeader className={cn(stack && "max-sm:sr-only")}>
        <TableRow>
          {columns.map((c, i) => (
            <TableHead key={i} scope="col">
              {c === "" ? <span className="sr-only">Thao tác</span> : c}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, r) => (
          <TableRow key={r} className={cn(stack && "max-sm:block max-sm:py-2")}>
            {row.map((cell, i) =>
              rowHeader && i === 0 ? (
                <TableHead key={i} scope="row" data-label={columns[i]} className={cn("text-base text-foreground", stack && stacked)}>
                  {cell}
                </TableHead>
              ) : (
                <TableCell key={i} data-label={columns[i]} className={cn("align-middle [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center", stack && stacked)}>
                  {cell}
                </TableCell>
              ),
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
