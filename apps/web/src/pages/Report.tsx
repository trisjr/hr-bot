import type { ReportDto, ReportSectionDto } from '@hr-bot/contract';
import { CalendarDaysIcon, CalendarRangeIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';

import { ApiHttpError } from '@/api';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { todayVn } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useMe } from '@/session';
import { Forbidden } from './Forbidden';
import { NotFoundPage } from './NotFound';

type Period = 'ngay' | 'tuan';
type MetricsDto = Extract<ReportSectionDto, { kind: 'metrics' }>;
type ListDto = Extract<ReportSectionDto, { kind: 'list' }>;
type TableDto = Extract<ReportSectionDto, { kind: 'table' }>;

/** `ngay` bước 1 ngày, `tuan` bước 7 ngày; `word` dùng cho nhãn điều hướng. */
const PERIOD = {
  ngay: { step: 1, prev: 'Previous day', next: 'Next day', title: 'Daily report' },
  tuan: { step: 7, prev: 'Previous week', next: 'Next week', title: 'Weekly report' },
} as const;

/** Ngày dạng `YYYY-MM-DD` có thật trên lịch (khớp `parseLocalDate` của API); sai thì 404 mà không gọi API. */
function parseDate(text: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m === null) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  const real = probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
  return real ? [y, mo, d] : null;
}

/** Cộng `n` ngày vào ngày đã kiểm tra, trả `YYYY-MM-DD`. */
function addDays([y, mo, d]: [number, number, number], n: number): string {
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10);
}

/** Ô số liệu: số nguyên, thập phân, phần trăm, có thể kèm tỷ lệ trong ngoặc. */
const NUMERIC_CELL = /^[+-]?\d+([.,]\d+)?%?(\s*\(\d+([.,]\d+)?%\))?$/;

/** Cột số liệu (quá nửa ô có giá trị là số) căn phải và áp `tabular-nums`; một ô chữ lẻ không kéo cả cột sang trái. */
function detectNumericColumns(rows: string[][], colCount: number): number[] {
  if (rows.length === 0) return [];
  const numericCols: number[] = [];
  for (let col = 0; col < colCount; col++) {
    const nonEmpty = rows.map((r) => (r[col] ?? '').trim()).filter((v) => v !== '' && v !== '—');
    if (nonEmpty.filter((v) => NUMERIC_CELL.test(v)).length * 2 > nonEmpty.length) {
      numericCols.push(col);
    }
  }
  return numericCols;
}

/** Số trong chữ của server (số đếm, tỷ lệ, ngày, giờ): đoạn bắt đầu và kết thúc bằng chữ số, có thể kèm `%`. */
const FIGURE = /(\d+(?:[.,:/]\d+)*%?)/;

