import { ChevronRightIcon } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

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
  /**
   * Cột đầu (vẫn là `td`) dính bên trái khi bảng cuộn ngang. Bảng tràn thì có Hairline ngăn cột đầu và ô chevron ở mép
   * phải đầu bảng tới khi cuộn hết; container hẹp (`< 36rem`) thì nội dung cột đầu rộng tối đa 8rem, chữ dài xuống dòng.
   */
  pinFirstColumn?: boolean;
  /** Chỉ số các cột chứa số liệu để căn phải và áp `tabular-nums`. */
  numericColumns?: number[];
  className?: string;
}

/** Cột đầu dính; Hairline ngăn chỉ hiện khi bảng tràn (`data-overflow` trên vùng cuộn). */
const PIN = 'sticky left-0 border-r border-r-transparent group-data-[overflow=true]/table:border-r-border';
/** Container hẹp: nội dung cột đầu rộng tối đa 8rem để còn chỗ cho các cột số. */
const PIN_CAP = '@max-xl:max-w-32 @max-xl:whitespace-normal';

/** Bảng event (DESIGN.md "Bảng dày kiểu bảng event"): panel phẳng góc 4px, tiêu đề cột Label, dòng ngăn Hairline. */
export function DataTable({
  caption,
  columns,
  rows,
  rowHeader = false,
  stack = false,
  pinFirstColumn = false,
  numericColumns,
  className,
}: DataTableProps) {
  const numericSet = numericColumns ? new Set(numericColumns) : null;
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinned = (i: number) => pinFirstColumn && i === 0;

  // Bảng ghim cột đầu ghi lên vùng cuộn: có tràn không (`data-overflow`), bên phải còn cột chưa xem không (`data-more`).
  useEffect(() => {
    const el = scrollRef.current;
    if (!pinFirstColumn || el === null) return;
    const update = () => {
      const hidden = el.scrollWidth - el.clientWidth;
      el.dataset.overflow = String(hidden > 1);
      el.dataset.more = String(hidden - el.scrollLeft > 1);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild !== null) observer.observe(el.firstElementChild);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [pinFirstColumn]);

  const region = (
    <div
      ref={scrollRef}
      data-slot="data-table"
      role="region"
      aria-label={caption}
      tabIndex={0}
      className={cn(
        'enterprise-table-container relative w-full overflow-x-auto rounded-md border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        pinFirstColumn && 'group/table peer',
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
              const head = isAction ? <span className="sr-only">Actions</span> : col;
              return (
                <TableHead
                  key={i}
                  scope="col"
                  className={cn(
                    'h-10 border-b px-3.5',
                    (isNumeric || isAction) && 'text-right',
                    pinned(i) && [PIN, 'z-20 bg-card'],
                  )}
                >
                  {pinned(i) ? <div className={PIN_CAP}>{head}</div> : head}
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
                  <TableCell
                    key={i}
                    data-label={label}
                    className={cn(cellClass, pinned(i) && [PIN, 'z-[1] bg-card group-hover:bg-accent'])}
                  >
                    {pinned(i) ? <div className={PIN_CAP}>{cell}</div> : cell}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </table>
    </div>
  );

  if (!pinFirstColumn) return region;
  return (
    <div className="relative">
      {region}
      {/* Còn cột bên phải chưa xem: ô chevron phẳng ở mép phải đầu bảng (không bóng, không gradient). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-px right-px z-30 hidden h-10 w-8 items-center justify-center rounded-tr-[3px] border-b border-l bg-card text-muted-foreground peer-data-[more=true]:flex"
      >
        <ChevronRightIcon className="size-4" />
      </div>
    </div>
  );
}
