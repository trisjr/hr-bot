import type { ReportDto, ReportSectionDto } from '@hr-bot/contract';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import { ApiHttpError } from '@/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { todayVn } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';
import { Forbidden } from './Forbidden';
import { NotFoundPage } from './NotFound';

type Period = 'ngay' | 'tuan';

/** `ngay` bước 1 ngày, `tuan` bước 7 ngày; `word` là chữ trên link điều hướng (như SSR). */
const PERIOD = {
  ngay: { step: 1, word: 'ngày', title: 'Báo cáo ngày' },
  tuan: { step: 7, word: 'tuần', title: 'Báo cáo tuần' },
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

function MetricsSection({ section }: { section: Extract<ReportSectionDto, { kind: 'metrics' }> }) {
  return (
    <div className="max-w-2xl">
      <DataTable caption={section.heading} columns={['Chỉ số', 'Giá trị']} rowHeader rows={section.items.map((i) => [i.label, i.value])} />
    </div>
  );
}

function ListSection({ section, orderLinks }: { section: Extract<ReportSectionDto, { kind: 'list' }>; orderLinks: boolean }) {
  if (section.items.length === 0) return <p className="text-muted-foreground">{section.emptyText}</p>;
  return (
    <Card>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {section.items.map((item, i) => (
            <li key={i} className="flex flex-col items-start gap-x-4 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <span>{item.text}</span>
              {item.approvalRequestId !== null && orderLinks && (
                <Link
                  to={`/duyet/${encodeURIComponent(item.approvalRequestId)}`}
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
                >
                  Xem đơn
                </Link>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Section({ section, orderLinks }: { section: ReportSectionDto; orderLinks: boolean }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl">{section.heading}</h2>
      {section.kind === 'metrics' && <MetricsSection section={section} />}
      {section.kind === 'list' && <ListSection section={section} orderLinks={orderLinks} />}
      {section.kind === 'table' && <DataTable caption={section.heading} columns={section.columns} rows={section.rows} />}
    </section>
  );
}

function ReportBody({ report }: { report: ReportDto }) {
  // Người xem không có hồ sơ nhân viên (owner) không mở được trang đơn, nên ẩn "Xem đơn".
  const orderLinks = useMe().employee !== null;
  return (
    <div className="flex flex-col gap-8">
      {report.sections.map((s, i) => (
        <Section key={i} section={s} orderLinks={orderLinks} />
      ))}
    </div>
  );
}

/** Đường dẫn đổi thì `key` ở cha đổi theo, nên mỗi ngày hoặc tuần bắt đầu lại từ trạng thái đang tải. */
function ReportLoader({ period, date, ymd }: { period: Period; date: string; ymd: [number, number, number] }) {
  const { state, retry } = useApi<ReportDto>(`/api/reports/${period}/${date}`);
  const { step, word, title } = PERIOD[period];
  if (state.status === 'error' && state.error instanceof ApiHttpError) {
    if (state.error.status === 404) return <NotFoundPage />;
    if (state.error.status === 403) return <Forbidden message={state.error.message} />;
  }
  const link = (n: number) => `/bao-cao/${period}/${addDays(ymd, n)}`;
  const nav = (
    <>
      <Button asChild variant="secondary">
        <Link to={link(-step)}>← {word} trước</Link>
      </Button>
      <Button asChild variant="secondary">
        <Link to={link(step)}>{word} sau →</Link>
      </Button>
    </>
  );
  return (
    <section>
      <PageHeader title={state.status === 'ready' ? state.data.title : title} actions={nav} />
      {state.status === 'loading' && <LoadingState />}
      {state.status === 'error' && <ErrorState onRetry={retry}>{state.error.message}</ErrorState>}
      {state.status === 'ready' && <ReportBody report={state.data} />}
    </section>
  );
}

/** `/bao-cao/ngay/:date` và `/bao-cao/tuan/:date`; vai nào xem báo cáo nào do server quyết (`audienceFor`), 403 hiện câu của server. */
function ReportPage({ period }: { period: Period }) {
  const { date = '' } = useParams();
  const { pathname } = useLocation();
  const ymd = parseDate(date);
  if (ymd === null) return <NotFoundPage />;
  return <ReportLoader key={pathname} period={period} date={date} ymd={ymd} />;
}

export const DayReportPage = () => <ReportPage period="ngay" />;
export const WeekReportPage = () => <ReportPage period="tuan" />;

/** `/bao-cao`: về báo cáo ngày hôm nay theo giờ VN (như SSR). */
export const ReportRedirect = () => <Navigate to={`/bao-cao/ngay/${todayVn()}`} replace />;