/** Chữ server trả giữ nguyên; riêng các con số đổi sang JetBrains Mono tabular để đọc như số đo. */
function Figures({ text }: { text: string }) {
  const parts = text.split(FIGURE);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="font-mono text-[0.93em] tabular-nums">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** Nhãn của một section: h2 Label in hoa màu Label Blue bên trái, số đọc Muted Gray bên phải; đứng trên vùng nó gọi tên. */
function SectionHead({ heading, readout }: { heading: string; readout?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="label-caps text-label">
        {heading}
      </h2>
      {readout !== undefined && <p className="label-caps shrink-0 text-muted-foreground tabular-nums">{readout}</p>}
    </div>
  );
}

/** Phần "(…)" ở cuối giá trị (ví dụ `92.0% (46/50 shifts, 2 open)`) tách xuống dòng phụ; không dựa vào tên chỉ số. */
const VALUE_DETAIL = /^(.*\S)\s+(\([^()]*\))$/;

/** Giá trị một chỉ số: số chính mono cỡ lớn, phần ngoặc mono nhỏ bên dưới; giá trị là chữ thì cỡ thường, màu phụ. */
function MetricValue({ value }: { value: string }) {
  if (value === '' || value === '—') {
    return <dd className="font-mono text-2xl leading-none font-semibold text-muted-foreground">—</dd>;
  }
  const match = VALUE_DETAIL.exec(value);
  const main = match?.[1] ?? value;
  const detail = match?.[2];
  return (
    <dd className="flex flex-col gap-1">
      <span
        className={
          /^[+-]?\d/.test(main)
            ? 'font-mono text-2xl leading-none font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums'
            : 'text-[15px] leading-snug font-medium text-subtle-foreground'
        }
      >
        {main}
      </span>
      {detail !== undefined && (
        <>
          {' '}
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{detail}</span>
        </>
      )}
    </dd>
  );
}

/** Bề rộng ô (rem) để nhãn đủ một dòng: nhãn là JetBrains Mono 11px giãn 0.12em, mỗi ký tự 0.72em ≈ 0.495rem, cộng 2rem lề. */
const cellRem = (label: string) => Math.max(8, label.length * 0.495 + 2);

/**
 * Section `metrics` như một khối "RUN SNAPSHOT": các ô chỉ số trong một panel, ngăn bằng Hairline, số chính của các ô
 * cùng hàng nằm trên một đường. Dải rộng từ 48rem: ô xếp hàng, nhãn không xuống dòng (ô giãn cho vừa nhãn), panel lấy cơ
 * sở bằng tổng bề rộng các ô rồi giãn theo số chỉ số (`--cells`), mỗi ô tối đa một phần tư dải nên mép phải panel rơi
 * đúng các vạch 1/4, 1/2, 3/4 hoặc tràn hết; ô thiếu chỗ thì xuống dòng, ô cuối giãn cho kín hàng. Dải hẹp hơn: lưới hai
 * cột đều, nhãn được xuống dòng, hàng nhãn và hàng số dùng chung track (subgrid); ô lẻ cuối trải hai cột.
 */
function MetricsSection({ section }: { section: MetricsDto }) {
  const cells = Math.max(section.items.length, 1);
  const basis = section.items.reduce((sum, item) => sum + cellRem(item.label), 0) || 9;
  return (
    <section
      style={{ '--cells': cells, '--basis': `${basis}rem` } as CSSProperties}
      className="flex min-w-0 grow-(--cells) basis-(--basis) flex-col gap-2 @3xl:max-w-[calc(var(--cells)*(100%_-_3rem)/4_+_(var(--cells)_-_1)*1rem)]"
    >
      <SectionHead heading={section.heading} />
      {section.items.length === 0 ? (
        <p className="rounded-md border bg-card px-3.5 py-2.5 font-mono text-sm text-muted-foreground">—</p>
      ) : (
        <dl className="grid flex-1 grid-cols-2 flex-wrap gap-px overflow-hidden rounded-md border bg-border @3xl:flex">
          {section.items.map((item, i) => (
            <div key={`${item.label}-${i}`} className="row-span-2 grid max-w-full flex-1 basis-32 grid-rows-subgrid flex-col gap-2 bg-card px-3.5 py-3 odd:last:col-span-2 @3xl:flex">
              <dt className="label-caps text-muted-foreground @3xl:whitespace-nowrap">{item.label}</dt>
              <MetricValue value={item.value} />
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Các section `metrics` đứng liền nhau chung một dải, như hàng "RUN SNAPSHOT" của ảnh; thứ tự giữ đúng như server. */
function SnapshotBand({ sections }: { sections: MetricsDto[] }) {
  return (
    <div className="@container flex flex-wrap gap-x-4 gap-y-6">
      {sections.map((section, i) => (
        <MetricsSection key={i} section={section} />
      ))}
    </div>
  );
}

/**
 * Section `list` như nhật ký event: dòng ngăn Hairline, số trong dòng mono. Mục có đơn có link "View request" (ghost
 * kèm chevron; khi panel hẹp dưới 36rem thành nút viền tràn ngang cao 44px). List rỗng là một dòng Muted trong khung đứt.
 */
function ListSection({ section, orderLinks }: { section: ListDto; orderLinks: boolean }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionHead heading={section.heading} readout={section.items.length} />
      {section.items.length === 0 ? (
        <p className="rounded-md border border-dashed px-3.5 py-2.5 text-sm text-muted-foreground">{section.emptyText}</p>
      ) : (
        <ul className="@container divide-y overflow-hidden rounded-md border bg-card">
          {section.items.map((item, i) => (
            <li
              key={i}
              className="flex flex-col gap-2 px-3.5 py-2.5 @xl:flex-row @xl:items-center @xl:justify-between @xl:gap-4"
            >
              <span className="min-w-0 text-sm leading-normal text-foreground">
                <Figures text={item.text} />
              </span>
              {item.approvalRequestId !== null && orderLinks && (
                <Link
                  to={`/duyet/${encodeURIComponent(item.approvalRequestId)}`}
                  className="group/view inline-flex h-11 w-full shrink-0 items-center justify-center gap-1 rounded-md border border-input px-2.5 text-sm font-medium whitespace-nowrap text-foreground no-underline transition-colors duration-150 ease-out hover:bg-accent @xl:-my-1 @xl:h-8 @xl:w-auto @xl:border-transparent"
                >
                  View request
                  <ChevronRightIcon
                    className="size-4 text-muted-foreground transition-transform group-hover/view:translate-x-0.5 group-hover/view:text-foreground"
                    aria-hidden="true"
                  />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Ô bảng: ô rỗng là "—" Muted, cột đầu đậm hơn để dẫn mắt theo dòng, số đổi sang mono; ô chữ trong cột số lùi về Muted. */
function cellOf(cell: string, col: number, numeric: boolean): ReactNode {
  if (cell === '' || cell === '—') return <span className="text-muted-foreground">—</span>;
  const aside = numeric && !NUMERIC_CELL.test(cell.trim());
  return (
    <span className={cn(col === 0 && 'font-medium text-foreground', aside && 'text-muted-foreground')}>
      <Figures text={cell} />
    </span>
  );
}

/** Section `table` là bảng event; bảng tràn thì cuộn ngang, cột đầu dính bên trái để còn so theo cột. */
function TableSection({ section }: { section: TableDto }) {
  const rows = section.rows.length;
  const numericColumns = detectNumericColumns(section.rows, section.columns.length);
  return (
    <section className="flex flex-col gap-2">
      <SectionHead heading={section.heading} readout={`${rows} ${rows === 1 ? 'row' : 'rows'}`} />
      <DataTable
        caption={section.heading}
        columns={section.columns}
        rows={section.rows.map((r) => r.map((cell, col) => cellOf(cell, col, numericColumns.includes(col))))}
        numericColumns={numericColumns}
        pinFirstColumn
      />
    </section>
  );
}

type Block = { kind: 'band'; sections: MetricsDto[] } | { kind: 'single'; section: ListDto | TableDto };

/** Gom các section `metrics` liền nhau thành một dải; `list` và `table` đứng riêng, thứ tự giữ nguyên. */
function blocksOf(sections: ReportSectionDto[]): Block[] {
  const blocks: Block[] = [];
  for (const section of sections) {
    const last = blocks.at(-1);
    if (section.kind !== 'metrics') blocks.push({ kind: 'single', section });
    else if (last?.kind === 'band') last.sections.push(section);
    else blocks.push({ kind: 'band', sections: [section] });
  }
  return blocks;
}

function ReportBody({ report }: { report: ReportDto }) {
  // Owner không có hồ sơ nhân viên nên không mở được trang duyệt đơn -> ẩn nút "Xem đơn".
  const orderLinks = useMe().employee !== null;
  return (
    <div className="flex flex-col gap-6">
      {blocksOf(report.sections).map((block, i) =>
        block.kind === 'band' ? (
          <SnapshotBand key={i} sections={block.sections} />
        ) : block.section.kind === 'list' ? (
          <ListSection key={i} section={block.section} orderLinks={orderLinks} />
        ) : (
          <TableSection key={i} section={block.section} />
        ),
      )}
    </div>
  );
}

/** Công tắc kỳ báo cáo, cùng kiểu nút lọc của Approvals: đang chọn thì viền Amber Edge, nền amber mềm. */
function PeriodLink({ to, current, children }: { to: string; current: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'inline-flex h-11 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium whitespace-nowrap no-underline transition-colors duration-150 ease-out md:h-9',
        current
          ? 'border-primary-edge bg-primary-soft text-primary-soft-foreground'
          : 'border-input bg-card text-foreground hover:bg-accent',
      )}
    >
      {children}
    </Link>
  );
}

/**
 * Thanh điều hướng kỳ: công tắc Daily/Weekly và bộ chuyển ngày. Container rộng từ 42rem thì một dòng; hẹp hơn thì hai
 * dòng, nút lùi/tiến còn chevron 44px (tên đầy đủ vẫn đọc cho trình đọc màn hình) khi container dưới 28rem.
 */
function ReportToolbar({
  period,
  date,
  ymd,
}: {
  period: Period;
  date: string;
  ymd: [number, number, number];
}) {
  const navigate = useNavigate();
  const { step, prev, next } = PERIOD[period];
  const today = todayVn();
  const link = (n: number) => `/bao-cao/${period}/${addDays(ymd, n)}`;
  const pager = 'h-11 w-11 px-0 md:h-9 @md:w-auto @md:px-3';

  return (
    <div className="@container mb-6">
      <div className="flex flex-col gap-2 @2xl:flex-row @2xl:items-center @2xl:justify-between @2xl:gap-4">
        <div role="group" aria-label="Switch report period" className="grid grid-cols-2 gap-1.5 @2xl:flex">
          <PeriodLink to={`/bao-cao/ngay/${date}`} current={period === 'ngay'}>
            <CalendarDaysIcon className="size-4" aria-hidden="true" />
            Daily
          </PeriodLink>
          <PeriodLink to={`/bao-cao/tuan/${date}`} current={period === 'tuan'}>
            <CalendarRangeIcon className="size-4" aria-hidden="true" />
            Weekly
          </PeriodLink>
        </div>

        <div className="flex items-center gap-1.5">
          <Button asChild variant="outline" className={pager}>
            <Link to={link(-step)}>
              <ChevronLeftIcon className="size-4" aria-hidden="true" />
              <span className="sr-only @md:not-sr-only">{prev}</span>
            </Link>
          </Button>

          <Input
            type="date"
            aria-label="Select report date"
            value={date}
            onChange={(e) => {
              const nextDate = e.target.value;
              if (parseDate(nextDate) !== null) void navigate(`/bao-cao/${period}/${nextDate}`);
            }}
            className="min-w-0 flex-1 font-mono tabular-nums @2xl:w-40 @2xl:flex-none"
          />

          <Button asChild variant="outline" className={pager}>
            <Link to={link(step)}>
              <span className="sr-only @md:not-sr-only">{next}</span>
              <ChevronRightIcon className="size-4" aria-hidden="true" />
            </Link>
          </Button>

          {date !== today && (
            <Button asChild variant="secondary" className="h-11 md:h-9">
              <Link to={`/bao-cao/${period}/${today}`}>Today</Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Đường dẫn đổi thì `key` ở cha đổi theo, nên mỗi ngày hoặc tuần bắt đầu lại từ trạng thái đang tải. */
function ReportLoader({ period, date, ymd }: { period: Period; date: string; ymd: [number, number, number] }) {
  const { state, retry } = useApi<ReportDto>(`/api/reports/${period}/${date}`);
  const { title } = PERIOD[period];

  if (state.status === 'error' && state.error instanceof ApiHttpError) {
    if (state.error.status === 404) return <NotFoundPage />;
    if (state.error.status === 403) return <Forbidden message={state.error.message} />;
  }

  return (
    <section>
      <PageHeader
        title={state.status === 'ready' ? state.data.title : title}
        description="Track attendance rate, punctuality, violations, and pending requests"
      />
      <ReportToolbar period={period} date={date} ymd={ymd} />
      {state.status === 'loading' && <LoadingState variant="report" />}
      {state.status === 'error' && <ErrorState onRetry={retry}>{state.error.message}</ErrorState>}
      {state.status === 'ready' && <ReportBody report={state.data} />}
    </section>
  );
}

/** `/bao-cao/ngay/:date` và `/bao-cao/tuan/:date`; vai nào xem báo cáo nào do server quyết (`audienceFor`). */
function ReportPage({ period }: { period: Period }) {
  const { date = '' } = useParams();
  const { pathname } = useLocation();
  const ymd = parseDate(date);
  if (ymd === null) return <NotFoundPage />;
  return <ReportLoader key={pathname} period={period} date={date} ymd={ymd} />;
}

export const DayReportPage = () => <ReportPage period="ngay" />;
export const WeekReportPage = () => <ReportPage period="tuan" />;

/** `/bao-cao`: chuyển về báo cáo ngày hôm nay theo giờ VN. */
export const ReportRedirect = () => <Navigate to={`/bao-cao/ngay/${todayVn()}`} replace />;
