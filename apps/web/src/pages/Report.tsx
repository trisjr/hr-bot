import type { ReportDto, ReportSectionDto } from '@hr-bot/contract';
import {
  ArrowRightIcon,
  CalendarDaysIcon,
  CalendarRangeIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListChecksIcon,
  TablePropertiesIcon,
} from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';

import { ApiHttpError } from '@/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

/** Nhận diện cột số liệu (số nguyên, thập phân, phần trăm) để căn phải và áp `tabular-nums`. */
function detectNumericColumns(rows: string[][], colCount: number): number[] {
  if (rows.length === 0) return [];
  const numericPattern = /^[+-]?\d+([.,]\d+)?%?(\s*\(\d+([.,]\d+)?%\))?$/;
  const numericCols: number[] = [];
  for (let col = 0; col < colCount; col++) {
    const nonEmpty = rows.map((r) => (r[col] ?? '').trim()).filter((v) => v !== '' && v !== '—');
    if (nonEmpty.length > 0 && nonEmpty.every((v) => numericPattern.test(v))) {
      numericCols.push(col);
    }
  }
  return numericCols;
}

function MetricsSection({ section }: { section: Extract<ReportSectionDto, { kind: 'metrics' }> }) {
  const colClass =
    section.items.length === 1
      ? 'sm:grid-cols-2 lg:grid-cols-3'
      : section.items.length === 2
        ? 'sm:grid-cols-2'
        : section.items.length === 3
          ? 'sm:grid-cols-3'
          : 'sm:grid-cols-2 lg:grid-cols-4';

  return (
    <div className={cn('grid gap-4', colClass)}>
      {section.items.map((item, i) => (
        <Card key={`${item.label}-${i}`} className="gap-1.5 py-4 shadow-2xs">
          <CardContent className="flex flex-col gap-1 px-5">
            <span className="text-xs font-medium text-muted-foreground">{item.label}</span>
            <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
              {item.value === '' ? '—' : item.value}
            </span>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function ListSection({ section, orderLinks }: { section: Extract<ReportSectionDto, { kind: 'list' }>; orderLinks: boolean }) {
  return (
    <Card className="gap-0 overflow-hidden py-0 shadow-2xs">
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b bg-muted/40 px-5 py-3">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <ListChecksIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <h2>{section.heading}</h2>
        </CardTitle>
        <Badge variant="outline" className="tabular-nums">
          {section.items.length}
        </Badge>
      </CardHeader>
      <CardContent className="p-0">
        {section.items.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">{section.emptyText}</p>
        ) : (
          <ul className="divide-y divide-border/70">
            {section.items.map((item, i) => (
              <li
                key={i}
                className="flex flex-col items-start justify-between gap-2 px-5 py-3 text-sm transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:gap-4"
              >
                <span className="leading-relaxed text-foreground">{item.text}</span>
                {item.approvalRequestId !== null && orderLinks && (
                  <Button asChild variant="outline" size="sm" className="shrink-0">
                    <Link to={`/duyet/${encodeURIComponent(item.approvalRequestId)}`}>
                      View request
                      <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function TableSection({ section }: { section: Extract<ReportSectionDto, { kind: 'table' }> }) {
  const numericCols = detectNumericColumns(section.rows, section.columns.length);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
          <TablePropertiesIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          {section.heading}
        </h2>
        <Badge variant="outline" className="tabular-nums">
          {section.rows.length} {section.rows.length === 1 ? 'row' : 'rows'}
        </Badge>
      </div>
      <DataTable
        caption={section.heading}
        columns={section.columns}
        rows={section.rows.map((r) => r.map((cell) => (cell === '' ? '—' : cell)))}
        numericColumns={numericCols}
      />
    </div>
  );
}

function Section({ section, orderLinks }: { section: ReportSectionDto; orderLinks: boolean }) {
  if (section.kind === 'list') {
    return <ListSection section={section} orderLinks={orderLinks} />;
  }
  if (section.kind === 'table') {
    return <TableSection section={section} />;
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-foreground">{section.heading}</h2>
      <MetricsSection section={section} />
    </section>
  );
}

function ReportBody({ report }: { report: ReportDto }) {
  // Owner không có hồ sơ nhân viên nên không mở được trang duyệt đơn -> ẩn nút "Xem đơn".
  const orderLinks = useMe().employee !== null;
  return (
    <div className="flex flex-col gap-6">
      {report.sections.map((s, i) => (
        <Section key={i} section={s} orderLinks={orderLinks} />
      ))}
    </div>
  );
}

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

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-2xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div
        role="group"
        aria-label="Switch report period"
        className="inline-flex w-full rounded-lg bg-muted p-1 sm:w-auto"
      >
        <Link
          to={`/bao-cao/ngay/${date}`}
          aria-current={period === 'ngay' ? 'page' : undefined}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium no-underline transition-colors sm:flex-none',
            period === 'ngay'
              ? 'bg-card font-semibold text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <CalendarDaysIcon className="size-3.5" aria-hidden="true" />
          Daily
        </Link>
        <Link
          to={`/bao-cao/tuan/${date}`}
          aria-current={period === 'tuan' ? 'page' : undefined}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium no-underline transition-colors sm:flex-none',
            period === 'tuan'
              ? 'bg-card font-semibold text-foreground shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <CalendarRangeIcon className="size-3.5" aria-hidden="true" />
          Weekly
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to={link(-step)}>
            <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
            {prev}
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
          className="h-8 w-auto min-w-[9.5rem] bg-background text-xs tabular-nums"
        />

        <Button asChild variant="outline" size="sm">
          <Link to={link(step)}>
            {next}
            <ChevronRightIcon className="size-3.5" aria-hidden="true" />
          </Link>
        </Button>

        {date !== today && (
          <Button asChild variant="secondary" size="sm">
            <Link to={`/bao-cao/${period}/${today}`}>Today</Link>
          </Button>
        )}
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
