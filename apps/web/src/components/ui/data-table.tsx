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
  /** Container hẹp (`< 36rem`): mỗi dòng thành một khối dọc có nhãn cột, ngăn bằng Hairline trong cùng panel. */
  stack?: boolean;
  /** Chỉ số các cột chứa số liệu để căn phải và áp `tabular-nums`. */
  numericColumns?: number[];
  className?: string;
}

/** Bảng event (DESIGN.md "Bảng dày kiểu bảng event"): panel phẳng góc 4px, tiêu đề cột Label, dòng ngăn Hairline. */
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
        'enterprise-table-container relative w-full overflow-x-auto rounded-md border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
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
        <TableHeader className="sticky top-0 z-10 bg-card">
          <TableRow className="hover:bg-transparent">
            {columns.map((col, i) => {
              const isAction = col === '';
              const isNumeric = numericSet?.has(i) ?? false;
              return (
                <TableHead
                  key={i}
                  scope="col"
                  className={cn('h-10 border-b px-3.5', (isNumeric || isAction) && 'text-right')}
                >
                  {isAction ? <span className="sr-only">Actions</span> : col}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, r) => (
            <TableRow key={r} className="group hover:bg-accent">
              {row.map((cell, i) => {
                const label = columns[i] ?? '';
                const isAction = label === '';
                const isNumeric = numericSet?.has(i) ?? false;
                const cellClass = cn(
                  'border-b px-3.5 py-2.5 align-middle text-sm group-last:border-b-0',
                  isNumeric && 'text-right font-medium tabular-nums',
                  isAction && 'py-1.5 text-right',
                );

                if (rowHeader && i === 0) {
                  return (
                    <TableHead
                      key={i}
                      scope="row"
                      data-label={label}
                      className={cn(
                        cellClass,
                        'sticky left-0 bg-card font-medium text-foreground group-hover:bg-accent',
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
