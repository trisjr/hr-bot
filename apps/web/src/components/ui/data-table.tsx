import type { ReactNode } from 'react';

import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

export interface DataTableProps {
  /** Tên bảng dành cho trình đọc màn hình và landmark cuộn bàn phím. */
  caption: string;
  columns: string[];
  rows: ReactNode[][];
  /** Ô đầu mỗi dòng là tiêu đề dòng (`<th scope="row">`). */
  rowHeader?: boolean;
  /** Màn hình/container hẹp (`< 36rem`): tự động chuyển mỗi dòng bảng thành card dọc có nhãn cột. */
  stack?: boolean;
  /** Chỉ số các cột chứa số liệu để căn phải và áp `tabular-nums`. */
  numericColumns?: number[];
  className?: string;
}

/** Bảng dữ liệu Enterprise dựng từ `shadcn/ui` Table + container-query responsive layout. */
export function DataTable({
  caption,
  columns,
  rows,
  rowHeader = false,
  stack = false,
  numericColumns,
  className,
}: DataTableProps) {
  const numericSet = numericColumns ? new Set(numericColumns) : null;

  return (
    <div
      data-slot="data-table"
      role="region"
      aria-label={caption}
      tabIndex={0}
      className={cn(
        'enterprise-table-container relative w-full overflow-x-auto rounded-xl border bg-card shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        className,
      )}
    >
      <table
        className={cn(
          'w-full border-separate border-spacing-0 caption-bottom text-sm tabular-nums',
          stack ? 'enterprise-table-stack' : 'min-w-max',
        )}
      >
        <caption className="sr-only">{caption}</caption>
        <TableHeader className="sticky top-0 z-10 bg-muted/70 backdrop-blur-xs">
          <TableRow className="border-b hover:bg-transparent">
            {columns.map((col, i) => {
              const isAction = col === '';
              const isNumeric = numericSet?.has(i) ?? false;
              return (
                <TableHead
                  key={i}
                  scope="col"
                  className={cn(
                    'h-10 border-b border-border px-4 text-xs font-semibold tracking-wide text-muted-foreground whitespace-nowrap',
                    (isNumeric || isAction) && 'text-right',
                  )}
                >
                  {isAction ? <span className="sr-only">Thao tác</span> : col}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, r) => (
            <TableRow key={r} className="group border-b border-border/70 transition-colors last:border-b-0 hover:bg-muted/40">
              {row.map((cell, i) => {
                const label = columns[i] ?? '';
                const isAction = label === '';
                const isNumeric = numericSet?.has(i) ?? false;
                const cellClass = cn(
                  'border-b border-border/60 px-4 py-3 align-middle text-sm group-last:border-b-0',
                  isNumeric && 'text-right font-medium tabular-nums',
                  isAction && 'text-right',
                );

                if (rowHeader && i === 0) {
                  return (
                    <TableHead
                      key={i}
                      scope="row"
                      data-label={label}
                      className={cn(
                        cellClass,
                        'sticky left-0 bg-card font-medium text-foreground group-hover:bg-muted/40',
                      )}
                    >
                      {cell}
                    </TableHead>
                  );
                }

                return (
                  <TableCell key={i} data-label={label} className={cellClass}>
                    {cell}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </table>
    </div>
  );
}
